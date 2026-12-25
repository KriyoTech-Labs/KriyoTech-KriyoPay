"""Central deterministic reconciliation orchestrator.

Runs 7 conventional rules in order, stores per-rule evidence, comparison rows,
exceptions and an immutable run snapshot. No AI, ML or external inference.
"""

from decimal import Decimal

from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from exceptions_app.models import InvoiceException
from invoices.models import Invoice
from matching.models import MatchResult

from rule_reconciliation.models import LineComparison, RuleConfig, RuleReconciliation, RuleResult, RuleRun

from . import reconciliation_audit_service as audit
from .amount_matching_service import match_amounts
from .duplicate_detection_service import detect_duplicates, match_invoice_identity
from .goods_receipt_matching_service import match_goods_receipts
from .invoice_service import get_or_create_config
from .normalization import decimal_str
from .purchase_order_matching_service import match_purchase_order
from .supplier_matching_service import match_supplier
from .tax_validation_service import validate_tax

RULES_VERSION = 'rules-1.0'


def _comparison_rows(invoice, po, grn_evidence, tax_totals, rule_results, line_evidence):
    """Build the Field | Invoice | Purchase Order | GRN | Result table."""
    by_code = {r['rule_code']: r for r in rule_results}
    grn_total_qty = {}
    for info in grn_evidence.values():
        if info.get('received_quantity'):
            grn_total_qty[info['received_quantity']] = True
    received_summary = ', '.join(sorted(grn_total_qty)) or '—'
    po_line_values = [info for info in line_evidence.values() if isinstance(info, dict)]
    po_qty = ', '.join(sorted({v.get('ordered_quantity', '') for v in po_line_values if v.get('ordered_quantity')})) or '—'
    po_rate = ', '.join(sorted({v.get('po_rate', '') for v in po_line_values if v.get('po_rate')})) or '—'
    inv_qty = ', '.join(str(line.quantity) for line in invoice.lines.all()) or '—'
    inv_rate = ', '.join(str(line.rate) for line in invoice.lines.all()) or '—'

    def result_for(*codes):
        for code in codes:
            if code in by_code and by_code[code]['status'] != 'PASS':
                return by_code[code]['status']
        return 'PASS'

    return [
        {
            'field': 'Invoice Number',
            'invoice': invoice.invoice_number or '—',
            'purchase_order': po.number if po else '—',
            'grn': '—',
            'result': result_for('INVOICE_MATCH', 'DUPLICATE_MATCH'),
            'rule': 'INVOICE_MATCH / DUPLICATE_MATCH',
        },
        {
            'field': 'Supplier / GSTIN',
            'invoice': f'{invoice.supplier_name or "—"} / {invoice.supplier_gstin or "—"}',
            'purchase_order': po.vendor.name if po and po.vendor_id else '—',
            'grn': '—',
            'result': result_for('SUPPLIER_MATCH', 'GSTIN_VALIDATION'),
            'rule': 'SUPPLIER_MATCH / GSTIN_VALIDATION',
        },
        {
            'field': 'PO Number',
            'invoice': invoice.po_number or '—',
            'purchase_order': po.number if po else '—',
            'grn': ', '.join(
                sorted(
                    {
                        number
                        for info in grn_evidence.values()
                        if isinstance(info, dict)
                        for number in info.get('grn_numbers', [])
                    }
                )
            ) or '—',
            'result': result_for('PO_MATCH'),
            'rule': 'PO_MATCH',
        },
        {
            'field': 'Line Quantity',
            'invoice': inv_qty,
            'purchase_order': po_qty,
            'grn': received_summary,
            'result': result_for('PO_MATCH', 'GRN_THREE_WAY'),
            'rule': 'PO_MATCH / GRN_THREE_WAY',
        },
        {
            'field': 'Unit Price',
            'invoice': inv_rate,
            'purchase_order': po_rate,
            'grn': '—',
            'result': result_for('PO_MATCH'),
            'rule': 'PO_MATCH',
        },
        {
            'field': 'Taxable Value',
            'invoice': decimal_str(invoice.taxable_total),
            'purchase_order': '—',
            'grn': '—',
            'result': result_for('AMOUNT_MATCH', 'TAX_VALIDATION'),
            'rule': 'AMOUNT_MATCH / TAX_VALIDATION',
        },
        {
            'field': 'CGST',
            'invoice': tax_totals.get('declared_cgst_total', '—'),
            'purchase_order': '—',
            'grn': '—',
            'result': result_for('TAX_VALIDATION'),
            'rule': 'TAX_VALIDATION',
        },
        {
            'field': 'SGST',
            'invoice': tax_totals.get('declared_sgst_total', '—'),
            'purchase_order': '—',
            'grn': '—',
            'result': result_for('TAX_VALIDATION'),
            'rule': 'TAX_VALIDATION',
        },
        {
            'field': 'IGST',
            'invoice': tax_totals.get('declared_igst_total', '—'),
            'purchase_order': '—',
            'grn': '—',
            'result': result_for('TAX_VALIDATION'),
            'rule': 'TAX_VALIDATION',
        },
        {
            'field': 'GST Total',
            'invoice': decimal_str(invoice.gst_total),
            'purchase_order': '—',
            'grn': '—',
            'result': result_for('TAX_VALIDATION'),
            'rule': 'TAX_VALIDATION',
        },
        {
            'field': 'TDS',
            'invoice': decimal_str(invoice.tds_total),
            'purchase_order': '—',
            'grn': '—',
            'result': result_for('TAX_VALIDATION'),
            'rule': 'TAX_VALIDATION',
        },
        {
            'field': 'Invoice Total',
            'invoice': decimal_str(invoice.invoice_total),
            'purchase_order': '—',
            'grn': '—',
            'result': result_for('AMOUNT_MATCH', 'TAX_VALIDATION'),
            'rule': 'AMOUNT_MATCH / TAX_VALIDATION',
        },
        {
            'field': 'Duplicate Check',
            'invoice': invoice.invoice_number or '—',
            'purchase_order': '—',
            'grn': '—',
            'result': result_for('DUPLICATE_MATCH'),
            'rule': 'DUPLICATE_MATCH',
        },
    ]


def _derive_status(rule_results, partial, exceptions):
    codes = {r['rule_code']: r['status'] for r in rule_results}
    if codes.get('DUPLICATE_MATCH') == 'FAIL':
        return RuleRun.Status.DUPLICATE
    blocking = [e for e in exceptions if e.get('severity', 'HIGH') == 'HIGH']
    if blocking:
        return RuleRun.Status.MISMATCHED
    if codes.get('GRN_THREE_WAY') == 'WARN' or partial or any(r['status'] == 'WARN' for r in rule_results):
        return RuleRun.Status.PARTIALLY_MATCHED
    if any(r['status'] == 'SKIP' for r in rule_results):
        return RuleRun.Status.UNDER_REVIEW
    return RuleRun.Status.MATCHED


def _sync_exceptions(invoice, run, exceptions, match_result=None):
    """Resolve stale open exceptions for this invoice and persist current findings."""
    active = InvoiceException.objects.filter(
        tenant=invoice.tenant, invoice=invoice, status__in=[InvoiceException.Status.OPEN, InvoiceException.Status.ASSIGNED]
    ).filter(Q(match_result__isnull=False) | Q(details__source='invoice_rules'))
    wanted = {(e['code'], e.get('description', '')) for e in exceptions}
    for existing in active:
        if (existing.code, existing.description) not in wanted:
            existing.status = InvoiceException.Status.RESOLVED
            existing.resolution_note = f'No longer raised on run #{run.run_number}.'
            existing.resolution_action = 'AUTO_RESOLVED_ON_RERUN'
            existing.resolved_at = timezone.now()
            existing.save(update_fields=['status', 'resolution_note', 'resolution_action', 'resolved_at'])
    for item in exceptions:
        exists = InvoiceException.objects.filter(
            tenant=invoice.tenant,
            invoice=invoice,
            code=item['code'],
            description=item.get('description', ''),
            status__in=[InvoiceException.Status.OPEN, InvoiceException.Status.ASSIGNED],
        ).exists()
        if exists:
            continue
        InvoiceException.objects.create(
            tenant=invoice.tenant,
            branch=invoice.branch,
            invoice=invoice,
            match_result=match_result,
            code=item['code'][:40],
            description=item.get('description', '')[:2000],
            expected_value=str(item.get('expected', ''))[:2000],
            actual_value=str(item.get('actual', ''))[:2000],
            severity=item.get('severity', 'HIGH')[:20],
            priority=item.get('severity', 'HIGH') if item.get('severity') in {'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'} else 'HIGH',
            blocking=item.get('severity', 'HIGH') == 'HIGH',
            details={**item.get('details', {}), 'source': 'invoice_rules'},
        )


@transaction.atomic
def run_reconciliation(invoice, actor=None, config=None):
    """Execute all 7 deterministic rules for ``invoice`` in a single transaction."""
    from invoices.policies import InvoiceStateConflict, ensure_invoice_editable

    invoice = Invoice.objects.select_for_update(of=('self',)).select_related('vendor', 'document').get(pk=invoice.pk)
    ensure_invoice_editable(invoice)
    if invoice.status == Invoice.Status.EXTRACTING:
        raise InvoiceStateConflict('Wait for extraction to finish before running invoice matching.')
    extraction = invoice.extractions.filter(status='COMPLETED').order_by('-created_at', '-id').first()
    if extraction and extraction.output.get('totals_review_version') == invoice.version:
        raise InvoiceStateConflict('Review the source totals and save the invoice before running matching.')
    reconciliation, _ = RuleReconciliation.objects.select_for_update().get_or_create(
        tenant=invoice.tenant,
        invoice=invoice,
        defaults={'branch': invoice.branch, 'status': RuleReconciliation.Status.PENDING_RECONCILIATION},
    )
    cfg = config or get_or_create_config(invoice.tenant)
    effective = cfg.effective()
    next_run = reconciliation.run_number + 1

    rule_results = []
    all_exceptions = []
    po = None
    po_totals = {}
    line_evidence = {}
    grn_evidence = {}
    grn_received = {}
    partial = False

    # Rule 2 (identity first so duplicate detection can use normalized number).
    identity_result, normalized_number = match_invoice_identity(invoice)
    rule_results.append(identity_result)
    if identity_result['status'] == 'FAIL':
        all_exceptions.append(
            {
                'code': identity_result['exception_code'],
                'description': identity_result['message'],
                'expected': identity_result['expected'],
                'actual': identity_result['actual'],
                'severity': 'HIGH',
            }
        )

    # Rule 1 (supplier + GSTIN).
    supplier_result, vendor = match_supplier(invoice, effective)
    rule_results.append(supplier_result)
    if supplier_result['status'] == 'FAIL':
        all_exceptions.append(
            {
                'code': supplier_result['exception_code'],
                'description': supplier_result['message'],
                'expected': supplier_result['expected'],
                'actual': supplier_result['actual'],
                'severity': 'HIGH',
            }
        )
    elif supplier_result['status'] == 'WARN':
        all_exceptions.append(
            {
                'code': supplier_result['exception_code'],
                'description': supplier_result['message'],
                'expected': supplier_result['expected'],
                'actual': supplier_result['actual'],
                'severity': 'MEDIUM',
            }
        )
    if vendor and supplier_result['status'] in {'PASS', 'WARN'} and invoice.vendor_id != vendor.pk:
        Invoice.objects.filter(pk=invoice.pk).update(vendor=vendor, vendor_match_method=supplier_result['evidence'].get('matched_by', 'RULE'))
        invoice.vendor = vendor

    # Rule 3 (PO + line items).
    po_result, po, line_evidence, po_totals, po_exceptions = match_purchase_order(invoice, vendor, effective)
    rule_results.append(po_result)
    all_exceptions.extend(po_exceptions)
    if po_result['status'] == 'FAIL' and not po_exceptions:
        all_exceptions.append(
            {
                'code': po_result['exception_code'] or 'PO_MISMATCH',
                'description': po_result['message'],
                'expected': po_result['expected'],
                'actual': po_result['actual'],
                'severity': 'HIGH',
            }
        )

    # Rule 4 (3-way GRN).
    grn_result, grn_evidence, grn_received, grn_exceptions, partial = match_goods_receipts(
        invoice, po, line_evidence, effective
    )
    rule_results.append(grn_result)
    all_exceptions.extend(grn_exceptions)

    # Rule 5 (tax math).
    tax_result, tax_totals, tax_exceptions = validate_tax(invoice, effective)
    rule_results.append(tax_result)
    all_exceptions.extend(tax_exceptions)

    # Rule 6 (amount tolerance).
    amount_result, amount_exceptions = match_amounts(invoice, po, po_totals, tax_totals, grn_received, effective)
    rule_results.append(amount_result)
    all_exceptions.extend(amount_exceptions)

    # Rule 7 (duplicate detection).
    duplicate_result, duplicate_exceptions = detect_duplicates(invoice, normalized_number, effective)
    rule_results.append(duplicate_result)
    all_exceptions.extend(duplicate_exceptions)

    status = _derive_status(rule_results, partial, all_exceptions)
    comparison_rows = _comparison_rows(invoice, po, grn_evidence, tax_totals, rule_results, line_evidence)
    unique_exceptions = []
    seen = set()
    for exc in all_exceptions:
        key = (exc['code'], exc.get('description', ''))
        if key not in seen:
            seen.add(key)
            unique_exceptions.append(exc)

    run = RuleRun.objects.create(
        tenant=invoice.tenant,
        branch=invoice.branch,
        reconciliation=reconciliation,
        run_number=next_run,
        status=status,
        rules_version=RULES_VERSION,
        totals={**{k: str(v) for k, v in tax_totals.items()}, 'po_totals': {k: str(v) for k, v in po_totals.items()}},
        comparison_rows=comparison_rows,
        summary={
            'rules_passed': sum(1 for r in rule_results if r['status'] == 'PASS'),
            'rules_failed': sum(1 for r in rule_results if r['status'] == 'FAIL'),
            'rules_warned': sum(1 for r in rule_results if r['status'] == 'WARN'),
            'exceptions': len(unique_exceptions),
            'partial': partial,
        },
        config_snapshot={k: str(v) for k, v in effective.items()},
        triggered_by=actor,
        completed_at=timezone.now(),
    )

    for result in rule_results:
        RuleResult.objects.create(tenant=invoice.tenant, run=run, **{
            key: value for key, value in result.items()
            if key in {'rule_code', 'status', 'severity', 'expected', 'actual', 'difference', 'tolerance', 'message', 'evidence'}
        })

    for inv_line in invoice.lines.all():
        line_info = line_evidence.get(str(inv_line.pk)) or {}
        grn_info = grn_evidence.get(str(inv_line.pk)) or {}
        merged = {**line_info, **grn_info}
        if line_info.get('po_line'):
            merged['po_line_id'] = str(line_info['po_line'].pk)
        line_status = grn_info.get('status') or line_info.get('status') or 'MISSING_EVIDENCE'
        LineComparison.objects.create(
            tenant=invoice.tenant,
            run=run,
            invoice_line=inv_line,
            purchase_order_line=line_info.get('po_line'),
            grn_line_ids=grn_info.get('grn_line_ids', []),
            status=line_status,
            values={k: str(v) for k, v in merged.items() if k != 'po_line' and v is not None},
            exceptions=sorted(set((line_info.get('exceptions') or []) + (grn_info.get('exceptions') or []))),
        )

    # Legacy compatibility row for the existing matching views.
    latest_legacy = MatchResult.objects.filter(tenant=invoice.tenant, invoice=invoice).order_by('-run_number').first()
    accepted = status in {RuleRun.Status.MATCHED, RuleRun.Status.PARTIALLY_MATCHED}
    legacy_lines = []
    for line in invoice.lines.all():
        info = line_evidence.get(str(line.pk), {})
        receipt = grn_evidence.get(str(line.pk), {})
        legacy_lines.append({
            'line_id': str(line.pk),
            'po_line_id': info.get('po_line_id'),
            'match_method': 'ITEM_CODE' if line.item_code else 'DESCRIPTION_EXACT',
            'received_quantity': receipt.get('received_quantity', '0'),
            'rate_variance': info.get('rate_difference', ''),
            'exceptions': sorted(set(info.get('exceptions', []) + receipt.get('exceptions', []))),
        })
    match_result = MatchResult.objects.create(
        tenant=invoice.tenant,
        branch=invoice.branch,
        invoice=invoice,
        run_number=(latest_legacy.run_number + 1) if latest_legacy else 1,
        outcome='MATCHED' if accepted else 'EXCEPTION',
        details={'rules_version': RULES_VERSION, 'rule_run_id': str(run.pk), 'rules': rule_results, 'lines': legacy_lines, 'summary': run.summary},
        rules_version=RULES_VERSION,
    )
    _sync_exceptions(invoice, run, unique_exceptions, match_result)

    reconciliation.status = (
        RuleReconciliation.Status.MATCHED if status == RuleRun.Status.MATCHED
        else RuleReconciliation.Status.DUPLICATE if status == RuleRun.Status.DUPLICATE
        else RuleReconciliation.Status.PARTIALLY_MATCHED if status == RuleRun.Status.PARTIALLY_MATCHED
        else RuleReconciliation.Status.MISMATCHED if status == RuleRun.Status.MISMATCHED
        else RuleReconciliation.Status.UNDER_REVIEW
    )
    reconciliation.run_number = next_run
    reconciliation.last_run = run
    reconciliation.approval_status = RuleReconciliation.ApprovalStatus.NOT_REQUESTED
    candidate_id = duplicate_exceptions[0].get('details', {}).get('candidate_invoice_id') if duplicate_exceptions else None
    reconciliation.duplicate_of = Invoice.objects.filter(pk=candidate_id).first() if candidate_id else None
    reconciliation.summary = run.summary
    reconciliation.save()

    invoice_status = Invoice.Status.MATCHED if accepted else Invoice.Status.EXCEPTION
    if invoice.status != invoice_status and not invoice.financial_locked_at:
        Invoice.objects.filter(pk=invoice.pk).update(status=invoice_status, updated_at=timezone.now())

    audit.log_reconciliation_run(invoice.tenant, actor, reconciliation, run)
    return reconciliation, run
