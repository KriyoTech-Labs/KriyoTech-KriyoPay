"""Rule 6: Configurable-tolerance amount matching (never silently approves a variance)."""

from decimal import Decimal

from .normalization import decimal_str, money, within_tolerance
from .rule_types import check


def match_amounts(invoice, po, po_totals, tax_totals, grn_received, config):
    """Compare declared invoice amounts with the computed PO/GRN evidence."""
    amount_tol = Decimal(str(config.get('amount_tolerance_amount', Decimal('0'))))
    amount_pct = Decimal(str(config.get('amount_tolerance_percent', Decimal('0'))))
    exceptions = []

    expected_taxable = po_totals.get('taxable_total') if po_totals else tax_totals.get('taxable_total')
    invoice_taxable = money(invoice.taxable_total)
    taxable_ok, taxable_diff, allowed = within_tolerance(
        expected_taxable or Decimal('0'), invoice_taxable, amount_tol, amount_pct
    )
    if not taxable_ok:
        exceptions.append(
            {
                'code': 'AMOUNT_MISMATCH',
                'description': 'Invoice taxable total differs from the purchase order/line evidence.',
                'expected': decimal_str(expected_taxable),
                'actual': decimal_str(invoice_taxable),
                'severity': 'HIGH',
            }
        )

    declared_grand = money(invoice.invoice_total)
    calculated_grand = money(
        Decimal(str(tax_totals['declared_taxable_total']))
        + Decimal(str(tax_totals['declared_gst_total']))
        - Decimal(str(tax_totals['declared_tds_total']))
    )
    grand_ok, grand_diff, grand_allowed = within_tolerance(
        calculated_grand, declared_grand, amount_tol, amount_pct
    )
    if not grand_ok:
        exceptions.append(
            {
                'code': 'INVOICE_TOTAL_MISMATCH',
                'description': 'Invoice grand total does not equal taxable + GST - TDS.',
                'expected': decimal_str(calculated_grand),
                'actual': decimal_str(declared_grand),
                'severity': 'HIGH',
            }
        )

    # Invoiced value cannot exceed PO value beyond the configured tolerance.
    po_grand = po_totals.get('invoice_total') if po_totals else calculated_grand
    po_ok, po_diff, po_allowed = within_tolerance(po_grand, declared_grand, amount_tol, amount_pct)
    if not po_ok:
        exceptions.append(
            {
                'code': 'AMOUNT_MISMATCH',
                'description': 'Invoice grand total differs from the purchase order total.',
                'expected': decimal_str(po_grand),
                'actual': decimal_str(declared_grand),
                'severity': 'HIGH',
            }
        )

    # Received quantities are checked per PO line by the three-way match.

    status = 'FAIL' if exceptions else 'PASS'
    return (
        check(
            'AMOUNT_MATCH',
            status,
            f'PO total {decimal_str(po_grand)} / Calculated {decimal_str(calculated_grand)}',
            decimal_str(declared_grand),
            difference=decimal_str(po_diff),
            tolerance=decimal_str(po_allowed),
            message=(
                f'{len(exceptions)} amount discrepancy(ies); variance requires review.'
                if exceptions
                else 'Amounts agree within configured tolerance.'
            ),
            severity='HIGH',
            exception_code=exceptions[0]['code'] if exceptions else None,
            evidence={
                'po_taxable_total': decimal_str(expected_taxable),
                'invoice_taxable_total': decimal_str(invoice_taxable),
                'taxable_difference': decimal_str(taxable_diff),
                'po_grand_total': decimal_str(po_grand),
                'calculated_grand_total': decimal_str(calculated_grand),
                'declared_grand_total': decimal_str(declared_grand),
                'grand_total_difference': decimal_str(grand_diff),
                'tolerance_amount': decimal_str(amount_tol),
                'tolerance_percent': str(amount_pct),
                'exceptions': sorted({e['code'] for e in exceptions}),
            },
        ),
        exceptions,
    )
