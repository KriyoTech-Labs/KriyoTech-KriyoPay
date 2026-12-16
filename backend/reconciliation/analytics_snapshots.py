"""Reconciliation analytics snapshots and KPI computation.

Provides periodic KPI snapshots, vendor performance metrics, and trend analysis.
"""

from decimal import Decimal
from datetime import date, datetime, timedelta
from collections import defaultdict

from django.db.models import Count, Q, Sum, Avg, F, ExpressionWrapper, DecimalField
from django.db.models.functions import TruncDate, TruncWeek, TruncMonth, TruncQuarter, TruncYear
from django.utils import timezone

from exceptions_app.models import InvoiceException
from invoices.models import DuplicateCheck, Invoice
from payments.models import Payment, PaymentAllocation
from tenants.models import Tenant, Branch

from .models import (
    PaymentReconciliation,
    ReconciliationKPISnapshot,
    ReconciliationMatch,
    ReconciliationSession,
    SpendLeakageSignal,
    VendorReconciliationPerformance,
)
from .vendor_statement_reconciliation import VendorStatementReconciliation


def _money(value):
    try:
        return Decimal(str(value or 0)).quantize(Decimal('0.01'))
    except Exception:
        return Decimal('0.00')


def compute_kpi_snapshot(tenant, branch=None, period=ReconciliationKPISnapshot.Period.MONTHLY,
                         period_start=None, period_end=None, actor=None):
    """Compute and store a KPI snapshot for the given period."""
    if not period_start:
        # Default to current month
        today = date.today()
        if period == ReconciliationKPISnapshot.Period.DAILY:
            period_start = today
            period_end = today
        elif period == ReconciliationKPISnapshot.Period.WEEKLY:
            period_start = today - timedelta(days=today.weekday())
            period_end = period_start + timedelta(days=6)
        elif period == ReconciliationKPISnapshot.Period.MONTHLY:
            period_start = today.replace(day=1)
            if period_start.month == 12:
                period_end = period_start.replace(year=period_start.year + 1, month=1, day=1) - timedelta(days=1)
            else:
                period_end = period_start.replace(month=period_start.month + 1, day=1) - timedelta(days=1)
        elif period == ReconciliationKPISnapshot.Period.QUARTERLY:
            quarter = (today.month - 1) // 3 + 1
            period_start = date(today.year, (quarter - 1) * 3 + 1, 1)
            if quarter == 4:
                period_end = date(today.year, 12, 31)
            else:
                period_end = date(today.year, quarter * 3 + 1, 1) - timedelta(days=1)
        elif period == ReconciliationKPISnapshot.Period.YEARLY:
            period_start = date(today.year, 1, 1)
            period_end = date(today.year, 12, 31)

    if not period_end:
        period_end = period_start

    # Build base queryset
    invoices_qs = Invoice.objects.filter(
        tenant=tenant,
        invoice_date__gte=period_start,
        invoice_date__lte=period_end,
    )
    if branch:
        invoices_qs = invoices_qs.filter(branch=branch)

    # Total invoices processed
    total_invoices = invoices_qs.count()

    # Reconciled invoices (matches with MATCHED outcome)
    matches_qs = ReconciliationMatch.objects.filter(
        tenant=tenant,
        invoice__invoice_date__gte=period_start,
        invoice__invoice_date__lte=period_end,
    )
    if branch:
        matches_qs = matches_qs.filter(branch=branch)

    total_reconciled = matches_qs.filter(outcome=ReconciliationMatch.Outcome.MATCHED).count()

    # Auto reconciliation rate (EXACT or RULE method)
    auto_reconciled = matches_qs.filter(
        outcome=ReconciliationMatch.Outcome.MATCHED,
        method__in=[ReconciliationMatch.Method.EXACT, ReconciliationMatch.Method.RULE]
    ).count()
    auto_rate = Decimal('0')
    if total_reconciled > 0:
        auto_rate = _money(Decimal(auto_reconciled) / Decimal(total_reconciled) * 100)

    # Pending reconciliation
    pending_statuses = ['UPLOADED', 'EXTRACTING', 'EXTRACTION_FAILED', 'REVIEW_REQUIRED', 'EXCEPTION', 'MATCHED']
    pending_reconciliation = invoices_qs.filter(status__in=pending_statuses).count()

    # Exceptions
    exceptions_qs = InvoiceException.objects.filter(
        tenant=tenant,
        invoice__invoice_date__gte=period_start,
        invoice__invoice_date__lte=period_end,
    )
    if branch:
        exceptions_qs = exceptions_qs.filter(branch=branch)

    total_exceptions = exceptions_qs.filter(status__in=['OPEN', 'ASSIGNED']).count()
    blocking_exceptions = exceptions_qs.filter(status__in=['OPEN', 'ASSIGNED'], blocking=True).count()

    # Duplicate amount
    duplicates_qs = DuplicateCheck.objects.filter(
        tenant=tenant,
        invoice__invoice_date__gte=period_start,
        invoice__invoice_date__lte=period_end,
        decision=DuplicateCheck.Decision.PENDING
    )
    if branch:
        duplicates_qs = duplicates_qs.filter(invoice__branch=branch)

    potential_duplicate_amount = _money(
        duplicates_qs.aggregate(total=Sum('invoice__invoice_total'))['total'] or 0
    )

    # Spend leakage
    leakage_qs = SpendLeakageSignal.objects.filter(
        tenant=tenant,
        invoice__invoice_date__gte=period_start,
        invoice__invoice_date__lte=period_end,
        status__in=['OPEN', 'ACCEPTED']
    )
    if branch:
        leakage_qs = leakage_qs.filter(invoice__branch=branch)

    total_discrepancy_value = _money(
        leakage_qs.aggregate(total=Sum('amount'))['total'] or 0
    )

    # Outstanding payables
    outstanding_invoices = invoices_qs.filter(
        payment_status__in=['UNPAID', 'PARTIALLY_PAID']
    )
    outstanding_payables = _money(
        outstanding_invoices.aggregate(total=Sum('invoice_total'))['total'] or 0
    )

    # Vendor count
    vendor_count = invoices_qs.values('vendor_id').distinct().count()

    # Average reconciliation time
    completed_matches = matches_qs.filter(
        outcome=ReconciliationMatch.Outcome.MATCHED,
        decision=ReconciliationMatch.Decision.APPROVED,
        decision_at__isnull=False
    ).select_related('invoice')

    avg_time_hours = Decimal('0')
    if completed_matches.exists():
        total_hours = Decimal('0')
        count = 0
        for match in completed_matches[:1000]:
            if match.invoice.created_at and match.decision_at:
                delta = match.decision_at - match.invoice.created_at
                total_hours += Decimal(str(delta.total_seconds() / 3600))
                count += 1
        if count > 0:
            avg_time_hours = _money(total_hours / count)

    # ML model accuracy
    from .models import MLModelVersion, MLMatchFeedback
    active_model = MLModelVersion.objects.filter(
        tenant=tenant, status=MLModelVersion.Status.ACTIVE
    ).first()

    ml_accuracy = None
    if active_model and active_model.metrics:
        ml_accuracy = Decimal(str(active_model.metrics.get('auto_match_accuracy', 0)))

    # Create snapshot
    snapshot = ReconciliationKPISnapshot.objects.update_or_create(
        tenant=tenant,
        branch=branch,
        period=period,
        period_start=period_start,
        defaults={
            'period_end': period_end,
            'total_invoices_processed': total_invoices,
            'total_reconciled': total_reconciled,
            'auto_reconciliation_rate': auto_rate,
            'pending_reconciliation': pending_reconciliation,
            'total_exceptions': total_exceptions,
            'blocking_exceptions': blocking_exceptions,
            'potential_duplicate_amount': potential_duplicate_amount,
            'total_discrepancy_value': total_discrepancy_value,
            'outstanding_payables': outstanding_payables,
            'vendor_count': vendor_count,
            'avg_reconciliation_time_hours': avg_time_hours,
            'ml_model_accuracy': ml_accuracy,
        }
    )[0]

    return snapshot


def compute_vendor_performance(tenant, branch=None, period_start=None, period_end=None):
    """Compute vendor-level reconciliation performance metrics."""
    if not period_start:
        period_start = date.today().replace(day=1)
    if not period_end:
        # End of current month
        if period_start.month == 12:
            period_end = period_start.replace(year=period_start.year + 1, month=1, day=1) - timedelta(days=1)
        else:
            period_end = period_start.replace(month=period_start.month + 1, day=1) - timedelta(days=1)

    invoices_qs = Invoice.objects.filter(
        tenant=tenant,
        invoice_date__gte=period_start,
        invoice_date__lte=period_end,
    )
    if branch:
        invoices_qs = invoices_qs.filter(branch=branch)

    results = []

    for vendor_data in invoices_qs.values('vendor_id', 'vendor__name').annotate(
        total_invoices=Count('id'),
        total_amount=Sum('invoice_total'),
    ):
        vendor_id = vendor_data['vendor_id']
        if not vendor_id:
            continue

        vendor_invoices = invoices_qs.filter(vendor_id=vendor_id)

        # Reconciliation stats
        matches = ReconciliationMatch.objects.filter(
            tenant=tenant,
            invoice__in=vendor_invoices
        )

        auto_reconciled = matches.filter(
            outcome=ReconciliationMatch.Outcome.MATCHED,
            method__in=[ReconciliationMatch.Method.EXACT, ReconciliationMatch.Method.RULE]
        ).count()

        manual_reconciled = matches.filter(
            outcome=ReconciliationMatch.Outcome.MATCHED
        ).exclude(
            method__in=[ReconciliationMatch.Method.EXACT, ReconciliationMatch.Method.RULE]
        ).count()

        # Exceptions
        exceptions = InvoiceException.objects.filter(
            tenant=tenant,
            invoice__in=vendor_invoices,
            status__in=['OPEN', 'ASSIGNED']
        )

        # Duplicates
        duplicates = DuplicateCheck.objects.filter(
            tenant=tenant,
            invoice__in=vendor_invoices,
            decision=DuplicateCheck.Decision.PENDING
        ).count()

        # Variances
        price_variance = exceptions.filter(code='RATE_VARIANCE').aggregate(
            total=Sum('details__variance_amount')
        )['total'] or Decimal('0')

        qty_variance = exceptions.filter(code__in=['QTY_OVER_INVOICE', 'QTY_UNDER_INVOICE']).aggregate(
            total=Sum('details__variance_amount')
        )['total'] or Decimal('0')

        tax_discrepancy = exceptions.filter(code='TAX_MISMATCH').aggregate(
            total=Sum('details__variance_amount')
        )['total'] or Decimal('0')

        # Average reconciliation time
        completed = matches.filter(
            outcome=ReconciliationMatch.Outcome.MATCHED,
            decision=ReconciliationMatch.Decision.APPROVED,
            decision_at__isnull=False
        )
        avg_hours = Decimal('0')
        if completed.exists():
            total = Decimal('0')
            cnt = 0
            for m in completed[:100]:
                if m.invoice.created_at and m.decision_at:
                    total += Decimal(str((m.decision_at - m.invoice.created_at).total_seconds() / 3600))
                    cnt += 1
            if cnt:
                avg_hours = _money(total / cnt)

        # On-time payment rate
        paid_invoices = vendor_invoices.filter(payment_status='PAID')
        on_time = 0
        total_paid = paid_invoices.count()
        if total_paid > 0:
            for inv in paid_invoices[:200]:
                if inv.due_date:
                    # Check if paid on time
                    allocations = PaymentAllocation.objects.filter(invoice=inv).select_related('payment')
                    for alloc in allocations:
                        if alloc.payment.paid_at <= inv.due_date:
                            on_time += 1
                            break

        on_time_rate = Decimal('0')
        if total_paid > 0:
            on_time_rate = _money(Decimal(on_time) / Decimal(total_paid) * 100)

        VendorReconciliationPerformance.objects.update_or_create(
            tenant=tenant,
            vendor_id=vendor_id,
            period_start=period_start,
            period_end=period_end,
            defaults={
                'branch': branch,
                'total_invoices': vendor_data['total_invoices'],
                'total_amount': _money(vendor_data['total_amount'] or 0),
                'auto_reconciled': auto_reconciled,
                'manual_reconciled': manual_reconciled,
                'exceptions_count': exceptions.count(),
                'duplicate_detected': duplicates,
                'price_variance_amount': _money(price_variance),
                'quantity_variance_amount': _money(qty_variance),
                'tax_discrepancy_amount': _money(tax_discrepancy),
                'avg_reconciliation_time_hours': avg_hours,
                'on_time_payment_rate': on_time_rate,
            }
        )

    return VendorReconciliationPerformance.objects.filter(
        tenant=tenant, period_start=period_start, period_end=period_end
    )


def get_reconciliation_trends(tenant, branch=None, days=90):
    """Get daily reconciliation trends for the last N days."""
    end_date = date.today()
    start_date = end_date - timedelta(days=days)

    invoices_qs = Invoice.objects.filter(
        tenant=tenant,
        invoice_date__gte=start_date,
        invoice_date__lte=end_date,
    )
    if branch:
        invoices_qs = invoices_qs.filter(branch=branch)

    matches_qs = ReconciliationMatch.objects.filter(
        tenant=tenant,
        invoice__invoice_date__gte=start_date,
        invoice__invoice_date__lte=end_date,
    )
    if branch:
        matches_qs = matches_qs.filter(branch=branch)

    # Daily breakdown
    daily = defaultdict(lambda: {
        'invoices': 0, 'reconciled': 0, 'exceptions': 0,
        'amount': Decimal('0'), 'reconciled_amount': Decimal('0')
    })

    for inv in invoices_qs.only('invoice_date', 'invoice_total', 'status'):
        key = inv.invoice_date.isoformat() if inv.invoice_date else 'unknown'
        daily[key]['invoices'] += 1
        daily[key]['amount'] += inv.invoice_total
        if inv.status in ['MATCHED', 'APPROVED', 'PAYMENT_READY', 'EXPORTED']:
            daily[key]['reconciled'] += 1
            daily[key]['reconciled_amount'] += inv.invoice_total

    for match in matches_qs.filter(outcome=ReconciliationMatch.Outcome.MATCHED).select_related('invoice'):
        key = match.invoice.invoice_date.isoformat() if match.invoice.invoice_date else 'unknown'
        if key in daily:
            pass  # Already counted

    # Exception trends
    exceptions_qs = InvoiceException.objects.filter(
        tenant=tenant,
        created_at__gte=start_date,
        created_at__lte=end_date + timedelta(days=1),
    )
    if branch:
        exceptions_qs = exceptions_qs.filter(branch=branch)

    exception_daily = defaultdict(int)
    for exc in exceptions_qs.only('created_at'):
        key = exc.created_at.date().isoformat()
        exception_daily[key] += 1

    return {
        'daily': [
            {
                'date': k,
                'invoices': v['invoices'],
                'reconciled': v['reconciled'],
                'reconciliation_rate': float(v['reconciled'] / v['invoices'] * 100) if v['invoices'] else 0,
                'amount': str(v['amount']),
                'reconciled_amount': str(v['reconciled_amount']),
                'exceptions': exception_daily.get(k, 0),
            }
            for k, v in sorted(daily.items())
        ],
        'summary': {
            'period_days': days,
            'total_invoices': sum(v['invoices'] for v in daily.values()),
            'total_reconciled': sum(v['reconciled'] for v in daily.values()),
            'total_exceptions': sum(exception_daily.values()),
        }
    }


def get_exception_aging(tenant, branch=None):
    """Get aging report for open exceptions."""
    exceptions_qs = InvoiceException.objects.filter(
        tenant=tenant,
        status__in=['OPEN', 'ASSIGNED']
    ).select_related('invoice', 'invoice__vendor', 'branch')
    if branch:
        exceptions_qs = exceptions_qs.filter(branch=branch)

    now = timezone.now()
    aging = {
        '0-24h': [], '1-3d': [], '3-7d': [], '1-2w': [], '2-4w': [], '4w+': []
    }

    for exc in exceptions_qs[:500]:
        age = now - exc.created_at
        days = age.days
        hours = age.total_seconds() / 3600

        exc_data = {
            'id': str(exc.id),
            'invoice_number': exc.invoice.invoice_number if exc.invoice else '',
            'vendor': exc.invoice.vendor.name if exc.invoice and exc.invoice.vendor else exc.invoice.supplier_name if exc.invoice else '',
            'code': exc.code,
            'severity': exc.severity,
            'amount': str(exc.invoice.invoice_total) if exc.invoice else '0',
            'age_days': days,
            'assigned_to': exc.assigned_to.get_full_name() if exc.assigned_to else None,
        }

        if hours <= 24:
            aging['0-24h'].append(exc_data)
        elif days <= 3:
            aging['1-3d'].append(exc_data)
        elif days <= 7:
            aging['3-7d'].append(exc_data)
        elif days <= 14:
            aging['1-2w'].append(exc_data)
        elif days <= 28:
            aging['2-4w'].append(exc_data)
        else:
            aging['4w+'].append(exc_data)

    return aging


def get_reconciliation_efficiency_report(tenant, branch=None, period_start=None, period_end=None):
    """Get detailed efficiency report for reconciliation."""
    if not period_start:
        period_start = date.today().replace(day=1) - timedelta(days=30)
    if not period_end:
        period_end = date.today()

    sessions = ReconciliationSession.objects.filter(
        tenant=tenant,
        created_at__gte=period_start,
        created_at__lte=period_end + timedelta(days=1),
        status__in=[ReconciliationSession.Status.COMPLETED, ReconciliationSession.Status.PARTIAL]
    )
    if branch:
        sessions = sessions.filter(branch=branch)

    total_sessions = sessions.count()
    total_invoices = 0
    total_matched = 0
    total_exceptions = 0
    total_failed = 0

    for session in sessions:
        summary = session.summary or {}
        outcomes = summary.get('outcomes', {})
        total_invoices += summary.get('invoice_count', 0)
        total_matched += outcomes.get(ReconciliationMatch.Outcome.MATCHED, 0)
        total_exceptions += outcomes.get(ReconciliationMatch.Outcome.EXCEPTION, 0)
        total_failed += len(summary.get('failures', []))

    avg_session_invoices = total_invoices / total_sessions if total_sessions else 0

    # Match method breakdown
    matches = ReconciliationMatch.objects.filter(
        tenant=tenant,
        session__in=sessions
    )
    method_breakdown = {}
    for method, label in ReconciliationMatch.Method.choices:
        count = matches.filter(method=method).count()
        if count:
            method_breakdown[method] = {'label': label, 'count': count}

    # Confidence band breakdown
    band_breakdown = {}
    for band in ['HIGH', 'MEDIUM', 'LOW', 'UNAVAILABLE']:
        count = matches.filter(confidence_band=band).count()
        if count:
            band_breakdown[band] = count

    return {
        'period': {'start': period_start.isoformat(), 'end': period_end.isoformat()},
        'sessions': {
            'total': total_sessions,
            'avg_invoices_per_session': round(avg_session_invoices, 2),
        },
        'outcomes': {
            'matched': total_matched,
            'exceptions': total_exceptions,
            'failed': total_failed,
            'match_rate': round(total_matched / total_invoices * 100, 2) if total_invoices else 0,
        },
        'method_breakdown': method_breakdown,
        'confidence_bands': band_breakdown,
    }