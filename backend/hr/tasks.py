from celery import shared_task

from .models import WorkflowEvent
from .workflow_actions import process_hr_event


@shared_task
def retry_workflow_events():
    ids = list(WorkflowEvent.objects.filter(status__in=['pending', 'failed'], attempts__lt=5)
               .order_by('created_at').values_list('pk', flat=True)[:100])
    for pk in ids:
        process_hr_event(pk)
