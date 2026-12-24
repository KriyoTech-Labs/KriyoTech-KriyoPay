"""
n8n Webhook Handlers for Sales CRM Automation
"""
import hmac
import hashlib
import json
import logging
from django.conf import settings
from django.http import HttpResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from ..models import (
    SalesAutomation, SalesAutomationExecution, SalesCampaign, SalesCampaignRecipient,
    SalesCommunication, SalesSuppressionEntry, Lead, Activity,
)
from ..ai_services import OutreachService, LeadQualificationService

logger = logging.getLogger(__name__)


def verify_n8n_signature(request, secret: str) -> bool:
    """Verify n8n webhook signature."""
    signature = request.headers.get('X-N8n-Signature', '')
    if not signature or not secret:
        return False

    expected = hmac.new(
        secret.encode(),
        request.body,
        hashlib.sha256
    ).hexdigest()

    return hmac.compare_digest(f'sha256={expected}', signature)


@csrf_exempt
@require_POST
@api_view(['POST'])
@permission_classes([AllowAny])
def n8n_workflow_callback(request):
    """
    Receive callbacks from n8n workflow executions.
    Expected payload:
    {
        "workflow_id": "uuid",
        "execution_id": "uuid",
        "status": "success|error",
        "data": {...},
        "step": "step_name"
    }
    """
    # Verify signature
    webhook_secret = getattr(settings, 'N8N_WEBHOOK_SECRET', '')
    if webhook_secret and not verify_n8n_signature(request, webhook_secret):
        return Response({'error': 'Invalid signature'}, status=401)

    try:
        payload = json.loads(request.body)
    except json.JSONDecodeError:
        return Response({'error': 'Invalid JSON'}, status=400)

    workflow_id = payload.get('workflow_id')
    execution_id = payload.get('execution_id')
    status = payload.get('status')
    data = payload.get('data', {})
    step = payload.get('step')

    # Find automation
    try:
        automation = SalesAutomation.objects.get(id=workflow_id)
    except SalesAutomation.DoesNotExist:
        return Response({'error': 'Automation not found'}, status=404)

    # Find or create execution record
    execution, created = SalesAutomationExecution.objects.get_or_create(
        automation=automation,
        id=execution_id,
        defaults={
            'status': 'RUNNING',
            'trigger_data': data,
            'current_step': step,
        }
    )

    if status == 'success':
        execution.status = 'COMPLETED'
        execution.completed_at = timezone.now()
        execution.steps_completed = execution.steps_completed + [step]
        execution.current_step = ''
    elif status == 'error':
        execution.status = 'FAILED'
        execution.completed_at = timezone.now()
        execution.error_message = data.get('error', 'n8n workflow failed')
    else:
        execution.status = 'RUNNING'
        execution.current_step = step
        execution.steps_completed = execution.steps_completed + [step]

    execution.save()

    return Response({'status': 'received'})


@csrf_exempt
@require_POST
@api_view(['POST'])
@permission_classes([AllowAny])
def n8n_lead_created(request):
    """Triggered when a new lead is created in n8n."""
    webhook_secret = getattr(settings, 'N8N_WEBHOOK_SECRET', '')
    if webhook_secret and not verify_n8n_signature(request, webhook_secret):
        return Response({'error': 'Invalid signature'}, status=401)

    payload = json.loads(request.body)
    lead_id = payload.get('lead_id')

    try:
        lead = Lead.objects.get(id=lead_id)
    except Lead.DoesNotExist:
        return Response({'error': 'Lead not found'}, status=404)

    # Find automations with LEAD_CREATED trigger
    automations = SalesAutomation.objects.filter(
        tenant=lead.tenant,
        trigger='LEAD_CREATED',
        is_active=True
    )

    for automation in automations:
        # Check trigger conditions
        trigger_config = automation.trigger_config
        if trigger_config.get('industry') and lead.industry != trigger_config['industry']:
            continue
        if trigger_config.get('source') and lead.source != trigger_config['source']:
            continue

        # Execute automation
        execute_automation(automation, lead, payload)

    return Response({'status': 'triggered', 'automations': automations.count()})


@csrf_exempt
@require_POST
@api_view(['POST'])
@permission_classes([AllowAny])
def n8n_lead_qualified(request):
    """Triggered when a lead is qualified."""
    webhook_secret = getattr(settings, 'N8N_WEBHOOK_SECRET', '')
    if webhook_secret and not verify_n8n_signature(request, webhook_secret):
        return Response({'error': 'Invalid signature'}, status=401)

    payload = json.loads(request.body)
    lead_id = payload.get('lead_id')

    try:
        lead = Lead.objects.get(id=lead_id)
    except Lead.DoesNotExist:
        return Response({'error': 'Lead not found'}, status=404)

    automations = SalesAutomation.objects.filter(
        tenant=lead.tenant,
        trigger='LEAD_QUALIFIED',
        is_active=True
    )

    for automation in automations:
        execute_automation(automation, lead, payload)

    return Response({'status': 'triggered'})


@csrf_exempt
@require_POST
@api_view(['POST'])
@permission_classes([AllowAny])
def n8n_opportunity_stage_changed(request):
    """Triggered when opportunity stage changes."""
    webhook_secret = getattr(settings, 'N8N_WEBHOOK_SECRET', '')
    if webhook_secret and not verify_n8n_signature(request, webhook_secret):
        return Response({'error': 'Invalid signature'}, status=401)

    payload = json.loads(request.body)
    opportunity_id = payload.get('opportunity_id')
    old_stage = payload.get('old_stage')
    new_stage = payload.get('new_stage')

    try:
        from ..models import Opportunity
        opportunity = Opportunity.objects.get(id=opportunity_id)
    except Opportunity.DoesNotExist:
        return Response({'error': 'Opportunity not found'}, status=404)

    automations = SalesAutomation.objects.filter(
        tenant=opportunity.tenant,
        trigger='OPPORTUNITY_STAGE_CHANGED',
        is_active=True
    )

    for automation in automations:
        trigger_config = automation.trigger_config
        if trigger_config.get('from_stage') and old_stage != trigger_config['from_stage']:
            continue
        if trigger_config.get('to_stage') and new_stage != trigger_config['to_stage']:
            continue

        execute_automation(automation, opportunity, payload)

    return Response({'status': 'triggered'})


@csrf_exempt
@require_POST
@api_view(['POST'])
@permission_classes([AllowAny])
def n8n_email_replied(request):
    """Triggered when an email receives a reply."""
    webhook_secret = getattr(settings, 'N8N_WEBHOOK_SECRET', '')
    if webhook_secret and not verify_n8n_signature(request, webhook_secret):
        return Response({'error': 'Invalid signature'}, status=401)

    payload = json.loads(request.body)
    communication_id = payload.get('communication_id')

    try:
        comm = SalesCommunication.objects.get(id=communication_id)
    except SalesCommunication.DoesNotExist:
        return Response({'error': 'Communication not found'}, status=404)

    # Update communication status
    comm.status = SalesCommunication.Status.REPLIED
    comm.replied_at = timezone.now()
    comm.save(update_fields=['status', 'replied_at', 'updated_at'])

    # Classify reply
    reply_classification = classify_email_reply(comm.body_text)

    # Create activity
    Activity.objects.create(
        tenant=comm.tenant,
        lead=comm.lead,
        contact=comm.contact,
        opportunity=comm.opportunity,
        kind='EMAIL_REPLIED',
        subject=f'Reply received: {comm.subject}',
        details=f'Classification: {reply_classification}',
        metadata={'classification': reply_classification},
        created_by=comm.from_user,
    )

    # Trigger automations
    automations = SalesAutomation.objects.filter(
        tenant=comm.tenant,
        trigger='EMAIL_REPLIED',
        is_active=True
    )

    for automation in automations:
        payload['classification'] = reply_classification
        execute_automation(automation, comm.lead, payload)

    return Response({'status': 'processed', 'classification': reply_classification})


@csrf_exempt
@require_POST
@api_view(['POST'])
@permission_classes([AllowAny])
def n8n_email_opened(request):
    """Triggered when an email is opened."""
    webhook_secret = getattr(settings, 'N8N_WEBHOOK_SECRET', '')
    if webhook_secret and not verify_n8n_signature(request, webhook_secret):
        return Response({'error': 'Invalid signature'}, status=401)

    payload = json.loads(request.body)
    communication_id = payload.get('communication_id')

    try:
        comm = SalesCommunication.objects.get(id=communication_id)
    except SalesCommunication.DoesNotExist:
        return Response({'error': 'Communication not found'}, status=404)

    if comm.status in [SalesCommunication.Status.SENT, SalesCommunication.Status.DELIVERED]:
        comm.status = SalesCommunication.Status.READ
        comm.read_at = timezone.now()
        comm.save(update_fields=['status', 'read_at', 'updated_at'])

    return Response({'status': 'updated'})


def execute_automation(automation: SalesAutomation, trigger_object, trigger_data: dict):
    """Execute an automation workflow."""
    from ..models import SalesAutomationExecution

    execution = SalesAutomationExecution.objects.create(
        automation=automation,
        status='RUNNING',
        trigger_data=trigger_data,
        current_step='start',
    )

    try:
        workflow = automation.workflow_definition
        steps = workflow.get('steps', [])

        for i, step in enumerate(steps):
            execution.current_step = step.get('name', f'step_{i}')
            execution.steps_completed = execution.steps_completed + [execution.current_step]
            execution.save()

            step_type = step.get('type')
            if step_type == 'send_email':
                send_automation_email(automation, trigger_object, step)
            elif step_type == 'create_task':
                create_automation_task(automation, trigger_object, step)
            elif step_type == 'qualify_lead':
                run_automation_qualification(automation, trigger_object, step)
            elif step_type == 'update_stage':
                update_automation_stage(automation, trigger_object, step)
            elif step_type == 'webhook':
                call_automation_webhook(automation, step, trigger_data)

            # Check for delays
            delay = step.get('delay_seconds', 0)
            if delay > 0:
                # In production, use Celery to schedule next step
                pass

        execution.status = 'COMPLETED'
        execution.completed_at = timezone.now()
        execution.current_step = ''
        execution.save()

    except Exception as e:
        logger.error(f"Automation execution failed: {e}")
        execution.status = 'FAILED'
        execution.completed_at = timezone.now()
        execution.error_message = str(e)
        execution.save()


def send_automation_email(automation, trigger_object, step):
    """Send email as part of automation."""
    from ..models import SalesCommunication, SalesEmailTemplate

    config = step.get('config', {})
    template_id = config.get('template_id')
    to_lead = trigger_object if hasattr(trigger_object, 'email') else None

    if not to_lead or not to_lead.email:
        return

    template = SalesEmailTemplate.objects.filter(id=template_id).first()
    if not template:
        return

    # Render template
    subject = render_template(template.subject, to_lead)
    body = render_template(template.body_html, to_lead)

    comm = SalesCommunication.objects.create(
        tenant=automation.tenant,
        lead=to_lead,
        channel='EMAIL',
        direction='OUTBOUND',
        status='SENT',
        subject=subject,
        body_html=body,
        body_text=body,
        to_email=to_lead.email,
        from_user=automation.created_by,
    )

    Activity.objects.create(
        tenant=automation.tenant,
        lead=to_lead,
        kind='EMAIL_SENT',
        subject=f'Automated: {subject}',
        details='Sent via automation',
        created_by=automation.created_by,
    )


def create_automation_task(automation, trigger_object, step):
    """Create task as part of automation."""
    from ..models import Task

    config = step.get('config', {})
    lead = trigger_object if hasattr(trigger_object, 'id') else None

    if not lead:
        return

    Task.objects.create(
        tenant=automation.tenant,
        lead=lead,
        title=render_template(config.get('title', 'Follow up'), lead),
        type=config.get('type', 'FOLLOW_UP'),
        priority=config.get('priority', 'MEDIUM'),
        due_at=timezone.now() + timezone.timedelta(days=config.get('due_in_days', 1)),
        assigned_to=automation.created_by,
        created_by=automation.created_by,
    )


def run_automation_qualification(automation, trigger_object, step):
    """Run AI qualification as part of automation."""
    from ..ai_services import LeadQualificationService

    lead = trigger_object if isinstance(trigger_object, Lead) else None
    if not lead:
        return

    service = LeadQualificationService()
    service.qualify_lead(automation.tenant, lead.id, automation.created_by)


def update_automation_stage(automation, trigger_object, step):
    """Update opportunity stage as part of automation."""
    from ..models import Opportunity

    config = step.get('config', {})
    opp = trigger_object if isinstance(trigger_object, Opportunity) else None

    if not opp:
        # Try to find opportunity for lead
        if isinstance(trigger_object, Lead):
            opp = Opportunity.objects.filter(
                tenant=automation.tenant,
                company=trigger_object.company
            ).first()

    if not opp:
        return

    new_stage = config.get('stage')
    if new_stage:
        opp.stage = new_stage
        opp.save(update_fields=['stage', 'updated_at'])


def call_automation_webhook(automation, step, trigger_data):
    """Call external webhook as part of automation."""
    import requests

    config = step.get('config', {})
    url = config.get('url')
    method = config.get('method', 'POST')
    headers = config.get('headers', {})
    payload = config.get('payload', trigger_data)

    if not url:
        return

    try:
        requests.request(method, url, json=payload, headers=headers, timeout=30)
    except Exception as e:
        logger.warning(f"Automation webhook failed: {e}")


def render_template(template: str, lead: Lead, contact=None) -> str:
    """Render template with lead data."""
    if not template:
        return ''

    company = lead.company
    return template.replace('{{first_name}}', lead.first_name or '') \
                   .replace('{{last_name}}', lead.last_name or '') \
                   .replace('{{company_name}}', lead.company_name or (company.name if company else '')) \
                   .replace('{{email}}', lead.email or '') \
                   .replace('{{phone}}', lead.phone or '') \
                   .replace('{{industry}}', lead.industry or '') \
                   .replace('{{city}}', lead.city or '') \
                   .replace('{{state}}', lead.state or '')


def classify_email_reply(body_text: str) -> str:
    """Classify email reply using AI or keyword matching."""
    if not body_text:
        return 'UNKNOWN'

    body_lower = body_text.lower()

    # Simple keyword-based classification
    if any(word in body_lower for word in ['interested', 'yes', 'please', 'meeting', 'call', 'demo', 'proposal']):
        return 'INTERESTED'
    elif any(word in body_lower for word in ['not interested', 'no thanks', 'unsubscribe', 'remove', 'stop']):
        return 'NOT_INTERESTED'
    elif any(word in body_lower for word in ['out of office', 'auto-reply', 'vacation', 'away']):
        return 'OUT_OF_OFFICE'
    elif any(word in body_lower for word in ['wrong person', 'not the right', 'forward']):
        return 'WRONG_PERSON'
    else:
        return 'NEUTRAL'