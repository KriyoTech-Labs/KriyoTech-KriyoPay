"""Deterministic normalization and Decimal arithmetic helpers."""

import re
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

GSTIN_RE = re.compile(r'^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$')
MONEY = Decimal('0.01')
QTY = Decimal('0.000001')
ZERO = Decimal('0')


def normalize_gstin(value):
    """Uppercase and strip all whitespace/punctuation from a GSTIN."""
    if value is None:
        return ''
    return re.sub(r'[^0-9A-Za-z]', '', str(value)).upper()


def is_valid_gstin(value):
    return bool(GSTIN_RE.match(normalize_gstin(value)))


def normalize_invoice_number(value):
    """Normalize case and whitespace while keeping meaningful alphanumerics."""
    if value is None:
        return ''
    return re.sub(r'[\s\-_/]+', '', str(value).strip()).upper()


def normalize_text(value):
    if value is None:
        return ''
    return ' '.join(str(value).strip().split()).casefold()


def to_decimal(value, default=ZERO):
    if value is None or value == '':
        return default
    try:
        if isinstance(value, Decimal):
            parsed = value
        else:
            cleaned = re.sub(r'^(?:INR|Rs\.?)\s*', '', str(value).strip(), flags=re.I)
            cleaned = re.sub(r'[₹,\s]', '', cleaned).replace('−', '-')
            if cleaned.startswith('(') and cleaned.endswith(')'):
                cleaned = '-' + cleaned[1:-1]
            parsed = Decimal(cleaned)
        return parsed if parsed.is_finite() else default
    except (InvalidOperation, ValueError, TypeError):
        return default


def money(value):
    return to_decimal(value).quantize(MONEY, rounding=ROUND_HALF_UP)


def quantity(value):
    return to_decimal(value).quantize(QTY, rounding=ROUND_HALF_UP)


def within_tolerance(expected, actual, amount_tolerance=ZERO, percent_tolerance=ZERO):
    """Return (passed, difference, tolerance) using Decimal-only arithmetic."""
    exp = to_decimal(expected)
    act = to_decimal(actual)
    diff = act - exp
    allowed = max(
        to_decimal(amount_tolerance),
        abs(exp) * to_decimal(percent_tolerance) / Decimal('100'),
    )
    return abs(diff) <= allowed, diff, allowed


def decimal_str(value):
    return str(money(value)) if value is not None else ''
