from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from ..models import SalesAutomationExecution
from ..serializers import TaskSerializer


def run_manual_workflow(automation, request):
    """Run supported workspace actions as one transaction."""
    payload = request.data
    if not isinstance(payload, dict):
        raise ValidationError({'detail': 'An object is required.'})
    key = payload.get('idempotency_key')
    if key:
        if not isinstance(key, str) or len(key) > 100:
            raise ValidationError({'idempotency_key': 'Use a string of up to 100 characters.'})
        existing = automation.executions.filter(trigger_data__idempotency_key=key).order_by('-started_at').first()
        if existing:
            if existing.trigger_data != payload:
                raise ValidationError({'idempotency_key': 'This key was already used with different inputs.'})
            return existing

    execution = SalesAutomationExecution.objects.create(
        automation=automation, status='RUNNING', trigger_data=payload, current_step='start',
    )
    steps = automation.workflow_definition.get('steps') if isinstance(automation.workflow_definition, dict) else None
    completed = []
    try:
        with transaction.atomic():
            if not isinstance(steps, list) or not 1 <= len(steps) <= 20:
                raise ValidationError('Configure between one and 20 immediate task actions.')
            for position, step in enumerate(steps, start=1):
                if not isinstance(step, dict) or step.get('type') != 'create_task' or step.get('delay_seconds', 0) != 0:
                    raise ValidationError(f'Step {position} is unsupported by the manual runner.')
                config = step.get('config')
                if not isinstance(config, dict):
                    raise ValidationError(f'Step {position} requires task properties.')
                due_days = config.get('due_in_days')
                if due_days is not None and (type(due_days) is not int or not 0 <= due_days <= 365):
                    raise ValidationError(f'Step {position} has an invalid due date offset.')
                fields = {key: config[key] for key in ('title', 'type', 'priority') if key in config}
                if due_days is not None:
                    fields['due_at'] = timezone.now() + timezone.timedelta(days=due_days)
                if lead_id := payload.get('lead_id'):
                    fields['lead'] = lead_id
                serializer = TaskSerializer(data=fields, context={'request': request})
                serializer.is_valid(raise_exception=True)
                serializer.save(tenant=request.tenant, created_by=request.user)
                completed.append(str(step.get('name') or f'task_{position}'))
    except ValidationError as error:
        execution.status = 'FAILED'
        execution.error_message = str(error.detail)
    else:
        execution.status = 'COMPLETED'
        execution.steps_completed = completed

    execution.current_step = ''
    execution.completed_at = timezone.now()
    execution.save(update_fields=['status', 'steps_completed', 'error_message', 'current_step', 'completed_at'])
    return execution
