"""Exception management with audited manual resolutions and overrides."""

from django.db import transaction
from django.utils import timezone

from exceptions_app.models import InvoiceException

from rule_reconciliation.models import RuleReconciliation

from . import reconciliation_audit_service as audit

RESOLUTION_ACTIONS = {
    'ACCEPT_VARIANCE',
    'CORRECT_AND_RERUN',
    'REJECT',
    'MARK_FALSE_POSITIVE',
}


class ExceptionResolutionError(ValueError):
    pass


@transaction.atomic
def assign_exception(tenant, actor, exception, assignee):
    """Assign an exception to an authorized reviewer."""
    if exception.tenant_id != tenant.pk:
        raise ExceptionResolutionError('Exception not found in this workspace.')
    if assignee and not assignee.memberships.filter(tenant=tenant, is_active=True).exists():
        raise ExceptionResolutionError('Assignee is not an active member of this workspace.')
    exception.assigned_to = assignee
    if exception.status == InvoiceException.Status.OPEN:
        exception.status = InvoiceException.Status.ASSIGNED
    exception.save(update_fields=['assigned_to', 'status'])
    audit.log_action(
        tenant,
        actor,
        'RULE_EXCEPTION_ASSIGNED',
        exception,
        {'assigned_to': str(assignee.pk) if assignee else None, 'code': exception.code},
    )
    return exception


@transaction.atomic
def resolve_exception(tenant, actor, exception, action, note, assign_to=None):
    """Resolve/override a rule exception with mandatory justification and audit log."""
    if exception.tenant_id != tenant.pk:
        raise ExceptionResolutionError('Exception not found in this workspace.')
    if action not in RESOLUTION_ACTIONS:
        raise ExceptionResolutionError(f'Invalid resolution action: {action}')
    if not (note or '').strip():
        raise ExceptionResolutionError('A written justification is required to resolve or override an exception.')
    if exception.status in {InvoiceException.Status.RESOLVED, InvoiceException.Status.OVERRIDDEN}:
        raise ExceptionResolutionError('This exception is already resolved.')

    if assign_to:
        exception.assigned_to = assign_to
    exception.resolution_action = action
    exception.resolution_note = note.strip()[:2000]
    exception.override_reason = note.strip()[:2000] if action in {'ACCEPT_VARIANCE', 'REJECT'} else ''
    exception.status = (
        InvoiceException.Status.OVERRIDDEN
        if action in {'ACCEPT_VARIANCE', 'REJECT'}
        else InvoiceException.Status.RESOLVED
    )
    exception.resolved_at = timezone.now()
    if not exception.description:
        exception.description = exception.code
    exception.save()

    reconciliation = RuleReconciliation.objects.filter(invoice=exception.invoice, tenant=tenant).first()
    if reconciliation:
        if action == 'REJECT':
            reconciliation.status = RuleReconciliation.Status.REJECTED
            reconciliation.approval_status = RuleReconciliation.ApprovalStatus.REJECTED
            reconciliation.rejected_by = actor
            reconciliation.rejected_at = timezone.now()
            reconciliation.rejection_reason = note.strip()[:2000]
            reconciliation.save(update_fields=[
                'status', 'approval_status', 'rejected_by', 'rejected_at', 'rejection_reason', 'updated_at'
            ])
        elif action == 'CORRECT_AND_RERUN':
            reconciliation.status = RuleReconciliation.Status.PENDING_RECONCILIATION
            reconciliation.save(update_fields=['status', 'updated_at'])
        elif action == 'ACCEPT_VARIANCE':
            reconciliation.status = RuleReconciliation.Status.UNDER_REVIEW
            reconciliation.save(update_fields=['status', 'updated_at'])

    audit.log_exception_resolution(tenant, actor, exception, action, exception.resolution_note)
    return exception
