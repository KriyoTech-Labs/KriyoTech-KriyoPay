"""Bounded, tenant-scoped candidate generation.

Candidate generation only proposes records for review. It never changes an
invoice, a match decision, or a payment state.
"""

from datetime import timedelta

from django.db.models import Q

from .feature_extraction import extract_features, normalize_gstin, text_similarity


def _amount_distance(left, right):
    from decimal import Decimal

    left_value, right_value = abs(left or Decimal('0')), abs(right or Decimal('0'))
    denominator = max(left_value, right_value, Decimal('1'))
    return min(1.0, float(abs(left_value - right_value) / denominator))


def generate_invoice_candidates(invoice, limit=10):
    """Return near-duplicate invoice candidates with explainable signals."""

    from invoices.models import Invoice

    base = Invoice.objects.filter(tenant_id=invoice.tenant_id).exclude(pk=invoice.pk)
    if invoice.vendor_id:
        base = base.filter(Q(vendor_id=invoice.vendor_id) | Q(supplier_gstin__iexact=invoice.supplier_gstin))
    elif invoice.supplier_gstin:
        base = base.filter(supplier_gstin__iexact=invoice.supplier_gstin)
    elif invoice.supplier_name:
        base = base.filter(supplier_name__iexact=invoice.supplier_name)
    else:
        return []

    if invoice.invoice_date:
        window = invoice.invoice_date
        base = base.filter(
            Q(invoice_date__isnull=True)
            | Q(invoice_date__range=(window - timedelta(days=90), window + timedelta(days=90)))
        )

    candidates = []
    for candidate in base.select_related('vendor').order_by('-created_at')[:1000]:
        number_similarity = text_similarity(invoice.invoice_number, candidate.invoice_number)
        gstin_match = bool(
            normalize_gstin(invoice.supplier_gstin)
            and normalize_gstin(invoice.supplier_gstin) == normalize_gstin(candidate.supplier_gstin)
        )
        amount_distance = _amount_distance(invoice.invoice_total, candidate.invoice_total)
        date_distance = (
            abs((invoice.invoice_date - candidate.invoice_date).days)
            if invoice.invoice_date and candidate.invoice_date
            else 90
        )
        score = (
            0.40 * number_similarity
            + 0.20 * (1 if gstin_match else 0)
            + 0.25 * (1 - amount_distance)
            + 0.15 * max(0, 1 - date_distance / 90)
        )
        reasons = []
        if number_similarity >= 0.85:
            reasons.append('SIMILAR_INVOICE_NUMBER')
        if gstin_match:
            reasons.append('SAME_GSTIN')
        if amount_distance == 0:
            reasons.append('SAME_AMOUNT')
        if date_distance <= 3:
            reasons.append('NEAR_DATE')
        features = extract_features(invoice, candidate)
        candidates.append(
            {
                'candidate': candidate,
                'score': round(score, 4),
                'reasons': reasons,
                'features': features,
                'candidate_type': 'INVOICE',
            }
        )
    candidates.sort(key=lambda row: row['score'], reverse=True)
    return candidates[: max(1, min(limit, 50))]


def generate_po_candidates(invoice, limit=10):
    """Return approved PO candidates for an invoice with a missing/ambiguous PO."""

    from procurement.models import PurchaseOrder

    if not invoice.vendor_id:
        return []
    query = PurchaseOrder.objects.filter(tenant_id=invoice.tenant_id, vendor_id=invoice.vendor_id, status='APPROVED')
    if invoice.po_number:
        query = query.filter(number__icontains=invoice.po_number[:12])

    candidates = []
    for candidate in query.select_related('vendor').order_by('-order_date')[:500]:
        number_similarity = text_similarity(invoice.po_number, candidate.number)
        amount = sum(
            ((line.quantity * line.rate) for line in candidate.lines.all()),
            invoice.invoice_total * 0,
        )
        amount_distance = _amount_distance(invoice.invoice_total, amount)
        score = 0.65 * number_similarity + 0.35 * (1 - amount_distance)
        reasons = ['VENDOR_MATCH', 'APPROVED_PO']
        if number_similarity >= 0.9:
            reasons.append('SIMILAR_PO_NUMBER')
        if amount_distance == 0:
            reasons.append('SAME_AMOUNT')
        candidates.append(
            {
                'candidate': candidate,
                'score': round(score, 4),
                'reasons': reasons,
                'features': extract_features(invoice, candidate),
                'candidate_type': 'PO',
            }
        )
    candidates.sort(key=lambda row: row['score'], reverse=True)
    return candidates[: max(1, min(limit, 50))]
