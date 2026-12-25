"""Rule 5: Deterministic GST / CGST / SGST / IGST and grand-total validation."""

from decimal import Decimal

from .normalization import decimal_str, money, normalize_gstin, within_tolerance
from .rule_types import check

HUNDRED = Decimal('100')


def _state_code(gstin):
    normalized = normalize_gstin(gstin)
    return normalized[:2] if len(normalized) >= 2 else ''


def _split_rate(rate):
    """Split an aggregate GST rate evenly into CGST and SGST for intra-state supply."""
    half = (Decimal(str(rate or Decimal('0'))) / Decimal('2')).quantize(Decimal('0.001'))
    return half, half


def validate_tax(invoice, config):
    """Recompute line and header GST arithmetic using Decimal only."""
    amount_tol = Decimal(str(config.get('amount_tolerance_amount', Decimal('0'))))
    amount_pct = Decimal(str(config.get('amount_tolerance_percent', Decimal('0'))))
    tax_tol = Decimal(str(config.get('tax_tolerance_amount', Decimal('0.02'))))
    tax_pct = Decimal(str(config.get('tax_tolerance_percent', Decimal('0'))))

    supplier_state = _state_code(invoice.supplier_gstin)
    buyer_state = _state_code(invoice.buyer_gstin)
    inter_state = bool(supplier_state and buyer_state and supplier_state != buyer_state)

    exceptions = []
    computed_lines = []
    totals = {
        'taxable_total': Decimal('0'),
        'cgst_total': Decimal('0'),
        'sgst_total': Decimal('0'),
        'igst_total': Decimal('0'),
        'gst_total': Decimal('0'),
        'tds_total': Decimal('0'),
        'grand_total': Decimal('0'),
    }

    for line in invoice.lines.all():
        expected_taxable = money(line.quantity * line.rate)
        taxable_ok, taxable_diff, taxable_allowed = within_tolerance(
            expected_taxable, line.taxable_value, amount_tol, amount_pct
        )
        if not taxable_ok:
            exceptions.append(
                {
                    'code': 'INCORRECT_GST_CALCULATION',
                    'description': f'Line {line.line_no} taxable value does not equal quantity x rate.',
                    'expected': decimal_str(expected_taxable),
                    'actual': decimal_str(line.taxable_value),
                    'severity': 'HIGH',
                }
            )

        cgst_rate = Decimal(str(line.cgst_rate or Decimal('0')))
        sgst_rate = Decimal(str(line.sgst_rate or Decimal('0')))
        igst_rate = Decimal(str(line.igst_rate or Decimal('0')))
        gst_rate = Decimal(str(line.gst_rate or Decimal('0')))
        cgst_amount = money(line.cgst_amount or Decimal('0'))
        sgst_amount = money(line.sgst_amount or Decimal('0'))
        igst_amount = money(line.igst_amount or Decimal('0'))
        gst_amount = money(line.gst_amount or Decimal('0'))

        # Derive component rates when only an aggregate GST rate was entered.
        if not (cgst_rate or sgst_rate or igst_rate) and gst_rate:
            if inter_state:
                igst_rate = gst_rate
            else:
                cgst_rate, sgst_rate = _split_rate(gst_rate)

        if (cgst_rate > 0 or sgst_rate > 0 or cgst_amount > 0 or sgst_amount > 0) and (
            igst_rate > 0 or igst_amount > 0
        ):
            exceptions.append(
                {
                    'code': 'INVALID_GST_COMBINATION',
                    'description': f'Line {line.line_no} applies CGST/SGST and IGST together on the same taxable supply.',
                    'expected': 'Either CGST+SGST (intra-state) OR IGST (inter-state)',
                    'actual': f'CGST={cgst_rate}, SGST={sgst_rate}, IGST={igst_rate}',
                    'severity': 'HIGH',
                }
            )

        expected_cgst = money(line.taxable_value * cgst_rate / HUNDRED)
        expected_sgst = money(line.taxable_value * sgst_rate / HUNDRED)
        expected_igst = money(line.taxable_value * igst_rate / HUNDRED)
        expected_gst = money(expected_cgst + expected_sgst + expected_igst)

        if not inter_state and (cgst_rate or sgst_rate):
            cgst_sgst_ok, _, _ = within_tolerance(expected_cgst, expected_sgst, max(tax_tol, Decimal('0.02')), Decimal('0'))
            if not cgst_sgst_ok:
                exceptions.append(
                    {
                        'code': 'INVALID_GST_COMBINATION',
                        'description': f'Line {line.line_no} has unequal CGST and SGST amounts for an intra-state supply.',
                        'expected': decimal_str(expected_cgst),
                        'actual': decimal_str(expected_sgst),
                        'severity': 'HIGH',
                    }
                )

        # Component amounts are optional; when declared, validate them.
        for label, declared, expected in (
            ('CGST', cgst_amount, expected_cgst),
            ('SGST', sgst_amount, expected_sgst),
            ('IGST', igst_amount, expected_igst),
        ):
            if declared:
                ok, _, _ = within_tolerance(expected, declared, tax_tol, tax_pct)
                if not ok:
                    exceptions.append(
                        {
                            'code': 'INCORRECT_GST_CALCULATION',
                            'description': f'Line {line.line_no} {label} amount differs from the calculated value.',
                            'expected': decimal_str(expected),
                            'actual': decimal_str(declared),
                            'severity': 'HIGH',
                        }
                    )

        reported_gst = gst_amount or money(cgst_amount + sgst_amount + igst_amount)
        gst_ok, gst_diff, gst_allowed = within_tolerance(expected_gst, reported_gst, max(tax_tol, amount_tol), max(tax_pct, amount_pct))
        if not gst_ok:
            exceptions.append(
                {
                    'code': 'INCORRECT_GST_CALCULATION',
                    'description': f'Line {line.line_no} GST amount differs from taxable value x GST rate.',
                    'expected': decimal_str(expected_gst),
                    'actual': decimal_str(reported_gst),
                    'severity': 'HIGH',
                }
            )

        if gst_rate:
            effective_rate = cgst_rate + sgst_rate + igst_rate or gst_rate
            rate_ok, _, _ = within_tolerance(gst_rate, effective_rate, Decimal('0.001'), Decimal('0'))
            if not rate_ok:
                exceptions.append(
                    {
                        'code': 'TAX_RATE_MISMATCH',
                        'description': f'Line {line.line_no} declared GST rate does not equal its component rates.',
                        'expected': str(gst_rate),
                        'actual': str(effective_rate),
                        'severity': 'HIGH',
                    }
                )

        computed_lines.append(
            {
                'line_id': str(line.pk),
                'line_no': line.line_no,
                'expected_taxable': decimal_str(expected_taxable),
                'taxable_value': decimal_str(line.taxable_value),
                'expected_cgst': decimal_str(expected_cgst),
                'expected_sgst': decimal_str(expected_sgst),
                'expected_igst': decimal_str(expected_igst),
                'expected_gst': decimal_str(expected_gst),
                'reported_gst': decimal_str(reported_gst),
                'gst_difference': decimal_str(gst_diff),
                'tolerance': decimal_str(gst_allowed),
            }
        )
        totals['taxable_total'] += line.taxable_value
        totals['cgst_total'] += expected_cgst
        totals['sgst_total'] += expected_sgst
        totals['igst_total'] += expected_igst
        totals['gst_total'] += expected_gst
        totals['tds_total'] += line.tds_amount

    totals = {key: money(value) for key, value in totals.items()}
    totals['grand_total'] = money(totals['taxable_total'] + totals['gst_total'] - totals['tds_total'])

    lines = list(invoice.lines.all())
    declared_cgst = money(sum((line.cgst_amount for line in lines), Decimal('0'))) or totals['cgst_total']
    declared_sgst = money(sum((line.sgst_amount for line in lines), Decimal('0'))) or totals['sgst_total']
    declared_igst = money(sum((line.igst_amount for line in lines), Decimal('0'))) or totals['igst_total']
    declared_gst = money(invoice.gst_total) if invoice.gst_total else money(declared_cgst + declared_sgst + declared_igst)
    declared_taxable = money(invoice.taxable_total) if invoice.taxable_total else totals['taxable_total']
    declared_tds = money(invoice.tds_total)
    declared_total = money(invoice.invoice_total)

    for label, expected, declared in (
        ('Taxable total', totals['taxable_total'], declared_taxable),
        ('CGST total', totals['cgst_total'], declared_cgst),
        ('SGST total', totals['sgst_total'], declared_sgst),
        ('IGST total', totals['igst_total'], declared_igst),
        ('GST total', totals['gst_total'], declared_gst),
    ):
        ok, _, _ = within_tolerance(expected, declared, max(tax_tol, amount_tol), max(tax_pct, amount_pct))
        if not ok:
            exceptions.append(
                {
                    'code': 'INCORRECT_GST_CALCULATION',
                    'description': f'{label} differs from the line-level calculation.',
                    'expected': decimal_str(expected),
                    'actual': decimal_str(declared),
                    'severity': 'HIGH',
                }
            )

    calculated_grand = money(declared_taxable + declared_gst - declared_tds)
    grand_ok, grand_diff, grand_allowed = within_tolerance(
        calculated_grand, declared_total, max(tax_tol, amount_tol), max(tax_pct, amount_pct)
    )
    if not grand_ok:
        exceptions.append(
            {
                'code': 'INVOICE_TOTAL_MISMATCH',
                'description': 'Invoice grand total does not equal taxable + GST - TDS.',
                'expected': decimal_str(calculated_grand),
                'actual': decimal_str(declared_total),
                'severity': 'HIGH',
            }
        )

    totals.update(
        {
            'declared_taxable_total': decimal_str(declared_taxable),
            'declared_cgst_total': decimal_str(declared_cgst),
            'declared_sgst_total': decimal_str(declared_sgst),
            'declared_igst_total': decimal_str(declared_igst),
            'declared_gst_total': decimal_str(declared_gst),
            'declared_tds_total': decimal_str(declared_tds),
            'declared_invoice_total': decimal_str(declared_total),
            'calculated_grand_total': decimal_str(calculated_grand),
            'grand_total_difference': decimal_str(grand_diff),
            'grand_total_tolerance': decimal_str(grand_allowed),
        }
    )
    status = 'FAIL' if exceptions else 'PASS'
    return (
        check(
            'TAX_VALIDATION',
            status,
            'CGST/SGST or IGST; taxable + tax - TDS = total',
            f'GST {decimal_str(declared_gst)}, Total {decimal_str(declared_total)}',
            difference=decimal_str(grand_diff),
            tolerance=decimal_str(grand_allowed),
            message=(
                f'{len(exceptions)} tax calculation discrepancy(ies) found.'
                if exceptions
                else 'GST and grand-total arithmetic validated.'
            ),
            exception_code=exceptions[0]['code'] if exceptions else None,
            evidence={'lines': computed_lines, 'exceptions': sorted({e['code'] for e in exceptions})},
        ),
        totals,
        exceptions,
    )
