"""Fourth-way evidence: quality acceptance before invoice approval."""

from decimal import Decimal

from procurement.models import GRN

from .models import QualityInspection


def evaluate(invoice, rule_result, policy):
    """Return quality codes and evidence for the invoice's matched GRNs."""

    codes, evidence = [], []
    if not policy.require_quality_acceptance:
        return codes, evidence

    grns = GRN.objects.filter(tenant_id=invoice.tenant_id, vendor_id=invoice.vendor_id)
    if invoice.po_number:
        grns = grns.filter(purchase_order__number=invoice.po_number)
    grns = grns.order_by('-received_at')[:20]

    if not grns.exists():
        codes.append('MISSING_GRN')
        evidence.append({'code': 'MISSING_GRN', 'message': 'No GRN is available for quality evidence.'})
        return codes, evidence

    accepted_total = Decimal('0')
    for grn in grns:
        inspection = QualityInspection.objects.filter(tenant_id=invoice.tenant_id, grn=grn).order_by(
            '-inspected_date', '-created_at'
        ).first()
        if inspection is None:
            codes.append('QUALITY_INSPECTION_MISSING')
            evidence.append({'code': 'QUALITY_INSPECTION_MISSING', 'grn_id': str(grn.id)})
            continue
        if inspection.result != QualityInspection.Result.ACCEPTED:
            codes.append('QUALITY_NOT_ACCEPTED')
            evidence.append(
                {
                    'code': 'QUALITY_NOT_ACCEPTED',
                    'grn_id': str(grn.id),
                    'inspection_id': str(inspection.id),
                    'result': inspection.result,
                }
            )
        accepted_total += inspection.accepted_quantity

    if accepted_total <= 0 and 'QUALITY_NOT_ACCEPTED' not in codes:
        codes.append('QUALITY_NOT_ACCEPTED')
        evidence.append({'code': 'QUALITY_NOT_ACCEPTED', 'message': 'No accepted quantity recorded.'})
    return sorted(set(codes)), evidence
