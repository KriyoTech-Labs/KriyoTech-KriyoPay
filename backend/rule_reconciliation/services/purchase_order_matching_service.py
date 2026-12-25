"""Rule 3: Purchase order matching and line-item comparison (deterministic)."""

from decimal import Decimal

from procurement.models import PurchaseOrder

from .normalization import decimal_str, money, normalize_text, within_tolerance
from .rule_types import check


def normalize_po_number(value):
    return ''.join(ch for ch in str(value or '').upper() if ch.isalnum())


def po_totals(po):
    taxable = sum((money(line.taxable_value or money(line.quantity * line.rate)) for line in po.lines.all()), Decimal('0'))
    gst = sum(
        (money((line.taxable_value or money(line.quantity * line.rate)) * (line.gst_rate or Decimal('0')) / Decimal('100')) for line in po.lines.all()),
        Decimal('0'),
    )
    return {'taxable_total': money(taxable), 'gst_total': money(gst), 'invoice_total': money(taxable + gst)}


def match_purchase_order(invoice, vendor, config):
    """Match the invoice PO number, supplier and line items against the registered PO."""
    po_number = normalize_po_number(invoice.po_number)
    line_evidence = {}
    exceptions = []

    if not po_number:
        return (
            check(
                'PO_MATCH',
                'FAIL',
                'Registered purchase order number',
                '(missing)',
                message='Invoice has no purchase order number.',
                exception_code='PO_NOT_FOUND',
            ),
            None,
            line_evidence,
            {},
            exceptions,
        )

    candidates = [
        po for po in PurchaseOrder.objects.filter(tenant=invoice.tenant).prefetch_related('lines')
        if normalize_po_number(po.number) == po_number
    ]
    po = candidates[0] if candidates else None
    if po is None:
        return (
            check(
                'PO_MATCH',
                'FAIL',
                po_number,
                '(not found)',
                message=f'Purchase order {invoice.po_number} was not found in this workspace.',
                exception_code='PO_NOT_FOUND',
            ),
            None,
            line_evidence,
            {},
            exceptions,
        )

    if vendor is None or po.vendor_id != vendor.pk:
        expected = vendor.name if vendor else '(no resolved supplier)'
        actual = po.vendor.name if po.vendor_id else '(none)'
        exceptions.append(
            {
                'code': 'SUPPLIER_MISMATCH',
                'description': 'Purchase order supplier does not match the invoice supplier.',
                'expected': expected,
                'actual': actual,
                'severity': 'HIGH',
            }
        )
        return (
            check(
                'PO_MATCH',
                'FAIL',
                expected,
                actual,
                message='Purchase order belongs to a different supplier.',
                exception_code='SUPPLIER_MISMATCH',
            ),
            po,
            line_evidence,
            po_totals(po),
            exceptions,
        )

    if po.status == PurchaseOrder.Status.CANCELLED:
        exceptions.append(
            {
                'code': 'PO_MISMATCH',
                'description': 'Purchase order is cancelled.',
                'expected': 'APPROVED/PENDING_APPROVAL',
                'actual': po.status,
                'severity': 'HIGH',
            }
        )
        return (
            check('PO_MATCH', 'FAIL', 'Active PO', po.status, message='Purchase order is cancelled.', exception_code='PO_MISMATCH'),
            po,
            line_evidence,
            po_totals(po),
            exceptions,
        )

    po_lines = list(po.lines.all())
    invoice_lines = list(invoice.lines.all())
    if not invoice_lines:
        exceptions.append({
            'code': 'MANUAL_REVIEW',
            'description': 'Invoice has no line items to match against the purchase order.',
            'expected': 'At least one invoice line',
            'actual': 'No invoice lines',
            'severity': 'HIGH',
        })
    for invoice_line in invoice_lines:
        code = normalize_text(invoice_line.item_code)
        matches = [pl for pl in po_lines if code and normalize_text(pl.item_code) == code]
        if not matches:
            description = normalize_text(invoice_line.description)
            exact = [pl for pl in po_lines if description and normalize_text(pl.description) == description]
            matches = exact
        if len(matches) != 1:
            exceptions.append(
                {
                    'code': 'PO_MISMATCH',
                    'description': f'Invoice line {invoice_line.line_no} has no unique PO line match.',
                    'expected': '1 PO line',
                    'actual': f'{len(matches)} candidates',
                    'severity': 'HIGH',
                }
            )
            line_evidence[str(invoice_line.pk)] = {'status': 'MISMATCHED', 'po_line': None, 'exceptions': ['PO_MISMATCH']}
            continue

        po_line = matches[0]
        qty_ok, qty_diff, qty_tol = within_tolerance(
            po_line.quantity,
            invoice_line.quantity,
            Decimal('0'),  # over-invoicing is never silently allowed
            Decimal('0'),
        )
        allowed_qty_excess = (
            Decimal(str(config.get('quantity_tolerance_amount', Decimal('0'))))
            + abs(po_line.quantity) * Decimal(str(config.get('quantity_tolerance_percent', Decimal('0')))) / Decimal('100')
        )
        qty_config_tol = invoice_line.quantity <= po_line.quantity + allowed_qty_excess
        if invoice_line.quantity < po_line.quantity and not config.get('allow_partial_invoicing', True):
            exceptions.append({
                'code': 'PARTIAL_INVOICING',
                'description': f'Partial invoicing is disabled for PO line {po_line.line_no}.',
                'expected': str(po_line.quantity),
                'actual': str(invoice_line.quantity),
                'severity': 'HIGH',
            })
        if invoice_line.quantity > po_line.quantity + allowed_qty_excess:
            exceptions.append(
                {
                    'code': 'QTY_OVER_INVOICE',
                    'description': f'Invoiced quantity exceeds PO ordered quantity on line {invoice_line.line_no}.',
                    'expected': str(po_line.quantity),
                    'actual': str(invoice_line.quantity),
                    'severity': 'HIGH',
                }
            )
        rate_ok, rate_diff, rate_tol = within_tolerance(
            po_line.rate,
            invoice_line.rate,
            config.get('rate_tolerance_amount', Decimal('0')),
            config.get('rate_tolerance_percent', Decimal('0')),
        )
        if not rate_ok:
            exceptions.append(
                {
                    'code': 'RATE_VARIANCE',
                    'description': f'Unit price differs from PO on line {invoice_line.line_no}.',
                    'expected': str(po_line.rate),
                    'actual': str(invoice_line.rate),
                    'severity': 'HIGH',
                }
            )
        expected_taxable = money(invoice_line.quantity * po_line.rate)
        taxable_ok, taxable_diff, taxable_tol = within_tolerance(
            expected_taxable,
            invoice_line.taxable_value,
            config.get('amount_tolerance_amount', Decimal('0')),
            config.get('amount_tolerance_percent', Decimal('0')),
        )
        line_ok = qty_config_tol or invoice_line.quantity <= po_line.quantity
        if not line_ok or not rate_ok or not taxable_ok:
            exceptions.append(
                {
                    'code': 'AMOUNT_MISMATCH',
                    'description': f'Line {invoice_line.line_no} taxable amount differs from expected PO value.',
                    'expected': decimal_str(expected_taxable),
                    'actual': decimal_str(invoice_line.taxable_value),
                    'severity': 'HIGH',
                }
            )
        line_evidence[str(invoice_line.pk)] = {
            'status': 'MATCHED' if line_ok and rate_ok and taxable_ok else 'MISMATCHED',
            'po_line': po_line,
            'po_line_id': str(po_line.pk),
            'ordered_quantity': str(po_line.quantity),
            'invoiced_quantity': str(invoice_line.quantity),
            'po_rate': str(po_line.rate),
            'invoice_rate': str(invoice_line.rate),
            'expected_taxable': decimal_str(expected_taxable),
            'invoice_taxable': decimal_str(invoice_line.taxable_value),
            'qty_difference': decimal_str(qty_diff),
            'rate_difference': decimal_str(rate_diff),
            'taxable_difference': decimal_str(taxable_diff),
            'tolerance': taxable_tol,
            'exceptions': [
                code for code, ok in (
                    ('QTY_OVER_INVOICE', line_ok),
                    ('RATE_VARIANCE', rate_ok),
                    ('AMOUNT_MISMATCH', taxable_ok),
                ) if not ok
            ],
        }

    totals = po_totals(po)
    if config.get('allow_partial_invoicing', True) and invoice_lines and all(
        line_evidence.get(str(line.pk), {}).get('po_line') for line in invoice_lines
    ):
        taxable = money(sum(
            (line.quantity * line_evidence[str(line.pk)]['po_line'].rate for line in invoice_lines), Decimal('0')
        ))
        gst = money(sum(
            (line.quantity * line_evidence[str(line.pk)]['po_line'].rate
             * line_evidence[str(line.pk)]['po_line'].gst_rate / Decimal('100') for line in invoice_lines),
            Decimal('0'),
        ))
        totals = {'taxable_total': taxable, 'gst_total': gst, 'invoice_total': money(taxable + gst)}
    failed = bool(exceptions)
    return (
        check(
            'PO_MATCH',
            'FAIL' if failed else 'PASS',
            po.number,
            invoice.po_number,
            message=(
                f'PO matched with {len(exceptions)} line-level discrepancy(ies).' if failed else f'PO {po.number} matched with supplier {vendor.name}.'
            ),
            exception_code='PO_MISMATCH' if failed else None,
            evidence={'po_id': str(po.pk), 'po_number': po.number, 'line_count': len(po_lines), 'exceptions': [e['code'] for e in exceptions]},
        ),
        po,
        line_evidence,
        totals,
        exceptions,
    )
