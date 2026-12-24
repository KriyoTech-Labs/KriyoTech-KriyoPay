"""
Sales CRM Automation Module
"""
from .webhooks import (
    n8n_workflow_callback,
    n8n_lead_created,
    n8n_lead_qualified,
    n8n_opportunity_stage_changed,
    n8n_email_replied,
    n8n_email_opened,
    execute_automation,
)

from .workflows import (
    WORKFLOW_TEMPLATES,
    get_workflow_template,
    list_workflow_templates,
    create_workflow_from_template,
    to_n8n_format,
    from_n8n_format,
)

from .executors import (
    AutomationExecutor,
    executor,
    create_celery_tasks,
)

__all__ = [
    # Webhooks
    'n8n_workflow_callback',
    'n8n_lead_created',
    'n8n_lead_qualified',
    'n8n_opportunity_stage_changed',
    'n8n_email_replied',
    'n8n_email_opened',
    'execute_automation',
    # Workflows
    'WORKFLOW_TEMPLATES',
    'get_workflow_template',
    'list_workflow_templates',
    'create_workflow_from_template',
    'to_n8n_format',
    'from_n8n_format',
    # Executors
    'AutomationExecutor',
    'executor',
    'create_celery_tasks',
]