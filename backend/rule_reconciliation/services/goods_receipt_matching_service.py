"""Rule 4: 3-way Invoice / PO / GRN matching with partial delivery support."""

from decimal import Decimal

from procurement.models import GRN

from .normalization import normalize_text
from .rule_types import check


def match_goods_receipts(invoice, po, line_evidence, config):
    """Compare ordered, received and invoiced quantities and SKUs per line."""
    if po is None:
        if config.get('require_grn', True):
            return (
                check('GRN_THREE_WAY', 'FAIL', 'PO-linked GRN', '(no PO)', message='Cannot match GRN without a purchase order.', exception_code='MISSING_GRN'),
                {},
                {},
                [{'code': 'MISSING_GRN', 'description': 'No PO is available to locate a goods receipt.', 'expected': 'PO with GRN', 'actual': '(none)', 'severity': 'HIGH'}],
                False,
            )
        return check('GRN_THREE_WAY', 'SKIP', 'Optional GRN', '(no PO)', message='GRN check skipped by policy.'), {}, {}, [], False

    grns = list(
        GRN.objects.filter(tenant=invoice.tenant, purchase_order=po)
        .exclude(quality_status=GRN.QualityStatus.REJECTED)
        .prefetch_related('lines')
    )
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
            evidence[str(invoice_line.pk)] = {'status': 'MISSING_EVIDENCE', 'received_quantity': '0', 'grn_line_ids': []}
            continue
        key = str(po_line.pk)
        received = received_by_po_line.get(key, Decimal('0'))
        ordered = po_line.quantity
        invoiced = invoice_line.quantity
        qty_tolerance = (
            Decimal(str(config.get('quantity_tolerance_amount', Decimal('0'))))
            + abs(ordered) * Decimal(str(config.get('quantity_tolerance_percent', Decimal('0')))) / Decimal('100')
        )
        line_exceptions = []
        if received <= 0:
            if config.get('require_grn', True):
                line_exceptions.append('MISSING_GRN')
                exceptions.append(
                    {
                        'code': 'MISSING_GRN',
                        'description': f'No goods receipt found for line {invoice_line.line_no}.',
                        'expected': str(ordered),
                        'actual': '0',
                        'severity': 'HIGH',
                    }
                )
        elif invoiced > received + qty_tolerance:
            line_exceptions.append('QTY_OVER_INVOICE')
            exceptions.append(
                {
                    'code': 'QTY_OVER_INVOICE',
                    'description': f'Invoiced quantity exceeds received quantity on line {invoice_line.line_no}.',
                    'expected': str(received),
                    'actual': str(invoiced),
                    'severity': 'HIGH',
                }
            )
        if received < ordered and config.get('require_grn', True):
            partial = True
            if not config.get('allow_partial_delivery', True):
                line_exceptions.append('PARTIAL_DELIVERY')
                exceptions.append(
                    {
                        'code': 'PARTIAL_DELIVERY',
                        'description': f'PO line {po_line.line_no} is only partially received.',
                        'expected': str(ordered),
                        'actual': str(received),
                        'severity': 'HIGH',
                    }
                )
        if invoiced < ordered and config.get('allow_partial_invoicing', True):
            partial = True

        # Verify SKU on GRN lines linked to this PO line.
        grn_lines = [
            gl
            for grn in grns
            for gl in grn.lines.all()
            if str(gl.purchase_order_line_id) == key
        ]
        if invoice_line.item_code and grn_lines:
            expected_codes = {normalize_text(gl.item_code) for gl in grn_lines if gl.item_code}
            if expected_codes and normalize_text(invoice_line.item_code) not in expected_codes:
                line_exceptions.append('GRN_SKU_MISMATCH')
                exceptions.append(
                    {
                        'code': 'GRN_SKU_MISMATCH',
                        'description': f'GRN SKU does not match invoice line {invoice_line.line_no}.',
                        'expected': ', '.join(sorted(expected_codes)),
                        'actual': invoice_line.item_code,
                        'severity': 'HIGH',
                    }
                )

        evidence[str(invoice_line.pk)] = {
            'status': 'MISMATCHED' if any(c in {'MISSING_GRN', 'QTY_OVER_INVOICE', 'GRN_SKU_MISMATCH'} for c in line_exceptions) else 'PARTIAL' if partial else 'MATCHED',
            'ordered_quantity': str(ordered),
            'received_quantity': str(received),
            'invoiced_quantity': str(invoiced),
            'grn_line_ids': grn_ids_by_po_line.get(key, []),
            'grn_numbers': [grn.number for grn in grns],
            'exceptions': line_exceptions,
        }

    failed = any(e['severity'] == 'HIGH' for e in exceptions) or any(
        e['code'] == 'PARTIAL_DELIVERY' for e in exceptions
    )
    status = 'FAIL' if failed else 'WARN' if exceptions or partial else 'PASS'
    return (
        check(
            'GRN_THREE_WAY',
            status,
            'Ordered = Received >= Invoiced',
            f'{len(grns)} GRN(s)',
            message=(
                '3-way match discrepancies found.'
                if failed
                else 'Partial delivery/invoicing noted.' if exceptions or partial else 'Invoice, PO and GRN quantities agree.'
            ),
            severity='HIGH' if failed else 'MEDIUM' if exceptions else 'HIGH',
            exception_code=exceptions[0]['code'] if exceptions else None,
            evidence={'grn_count': len(grns), 'exceptions': sorted({e['code'] for e in exceptions})},
        ),
        evidence,
        received_by_po_line,
        exceptions,
        partial,
    )
