"""Normalized feature extraction for reconciliation candidate scoring.

Financial values stay as Decimal in the database. Features are converted to
plain numbers only at the model boundary; they are never written back as money.
"""

import re
from datetime import date
from decimal import Decimal, InvalidOperation

from difflib import SequenceMatcher

try:  # Optional acceleration; deterministic fallback keeps the engine usable.
    from rapidfuzz import fuzz as _rapidfuzz_fuzz
except ImportError:  # pragma: no cover - depends on deployment extras
    _rapidfuzz_fuzz = None


FEATURE_NAMES = [
    'vendor_name_similarity',
    'gstin_match',
    'invoice_number_similarity',
    'purchase_order_similarity',
    'amount_difference_ratio',
    'quantity_difference_ratio',
    'unit_price_difference_ratio',
    'date_difference_days',
    'description_similarity',
    'historical_match_rate',
]


def normalize_text(value):
    return ' '.join(re.findall(r'[a-z0-9]+', str(value or '').casefold()))


def text_similarity(left, right):
    left_text, right_text = normalize_text(left), normalize_text(right)
    if not left_text or not right_text:
        return 0.0
    if _rapidfuzz_fuzz is not None:
        return float(_rapidfuzz_fuzz.ratio(left_text, right_text)) / 100.0
    return float(SequenceMatcher(None, left_text, right_text).ratio())


def normalize_gstin(value):
    return re.sub(r'\s+', '', str(value or '')).upper()


def _decimal(value, default=Decimal('0')):
    try:
        return Decimal(str(value if value is not None else default))
    except (InvalidOperation, TypeError, ValueError):
        return default


def _ratio_difference(left, right):
    left_value, right_value = abs(_decimal(left)), abs(_decimal(right))
    denominator = max(left_value, right_value, Decimal('0.000001'))
    return float(min(Decimal('1'), abs(left_value - right_value) / denominator))


def _quantity_totals(invoice):
    from django.db.models import Sum

    totals = invoice.lines.aggregate(
        quantity=Sum('quantity'), taxable=Sum('taxable_value'), total=invoice_total_expression()
    )
    quantity = _decimal(totals.get('quantity'))
    taxable = _decimal(totals.get('taxable'))
    return quantity, (taxable / quantity if quantity > 0 else Decimal('0'))


def invoice_total_expression():
    from django.db.models import F, Sum

    return Sum(F('taxable_value') + F('gst_amount') + F('cgst_amount') + F('sgst_amount') + F('igst_amount'))


def _date_difference(left, right):
    if not isinstance(left, date) or not isinstance(right, date):
        return 30.0
    return float(min(abs((left - right).days), 365))


def historical_match_rate(tenant, invoice):
    from .models import MLMatchFeedback

    queryset = MLMatchFeedback.objects.filter(tenant=tenant)
    vendor_scope = invoice.vendor_id or None
    if vendor_scope:
        scoped = queryset.filter(invoice__vendor_id=vendor_scope)
        if scoped.exists():
            queryset = scoped
    total = queryset.count()
    if not total:
        return 0.5
    approved = queryset.filter(label=MLMatchFeedback.Label.APPROVED).count()
    return approved / total


def extract_features(invoice, candidate):
    """Build a feature dict for an invoice and a candidate record.

    Candidate may be an Invoice, PurchaseOrder, or mapping with equivalent
    attributes. Unknown attributes degrade to neutral/zero values rather than
    raising, so an incomplete candidate never silently becomes a strong match.
    """

    candidate_vendor_name = getattr(candidate, 'supplier_name', '') or getattr(
        getattr(candidate, 'vendor', None), 'name', ''
    )
    candidate_gstin = getattr(candidate, 'supplier_gstin', '') or getattr(
        getattr(candidate, 'vendor', None), 'gstin', ''
    )
    candidate_number = getattr(candidate, 'invoice_number', '') or getattr(candidate, 'number', '')
    candidate_po_number = getattr(candidate, 'po_number', '') or getattr(candidate, 'number', '')
    candidate_amount = getattr(candidate, 'invoice_total', None)
    if candidate_amount is None:
        candidate_amount = sum(
            (
                _decimal(line.taxable_value)
                + _decimal(line.gst_rate) / Decimal('100') * _decimal(line.taxable_value)
                for line in getattr(candidate, 'lines', []).all()
            ),
            Decimal('0'),
        )
    candidate_date = getattr(candidate, 'invoice_date', None) or getattr(candidate, 'order_date', None)

    invoice_quantity, invoice_unit_price = _quantity_totals(invoice)
    candidate_quantity = sum((_decimal(line.quantity) for line in candidate.lines.all()), Decimal('0')) if hasattr(candidate, 'lines') else Decimal('0')
    candidate_taxable = sum((_decimal(line.taxable_value) for line in candidate.lines.all()), Decimal('0')) if hasattr(candidate, 'lines') else Decimal('0')
    candidate_unit_price = candidate_taxable / candidate_quantity if candidate_quantity > 0 else Decimal('0')

    invoice_descriptions = ' '.join(invoice.lines.values_list('description', flat=True))
    candidate_descriptions = (
        ' '.join(candidate.lines.values_list('description', flat=True)) if hasattr(candidate, 'lines') else ''
    )

    return {
        'vendor_name_similarity': text_similarity(invoice.supplier_name or getattr(invoice.vendor, 'name', ''), candidate_vendor_name),
        'gstin_match': 1.0 if normalize_gstin(invoice.supplier_gstin) and normalize_gstin(invoice.supplier_gstin) == normalize_gstin(candidate_gstin) else 0.0,
        'invoice_number_similarity': text_similarity(invoice.invoice_number, candidate_number),
        'purchase_order_similarity': text_similarity(invoice.po_number, candidate_po_number),
        'amount_difference_ratio': _ratio_difference(invoice.invoice_total, candidate_amount),
        'quantity_difference_ratio': _ratio_difference(invoice_quantity, candidate_quantity),
        'unit_price_difference_ratio': _ratio_difference(invoice_unit_price, candidate_unit_price),
        'date_difference_days': _date_difference(invoice.invoice_date, candidate_date) / 30.0,
        'description_similarity': text_similarity(invoice_descriptions, candidate_descriptions),
        'historical_match_rate': historical_match_rate(invoice.tenant, invoice),
    }
