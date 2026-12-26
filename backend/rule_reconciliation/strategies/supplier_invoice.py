"""Supplier invoice reconciliation strategy.

Self-contained, deterministic 3-way reconciliation (Invoice / PO / GRN) using
only fields that exist on the existing Invoice, InvoiceLine, PurchaseOrder and
GRN models. No AI, LLM or machine learning. Does not delegate to the legacy
run_reconciliation (which references Invoice.Status.PAID that does not exist).

Implements the 8 classic rules:
  1. INVOICE_MATCH        - invoice number, date and processing state
  2. SUPPLIER_MATCH       - resolve and validate the supplier/vendor
  3. GSTIN_VALIDATION     - GSTIN format and supplier GSTIN match
  4. PO_MATCH             - PO number, supplier and line-item comparison
  5. GRN_THREE_WAY        - ordered vs received vs invoiced quantities
  6. TAX_VALIDATION       - CGST/SGST/IGST arithmetic and grand total
  7. AMOUNT_MATCH         - invoice total vs expected within tolerance
  8. DUPLICATE_MATCH      - duplicate supplier invoice detection
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Any, Dict, List

from django.db.models import Q

from invoices.models import Invoice, InvoiceLine
from matching.models import MatchingSetting
from procurement.models import GRN, PurchaseOrder, PurchaseOrderLine
from vendors.models import Vendor, VendorAlias

from rule_reconciliation.strategies.base import (
    ReconciliationStrategy,
    RuleCheck,
    StrategyContext,
    StrategyResult,
)
from rule_reconciliation.strategies.registry import register_strategy


PROCESSED_STATUSES = {
    Invoice.Status.APPROVAL_PENDING,
    Invoice.Status.APPROVED,
    Invoice.Status.PAYMENT_READY,
    Invoice.Status.EXPORTED,
}


def _money(value) -> Decimal:
    try:
        return Decimal(str(value or '0'))
    except Exception:
        return Decimal('0')


def _normalize_text(value: str) -> str:
    return ' '.join(str(value or '').strip().split()).casefold()


def _normalize_registration(value: str) -> str:
    return ''.join(ch for ch in str(value or '').upper() if ch.isalnum())


def _normalize_invoice_number(value: str) -> str:
    import re
    if value is None:
        return ''
    return re.sub(r'[\s\-_/]+', '', str(value).strip()).upper()


def _normalize_gstin(value: str) -> str:
    import re
    if value is None:
        return ''
    return re.sub(r'[^0-9A-Za-z]', '', str(value)).upper()


def _is_valid_gstin(value: str) -> bool:
    import re
    GSTIN_RE = re.compile(r'^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$')
    return bool(GSTIN_RE.match(_normalize_gstin(value)))


def _to_decimal(value, default=Decimal('0')):
    from decimal import InvalidOperation, ROUND_HALF_UP
    try:
        if value is None or value == '':
            return default
        if isinstance(value, Decimal):
            return value
        return Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError):
        return default


def _money_dec(value) -> Decimal:
    from decimal import ROUND_HALF_UP
    return _to_decimal(value).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)


def _decimal_str(value) -> str:
    return str(_money_dec(value))


def _within_tolerance(expected, actual, amount_tolerance=Decimal('0'), percent_tolerance=Decimal('0')):
    exp = _to_decimal(expected)
    act = _to_decimal(actual)
    diff = act - exp
    allowed = max(_to_decimal(amount_tolerance), abs(exp) * _to_decimal(percent_tolerance) / Decimal('100'))
    return abs(diff) <= allowed, diff, allowed


@register_strategy('SUPPLIER_INVOICE', source_model='invoices.Invoice')
class SupplierInvoiceStrategy(ReconciliationStrategy):
    """Deterministic supplier invoice (3-way) reconciliation."""

    def get_document_type(self) -> str:
        return 'SUPPLIER_INVOICE'

    def validate_document(self, context: StrategyContext) -> bool:
        return Invoice.objects.filter(
            tenant_id=context.tenant_id, pk=context.document_id
        ).exists()

    def get_matching_rules(self) -> List[str]:
        return [
            'INVOICE_MATCH', 'SUPPLIER_MATCH', 'GSTIN_VALIDATION',
            'PO_MATCH', 'GRN_THREE_WAY', 'TAX_VALIDATION',
            'AMOUNT_MATCH', 'DUPLICATE_MATCH',
        ]

    def prepare_context(self, context: StrategyContext) -> StrategyContext:
        invoice = Invoice.objects.select_related('vendor', 'document').get(
            pk=context.document_id
        )
        context.resolved_document = invoice
        context.reference_document_ids = [invoice.po_number] if invoice.po_number else []
        return context

    def _config(self, context: StrategyContext) -> Dict[str, Any]:
        config = context.config or {}
        if not config:
            setting = MatchingSetting.objects.filter(
                tenant_id=context.tenant_id
            ).first()
            if setting is not None:
                config = {
                    'amount_tolerance_amount': setting.amount_tolerance_amount,
                    'amount_tolerance_percent': setting.amount_tolerance_percent,
                    'rate_tolerance_amount': setting.rate_tolerance_amount,
                    'rate_tolerance_percent': setting.rate_tolerance_percent,
                    'quantity_tolerance_amount': setting.quantity_tolerance_amount,
                    'quantity_tolerance_percent': setting.quantity_tolerance_percent,
                    'tax_tolerance_amount': Decimal('0.02'),
                    'tax_tolerance_percent': setting.tax_tolerance_percent,
                    'allow_partial_delivery': setting.allow_partial_grn,
                    'allow_partial_invoicing': True,
                    'require_grn': True,
                    'require_approved_vendor': True,
                }
        return config

    # ------------------------------------------------------------------ rules
    def _rule_invoice_match(self, invoice, config):
        normalized = _normalize_invoice_number(invoice.invoice_number)
        evidence = {
            'invoice_number': invoice.invoice_number,
            'invoice_number_normalized': normalized,
            'invoice_date': invoice.invoice_date.isoformat() if invoice.invoice_date else '',
            'invoice_total': _decimal_str(invoice.invoice_total),
        }
        if not normalized:
            return RuleCheck(
                'INVOICE_MATCH', 'FAIL', expected='Unique, non-empty invoice number',
                actual='(missing)', message='Invoice number is missing.',
                exception_code='INVOICE_NUMBER_MISSING', evidence=evidence,
            ), None
        if not invoice.invoice_date:
            return RuleCheck(
                'INVOICE_MATCH', 'FAIL', expected='Invoice date', actual='(missing)',
                message='Invoice date is missing.',
                exception_code='INVOICE_DATE_MISSING', evidence=evidence,
            ), None
        if invoice.status in PROCESSED_STATUSES or invoice.payment_status == 'PAID':
            return RuleCheck(
                'INVOICE_MATCH', 'FAIL', expected='Unprocessed invoice',
                actual=f'{invoice.status} / {invoice.payment_status}',
                message='Invoice has already been processed for payment.',
                exception_code='ALREADY_PROCESSED', evidence=evidence,
            ), None
        return (
            RuleCheck(
                'INVOICE_MATCH', 'PASS', expected=normalized, actual=invoice.invoice_number,
                message='Invoice identity normalized and verified.', evidence=evidence,
            ),
            normalized,
        )

    def _rule_supplier_match(self, invoice, config):
        gstin = _normalize_gstin(invoice.supplier_gstin)
        vendor = invoice.vendor
        evidence = {
            'supplier_id': str(vendor.pk) if vendor else '',
            'gstin': gstin,
        }
        require_approved = bool(config.get('require_approved_vendor', True))

        if gstin and not _is_valid_gstin(gstin):
            return (
                RuleCheck(
                    'SUPPLIER_MATCH', 'FAIL', expected='Valid 15-character GSTIN',
                    actual=invoice.supplier_gstin, message='Supplier GSTIN format is invalid.',
                    exception_code='GSTIN_MISMATCH', evidence=evidence,
                ),
                None,
            )
        if vendor is None and gstin:
            vendor = Vendor.objects.filter(
                tenant_id=invoice.tenant_id, gstin__iexact=gstin
            ).first()
            if vendor:
                evidence['matched_by'] = 'GSTIN'
        if vendor is None and invoice.supplier_name:
            alias = VendorAlias.objects.filter(
                tenant_id=invoice.tenant_id,
                normalized_alias=_normalize_text(invoice.supplier_name),
                kind=VendorAlias.Kind.NAME,
            ).select_related('vendor').first()
            if alias:
                vendor = alias.vendor
                evidence['matched_by'] = 'ALIAS'
            else:
                vendor = Vendor.objects.filter(
                    tenant_id=invoice.tenant_id, name__iexact=invoice.supplier_name.strip()
                ).first()
                if vendor:
                    evidence['matched_by'] = 'NAME'
        if vendor is None:
            return (
                RuleCheck(
                    'SUPPLIER_MATCH', 'FAIL', expected='Approved supplier in this workspace',
                    actual=invoice.supplier_name or '(missing)',
                    message='Supplier could not be identified in this workspace.',
                    exception_code='SUPPLIER_MISMATCH', evidence=evidence,
                ),
                None,
            )
        evidence['supplier_id'] = str(vendor.pk)
        evidence['vendor_gstin'] = _normalize_gstin(vendor.gstin)
        evidence['matched_by'] = evidence.get('matched_by', 'SUPPLIER_ID')
        if vendor.tenant_id != invoice.tenant_id:
            return (
                RuleCheck(
                    'SUPPLIER_MATCH', 'FAIL', expected='Supplier in current workspace',
                    actual=str(vendor.tenant_id),
                    message='Linked supplier belongs to another workspace.',
                    exception_code='SUPPLIER_MISMATCH', evidence=evidence,
                ),
                None,
            )
        if gstin and _normalize_gstin(vendor.gstin) and gstin != _normalize_gstin(vendor.gstin):
            return (
                RuleCheck(
                    'GSTIN_VALIDATION', 'FAIL', expected=vendor.gstin,
                    actual=invoice.supplier_gstin,
                    message='Invoice GSTIN does not match the registered supplier GSTIN.',
                    exception_code='GSTIN_MISMATCH', evidence=evidence,
                ),
                vendor,
            )
        if require_approved and not vendor.approved:
            return (
                RuleCheck(
                    'SUPPLIER_MATCH', 'FAIL', expected='Approved supplier',
                    actual=f'{vendor.name} (unapproved)',
                    message='Supplier is not approved for reconciliation.',
                    exception_code='VENDOR_NOT_APPROVED', evidence=evidence,
                ),
                vendor,
            )
        if invoice.supplier_name and _normalize_text(invoice.supplier_name) != _normalize_text(vendor.name):
            return (
                RuleCheck(
                    'SUPPLIER_MATCH', 'WARN', expected=vendor.name,
                    actual=invoice.supplier_name,
                    message='Invoice supplier name differs from registered supplier; GSTIN/ID matched.',
                    severity='MEDIUM', exception_code='SUPPLIER_NAME_MISMATCH', evidence=evidence,
                ),
                vendor,
            )
        return (
            RuleCheck(
                'SUPPLIER_MATCH', 'PASS', expected=vendor.name,
                actual=invoice.supplier_name or vendor.name,
                message=f'Supplier matched by {evidence["matched_by"]}.', evidence=evidence,
            ),
            vendor,
        )

    def _rule_po_match(self, invoice, vendor, config, branch_id=None):
        po_number = ''.join(ch for ch in str(invoice.po_number or '').upper() if ch.isalnum())
        line_evidence: Dict[str, Any] = {}
        exceptions: List[Dict[str, Any]] = []

        if not po_number:
            return (
                RuleCheck(
                    'PO_MATCH', 'FAIL', expected='Registered purchase order number',
                    actual='(missing)', message='Invoice has no purchase order number.',
                    exception_code='PO_NOT_FOUND',
                ),
                None, line_evidence, {}, exceptions,
            )

        orders = PurchaseOrder.objects.filter(tenant=invoice.tenant)
        if branch_id:
            orders = orders.filter(branch_id=branch_id)
        candidates = [
            po for po in orders.prefetch_related('lines')
            if ''.join(ch for ch in str(po.number).upper() if ch.isalnum()) == po_number
        ]
        po = candidates[0] if candidates else None
        if po is None:
            return (
                RuleCheck(
                    'PO_MATCH', 'FAIL', expected=po_number, actual='(not found)',
                    message=f'Purchase order {invoice.po_number} was not found in this workspace.',
                    exception_code='PO_NOT_FOUND',
                ),
                None, line_evidence, {}, exceptions,
            )

        if vendor is None or po.vendor_id != vendor.pk:
            expected = vendor.name if vendor else '(no resolved supplier)'
            actual = po.vendor.name if po.vendor_id else '(none)'
            exceptions.append({
                'code': 'SUPPLIER_MISMATCH',
                'description': 'Purchase order supplier does not match the invoice supplier.',
                'expected': expected, 'actual': actual, 'severity': 'HIGH',
            })
            return (
                RuleCheck(
                    'PO_MATCH', 'FAIL', expected=expected, actual=actual,
                    message='Purchase order belongs to a different supplier.',
                    exception_code='SUPPLIER_MISMATCH',
                ),
                po, line_evidence, self._po_totals(po), exceptions,
            )

        if po.status == PurchaseOrder.Status.CANCELLED:
            exceptions.append({
                'code': 'PO_MISMATCH', 'description': 'Purchase order is cancelled.',
                'expected': 'APPROVED/PENDING_APPROVAL', 'actual': po.status, 'severity': 'HIGH',
            })
            return (
                RuleCheck('PO_MATCH', 'FAIL', 'Active PO', po.status,
                          message='Purchase order is cancelled.', exception_code='PO_MISMATCH'),
                po, line_evidence, self._po_totals(po), exceptions,
            )

        po_lines = list(po.lines.all())
        for invoice_line in invoice.lines.all():
            code = _normalize_text(invoice_line.item_code)
            matches = [pl for pl in po_lines if code and _normalize_text(pl.item_code) == code]
            if not matches:
                description = _normalize_text(invoice_line.description)
                exact = [pl for pl in po_lines if description and _normalize_text(pl.description) == description]
                matches = exact
            if len(matches) != 1:
                exceptions.append({
                    'code': 'PO_MISMATCH',
                    'description': f'Invoice line {invoice_line.line_no} has no unique PO line match.',
                    'expected': '1 PO line', 'actual': f'{len(matches)} candidates', 'severity': 'HIGH',
                })
                line_evidence[str(invoice_line.pk)] = {
                    'status': 'MISMATCHED', 'po_line': None, 'exceptions': ['PO_MISMATCH'],
                }
                continue

            po_line = matches[0]
            qty_ok, qty_diff, qty_tol = _within_tolerance(
                po_line.quantity, invoice_line.quantity, Decimal('0'), Decimal('0'),
            )
            allowed_qty_excess = (
                Decimal(str(config.get('quantity_tolerance_amount', Decimal('0'))))
                + abs(po_line.quantity) * Decimal(str(config.get('quantity_tolerance_percent', Decimal('0')))) / Decimal(100)
            )
            qty_config_tol = invoice_line.quantity <= po_line.quantity + allowed_qty_excess
            if invoice_line.quantity > po_line.quantity + allowed_qty_excess:
                exceptions.append({
                    'code': 'QTY_OVER_INVOICE',
                    'description': f'Invoiced quantity exceeds PO ordered quantity on line {invoice_line.line_no}.',
                    'expected': str(po_line.quantity), 'actual': str(invoice_line.quantity), 'severity': 'HIGH',
                })
            rate_ok, rate_diff, rate_tol = _within_tolerance(
                po_line.rate, invoice_line.rate,
                config.get('rate_tolerance_amount', Decimal('0')),
                config.get('rate_tolerance_percent', Decimal('0')),
            )
            if not rate_ok:
                exceptions.append({
                    'code': 'RATE_VARIANCE',
                    'description': f'Unit price differs from PO on line {invoice_line.line_no}.',
                    'expected': str(po_line.rate), 'actual': str(invoice_line.rate), 'severity': 'HIGH',
                })
            expected_taxable = _money_dec(invoice_line.quantity * po_line.rate)
            taxable_ok, taxable_diff, taxable_tol = _within_tolerance(
                expected_taxable, invoice_line.taxable_value,
                config.get('amount_tolerance_amount', Decimal('0')),
                config.get('amount_tolerance_percent', Decimal('0')),
            )
            line_ok = qty_config_tol or invoice_line.quantity <= po_line.quantity
            if not line_ok or not rate_ok or not taxable_ok:
                exceptions.append({
                    'code': 'AMOUNT_MISMATCH',
                    'description': f'Line {invoice_line.line_no} taxable amount differs from expected PO value.',
                    'expected': _decimal_str(expected_taxable),
                    'actual': _decimal_str(invoice_line.taxable_value),
                    'severity': 'HIGH',
                })
            line_evidence[str(invoice_line.pk)] = {
                'status': 'MATCHED' if line_ok and rate_ok and taxable_ok else 'MISMATCHED',
                'po_line': po_line, 'po_line_id': str(po_line.pk),
                'ordered_quantity': str(po_line.quantity),
                'invoiced_quantity': str(invoice_line.quantity),
                'po_rate': str(po_line.rate), 'invoice_rate': str(invoice_line.rate),
                'expected_taxable': _decimal_str(expected_taxable),
                'invoice_taxable': _decimal_str(invoice_line.taxable_value),
                'qty_difference': _decimal_str(qty_diff), 'rate_difference': _decimal_str(rate_diff),
                'taxable_difference': _decimal_str(taxable_diff), 'tolerance': taxable_tol,
                'exceptions': [
                    c for c, ok in (
                        ('QTY_OVER_INVOICE', line_ok),
                        ('RATE_VARIANCE', rate_ok),
                        ('AMOUNT_MISMATCH', taxable_ok),
                    ) if not ok
                ],
            }

        failed = bool(exceptions)
        return (
            RuleCheck(
                'PO_MATCH', 'FAIL' if failed else 'PASS',
                expected=po.number, actual=invoice.po_number,
                message=(
                    f'PO matched with {len(exceptions)} line-level discrepancy(ies).' if failed
                    else f'PO {po.number} matched with supplier {vendor.name}.'
                ),
                exception_code='PO_MISMATCH' if failed else None,
                evidence={
                    'po_id': str(po.pk), 'po_number': po.number,
                    'line_count': len(po_lines),
                    'exceptions': [e['code'] for e in exceptions],
                },
            ),
            po, line_evidence, self._po_totals(po), exceptions,
        )

    @staticmethod
    def _po_totals(po):
        taxable = sum(
            (_money_dec(line.taxable_value or _money_dec(line.quantity * line.rate)) for line in po.lines.all()),
            Decimal('0'),
        )
        gst = sum(
            (_money_dec((line.taxable_value or _money_dec(line.quantity * line.rate)) * (line.gst_rate or Decimal('0')) / Decimal(100))
             for line in po.lines.all()),
            Decimal('0'),
        )
        return {'taxable_total': _money_dec(taxable), 'gst_total': _money_dec(gst),
                'invoice_total': _money_dec(taxable + gst)}

    def _rule_grn_three_way(self, invoice, po, line_evidence, config, branch_id=None):
        if po is None:
            if config.get('require_grn', True):
                return (
                    RuleCheck(
                        'GRN_THREE_WAY', 'FAIL', expected='PO-linked GRN', actual='(no PO)',
                        message='Cannot match GRN without a purchase order.',
                        exception_code='MISSING_GRN',
                    ),
                    {}, {}, [{'code': 'MISSING_GRN', 'description': 'No PO is available to locate a goods receipt.',
                              'expected': 'PO with GRN', 'actual': '(none)', 'severity': 'HIGH'}], False,
                )
            return (
                RuleCheck('GRN_THREE_WAY', 'SKIP', expected='Optional GRN', actual='(no PO)',
                          message='GRN check skipped by policy.'),
                {}, {}, [], False,
            )

        receipts = GRN.objects.filter(tenant=invoice.tenant, purchase_order=po)
        if branch_id:
            receipts = receipts.filter(branch_id=branch_id)
        grns = list(receipts.exclude(quality_status=GRN.QualityStatus.REJECTED).prefetch_related('lines'))
        received_by_po_line = {}
        grn_ids_by_po_line = {}
        for grn in grns:
            for gl in grn.lines.all():
                key = str(gl.purchase_order_line_id) if gl.purchase_order_line_id else None
                if key is None:
                    continue
                received_by_po_line[key] = received_by_po_line.get(key, Decimal('0')) + gl.quantity_received
                grn_ids_by_po_line.setdefault(key, []).append(str(gl.pk))

        exceptions = []
        evidence = {}
        partial = False
        for invoice_line in invoice.lines.all():
            line_info = line_evidence.get(str(invoice_line.pk)) or {}
            po_line = line_info.get('po_line')
            if po_line is None:
                evidence[str(invoice_line.pk)] = {
                    'status': 'MISSING_EVIDENCE', 'received_quantity': '0', 'grn_line_ids': [],
                }
                continue
            key = str(po_line.pk)
            received = received_by_po_line.get(key, Decimal('0'))
            ordered = po_line.quantity
            invoiced = invoice_line.quantity
            qty_tolerance = (
                Decimal(str(config.get('quantity_tolerance_amount', Decimal('0'))))
                + abs(ordered) * Decimal(str(config.get('quantity_tolerance_percent', Decimal('0')))) / Decimal(100)
            )
            line_exceptions = []
            if received <= 0:
                if config.get('require_grn', True):
                    line_exceptions.append('MISSING_GRN')
                    exceptions.append({
                        'code': 'MISSING_GRN',
                        'description': f'No goods receipt found for line {invoice_line.line_no}.',
                        'expected': str(ordered), 'actual': '0', 'severity': 'HIGH',
                    })
            elif invoiced > received + qty_tolerance:
                line_exceptions.append('QTY_OVER_INVOICE')
                exceptions.append({
                    'code': 'QTY_OVER_INVOICE',
                    'description': f'Invoiced quantity exceeds received quantity on line {invoice_line.line_no}.',
                    'expected': str(received), 'actual': str(invoiced), 'severity': 'HIGH',
                })
            if received < ordered and config.get('require_grn', True):
                partial = True
                if not config.get('allow_partial_delivery', True):
                    line_exceptions.append('PARTIAL_DELIVERY')
                    exceptions.append({
                        'code': 'PARTIAL_DELIVERY',
                        'description': f'PO line {po_line.line_no} is only partially received.',
                        'expected': str(ordered), 'actual': str(received), 'severity': 'MEDIUM',
                    })
            if invoiced < ordered and config.get('allow_partial_invoicing', True):
                partial = True

            grn_lines = [
                gl for grn in grns
                for gl in grn.lines.all()
                if str(gl.purchase_order_line_id) == key
            ]
            if invoice_line.item_code and grn_lines:
                expected_codes = {_normalize_text(gl.item_code) for gl in grn_lines if gl.item_code}
                if expected_codes and _normalize_text(invoice_line.item_code) not in expected_codes:
                    line_exceptions.append('GRN_SKU_MISMATCH')
                    exceptions.append({
                        'code': 'GRN_SKU_MISMATCH',
                        'description': f'GRN SKU does not match invoice line {invoice_line.line_no}.',
                        'expected': ', '.join(sorted(expected_codes)), 'actual': invoice_line.item_code,
                        'severity': 'HIGH',
                    })

            evidence[str(invoice_line.pk)] = {
                'status': 'MISMATCHED' if any(
                    c in {'MISSING_GRN', 'QTY_OVER_INVOICE', 'GRN_SKU_MISMATCH'} for c in line_exceptions
                ) else 'PARTIAL' if partial else 'MATCHED',
                'ordered_quantity': str(ordered), 'received_quantity': str(received),
                'invoiced_quantity': str(invoiced),
                'grn_line_ids': grn_ids_by_po_line.get(key, []),
                'grn_numbers': [grn.number for grn in grns],
                'exceptions': line_exceptions,
            }

        failed = any(e['severity'] == 'HIGH' for e in exceptions) or any(
            e['code'] == 'PARTIAL_DELIVERY' for e in exceptions
        )
        status = 'FAIL' if failed else 'WARN' if exceptions else 'PASS'
        return (
            RuleCheck(
                'GRN_THREE_WAY', status,
                expected='Ordered = Received >= Invoiced', actual=f'{len(grns)} GRN(s)',
                message=(
                    '3-way match discrepancies found.' if failed
                    else 'Partial delivery/invoicing noted.' if exceptions
                    else 'Invoice, PO and GRN quantities agree.'
                ),
                severity='HIGH' if failed else 'MEDIUM' if exceptions else 'HIGH',
                exception_code=exceptions[0]['code'] if exceptions else None,
                evidence={'grn_count': len(grns), 'exceptions': sorted({e['code'] for e in exceptions})},
            ),
            evidence, received_by_po_line, exceptions, partial,
        )

    def _rule_tax_validation(self, invoice, config):
        amount_tol = Decimal(str(config.get('amount_tolerance_amount', Decimal('0'))))
        amount_pct = Decimal(str(config.get('amount_tolerance_percent', Decimal('0'))))
        tax_tol = Decimal(str(config.get('tax_tolerance_amount', Decimal('0.02'))))
        tax_pct = Decimal(str(config.get('tax_tolerance_percent', Decimal('0'))))

        exceptions = []
        computed_lines = []
        totals = {
            'taxable_total': Decimal('0'), 'cgst_total': Decimal('0'), 'sgst_total': Decimal('0'),
            'igst_total': Decimal('0'), 'gst_total': Decimal('0'), 'tds_total': Decimal('0'),
            'grand_total': Decimal('0'),
        }

        for line in invoice.lines.all():
            expected_taxable = _money_dec(line.quantity * line.rate)
            taxable_ok, taxable_diff, _ = _within_tolerance(
                expected_taxable, line.taxable_value, amount_tol, amount_pct,
            )
            if not taxable_ok:
                exceptions.append({
                    'code': 'INCORRECT_GST_CALCULATION',
                    'description': f'Line {line.line_no} taxable value does not equal quantity x rate.',
                    'expected': _decimal_str(expected_taxable), 'actual': _decimal_str(line.taxable_value),
                    'severity': 'HIGH',
                })

            cgst_rate = Decimal(str(line.cgst_rate or Decimal('0')))
            sgst_rate = Decimal(str(line.sgst_rate or Decimal('0')))
            igst_rate = Decimal(str(line.igst_rate or Decimal('0')))
            gst_rate = Decimal(str(line.gst_rate or Decimal('0')))
            cgst_amount = _money_dec(line.cgst_amount or Decimal('0'))
            sgst_amount = _money_dec(line.sgst_amount or Decimal('0'))
            igst_amount = _money_dec(line.igst_amount or Decimal('0'))
            gst_amount = _money_dec(line.gst_amount or Decimal('0'))

            expected_cgst = _money_dec(line.taxable_value * cgst_rate / Decimal(100))
            expected_sgst = _money_dec(line.taxable_value * sgst_rate / Decimal(100))
            expected_igst = _money_dec(line.taxable_value * igst_rate / Decimal(100))
            expected_gst = _money_dec(expected_cgst + expected_sgst + expected_igst)

            if (cgst_rate > 0 or sgst_rate > 0 or cgst_amount > 0 or sgst_amount > 0) and (
                igst_rate > 0 or igst_amount > 0
            ):
                exceptions.append({
                    'code': 'INVALID_GST_COMBINATION',
                    'description': f'Line {line.line_no} applies CGST/SGST and IGST together.',
                    'expected': 'Either CGST+SGST (intra-state) OR IGST (inter-state)',
                    'actual': f'CGST={cgst_rate}, SGST={sgst_rate}, IGST={igst_rate}',
                    'severity': 'HIGH',
                })

            for label, declared, expected in (
                ('CGST', cgst_amount, expected_cgst),
                ('SGST', sgst_amount, expected_sgst),
                ('IGST', igst_amount, expected_igst),
            ):
                if declared:
                    ok, _, _ = _within_tolerance(expected, declared, tax_tol, tax_pct)
                    if not ok:
                        exceptions.append({
                            'code': 'INCORRECT_GST_CALCULATION',
                            'description': f'Line {line.line_no} {label} amount differs from calculated.',
                            'expected': _decimal_str(expected), 'actual': _decimal_str(declared),
                            'severity': 'HIGH',
                        })

            reported_gst = gst_amount or _money_dec(cgst_amount + sgst_amount + igst_amount)
            gst_ok, gst_diff, _ = _within_tolerance(
                expected_gst, reported_gst, max(tax_tol, amount_tol), max(tax_pct, amount_pct),
            )
            if not gst_ok:
                exceptions.append({
                    'code': 'INCORRECT_GST_CALCULATION',
                    'description': f'Line {line.line_no} GST amount differs from taxable value x GST rate.',
                    'expected': _decimal_str(expected_gst), 'actual': _decimal_str(reported_gst),
                    'severity': 'HIGH',
                })

            computed_lines.append({
                'line_id': str(line.pk), 'line_no': line.line_no,
                'expected_taxable': _decimal_str(expected_taxable),
                'taxable_value': _decimal_str(line.taxable_value),
                'expected_cgst': _decimal_str(expected_cgst),
                'expected_sgst': _decimal_str(expected_sgst),
                'expected_igst': _decimal_str(expected_igst),
                'expected_gst': _decimal_str(expected_gst),
                'reported_gst': _decimal_str(reported_gst),
                'gst_difference': _decimal_str(gst_diff),
            })
            totals['taxable_total'] += line.taxable_value
            totals['cgst_total'] += expected_cgst
            totals['sgst_total'] += expected_sgst
            totals['igst_total'] += expected_igst
            totals['gst_total'] += expected_gst
            totals['tds_total'] += line.tds_amount

        totals = {key: _money_dec(value) for key, value in totals.items()}
        totals['grand_total'] = _money_dec(
            totals['taxable_total'] + totals['gst_total'] - totals['tds_total']
        )

        declared_taxable = _money_dec(invoice.taxable_total) if invoice.taxable_total else totals['taxable_total']
        declared_gst = _money_dec(invoice.gst_total) if invoice.gst_total else _money_dec(
            totals['cgst_total'] + totals['sgst_total'] + totals['igst_total']
        )
        declared_tds = _money_dec(invoice.tds_total)
        declared_total = _money_dec(invoice.invoice_total)

        for label, expected, declared in (
            ('Taxable total', totals['taxable_total'], declared_taxable),
            ('GST total', totals['gst_total'], declared_gst),
        ):
            ok, _, _ = _within_tolerance(expected, declared, max(tax_tol, amount_tol), max(tax_pct, amount_pct))
            if not ok:
                exceptions.append({
                    'code': 'INCORRECT_GST_CALCULATION',
                    'description': f'{label} differs from the line-level calculation.',
                    'expected': _decimal_str(expected), 'actual': _decimal_str(declared),
                    'severity': 'HIGH',
                })

        calculated_grand = _money_dec(declared_taxable + declared_gst - declared_tds)
        grand_ok, grand_diff, grand_allowed = _within_tolerance(
            calculated_grand, declared_total, max(tax_tol, amount_tol), max(tax_pct, amount_pct),
        )
        if not grand_ok:
            exceptions.append({
                'code': 'INVOICE_TOTAL_MISMATCH',
                'description': 'Invoice grand total does not equal taxable + GST - TDS.',
                'expected': _decimal_str(calculated_grand), 'actual': _decimal_str(declared_total),
                'severity': 'HIGH',
            })

        totals.update({
            'declared_taxable_total': _decimal_str(declared_taxable),
            'declared_gst_total': _decimal_str(declared_gst),
            'declared_tds_total': _decimal_str(declared_tds),
            'declared_invoice_total': _decimal_str(declared_total),
            'calculated_grand_total': _decimal_str(calculated_grand),
            'grand_total_difference': _decimal_str(grand_diff),
            'grand_total_tolerance': _decimal_str(grand_allowed),
        })
        status = 'FAIL' if exceptions else 'PASS'
        return (
            RuleCheck(
                'TAX_VALIDATION', status,
                expected='CGST/SGST or IGST; taxable + tax - TDS = total',
                actual=f'GST {_decimal_str(declared_gst)}, Total {_decimal_str(declared_total)}',
                difference=_decimal_str(grand_diff), tolerance=_decimal_str(grand_allowed),
                message=(
                    f'{len(exceptions)} tax calculation discrepancy(ies) found.' if exceptions
                    else 'GST and grand-total arithmetic validated.'
                ),
                exception_code=exceptions[0]['code'] if exceptions else None,
                evidence={'lines': computed_lines, 'exceptions': sorted({e['code'] for e in exceptions})},
            ),
            totals, exceptions,
        )

    def _rule_amount_match(self, invoice, po, po_totals, tax_totals, grn_received, config):
        amount_tol = Decimal(str(config.get('amount_tolerance_amount', Decimal('0'))))
        amount_pct = Decimal(str(config.get('amount_tolerance_percent', Decimal('0'))))
        exceptions = []

        expected_taxable = po_totals.get('taxable_total') if po_totals else tax_totals.get('taxable_total')
        invoice_taxable = _money_dec(invoice.taxable_total)
        taxable_ok, taxable_diff, allowed = _within_tolerance(
            expected_taxable or Decimal('0'), invoice_taxable, amount_tol, amount_pct,
        )
        if not taxable_ok:
            exceptions.append({
                'code': 'AMOUNT_MISMATCH',
                'description': 'Invoice taxable total differs from the purchase order/line evidence.',
                'expected': _decimal_str(expected_taxable), 'actual': _decimal_str(invoice_taxable),
                'severity': 'HIGH',
            })

        declared_grand = _money_dec(invoice.invoice_total)
        calculated_grand = _money_dec(
            _to_decimal(tax_totals['declared_taxable_total'])
            + _to_decimal(tax_totals['declared_gst_total'])
            - _to_decimal(tax_totals['declared_tds_total'])
        )
        grand_ok, grand_diff, grand_allowed = _within_tolerance(
            calculated_grand, declared_grand, amount_tol, amount_pct,
        )
        if not grand_ok:
            exceptions.append({
                'code': 'INVOICE_TOTAL_MISMATCH',
                'description': 'Invoice grand total does not equal taxable + GST - TDS.',
                'expected': _decimal_str(calculated_grand), 'actual': _decimal_str(declared_grand),
                'severity': 'HIGH',
            })

        po_grand = po_totals.get('invoice_total') if po_totals else calculated_grand
        po_ok, po_diff, po_allowed = _within_tolerance(po_grand, declared_grand, amount_tol, amount_pct)
        if not po_ok:
            exceptions.append({
                'code': 'AMOUNT_MISMATCH',
                'description': 'Invoice grand total differs from the purchase order total.',
                'expected': _decimal_str(po_grand), 'actual': _decimal_str(declared_grand),
                'severity': 'HIGH',
            })

        received_total = sum((Decimal(str(v)) for v in grn_received.values()), Decimal('0'))
        if grn_received and not config.get('allow_partial_delivery', True) and declared_grand > received_total + amount_tol:
            exceptions.append({
                'code': 'QTY_OVER_INVOICE',
                'description': 'Invoiced value exceeds the value of goods received.',
                'expected': _decimal_str(received_total), 'actual': _decimal_str(declared_grand),
                'severity': 'HIGH',
            })

        status = 'FAIL' if exceptions else 'PASS'
        return (
            RuleCheck(
                'AMOUNT_MATCH', status,
                expected=f'PO total {_decimal_str(po_grand)} / Calculated {_decimal_str(calculated_grand)}',
                actual=_decimal_str(declared_grand), difference=_decimal_str(po_diff),
                tolerance=_decimal_str(po_allowed),
                message=(
                    f'{len(exceptions)} amount discrepancy(ies); variance requires review.' if exceptions
                    else 'Amounts agree within configured tolerance.'
                ),
                severity='HIGH',
                exception_code=exceptions[0]['code'] if exceptions else None,
                evidence={
                    'po_taxable_total': _decimal_str(expected_taxable),
                    'invoice_taxable_total': _decimal_str(invoice_taxable),
                    'taxable_difference': _decimal_str(taxable_diff),
                    'po_grand_total': _decimal_str(po_grand),
                    'calculated_grand_total': _decimal_str(calculated_grand),
                    'declared_grand_total': _decimal_str(declared_grand),
                    'grand_total_difference': _decimal_str(grand_diff),
                    'tolerance_amount': _decimal_str(amount_tol),
                    'tolerance_percent': str(amount_pct),
                    'exceptions': sorted({e['code'] for e in exceptions}),
                },
            ),
            exceptions,
        )

    def _rule_duplicate_match(self, invoice, normalized_number, config):
        tenant = invoice.tenant
        gstin = _normalize_gstin(invoice.supplier_gstin)
        normalized_number = normalized_number or _normalize_invoice_number(invoice.invoice_number)
        total = Decimal(str(invoice.invoice_total or Decimal('0')))
        amount_tol = Decimal(str((config or {}).get('amount_tolerance_amount', Decimal('0.02'))))

        candidates = Invoice.objects.filter(tenant=tenant).exclude(pk=invoice.pk).select_related('document', 'vendor')
        matches = []
        for other in candidates:
            reasons = []
            other_gstin = _normalize_gstin(other.supplier_gstin) or _normalize_gstin(other.vendor.gstin if other.vendor_id else '')
            same_supplier = bool(gstin and other_gstin and gstin == other_gstin)
            if not same_supplier and invoice.vendor_id and other.vendor_id == invoice.vendor_id:
                same_supplier = True
            same_number = bool(normalized_number and _normalize_invoice_number(other.invoice_number) == normalized_number)
            same_date = bool(invoice.invoice_date and other.invoice_date == invoice.invoice_date)
            same_amount, diff, _ = _within_tolerance(total, other.invoice_total, amount_tol, Decimal('0'))
            same_file = bool(
                invoice.document_id and other.document_id
                and invoice.document.checksum_sha256 == other.document.checksum_sha256
            )
            if same_file:
                reasons.append('identical document checksum')
            if same_supplier and same_number:
                reasons.append('supplier GSTIN + invoice number')
            if same_supplier and same_number and same_date:
                reasons.append('invoice date')
            if same_supplier and same_number and same_amount:
                reasons.append('invoice amount')
            exact = same_file or (same_supplier and same_number and same_date and same_amount)
            near = (same_supplier and same_number) or (same_supplier and same_date and same_amount and not same_number)
            if not (exact or near):
                continue
            matches.append({
                'invoice': other, 'reasons': reasons, 'amount_difference': _decimal_str(diff),
            })

        exceptions = []
        for match in matches[:10]:
            other = match['invoice']
            exceptions.append({
                'code': 'DUPLICATE_INVOICE',
                'description': f'Duplicate invoice detected: {", ".join(match["reasons"])}.',
                'expected': f'Unique invoice per supplier/number/date/amount, candidate {other.invoice_number}',
                'actual': f'{invoice.invoice_number} / {_decimal_str(invoice.invoice_total)}',
                'severity': 'HIGH',
                'details': {'candidate_invoice_id': str(other.pk), 'candidate_status': other.status,
                            'reasons': match['reasons']},
            })

        status = 'FAIL' if exceptions else 'PASS'
        result = RuleCheck(
            'DUPLICATE_MATCH', status,
            expected='No duplicate supplier + invoice number + date + amount',
            actual=f'{len(exceptions)} candidate(s)',
            message=(
                f'{len(exceptions)} duplicate candidate(s) require review; never auto-approved.'
                if exceptions else 'No duplicate invoice detected.'
            ),
            exception_code='DUPLICATE_INVOICE' if exceptions else None,
            evidence={'candidates': [
                {'invoice_id': str(e['details']['candidate_invoice_id']), 'status': e['details']['candidate_status'],
                 'reasons': e['details']['reasons']} for e in exceptions
            ]},
        )
        return result, exceptions

    # ------------------------------------------------------------------ execution
    def execute_reconciliation(self, context: StrategyContext) -> StrategyResult:
        invoice: Invoice = context.resolved_document
        config = self._config(context)
        rule_checks = []
        all_exceptions = []
        po = None
        line_evidence = {}
        po_totals = {}
        grn_evidence = {}
        grn_received = {}
        partial = False

        identity_result, normalized_number = self._rule_invoice_match(invoice, config)
        rule_checks.append(identity_result)
        if identity_result.status == 'FAIL':
            all_exceptions.append({
                'code': identity_result.exception_code or 'INVOICE_MATCH',
                'description': identity_result.message,
                'expected': identity_result.expected, 'actual': identity_result.actual,
                'severity': identity_result.severity,
            })

        supplier_result, vendor = self._rule_supplier_match(invoice, config)
        rule_checks.append(supplier_result)
        if supplier_result.status == 'FAIL':
            all_exceptions.append({
                'code': supplier_result.exception_code or 'SUPPLIER_MATCH',
                'description': supplier_result.message,
                'expected': supplier_result.expected, 'actual': supplier_result.actual,
                'severity': supplier_result.severity,
            })
        elif supplier_result.status == 'WARN':
            all_exceptions.append({
                'code': supplier_result.exception_code or 'SUPPLIER_NAME_MISMATCH',
                'description': supplier_result.message,
                'expected': supplier_result.expected, 'actual': supplier_result.actual,
                'severity': supplier_result.severity,
            })

        po_result, po, line_evidence, po_totals, po_exceptions = self._rule_po_match(
            invoice, vendor, config, context.branch_id,
        )
        rule_checks.append(po_result)
        all_exceptions.extend(po_exceptions)

        grn_result, grn_evidence, grn_received, grn_exceptions, partial = self._rule_grn_three_way(
            invoice, po, line_evidence, config, context.branch_id,
        )
        rule_checks.append(grn_result)
        all_exceptions.extend(grn_exceptions)

        tax_result, tax_totals, tax_exceptions = self._rule_tax_validation(invoice, config)
        rule_checks.append(tax_result)
        all_exceptions.extend(tax_exceptions)

        amount_result, amount_exceptions = self._rule_amount_match(
            invoice, po, po_totals, tax_totals, grn_received, config,
        )
        rule_checks.append(amount_result)
        all_exceptions.extend(amount_exceptions)

        duplicate_result, duplicate_exceptions = self._rule_duplicate_match(invoice, normalized_number, config)
        rule_checks.append(duplicate_result)
        all_exceptions.extend(duplicate_exceptions)

        unique_exceptions = []
        seen = set()
        for exc in all_exceptions:
            key = (exc['code'], exc.get('description', ''))
            if key not in seen:
                seen.add(key)
                unique_exceptions.append(exc)

        status = self.calculate_result(rule_checks, unique_exceptions)

        totals = {key: str(value) for key, value in tax_totals.items()}
        totals['po_totals'] = {key: str(value) for key, value in po_totals.items()}
        declared_grand = _money_dec(invoice.invoice_total)
        expected_amount = _money_dec(
            po_totals.get('invoice_total') or tax_totals.get('calculated_grand_total') or invoice.invoice_total
        )
        difference = declared_grand - expected_amount

        comparison_rows = [
            {
                'field': 'Invoice Number', 'invoice': invoice.invoice_number or '—',
                'purchase_order': po.number if po else '—', 'grn': '—',
                'result': self._row_result(rule_checks, 'INVOICE_MATCH', 'DUPLICATE_MATCH'),
                'rule': 'INVOICE_MATCH / DUPLICATE_MATCH',
            },
            {
                'field': 'Supplier / GSTIN',
                'invoice': f'{invoice.supplier_name or "—"} / {invoice.supplier_gstin or "—"}',
                'purchase_order': po.vendor.name if po and po.vendor_id else '—',
                'grn': '—',
                'result': self._row_result(rule_checks, 'SUPPLIER_MATCH', 'GSTIN_VALIDATION'),
                'rule': 'SUPPLIER_MATCH / GSTIN_VALIDATION',
            },
            {
                'field': 'PO Number', 'invoice': invoice.po_number or '—',
                'purchase_order': po.number if po else '—', 'grn': '—',
                'result': self._row_result(rule_checks, 'PO_MATCH'), 'rule': 'PO_MATCH',
            },
            {
                'field': 'Line Quantity', 'invoice': ', '.join(str(l.quantity) for l in invoice.lines.all()) or '—',
                'purchase_order': '—', 'grn': '—',
                'result': self._row_result(rule_checks, 'PO_MATCH', 'GRN_THREE_WAY'),
                'rule': 'PO_MATCH / GRN_THREE_WAY',
            },
            {
                'field': 'Unit Price', 'invoice': ', '.join(str(l.rate) for l in invoice.lines.all()) or '—',
                'purchase_order': '—', 'grn': '—',
                'result': self._row_result(rule_checks, 'PO_MATCH'), 'rule': 'PO_MATCH',
            },
            {
                'field': 'Taxable Value', 'invoice': _decimal_str(invoice.taxable_total),
                'purchase_order': '—', 'grn': '—',
                'result': self._row_result(rule_checks, 'AMOUNT_MATCH', 'TAX_VALIDATION'),
                'rule': 'AMOUNT_MATCH / TAX_VALIDATION',
            },
            {
                'field': 'GST Total', 'invoice': _decimal_str(invoice.gst_total),
                'purchase_order': '—', 'grn': '—',
                'result': self._row_result(rule_checks, 'TAX_VALIDATION'), 'rule': 'TAX_VALIDATION',
            },
            {
                'field': 'Invoice Total', 'invoice': _decimal_str(invoice.invoice_total),
                'purchase_order': '—', 'grn': '—',
                'result': self._row_result(rule_checks, 'AMOUNT_MATCH', 'TAX_VALIDATION'),
                'rule': 'AMOUNT_MATCH / TAX_VALIDATION',
            },
            {
                'field': 'Duplicate Check', 'invoice': invoice.invoice_number or '—',
                'purchase_order': '—', 'grn': '—',
                'result': self._row_result(rule_checks, 'DUPLICATE_MATCH'), 'rule': 'DUPLICATE_MATCH',
            },
        ]

        summary = {
            'rules_passed': sum(1 for r in rule_checks if r.status == 'PASS'),
            'rules_failed': sum(1 for r in rule_checks if r.status == 'FAIL'),
            'rules_warned': sum(1 for r in rule_checks if r.status == 'WARN'),
            'exceptions': len(unique_exceptions),
            'partial': partial,
            'document_type': 'SUPPLIER_INVOICE',
            'document_id': str(invoice.pk),
            'supplier_name': invoice.supplier_name,
            'supplier_gstin': invoice.supplier_gstin,
            'po_number': invoice.po_number,
        }

        return StrategyResult(
            document_type='SUPPLIER_INVOICE',
            document_id=str(invoice.pk),
            status=status,
            matched_amount=_money_dec(declared_grand),
            expected_amount=_money_dec(expected_amount),
            difference=_money_dec(difference),
            rule_checks=rule_checks,
            exceptions=unique_exceptions,
            comparison_rows=comparison_rows,
            totals=totals,
            summary=summary,
            partial=partial,
        )

    @staticmethod
    def _row_result(rule_checks, *codes):
        by_code = {r.rule_code: r.status for r in rule_checks}
        for code in codes:
            if code in by_code and by_code[code] != 'PASS':
                return by_code[code]
        return 'PASS'
