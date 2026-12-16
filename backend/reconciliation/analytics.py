"""Tenant-scoped reconciliation KPIs and report row builders."""

from collections import defaultdict
from datetime import date, datetime
from decimal import Decimal

from django.db.models import Count, Q, Sum

from exceptions_app.models import InvoiceException
from invoices.models import DuplicateCheck, Invoice
from payments.services import invoice_net_payable

from .models import ReconciliationMatch, SpendLeakageSignal


def _date(value):
    if not value:
        return None
    try:
        if isinstance(value, datetime):
            return value.date()
        if isinstance(value, date):
            return value
        return date.fromisoformat(str(value)[:10])
    except (TypeError, ValueError):
        return None


def filtered_invoices(tenant, filters=None):
    filters = filters or {}
    queryset = Invoice.objects.filter(tenant=tenant)
    start, end = _date(filters.get('from')), _date(filters.get('to'))
    if start:
        queryset = queryset.filter(invoice_date__gte=start)
    if end:
        queryset = queryset.filter(invoice_date__lte=end)
    if filters.get('vendor_id'):
        queryset = queryset.filter(vendor_id=filters['vendor_id'])
    if filters.get('status'):
        queryset = queryset.filter(status=filters['status'])
    if filters.get('branch_id'):
        queryset = queryset.filter(branch_id=filters['branch_id'])
    return queryset.select_related('vendor')


def _money(value):
    return str(Decimal(str(value or 0)).quantize(Decimal('0.01')))


def overview(tenant, filters=None):
    invoices = filtered_invoices(tenant, filters)
    invoice_ids = list(invoices.values_list('id', flat=True))
    matches = ReconciliationMatch.objects.filter(tenant=tenant, invoice_id__in=invoice_ids)
    exceptions = InvoiceException.objects.filter(tenant=tenant, invoice_id__in=invoice_ids)
    duplicates = DuplicateCheck.objects.filter(tenant=tenant, invoice_id__in=invoice_ids)
    leakage = SpendLeakageSignal.objects.filter(tenant=tenant, invoice_id__in=invoice_ids)

    total = invoices.count()
    reconciled = matches.filter(outcome=ReconciliationMatch.Outcome.MATCHED).count()
    outstanding = sum((invoice_net_payable(invoice) for invoice in invoices[:1000]), Decimal('0'))

    monthly = defaultdict(lambda: {'processed': 0, 'reconciled': 0, 'value': Decimal('0')})
    for invoice in invoices.only('invoice_date', 'invoice_total'):
        key = invoice.invoice_date.strftime('%Y-%m') if invoice.invoice_date else 'UNDATED'
        monthly[key]['processed'] += 1
        monthly[key]['value'] += invoice.invoice_total
    for match in matches.filter(outcome=ReconciliationMatch.Outcome.MATCHED).select_related('invoice'):
        key = match.invoice.invoice_date.strftime('%Y-%m') if match.invoice.invoice_date else 'UNDATED'
        monthly[key]['reconciled'] += 1

    exception_categories = [
        {'code': row['code'], 'count': row['total']}
        for row in exceptions.values('code').annotate(total=Count('id')).order_by('-total')[:20]
    ]
    vendor_discrepancies = [
        {
            'vendor_id': str(row['vendor_id']) if row['vendor_id'] else None,
            'vendor': row['vendor__name'] or row['invoice__supplier_name'],
            'count': row['total'],
        }
        for row in exceptions.values('vendor_id', 'vendor__name', 'invoice__supplier_name')
        .annotate(total=Count('id'))
        .order_by('-total')[:20]
    ]

    return {
        'kpis': {
            'total_invoices_processed': total,
            'total_reconciled': reconciled,
            'auto_reconciliation_rate': round((reconciled / total * 100) if total else 0, 2),
            'pending_reconciliation': invoices.filter(status__in=['REVIEW_REQUIRED', 'EXCEPTION', 'UPLOADED']).count(),
            'total_exceptions': exceptions.filter(status__in=['OPEN', 'ASSIGNED']).count(),
            'blocking_exceptions': exceptions.filter(status__in=['OPEN', 'ASSIGNED'], blocking=True).count(),
            'potential_duplicate_amount': _money(
                duplicates.filter(decision=DuplicateCheck.Decision.PENDING).aggregate(total=Sum('invoice__invoice_total'))['total']
            ),
            'total_discrepancy_value': _money(leakage.aggregate(total=Sum('amount'))['total']),
            'outstanding_payables': _money(outstanding),
        },
        'charts': {
            'monthly_processing': [
                {'month': key, **{field: value if field == 'value' else value for field, value in row.items()}}
                for key, row in sorted(monthly.items())
            ],
            'exception_categories': exception_categories,
            'vendor_discrepancies': vendor_discrepancies,
            'duplicate_trends': [
                {'kind': row['kind'], 'count': row['total']}
                for row in duplicates.values('kind').annotate(total=Count('id')).order_by('-total')
            ],
            'spend_leakage': [
                {'code': row['code'], 'count': row['total'], 'amount': _money(row['amount'])}
                for row in leakage.values('code').annotate(total=Count('id'), amount=Sum('amount')).order_by('-total')[:20]
            ],
        }
    }


REPORTS = {
    'vendor-spend': 'Vendor spend analysis',
    'price-variance': 'Purchase price variance',
    'quantity-variance': 'Quantity variance',
    'duplicate-invoice': 'Duplicate invoice',
    'gst-discrepancy': 'GST discrepancy',
    'unmatched-transactions': 'Unmatched transactions',
    'pending-approval': 'Pending approval',
    'reconciliation-summary': 'Reconciliation summary',
}


def report_rows(tenant, name, filters=None):
    if name not in REPORTS:
        raise KeyError(name)
    invoices = filtered_invoices(tenant, filters)
    rows = []

    if name == 'vendor-spend':
        for row in invoices.values('vendor__name', 'invoice__supplier_name').annotate(
            invoice_count=Count('id'), total=Sum('invoice_total'), tax=Sum('gst_total')
        ):
            rows.append(
                {
                    'vendor': row['vendor__name'] or row['invoice__supplier_name'] or 'Unknown',
                    'invoice_count': row['invoice_count'],
                    'invoice_total': _money(row['total']),
                    'tax_total': _money(row['tax']),
                }
            )
    elif name == 'price-variance':
        for exception in InvoiceException.objects.filter(
            tenant=tenant, code='RATE_VARIANCE', status__in=['OPEN', 'ASSIGNED']
        ).select_related('invoice', 'invoice__vendor')[:500]:
            rows.append(
                {
                    'invoice': exception.invoice.invoice_number,
                    'vendor': str(exception.invoice.vendor or exception.invoice.supplier_name),
                    'severity': exception.severity,
                    'details': exception.details,
                }
            )
    elif name == 'quantity-variance':
        for exception in InvoiceException.objects.filter(
            tenant=tenant,
            code__in=['QTY_OVER_INVOICE', 'QTY_UNDER_INVOICE', 'PARTIAL_DELIVERY'],
            status__in=['OPEN', 'ASSIGNED'],
        ).select_related('invoice')[:500]:
            rows.append(
                {
                    'invoice': exception.invoice.invoice_number,
                    'code': exception.code,
                    'severity': exception.severity,
                    'details': exception.details,
                }
            )
    elif name == 'duplicate-invoice':
        for check in DuplicateCheck.objects.filter(tenant=tenant).select_related(
            'invoice', 'candidate_invoice'
        )[:500]:
            rows.append(
                {
                    'invoice': check.invoice.invoice_number,
                    'candidate': check.candidate_invoice.invoice_number if check.candidate_invoice_id else '',
                    'kind': check.kind,
                    'score': check.score,
                    'decision': check.decision,
                }
            )
    elif name == 'gst-discrepancy':
        for exception in InvoiceException.objects.filter(
            tenant=tenant, code__in=['TAX_MISMATCH', 'TDS_REVIEW'], status__in=['OPEN', 'ASSIGNED']
        ).select_related('invoice')[:500]:
            rows.append(
                {
                    'invoice': exception.invoice.invoice_number,
                    'code': exception.code,
                    'details': exception.details,
                }
            )
    elif name == 'unmatched-transactions':
        from phase3.models import BankTransaction

        for transaction in BankTransaction.objects.filter(tenant=tenant, status='UNMATCHED').select_related(
            'statement'
        )[:500]:
            rows.append(
                {
                    'reference': getattr(transaction, 'reference', ''),
                    'date': str(getattr(transaction, 'transaction_date', '') or ''),
                    'amount': _money(getattr(transaction, 'amount', 0)),
                    'status': transaction.status,
                }
            )
    elif name == 'pending-approval':
        for invoice in invoices.filter(status='APPROVAL_PENDING').select_related('vendor')[:500]:
            rows.append(
                {
                    'invoice': invoice.invoice_number,
                    'vendor': str(invoice.vendor or invoice.supplier_name),
                    'due_date': str(invoice.due_date or ''),
                    'total': _money(invoice.invoice_total),
                }
            )
    else:
        for match in ReconciliationMatch.objects.filter(tenant=tenant, invoice_id__in=invoices.values('id')).select_related(
            'invoice'
        )[:500]:
            rows.append(
                {
                    'invoice': match.invoice.invoice_number,
                    'outcome': match.outcome,
                    'method': match.method,
                    'confidence': str(match.confidence or ''),
                    'confidence_band': match.confidence_band,
                    'decision': match.decision,
                }
            )
    return rows, REPORTS[name]
