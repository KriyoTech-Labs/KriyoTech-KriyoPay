import logging

from django.db import transaction
from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from accounts.models import Membership
from audit.models import AuditLog
from .models import HREmployee, HRLeaveRequest, HROnboardingPlan, HROffboardingPlan, WorkflowEvent
from .notifications import notify_hr_employee, notify_hr_reviewers
from .serializers import HRLeaveRequestCreateSerializer

SUPPORTED_TASKS = {'leave_request', 'employee_notify', 'onboarding_start', 'offboarding_start'}
logger = logging.getLogger(__name__)


def workflow_author(workflow):
    membership = Membership.objects.filter(
        tenant=workflow.tenant, user_id=workflow.created_by_id, user__is_active=True,
        is_active=True, branch_scope_enabled=False, role__in=[Membership.Role.OWNER, Membership.Role.HR],
    ).select_related('user').first()
    if not membership:
        raise ValueError('The workflow author no longer has HR access.')
    from admin_console.kriyohr_products import subscription_access, workspace_hr_subscription
    if not subscription_access(workspace_hr_subscription(workflow.tenant)):
        raise ValueError('The workspace does not have active HR access.')
    return membership.user


@transaction.atomic
def execute_hr_task(instance, node):
    output = _execute_hr_task(instance, node)
    AuditLog.objects.create(tenant=instance.tenant, actor=workflow_author(instance.workflow_definition),
        action='HR_WORKFLOW_TASK_EXECUTED', object_type='WorkflowInstance', object_id=str(instance.pk),
        metadata={'task_type': node.task_type, 'node_id': str(node.pk), 'result': output})
    return output


def _execute_hr_task(instance, node):
    workflow = instance.workflow_definition
    actor = workflow_author(workflow)
    data = instance.trigger_data.get('input', {})
    employee_id = data.get('employee_id')
    if not employee_id:
        raise ValueError('An employee_id is required.')
    try:
        employee = HREmployee.objects.select_for_update().filter(
            tenant=instance.tenant, pk=employee_id, status__in=['ACTIVE', 'ON_LEAVE']
        ).first()
    except (ValueError, TypeError, ValidationError, DjangoValidationError):
        employee = None
    if not employee:
        raise ValueError('The employee is unavailable in this workspace.')
    if node.task_type == 'employee_notify':
        notify_hr_employee(employee, node.name[:200], 'An HR workflow reached this step.', '/hr/dashboard')
        return {'notified': bool(employee.user_id)}
    if node.task_type == 'onboarding_start':
        if HROnboardingPlan.objects.filter(tenant=instance.tenant, employee=employee).exclude(status='COMPLETED').exists():
            raise ValueError('An open onboarding plan already exists.')
        plan = HROnboardingPlan.objects.create(tenant=instance.tenant, employee=employee, created_by=actor)
        schedule_hr_event(instance.tenant_id, 'onboarding_start', plan.pk, employee.pk, actor.pk)
        return {'plan_id': str(plan.pk)}
    if node.task_type == 'offboarding_start':
        from .offboarding import DEFAULT_TASKS
        if HROffboardingPlan.objects.filter(tenant=instance.tenant, employee=employee).exclude(status='COMPLETED').exists():
            raise ValueError('An open offboarding plan already exists.')
        plan = HROffboardingPlan.objects.create(tenant=instance.tenant, employee=employee, created_by=actor,
            checklist=[{'label': label, 'done': False} for label in DEFAULT_TASKS])
        schedule_hr_event(instance.tenant_id, 'offboarding_start', plan.pk, employee.pk, actor.pk)
        return {'plan_id': str(plan.pk)}
    if node.task_type == 'leave_request':
        serializer = HRLeaveRequestCreateSerializer(data=data.get('leave', {}), context={'tenant': instance.tenant})
        if not serializer.is_valid():
            raise ValueError('Valid leave_type_id, start_date, end_date and reason are required in leave input.')
        values = serializer.validated_data
        if HRLeaveRequest.objects.filter(tenant=instance.tenant, employee=employee,
            status__in=['PENDING', 'APPROVED'], start_date__lte=values['end_date'],
            end_date__gte=values['start_date']).exists():
            raise ValueError('The leave request overlaps an existing request.')
        record = serializer.save(tenant=instance.tenant, employee=employee)
        notify_hr_reviewers(instance.tenant, employee, 'Leave request needs review',
                            'A workflow submitted a leave request.', '/hr/leave')
        schedule_hr_event(instance.tenant_id, 'leave_request', record.pk, employee.pk, actor.pk)
        return {'leave_request_id': str(record.pk)}
    raise ValueError('Unsupported HR task.')


def process_hr_event(event_pk):
    from .workflow_execution import start_event_workflows
    from django.utils import timezone
    with transaction.atomic():
        event = WorkflowEvent.objects.select_for_update().get(pk=event_pk)
        if event.status == 'processed':
            return
        event.attempts += 1
        try:
            with transaction.atomic():
                start_event_workflows(event.tenant_id, event.event_type, str(event.event_id),
                                      str(event.employee_id), str(event.actor_id))
        except Exception:
            logger.exception('Could not dispatch HR workflow event %s', event.pk)
            event.status = 'failed'
        else:
            event.status = 'processed'
            event.processed_at = timezone.now()
        event.save(update_fields=['attempts', 'status', 'processed_at'])


def schedule_hr_event(tenant_id, event_type, event_id, employee_id, actor_id):
    event, _ = WorkflowEvent.objects.get_or_create(tenant_id=tenant_id, event_type=event_type, event_id=event_id,
        defaults={'employee_id': employee_id, 'actor_id': actor_id})
    transaction.on_commit(lambda: process_hr_event(event.pk), robust=True)
