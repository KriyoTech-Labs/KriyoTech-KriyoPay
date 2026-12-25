"""Shared result structure for deterministic rule functions."""

from .normalization import decimal_str


def check(rule_code, status, expected='', actual='', difference='', tolerance='', message='', severity='HIGH', evidence=None, exception_code=None):
    """Return a plain dict consumed by the reconciliation orchestrator."""
    return {
        'rule_code': rule_code,
        'status': status,  # PASS / FAIL / WARN / SKIP
        'severity': severity,
        'expected': str(expected),
        'actual': str(actual),
        'difference': str(difference),
        'tolerance': str(tolerance),
        'message': message,
        'evidence': evidence or {},
        'exception_code': exception_code,
    }


def amount(expected, actual, amount_tolerance, percent_tolerance):
    from .normalization import within_tolerance

    passed, diff, allowed = within_tolerance(expected, actual, amount_tolerance, percent_tolerance)
    return passed, decimal_str(diff), decimal_str(allowed)
