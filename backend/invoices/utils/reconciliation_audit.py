"""Reconciliation audit logging utilities.

Provides functions for logging reconciliation checks, discrepancies,
and corrections throughout the invoice workflow.
"""

import logging
from datetime import datetime

from django.core.exceptions import ValidationError
from django.db import transaction as db_transaction

from invoices.models import Invoice
from audit.models import AuditLog
from accounts.models import User

logger = logging.getLogger(__name__)


def log_reconciliation_check(invoice, calculated_total, invoice_total, difference,
                             user=None, action='reconciliation_check'):
    """Log a reconciliation check for an invoice.
    
    Args:
        invoice: The Invoice instance
        calculated_total: Calculated total (taxable_total + gst_total - tds_total)
        invoice_total: The invoice_total field
        difference: Calculated - invoice_total
        user: User who performed the check (optional)
        action: Action string for audit log
    """
    # Create audit log entry
    audit_kwargs = {
        'tenant': invoice.tenant,
        'action': action,
        'object_type': 'Invoice',
        'object_id': str(invoice.pk),
        'metadata': {
            'calculated_total': str(calculated_total),
            'invoice_total': str(invoice_total),
            'difference': str(difference),
            'checked_at': datetime.now().isoformat(),
        },
    }
    
    if user:
        from django.contrib.auth import get_user_model
        user_model = get_user_model()
        # Get or create actor
        try:
            audit_kwargs['actor'] = user_model.objects.get(pk=user.pk)
        except Exception:
            audit_kwargs['actor'] = None
    else:
        audit_kwargs['actor'] = None
    
    try:
        AuditLog.objects.create(**audit_kwargs)
        logger.info(f'Reconciliation check logged for invoice {invoice.pk}: '
                    f'difference={difference}')
    except Exception as e:
        logger.error(f'Failed to log reconciliation check: {e}')


def log_reconciliation_discrepancy(invoice, difference, severity='medium',
                                   user=None, details=None):
    """Log a reconciliation discrepancy for an invoice.
    
    Args:
        invoice: The Invoice instance
        difference: Calculated - invoice_total
        severity: 'low', 'medium', or 'high'
        user: User who discovered the discrepancy (optional)
        details: Additional details dict (optional)
    """
    audit_kwargs = {
        'tenant': invoice.tenant,
        'action': 'reconciliation_discrepancy',
        'object_type': 'Invoice',
        'object_id': str(invoice.pk),
        'metadata': {
            'difference': str(difference),
            'severity': severity,
            'checked_at': datetime.now().isoformat(),
        },
    }
    
    if details:
        audit_kwargs['metadata'].update(details)
    
    if user:
        from django.contrib.auth import get_user_model
        user_model = get_user_model()
        try:
            audit_kwargs['actor'] = user_model.objects.get(pk=user.pk)
        except Exception:
            audit_kwargs['actor'] = None
    else:
        audit_kwargs['actor'] = None
    
    try:
        AuditLog.objects.create(**audit_kwargs)
        logger.warning(f'Reconciliation discrepancy logged for invoice {invoice.pk}: '
                       f'difference={difference}, severity={severity}')
    except Exception as e:
        logger.error(f'Failed to log reconciliation discrepancy: {e}')


def log_reconciliation_unlock(invoice, previous_status, user, reason='Reconciliation correction'):
    """Log when an invoice is unlocked for reconciliation corrections.
    
    Args:
        invoice: The Invoice instance
        previous_status: The status before unlocking
        user: User who performed the unlock
        reason: Reason for unlock
    """
    audit_kwargs = {
        'tenant': invoice.tenant,
        'action': 'invoice_financial_unlock',
        'object_type': 'Invoice',
        'object_id': str(invoice.pk),
        'metadata': {
            'previous_status': previous_status,
            'reason': reason,
            'unlocked_at': datetime.now().isoformat(),
        },
    }
    
    if user:
        from django.contrib.auth import get_user_model
        user_model = get_user_model()
        try:
            audit_kwargs['actor'] = user_model.objects.get(pk=user.pk)
        except Exception:
            audit_kwargs['actor'] = None
    else:
        audit_kwargs['actor'] = None
    
    try:
        AuditLog.objects.create(**audit_kwargs)
        logger.info(f'Invoice financial unlock logged for invoice {invoice.pk}: '
                    f'previous_status={previous_status}, reason={reason}')
    except Exception as e:
        logger.error(f'Failed to log invoice financial unlock: {e}')


def log_reconciliation_status_change(invoice, old_status, new_status, user):
    """Log when an invoice status changes due to reconciliation.
    
    Args:
        invoice: The Invoice instance
        old_status: The status before the change
        new_status: The status after the change
        user: User who made the change
    """
    audit_kwargs = {
        'tenant': invoice.tenant,
        'action': 'invoice_status_change',
        'object_type': 'Invoice',
        'object_id': str(invoice.pk),
        'metadata': {
            'old_status': old_status,
            'new_status': new_status,
            'changed_at': datetime.now().isoformat(),
            'reason': 'reconciliation_correction',
        },
    }
    
    if user:
        from django.contrib.auth import get_user_model
        user_model = get_user_model()
        try:
            audit_kwargs['actor'] = user_model.objects.get(pk=user.pk)
        except Exception:
            audit_kwargs['actor'] = None
    else:
        audit_kwargs['actor'] = None
    
    try:
        AuditLog.objects.create(**audit_kwargs)
        logger.info(f'Invoice status change logged for invoice {invoice.pk}: '
                    f'{old_status} -> {new_status} (reason: reconciliation_correction)')
    except Exception as e:
        logger.error(f'Failed to log invoice status change: {e}')


def validate_and_log(invoice, user=None):
    """Validate invoice totals and log the result.
    
    Args:
        invoice: The Invoice instance
        user: User who performed the validation (optional)
    
    Returns:
        tuple: (is_valid, difference, message)
        - is_valid: bool indicating if totals reconcile
        - difference: float difference (calculated - invoice_total)
        - message: str description
    """
    calculated = invoice.taxable_total + invoice.gst_total - invoice.tds_total
    difference = calculated - invoice.invoice_total
    
    if abs(difference) <= 0.02:
        is_valid = True
        message = f'Totals reconcile: calculated={calculated}, invoice_total={invoice.invoice_total}'
    else:
        is_valid = False
        message = f'Totals do not reconcile: calculated={calculated}, invoice_total={invoice.invoice_total}, '
        message += f'difference={difference}'
    
    # Log the validation
    log_reconciliation_check(
        invoice=invoice,
        calculated_total=calculated,
        invoice_total=invoice.invoice_total,
        difference=difference,
        user=user,
        action='invoice_total_validation',
    )
    
    return is_valid, difference, message