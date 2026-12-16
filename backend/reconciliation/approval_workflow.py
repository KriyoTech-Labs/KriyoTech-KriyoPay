"""Reconciliation approval workflow service.

Provides configurable multi-step approval workflows for reconciliation
exceptions, duplicate clusters, spend leakage signals, and vendor statement
discrepancies.
"""

from decimal import Decimal
from datetime import timedelta

from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from audit.models import AuditLog
from accounts.models import Membership, User
from exceptions_app.models import InvoiceException
from invoices.models import Invoice

from .models import (
    DuplicateCluster,
    PaymentReconciliation,
    ReconciliationApprovalDecision,
    ReconciliationApprovalInstance,
    ReconciliationApprovalStep,
    ReconciliationApprovalWorkflow,
    ReconciliationMatch,
    SpendLeakageSignal,
    VendorStatementReconciliation,
)


def get_applicable_workflow(tenant, trigger, amount=None, branch=None, exception_code=None):
    """Find the applicable approval workflow for a given trigger."""
    workflows = ReconciliationApprovalWorkflow.objects.filter(
        tenant=tenant,
        is_active=True,
        trigger=trigger
    )

    if branch:
        workflows = workflows.filter(Q(branch=branch) | Q(branch__isnull=True))

    # Filter by trigger conditions
    filtered = []
    for wf in workflows.select_related('branch'):
        conditions = wf.trigger_conditions or {}
        match = True

        if amount is not None and 'min_amount' in conditions:
            if amount < Decimal(str(conditions['min_amount'])):
                match = False

        if amount is not None and 'max_amount' in conditions:
            if amount > Decimal(str(conditions['max_amount'])):
                match = False

        if exception_code and 'exception_codes' in conditions:
            if exception_code not in conditions['exception_codes']:
                match = False

        if match:
            filtered.append(wf)

    # Sort by priority (branch-specific first, then by creation date)
    filtered.sort(key=lambda w: (w.branch_id is None, w.created_at))
    return filtered[0] if filtered else None


def start_approval_workflow(
    tenant,
    trigger,
    actor,
    amount=Decimal('0'),
    exception=None,
    reconciliation_match=None,
    vendor_statement_reconciliation=None,
    payment_reconciliation=None,
    duplicate_cluster=None,
    spend_leakage=None,
    branch=None
):
    """Start an approval workflow for a reconciliation-related item."""
    workflow = get_applicable_workflow(tenant, trigger, amount=amount, branch=branch,
                                       exception_code=exception.code if exception else None)

    if not workflow:
        return None

    # Get first step
    first_step = workflow.steps.order_by('sequence').first()
    if not first_step:
        return None

    # Calculate due date
    due_at = timezone.now() + timedelta(hours=first_step.sla_hours)

    with transaction.atomic():
        instance = ReconciliationApprovalInstance.objects.create(
            tenant=tenant,
            workflow=workflow,
            exception=exception,
            reconciliation_match=reconciliation_match,
            vendor_statement_reconciliation=vendor_statement_reconciliation,
            payment_reconciliation=payment_reconciliation,
            duplicate_cluster=duplicate_cluster,
            spend_leakage=spend_leakage,
            status=ReconciliationApprovalInstance.Status.IN_PROGRESS,
            current_step=first_step,
            amount=amount,
            priority='HIGH' if amount > Decimal('100000') else 'MEDIUM',
            due_at=due_at,
            created_by=actor,
        )

        # Assign to step assignee or find users with the role
        assignee = _get_step_assignee(first_step, tenant, branch)
        if assignee:
            # In a real implementation, this would create a notification/task
            pass

    # Audit log
    AuditLog.objects.create(
        tenant=tenant,
        branch=branch,
        actor=actor,
        action='APPROVAL_STARTED',
        object_type='ReconciliationApprovalInstance',
        object_id=str(instance.id),
        metadata={
            'workflow': workflow.name,
            'trigger': trigger,
            'amount': str(amount),
            'first_step': first_step.role,
        },
    )

    return instance


def _get_step_assignee(step, tenant, branch=None):
    """Get the assignee for a workflow step."""
    if step.assignee:
        return step.assignee

    # Find users with the required role in the tenant/branch
    role_mapping = {
        ReconciliationApprovalStep.Role.FINANCE_EXECUTIVE: [Membership.Role.FINANCE],
        ReconciliationApprovalStep.Role.ACCOUNTS_MANAGER: [Membership.Role.FINANCE, Membership.Role.APPROVER],
        ReconciliationApprovalStep.Role.FINANCE_CONTROLLER: [Membership.Role.FINANCE, Membership.Role.OWNER],
        ReconciliationApprovalStep.Role.CFO: [Membership.Role.OWNER],
        ReconciliationApprovalStep.Role.ADMIN: [Membership.Role.OWNER, Membership.Role.ADMIN],
        ReconciliationApprovalStep.Role.VENDOR_MANAGER: [Membership.Role.FINANCE, Membership.Role.APPROVER],
    }

    allowed_roles = role_mapping.get(step.role, [Membership.Role.FINANCE])

    queryset = User.objects.filter(
        memberships__tenant=tenant,
        memberships__role__in=allowed_roles,
        memberships__is_active=True,
    ).distinct()

    if branch:
        queryset = queryset.filter(
            Q(memberships__branchmembership__branch=branch) |
            Q(memberships__branch_scope_enabled=False)
        ).distinct()

    return queryset.first()


def process_approval_decision(instance, step, decision, actor, comments=''):
    """Process an approval decision at a workflow step."""
    if instance.status not in [ReconciliationApprovalInstance.Status.PENDING, ReconciliationApprovalInstance.Status.IN_PROGRESS]:
        raise ValueError(f'Instance is not in a pending state: {instance.status}')

    if instance.current_step != step:
        raise ValueError('This step is not the current step for this instance')

    with transaction.atomic():
        # Record decision
        ReconciliationApprovalDecision.objects.create(
            tenant=instance.tenant,
            instance=instance,
            step=step,
            decision=decision,
            comments=comments,
            decided_by=actor,
        )

        # Determine next action
        if decision == ReconciliationApprovalStep.Decision.APPROVE:
            _handle_approval(instance, step, actor)
        elif decision == ReconciliationApprovalStep.Decision.REJECT:
            _handle_rejection(instance, step, actor, comments)
        elif decision == ReconciliationApprovalStep.Decision.REQUEST_INFO:
            _handle_info_request(instance, step, actor, comments)
        elif decision == ReconciliationApprovalStep.Decision.ESCALATE:
            _handle_escalation(instance, step, actor, comments)

    # Audit log
    AuditLog.objects.create(
        tenant=instance.tenant,
        branch=instance.exception.branch if instance.exception else
               instance.reconciliation_match.branch if instance.reconciliation_match else
               instance.vendor_statement_reconciliation.branch if instance.vendor_statement_reconciliation else
               instance.payment_reconciliation.branch if instance.payment_reconciliation else
               instance.duplicate_cluster.primary_invoice.branch if instance.duplicate_cluster else
               instance.spend_leakage.invoice.branch if instance.spend_leakage else None,
        actor=actor,
        action='APPROVAL_DECIDED',
        object_type='ReconciliationApprovalInstance',
        object_id=str(instance.id),
        metadata={
            'step': step.role,
            'decision': decision,
            'comments': comments,
        },
    )

    return instance


def _handle_approval(instance, step, actor):
    """Handle approval decision - move to next step or complete."""
    # Check if all required approvals for this step are met
    approvals_count = instance.decisions.filter(
        step=step, decision=ReconciliationApprovalStep.Decision.APPROVE
    ).count()

    if approvals_count >= step.required_approvals:
        # Move to next step
        next_step = instance.workflow.steps.filter(sequence__gt=step.sequence).order_by('sequence').first()

        if next_step:
            instance.current_step = next_step
            instance.due_at = timezone.now() + timedelta(hours=next_step.sla_hours)
            instance.status = ReconciliationApprovalInstance.Status.IN_PROGRESS
            instance.save(update_fields=['current_step', 'due_at', 'status', 'updated_at'])

            # Notify next step assignee
            assignee = _get_step_assignee(next_step, instance.tenant)
            if assignee:
                _notify_assignee(assignee, instance, next_step)
        else:
            # Workflow complete - apply final approval
            instance.status = ReconciliationApprovalInstance.Status.APPROVED
            instance.completed_at = timezone.now()
            instance.save(update_fields=['status', 'completed_at', 'updated_at'])
            _apply_final_approval(instance, actor)
    else:
        # Still waiting for more approvals at this step
        instance.save(update_fields=['updated_at'])


def _handle_rejection(instance, step, actor, comments):
    """Handle rejection decision."""
    instance.status = ReconciliationApprovalInstance.Status.REJECTED
    instance.completed_at = timezone.now()
    instance.save(update_fields=['status', 'completed_at', 'updated_at'])

    # Apply rejection to the underlying object
    _apply_rejection(instance, actor, comments)


def _handle_info_request(instance, step, actor, comments):
    """Handle request for more information."""
    instance.status = ReconciliationApprovalInstance.Status.PENDING
    instance.save(update_fields=['status', 'updated_at'])

    # Notify the creator/requester
    if instance.created_by:
        _notify_user(instance.created_by, {
            'type': 'INFO_REQUESTED',
            'instance_id': str(instance.id),
            'step': step.role,
            'comments': comments,
        })


def _handle_escalation(instance, step, actor, comments):
    """Handle escalation to next level."""
    # Check if there's an explicit escalation step
    if step.escalation_step:
        instance.current_step = step.escalation_step
        instance.due_at = timezone.now() + timedelta(hours=step.escalation_step.sla_hours)
        instance.status = ReconciliationApprovalInstance.Status.ESCALATED
        instance.save(update_fields=['current_step', 'due_at', 'status', 'updated_at'])

        assignee = _get_step_assignee(step.escalation_step, instance.tenant)
        if assignee:
            _notify_assignee(assignee, instance, step.escalation_step, escalated=True)
    else:
        # Find next higher role
        role_hierarchy = [
            ReconciliationApprovalStep.Role.FINANCE_EXECUTIVE,
            ReconciliationApprovalStep.Role.ACCOUNTS_MANAGER,
            ReconciliationApprovalStep.Role.FINANCE_CONTROLLER,
            ReconciliationApprovalStep.Role.CFO,
            ReconciliationApprovalStep.Role.ADMIN,
        ]

        try:
            current_idx = role_hierarchy.index(step.role)
            if current_idx + 1 < len(role_hierarchy):
                next_role = role_hierarchy[current_idx + 1]
                next_step = instance.workflow.steps.filter(role=next_role).first()
                if next_step:
                    instance.current_step = next_step
                    instance.due_at = timezone.now() + timedelta(hours=next_step.sla_hours)
                    instance.status = ReconciliationApprovalInstance.Status.ESCALATED
                    instance.save(update_fields=['current_step', 'due_at', 'status', 'updated_at'])

                    assignee = _get_step_assignee(next_step, instance.tenant)
                    if assignee:
                        _notify_assignee(assignee, instance, next_step, escalated=True)
        except ValueError:
            pass  # Role not in hierarchy


def _apply_final_approval(instance, actor):
    """Apply the final approval to the underlying object."""
    if instance.exception:
        instance.exception.status = InvoiceException.Status.RESOLVED
        instance.exception.resolved_at = timezone.now()
        instance.exception.resolution_note = f'Approved via workflow: {instance.workflow.name}'
        instance.exception.save(update_fields=['status', 'resolved_at', 'resolution_note'])

    elif instance.reconciliation_match:
        instance.reconciliation_match.decision = ReconciliationMatch.Decision.APPROVED
        instance.reconciliation_match.decision_by = actor
        instance.reconciliation_match.decision_at = timezone.now()
        instance.reconciliation_match.decision_note = f'Approved via workflow: {instance.workflow.name}'
        instance.reconciliation_match.save(update_fields=['decision', 'decision_by', 'decision_at', 'decision_note'])

        # Update invoice status if needed
        invoice = instance.reconciliation_match.invoice
        if invoice.status == Invoice.Status.REVIEW_REQUIRED:
            invoice.status = Invoice.Status.APPROVAL_PENDING
            invoice.save(update_fields=['status', 'updated_at'])

    elif instance.vendor_statement_reconciliation:
        # Mark vendor statement as reconciled
        from phase3.models import SupplierStatement
        SupplierStatement.objects.filter(pk=instance.vendor_statement_reconciliation.supplier_statement_id).update(
            status='RECONCILED'
        )

    elif instance.payment_reconciliation:
        instance.payment_reconciliation.outcome = PaymentReconciliation.Outcome.FULLY_MATCHED
        instance.payment_reconciliation.save(update_fields=['outcome', 'updated_at'])

    elif instance.duplicate_cluster:
        instance.duplicate_cluster.status = DuplicateCluster.Status.CONFIRMED_DUPLICATE
        instance.duplicate_cluster.reviewed_by = actor
        instance.duplicate_cluster.reviewed_at = timezone.now()
        instance.duplicate_cluster.save(update_fields=['status', 'reviewed_by', 'reviewed_at', 'updated_at'])

        # Update duplicate checks
        for member in instance.duplicate_cluster.members.all():
            from invoices.models import DuplicateCheck
            DuplicateCheck.objects.filter(
                tenant=instance.tenant,
                invoice=instance.duplicate_cluster.primary_invoice,
                candidate_invoice=member.invoice
            ).update(
                decision=DuplicateCheck.Decision.CONFIRM_DUPLICATE,
                decided_by=actor,
                decided_at=timezone.now()
            )

    elif instance.spend_leakage:
        instance.spend_leakage.status = SpendLeakageSignal.Status.ACCEPTED
        instance.spend_leakage.decision_by = actor
        instance.spend_leakage.decision_at = timezone.now()
        instance.spend_leakage.save(update_fields=['status', 'decision_by', 'decision_at', 'updated_at'])


def _apply_rejection(instance, actor, comments):
    """Apply rejection to the underlying object."""
    if instance.exception:
        instance.exception.status = InvoiceException.Status.OVERRIDDEN
        instance.exception.override_reason = comments or 'Rejected via approval workflow'
        instance.exception.save(update_fields=['status', 'override_reason'])

    elif instance.reconciliation_match:
        instance.reconciliation_match.decision = ReconciliationMatch.Decision.REJECTED
        instance.reconciliation_match.decision_by = actor
        instance.reconciliation_match.decision_at = timezone.now()
        instance.reconciliation_match.decision_note = comments or 'Rejected via approval workflow'
        instance.reconciliation_match.save(update_fields=['decision', 'decision_by', 'decision_at', 'decision_note'])

    elif instance.duplicate_cluster:
        instance.duplicate_cluster.status = DuplicateCluster.Status.FALSE_POSITIVE
        instance.duplicate_cluster.reviewed_by = actor
        instance.duplicate_cluster.reviewed_at = timezone.now()
        instance.duplicate_cluster.review_note = comments
        instance.duplicate_cluster.save(update_fields=['status', 'reviewed_by', 'reviewed_at', 'review_note', 'updated_at'])

    elif instance.spend_leakage:
        instance.spend_leakage.status = SpendLeakageSignal.Status.DISMISSED
        instance.spend_leakage.decision_by = actor
        instance.spend_leakage.decision_at = timezone.now()
        instance.spend_leakage.note = comments
        instance.spend_leakage.save(update_fields=['status', 'decision_by', 'decision_at', 'note', 'updated_at'])


def _notify_assignee(assignee, instance, step, escalated=False):
    """Send notification to step assignee (placeholder for notification system)."""
    # This would integrate with the notifications app
    pass


def _notify_user(user, payload):
    """Send notification to user (placeholder for notification system)."""
    pass


def check_approval_escalations():
    """Check for overdue approval instances and escalate."""
    overdue = ReconciliationApprovalInstance.objects.filter(
        status__in=[ReconciliationApprovalInstance.Status.PENDING, ReconciliationApprovalInstance.Status.IN_PROGRESS],
        due_at__lt=timezone.now()
    ).select_related('workflow', 'current_step')

    escalated_count = 0
    for instance in overdue:
        step = instance.current_step
        if step and step.escalation_step:
            _handle_escalation(instance, step, None, 'Auto-escalated due to SLA breach')
            escalated_count += 1

    return escalated_count


def create_default_workflows(tenant, actor=None):
    """Create default approval workflows for a new tenant."""
    workflows_data = [
        {
            'name': 'Low Confidence Match Review',
            'description': 'Review matches with low ML confidence',
            'trigger': ReconciliationApprovalWorkflow.Trigger.LOW_CONFIDENCE,
            'trigger_conditions': {'min_amount': '1000'},
            'steps': [
                {'role': 'FINANCE_EXECUTIVE', 'sequence': 1, 'sla_hours': 24, 'required_approvals': 1},
                {'role': 'ACCOUNTS_MANAGER', 'sequence': 2, 'sla_hours': 24, 'required_approvals': 1},
            ]
        },
        {
            'name': 'Blocking Exception Approval',
            'description': 'Approval for blocking reconciliation exceptions',
            'trigger': ReconciliationApprovalWorkflow.Trigger.BLOCKING_EXCEPTION,
            'trigger_conditions': {},
            'steps': [
                {'role': 'ACCOUNTS_MANAGER', 'sequence': 1, 'sla_hours': 12, 'required_approvals': 1},
                {'role': 'FINANCE_CONTROLLER', 'sequence': 2, 'sla_hours': 24, 'required_approvals': 1},
            ]
        },
        {
            'name': 'Duplicate Invoice Review',
            'description': 'Review confirmed duplicate invoices',
            'trigger': ReconciliationApprovalWorkflow.Trigger.DUPLICATE_DETECTED,
            'trigger_conditions': {'min_amount': '5000'},
            'steps': [
                {'role': 'FINANCE_EXECUTIVE', 'sequence': 1, 'sla_hours': 24, 'required_approvals': 1},
                {'role': 'ACCOUNTS_MANAGER', 'sequence': 2, 'sla_hours': 24, 'required_approvals': 1},
            ]
        },
        {
            'name': 'Spend Leakage Investigation',
            'description': 'Investigate confirmed spend leakage signals',
            'trigger': ReconciliationApprovalWorkflow.Trigger.SPEND_LEAKAGE,
            'trigger_conditions': {'min_amount': '10000'},
            'steps': [
                {'role': 'ACCOUNTS_MANAGER', 'sequence': 1, 'sla_hours': 48, 'required_approvals': 1},
                {'role': 'FINANCE_CONTROLLER', 'sequence': 2, 'sla_hours': 48, 'required_approvals': 1},
                {'role': 'CFO', 'sequence': 3, 'sla_hours': 48, 'required_approvals': 1},
            ]
        },
        {
            'name': 'Vendor Statement Discrepancy',
            'description': 'Resolve vendor statement discrepancies',
            'trigger': ReconciliationApprovalWorkflow.Trigger.VENDOR_STATEMENT_DISCREPANCY,
            'trigger_conditions': {'min_amount': '50000'},
            'steps': [
                {'role': 'ACCOUNTS_MANAGER', 'sequence': 1, 'sla_hours': 48, 'required_approvals': 1},
                {'role': 'FINANCE_CONTROLLER', 'sequence': 2, 'sla_hours': 48, 'required_approvals': 1},
            ]
        },
        {
            'name': 'Payment Discrepancy Resolution',
            'description': 'Resolve payment/bank reconciliation discrepancies',
            'trigger': ReconciliationApprovalWorkflow.Trigger.PAYMENT_DISCREPANCY,
            'trigger_conditions': {'min_amount': '25000'},
            'steps': [
                {'role': 'ACCOUNTS_MANAGER', 'sequence': 1, 'sla_hours': 24, 'required_approvals': 1},
                {'role': 'FINANCE_CONTROLLER', 'sequence': 2, 'sla_hours': 24, 'required_approvals': 1},
            ]
        },
    ]

    created = []
    for wf_data in workflows_data:
        steps_data = wf_data.pop('steps')
        workflow, created_flag = ReconciliationApprovalWorkflow.objects.get_or_create(
            tenant=tenant,
            name=wf_data['name'],
            defaults={**wf_data, 'created_by': actor}
        )
        if created_flag:
            for i, step_data in enumerate(steps_data):
                ReconciliationApprovalStep.objects.create(
                    workflow=workflow,
                    sequence=step_data['sequence'],
                    role=step_data['role'],
                    sla_hours=step_data['sla_hours'],
                    required_approvals=step_data['required_approvals'],
                )
            created.append(workflow)

    return created