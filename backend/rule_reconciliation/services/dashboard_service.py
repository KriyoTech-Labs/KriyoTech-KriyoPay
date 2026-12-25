"""Live database KPIs, filters and chart series for the rule-based dashboard."""

from collections import defaultdict
from datetime import datetime, timedelta

from django.db.models import Count, Q

from exceptions_app.models import InvoiceException
from invoices.models import Invoice
from rule_reconciliation.models import RuleReconciliation

from .normalization import money


def _parse_date(value):
    if not value:
        return None
    try:
        return datetime.strptime(str(value)[:10], '%Y-%m-%d').date()
    except ValueError:
        return None


def filtered_queryset(tenant, params, branch_ids=None):
    qs = RuleReconciliation.objects.filter(tenant=tenant).select_related('invoice', 'invoice__vendor', 'branch')
    if branch_ids is not None:
        qs = qs.filter(branch_id__in=branch_ids)
    status = params.get('status')
    if status:
        qs = qs.filter(status__in=[s.strip() for s in status.split(',') if s.strip()])
    approval_status = params.get('approval_status')
    if approval_status:
        qs = qs.filter(approval_status=approval_status)
    supplier = params.get('supplier')
    if supplier:
        qs = qs.filter(
            Q(invoice__vendor_id=supplier)
            | Q(invoice__vendor__name__icontains=supplier)
            | Q(invoice__supplier_name__icontains=supplier)
            | Q(invoice__supplier_gstin__icontains=supplier)
        )
    date_from = _parse_date(params.get('date_from'))
    date_to = _parse_date(params.get('date_to'))
    if date_from:
        qs = qs.filter(invoice__invoice_date__gte=date_from)
    if date_to:
        qs = qs.filter(invoice__invoice_date__lte=date_to)
    search = (params.get('search') or '').strip()
    if search:
        qs = qs.filter(
            Q(invoice__invoice_number__icontains=search)
            | Q(invoice__po_number__icontains=search)
            | Q(invoice__supplier_name__icontains=search)
            | Q(invoice__supplier_gstin__icontains=search)
            | Q(invoice__vendor__name__icontains=search)
        )
    return qs


def dashboard_data(tenant, params, branch_ids=None):
    qs = filtered_queryset(tenant, params, branch_ids)
    rows = list(qs)
    total_value = money(sum((r.invoice.invoice_total for r in rows), 0) or 0)
    counts = defaultdict(int)
    for row in rows:
        counts[row.status] += 1
    matched_value = money(sum((r.invoice.invoice_total for r in rows if r.status == RuleReconciliation.Status.MATCHED), 0) or 0)
    mismatched_value = money(
        sum(
            (
                r.invoice.invoice_total
                for r in rows
                if r.status in {RuleReconciliation.Status.MISMATCHED, RuleReconciliation.Status.DUPLICATE}
            ),
            0,
        )
        or 0
    )
    approved_value = money(
        sum(
            (
                r.invoice.invoice_total
                for r in rows
                if r.status == RuleReconciliation.Status.APPROVED
                or r.approval_status == RuleReconciliation.ApprovalStatus.APPROVED
            ),
            0,
        )
        or 0
    )
    pending_approvals = sum(
        1 for r in rows if r.approval_status == RuleReconciliation.ApprovalStatus.PENDING
    )
    outstanding_value = money(total_value - approved_value)

    statuses = [choice.value for choice in RuleReconciliation.Status]
    status_breakdown = [{'status': s, 'count': counts.get(s, 0)} for s in statuses]
    matched_vs_mismatched = [
        {'label': 'Matched', 'count': counts.get(RuleReconciliation.Status.MATCHED, 0)},
        {'label': 'Partially Matched', 'count': counts.get(RuleReconciliation.Status.PARTIALLY_MATCHED, 0)},
        {'label': 'Mismatched', 'count': counts.get(RuleReconciliation.Status.MISMATCHED, 0)},
        {'label': 'Duplicate', 'count': counts.get(RuleReconciliation.Status.DUPLICATE, 0)},
        {'label': 'Under Review', 'count': counts.get(RuleReconciliation.Status.UNDER_REVIEW, 0)},
    ]

    monthly = defaultdict(lambda: {'total': 0, 'matched': 0, 'mismatched': 0, 'amount': 0})
    supplier_map = defaultdict(lambda: {'supplier': '', 'total': 0, 'matched': 0, 'mismatched': 0, 'amount': 0})
    for row in rows:
        inv = row.invoice
        key = (inv.invoice_date or inv.created_at).strftime('%Y-%m')
        monthly[key]['total'] += 1
        monthly[key]['amount'] += float(inv.invoice_total or 0)
        if row.status == RuleReconciliation.Status.MATCHED:
            monthly[key]['matched'] += 1
        elif row.status in {RuleReconciliation.Status.MISMATCHED, RuleReconciliation.Status.DUPLICATE}:
            monthly[key]['mismatched'] += 1
        name = (inv.vendor.name if inv.vendor_id else inv.supplier_name) or 'Unidentified supplier'
        supplier_map[name]['supplier'] = name
        supplier_map[name]['total'] += 1
        supplier_map[name]['amount'] += float(inv.invoice_total or 0)
        if row.status == RuleReconciliation.Status.MATCHED:
            supplier_map[name]['matched'] += 1
        elif row.status in {RuleReconciliation.Status.MISMATCHED, RuleReconciliation.Status.DUPLICATE}:
            supplier_map[name]['mismatched'] += 1

    trend = [
        {'month': month, **values, 'amount': str(money(values['amount']))}
        for month, values in sorted(monthly.items())
    ][-12:]
    supplier_breakdown = sorted(
        (
            {'supplier': v['supplier'], 'total': v['total'], 'matched': v['matched'], 'mismatched': v['mismatched'], 'amount': str(money(v['amount']))}
            for v in supplier_map.values()
        ),
        key=lambda item: (-item['mismatched'], -item['total']),
    )[:15]
    exception_counts = (
        InvoiceException.objects.filter(tenant=tenant, status__in=[InvoiceException.Status.OPEN, InvoiceException.Status.ASSIGNED])
        .values('code')
        .annotate(count=Count('id'))
    )
    exception_breakdown = [{'code': e['code'], 'count': e['count']} for e in exception_counts]

    return {
        'kpis': {
            'total_invoices': len(rows),
            'matched': counts.get(RuleReconciliation.Status.MATCHED, 0),
            'partially_matched': counts.get(RuleReconciliation.Status.PARTIALLY_MATCHED, 0),
            'mismatched': counts.get(RuleReconciliation.Status.MISMATCHED, 0),
            'duplicates': counts.get(RuleReconciliation.Status.DUPLICATE, 0),
            'under_review': counts.get(RuleReconciliation.Status.UNDER_REVIEW, 0),
            'pending_approvals': pending_approvals,
            'approved': counts.get(RuleReconciliation.Status.APPROVED, 0),
            'rejected': counts.get(RuleReconciliation.Status.REJECTED, 0),
            'total_value': str(total_value),
            'reconciled_value': str(approved_value),
            'outstanding_value': str(outstanding_value),
            'mismatched_value': str(mismatched_value),
        },
        'charts': {
            'status_breakdown': status_breakdown,
            'matched_vs_mismatched': matched_vs_mismatched,
            'monthly_trend': trend,
            'monthly_amounts': trend,
            'supplier_breakdown': supplier_breakdown,
            'exception_codes': exception_breakdown,
        },
    }
