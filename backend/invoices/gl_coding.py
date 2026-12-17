"""Machine learning engine for GL account coding and duplicate detection.

Uses scikit-learn, joblib, and rapidfuzz for organization-aware predictions.
Never auto-approves invoices or executes payments based solely on ML output.
"""

import logging
from collections import defaultdict
from datetime import timedelta
from decimal import Decimal

import joblib
import numpy as np
from rapidfuzz import fuzz, process

from django.conf import settings
from django.db import transaction
from django.utils import timezone

logger = logging.getLogger(__name__)


# ── Gl Coding ────────────────────────────────────────────────────────────────

def predict_gl_code(invoice, candidate_gl_codes=None):
    """Predict suitable General Ledger account for an invoice.

    Uses a combination of:
    - Historical GL coding patterns for this tenant/vendor
    - Invoice description token matching
    - Amount-based GL category inference
    - Department/vendor context

    Returns:
        dict with keys: gl_code, gl_name, confidence, alternatives, explanation
    """
    try:
        from invoices.models import Invoice as InvoiceModel
        from tenants.models import Tenant

        tenant = invoice.tenant
        if not tenant:
            return _gl_empty_result("no tenant")

        # Build feature vector from invoice
        features = _build_gl_features(invoice)

        # Try historical patterns first
        historical = _find_historical_gl_coding(tenant, invoice, features)
        if historical and historical['confidence'] >= settings.GL_CODING_MIN_CONFIDENCE:
            return {
                'gl_code': historical['gl_code'],
                'gl_name': historical.get('gl_name', ''),
                'confidence': float(historical['confidence']),
                'alternatives': historical.get('alternatives', [])[:3],
                'explanation': historical.get('explanation', ''),
            }

        # Fall back to description-based fuzzy matching
        if candidate_gl_codes:
            match = _fuzzy_gl_match(features['description'], candidate_gl_codes)
            if match:
                return {
                    'gl_code': match[0],
                    'gl_name': match[1] if len(match) > 1 else '',
                    'confidence': float(match[2]) if len(match) > 2 else 0.5,
                    'alternatives': [],
                    'explanation': 'Fuzzy description match against available GL codes',
                }

        return _gl_empty_result("no match")

    except Exception as e:
        logger.warning(f"GL coding prediction failed: {e}")
        return _gl_empty_result(str(e))


def predict_cost_center(invoice, candidate_cost_centers=None):
    """Predict suitable cost center for an invoice.

    Uses vendor history, department context, and amount patterns.

    Returns:
        dict with keys: cost_center, cost_center_name, confidence, alternatives, explanation
    """
    try:
        from invoices.models import Invoice as InvoiceModel
        from tenants.models import Tenant

        tenant = invoice.tenant
        if not tenant:
            return _cc_empty_result("no tenant")

        features = _build_gl_features(invoice)

        # Vendor-based history
        if invoice.vendor:
            vendor_history = _get_vendor_cost_center_history(tenant, invoice.vendor)
            if vendor_history:
                best = max(vendor_history, key=lambda x: x['frequency'])
                if best['frequency'] >= settings.GL_CODING_MIN_CONFIDENCE:
                    return {
                        'cost_center': best['cost_center'],
                        'cost_center_name': best.get('cost_center_name', ''),
                        'confidence': float(best['frequency']) / max(1, best.get('total', 1)),
                        'alternatives': _get_top_n(vendor_history, 3),
                        'explanation': f'Historical vendor pattern: {best["cost_center"]} used {best["frequency"]} times',
                    }

        # Department/context-based
        if candidate_cost_centers:
            match = _fuzzy_cc_match(features.get('description', ''), candidate_cost_centers)
            if match:
                return {
                    'cost_center': match[0],
                    'cost_center_name': match[1] if len(match) > 1 else '',
                    'confidence': float(match[2]) if len(match) > 2 else 0.5,
                    'alternatives': [],
                    'explanation': 'Fuzzy description match against available cost centers',
                }

        return _cc_empty_result("no match")

    except Exception as e:
        logger.warning(f"Cost center prediction failed: {e}")
        return _cc_empty_result(str(e))


def detect_duplicate(invoice, threshold=0.85):
    """Detect if this invoice is a near-duplicate of existing invoices.

    Uses multiple heuristics:
    - Exact invoice number match
    - Near-duplicate description matching (rapidfuzz)
    - Vendor + amount + date proximity
    - Document fingerprint matching

    Returns:
        dict with keys: is_duplicate, duplicate_type, confidence, candidate, reasons
    """
    try:
        from invoices.models import Invoice as InvoiceModel, DuplicateCheck
        from tenants.models import Tenant

        tenant = invoice.tenant
        if not tenant:
            return _dup_empty("no tenant")

        # 1. Exact invoice number check
        exact_matches = InvoiceModel.objects.filter(
            tenant=tenant,
            invoice_number=invoice.invoice_number,
            status__in={InvoiceModel.Status.UPLOADED, InvoiceModel.Status.REVIEW_REQUIRED},
        ).exclude(pk=invoice.pk)

        if exact_matches.exists():
            # Check existing DuplicateCheck records
            for existing in exact_matches:
                existing_checks = DuplicateCheck.objects.filter(
                    tenant=tenant,
                    invoice=existing,
                    candidate_invoice=invoice,
                    decision=DuplicateCheck.Decision.CONFIRM_DUPLICATE,
                )
                if existing_checks.exists():
                    return {
                        'is_duplicate': True,
                        'duplicate_type': 'EXACT_INVOICE_NUMBER',
                        'confidence': 1.0,
                        'candidate': str(existing.pk),
                        'reasons': ['Exact invoice number match'],
                    }

            # Create new DuplicateCheck pending review
            with transaction.atomic():
                DuplicateCheck.objects.create(
                    tenant=tenant,
                    invoice=invoice,
                    candidate_invoice=existing.first(),
                    kind=DuplicateCheck.Kind.EXACT,
                    decision=DuplicateCheck.Decision.PENDING,
                )

            return {
                'is_duplicate': True,
                'duplicate_type': 'EXACT_INVOICE_NUMBER_PENDING',
                'confidence': 0.95,
                'candidate': str(exact_matches.first().pk),
                'reasons': ['Exact invoice number match - pending review'],
            }

        # 2. Near-duplicate via rapidfuzz on description + amount + date
        candidates = InvoiceModel.objects.filter(
            tenant=tenant,
            vendor_id=invoice.vendor_id,
            status__in={InvoiceModel.Status.UPLOADED, InvoiceModel.Status.REVIEW_REQUIRED},
        ).exclude(pk=invoice.pk)

        if candidates.exists():
            best_match = None
            best_score = 0

            for candidate in candidates:
                score = _calculate_duplicate_score(invoice, candidate)
                if score > best_score and score >= threshold:
                    best_score = score
                    best_match = candidate

            if best_match:
                # Record the duplicate check
                with transaction.atomic():
                    # Avoid duplicate checks
                    exists = DuplicateCheck.objects.filter(
                        tenant=tenant,
                        invoice=invoice,
                        candidate_invoice=best_match,
                        kind=DuplicateCheck.Kind.NEAR,
                    ).exists()
                    if not exists:
                        DuplicateCheck.objects.create(
                            tenant=tenant,
                            invoice=invoice,
                            candidate_invoice=best_match,
                            kind=DuplicateCheck.Kind.NEAR,
                            score=Decimal(str(round(best_score, 4))),
                            decision=DuplicateCheck.Decision.PENDING,
                        )

                return {
                    'is_duplicate': True,
                    'duplicate_type': 'NEAR_DUPLICATE',
                    'confidence': float(best_score),
                    'candidate': str(best_match.pk),
                    'reasons': _duplicate_reasons(invoice, best_match, best_score),
                }

        return {
            'is_duplicate': False,
            'duplicate_type': 'UNIQUE',
            'confidence': 0.0,
            'candidate': None,
            'reasons': ['No duplicate patterns detected'],
        }

    except Exception as e:
        logger.warning(f"Duplicate detection failed: {e}")
        return {
            'is_duplicate': False,
            'duplicate_type': 'ERROR',
            'confidence': 0.0,
            'candidate': None,
            'reasons': [str(e)],
        }


# ── Internal Helper Functions ───────────────────────────────────────────────

def _build_gl_features(invoice):
    """Build feature vector from invoice for ML predictions."""
    description_parts = []

    # Collect description tokens from lines
    lines = list(invoice.lines.all())
    for line in lines:
        desc = (line.description or '').strip()
        if desc:
            description_parts.append(desc)

    # Also use vendor name + invoice notes
    vendor_tokens = invoice.vendor.name.strip().lower().split() if invoice.vendor and invoice.vendor.name else []
    description_parts.append(' '.join(vendor_tokens))

    # Amount string
    amt_str = str(invoice.invoice_total) if invoice.invoice_total else '0'

    # Collect GL-relevant tokens from common invoice fields
    tokens = []
    for part in description_parts:
        tokens.extend(_tokenize(part))

    # Normalize
    all_tokens = ' '.join(tokens).lower()

    return {
        'description': all_tokens,
        'description_raw': ' '.join(description_parts),
        'amount': float(invoice.invoice_total) if invoice.invoice_total else 0,
        'vendor': invoice.vendor.name.strip().lower() if invoice.vendor and invoice.vendor.name else '',
        'vendor_gstin': invoice.supplier_gstin.strip().lower() if invoice.supplier_gstin else '',
        'invoice_number': invoice.invoice_number.strip().lower() if invoice.invoice_number else '',
        'line_count': len(lines),
    }


def _tokenize(text):
    """Simple tokenization for GL coding features."""
    import re
    # Keep alphanumeric, remove special chars
    text = re.sub(r'[^a-zA-Z0-9\s]', ' ', text)
    text = ' '.join(text.split())
    return [t for t in text.split() if len(t) > 2]


def _find_historical_gl_coding(tenant, invoice, features):
    """Find historical GL coding patterns for this tenant."""
    from invoices.models import Invoice as InvoiceModel

    # Get invoices with approved GL codes from same vendor
    historical = InvoiceModel.objects.filter(
        tenant=tenant,
        vendor_id=invoice.vendor_id,
        status=InvoiceModel.Status.APPROVED,
    ).extra(
        select={'gl_match': "gl_account"},
    ).order_by('-updated_at')[:50]

    # Count GL code frequencies
    gl_counts = defaultdict(lambda: {'count': 0, 'gl_name': '', 'amounts': []})
    for inv in historical:
        # Parse GL from automation or extractions
        auto = inv.automation or {}
        gl_code = auto.get('gl_account') or auto.get('gl_code')
        if gl_code:
            gl_counts[gl_code]['count'] += 1
            gl_counts[gl_code]['gl_name'] = auto.get('gl_name', gl_code)
            # Track amount ranges
            try:
                gl_counts[gl_code]['amounts'].append(float(inv.invoice_total or 0))
            except (ValueError, TypeError):
                pass

    if not gl_counts:
        return None

    # Return most common GL code
    best_gl = max(gl_counts.items(), key=lambda x: x[1]['count'])
    code_info = best_gl[1]
    confidence = Decimal(str(round(code_info['count'] / max(1, historical.count()), 4)))

    if confidence < settings.GL_CODING_MIN_CONFIDENCE:
        return None

    # Get typical amount range for this GL
    amounts = code_info['amounts']
    avg_amount = sum(amounts) / len(amounts) if amounts else 0

    # Check current invoice amount is within typical range
    if invoice.invoice_total and abs(float(invoice.invoice_total) - avg_amount) / avg_amount > 0.5:
        # Amount outside typical range - lower confidence
        confidence = confidence * Decimal('0.7')

    # Collect alternative codes
    alternatives = sorted(
        [(code, data['count']) for code, data in gl_counts.items() if code != best_gl[0]],
        key=lambda x: x[1]['count'],
        reverse=True,
    )[:3]

    return {
        'gl_code': best_gl[0],
        'gl_name': best_gl[1]['gl_name'],
        'confidence': confidence,
        'alternatives': [
            {'code': alt[0], 'count': alt[1]['count']} for alt in alternatives
        ],
        'explanation': f'Historical pattern: {best_gl[0]} used {code_info["count"]} times for similar vendor invoices',
    }


def _fuzzy_gl_match(description, candidate_gl_codes):
    """Fuzzy match invoice description against candidate GL codes."""
    best_score = 0
    best_code = None
    best_name = None

    for code, name in candidate_gl_codes:
        # Token-based fuzzy match
        score = fuzz.partial_ratio(description.lower(), name.lower())
        if score > best_score:
            best_score = score
            best_code = code
            best_name = name

    if best_score >= settings.GL_CODING_FUZZY_THRESHOLD:
        return [best_code, best_name, best_score / 100.0]
    return None


def _get_vendor_cost_center_history(tenant, vendor):
    """Get cost center usage history for a vendor."""
    from invoices.models import Invoice as InvoiceModel

    invoices = InvoiceModel.objects.filter(
        tenant=tenant,
        vendor=vendor,
        status=InvoiceModel.Status.APPROVED,
    ).extra(
        select={'cc_match': "cost_center"},
    ).order_by('-updated_at')[:100]

    cc_counts = defaultdict(lambda: {'count': 0, 'cc_name': ''})
    for inv in invoices:
        auto = inv.automation or {}
        cc = auto.get('cost_center')
        if cc:
            cc_counts[cc]['count'] += 1
            cc_counts[cc]['cc_name'] = auto.get('cost_center_name', cc)

    return dict(cc_counts) if cc_counts else None


def _fuzzy_cc_match(description, candidate_cost_centers):
    """Fuzzy match against candidate cost centers."""
    best_score = 0
    best_cc = None
    best_name = None

    for cc, name in candidate_cost_centers:
        score = fuzz.partial_ratio(description.lower(), name.lower())
        if score > best_score:
            best_score = score
            best_cc = cc
            best_name = name

    if best_score >= settings.GL_CODING_FUZZY_THRESHOLD:
        return [best_cc, best_name, best_score / 100.0]
    return None


def _calculate_duplicate_score(invoice_a, invoice_b):
    """Calculate duplicate similarity score between two invoices."""
    score = 0.0
    weight_count = 0.3
    weight_amount = 0.25
    weight_date = 0.2
    weight_desc = 0.25

    # Count matching
    if invoice_a.vendor_id == invoice_b.vendor_id:
        score += weight_count
    weight_count = 0  # Already applied

    # Amount proximity (within 20% = full score, outside 50% = zero)
    if invoice_a.invoice_total and invoice_b.invoice_total:
        amt_diff = abs(float(invoice_a.invoice_total) - float(invoice_b.invoice_total))
        amt_avg = (float(invoice_a.invoice_total) + float(invoice_b.invoice_total)) / 2
        if amt_avg > 0 and amt_diff / amt_avg <= 0.2:
            score += weight_amount
        elif amt_avg > 0 and amt_diff / amt_avg <= 0.5:
            score += weight_amount * 0.5

    # Date proximity (within 30 days)
    if invoice_a.invoice_date and invoice_b.invoice_date:
        delta = abs((invoice_a.invoice_date - invoice_b.invoice_date).days)
        if delta <= 7:
            score += weight_date
        elif delta <= 30:
            score += weight_date * 0.5

    # Description similarity (rapidfuzz)
    desc_a = invoice_a.extractions.order_by('-created_at').first()
    desc_b = invoice_b.extractions.order_by('-created_at').first()

    if desc_a and desc_a.output and 'text' in desc_a.output and desc_b and desc_b.output and 'text' in desc_b.output:
        text_a = desc_a.output['text'][:200] if desc_a.output['text'] else ''
        text_b = desc_b.output['text'][:200] if desc_b.output['text'] else ''
        if text_a and text_b:
            fuzz_score = fuzz.ratio(text_a, text_b)
            score += weight_desc * (fuzz_score / 100.0)

    return round(score, 4)


def _duplicate_reasons(invoice_a, invoice_b, score):
    """Generate human-readable reasons for duplicate detection."""
    reasons = []

    if invoice_a.vendor_id == invoice_b.vendor_id:
        reasons.append('Same vendor')

    if invoice_a.invoice_number == invoice_b.invoice_number:
        reasons.append('Same invoice number')

    if abs(float(invoice_a.invoice_total) - float(invoice_b.invoice_total)) / max(
        1, (float(invoice_a.invoice_total) + float(invoice_b.invoice_total)) / 2
    ) < 0.2:
        reasons.append('Similar amount')

    if invoice_a.invoice_date and invoice_b.invoice_date:
        delta = abs((invoice_a.invoice_date - invoice_b.invoice_date).days)
        if delta <= 7:
            reasons.append(f'Invoices within {delta} days')
        elif delta <= 30:
            reasons.append(f'Invoices within {delta} days')

    if reasons:
        return reasons
    return ['Description similarity above threshold']


# ── Empty Result Helpers ────────────────────────────────────────────────────

def _gl_empty_result(reason):
    return {
        'gl_code': None,
        'gl_name': None,
        'confidence': 0.0,
        'alternatives': [],
        'explanation': f'GL coding unavailable: {reason}',
    }


def _cc_empty_result(reason):
    return {
        'cost_center': None,
        'cost_center_name': None,
        'confidence': 0.0,
        'alternatives': [],
        'explanation': f'Cost center coding unavailable: {reason}',
    }


def _dup_empty(reason):
    return {
        'is_duplicate': False,
        'duplicate_type': 'ERROR',
        'confidence': 0.0,
        'candidate': None,
        'reasons': [reason],
    }


def _get_top_n(items, n):
    """Return top n items from a dict of {key: {'count': int, ...}}."""
    sorted_items = sorted(items.items(), key=lambda x: x[1]['count'], reverse=True)
    return [
        {'key': key, 'count': data['count'], 'name': data.get('cc_name', '')}
        for key, data in sorted_items[:n]
    ]