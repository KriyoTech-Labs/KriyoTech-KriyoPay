"""Audited reconciliation approval / rejection (separate from the rule match outcome)."""

from django.db import transaction
from django.utils import timezone

from exceptions_app.models import InvoiceException
from invoices.models import Invoice
from invoices.policies import InvoiceStateConflict, ensure_invoice_editable
from rule_reconciliation.models import RuleReconciliation

from . import reconciliation_audit_service as audit


class ApprovalError(ValueError):
    pass


def _blocking_open_exceptions(reconciliation):
    return InvoiceException.objects.filter(
        tenant=reconciliation.tenant,
        invoice=reconciliation.invoice,
        blocking=True,
        status__in=[InvoiceException.Status.OPEN, InvoiceException.Status.ASSIGNED],
    )


def _lock_for_decision(tenant, reconciliation):
    if reconciliation.tenant_id != tenant.pk or not reconciliation.invoice_id:
        raise ApprovalError('Reconciliation not found in this workspace.')
    invoice = Invoice.objects.select_for_update().get(pk=reconciliation.invoice_id, tenant=tenant)
    try:
        ensure_invoice_editable(invoice)
    except InvoiceStateConflict as exc:
        raise ApprovalError(str(exc.detail)) from exc
    return RuleReconciliation.objects.select_for_update().get(pk=reconciliation.pk, tenant=tenant)


@transaction.atomic
def submit_for_approval(tenant, actor, reconciliation):
    reconciliation = _lock_for_decision(tenant, reconciliation)
    if reconciliation.status not in {
        RuleReconciliation.Status.MATCHED,
        RuleReconciliation.Status.PARTIALLY_MATCHED,
        RuleReconciliation.Status.UNDER_REVIEW,
    }:
        raise ApprovalError('Only matched or reviewed invoices can be submitted for approval.')
    if _blocking_open_exceptions(reconciliation).exists():
        raise ApprovalError('Resolve or formally override all blocking exceptions before submission.')
    reconciliation.approval_status = RuleReconciliation.ApprovalStatus.PENDING
    reconciliation.save(update_fields=['approval_status', 'updated_at'])
    audit.log_action(
        tenant,
        actor,
        'RULE_INVOICE_SUBMITTED_FOR_APPROVAL',
        reconciliation,
        {'invoice_id': str(reconciliation.invoice_id)},
    )
    return reconciliation


@transaction.atomic
def approve_reconciliation(tenant, actor, reconciliation, note=''):
    reconciliation = _lock_for_decision(tenant, reconciliation)
    if reconciliation.approval_status != RuleReconciliation.ApprovalStatus.PENDING:
        raise ApprovalError('Invoice must be submitted for approval before approval.')
    if _blocking_open_exceptions(reconciliation).exists():
        raise ApprovalError('Blocking exceptions must be resolved before approval.')
    now = timezone.now()
    reconciliation.status = RuleReconciliation.Status.APPROVED
    reconciliation.approval_status = RuleReconciliation.ApprovalStatus.APPROVED
    reconciliation.approved_by = actor
    reconciliation.approved_at = now
    reconciliation.approval_note = (note or '').strip()[:2000]
    reconciliation.save(update_fields=[
        'status', 'approval_status', 'approved_by', 'approved_at', 'approval_note', 'updated_at'
    ])
    Invoice.objects.filter(pk=reconciliation.invoice_id).update(
        status=Invoice.Status.APPROVED, financial_locked_at=now, updated_at=now
    )
    audit.log_decision(tenant, actor, reconciliation, 'APPROVED', reconciliation.approval_note)
    return reconciliation


@transaction.atomic
def reject_reconciliation(tenant, actor, reconciliation, reason=''):
    reconciliation = _lock_for_decision(tenant, reconciliation)
    if reconciliation.approval_status != RuleReconciliation.ApprovalStatus.PENDING:
        raise ApprovalError('Invoice must be submitted for approval before rejection.')
    reason = (reason or '').strip()
    if not reason:
        raise ApprovalError('A rejection reason is required.')
    now = timezone.now()
    reconciliation.status = RuleReconciliation.Status.REJECTED
    reconciliation.approval_status = RuleReconciliation.ApprovalStatus.REJECTED
    reconciliation.rejected_by = actor
    reconciliation.rejected_at = now
    reconciliation.rejection_reason = reason[:2000]
    reconciliation.save(update_fields=[
        'status', 'approval_status', 'rejected_by', 'rejected_at', 'rejection_reason', 'updated_at'
    ])
    Invoice.objects.filter(pk=reconciliation.invoice_id).update(status=Invoice.Status.REJECTED, updated_at=now)
    audit.log_decision(tenant, actor, reconciliation, 'REJECTED', reason)
    return reconciliation
