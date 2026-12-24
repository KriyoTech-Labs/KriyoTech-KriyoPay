"""
Celery Tasks for Sales CRM Automation
"""
from celery import shared_task
from django.utils import timezone

from .automation.executors import executor


@shared_task
def execute_scheduled_campaigns():
    """Execute scheduled campaign sends."""
    try:
        executor.execute_scheduled_campaigns()
        return {'status': 'completed'}
    except Exception as e:
        return {'status': 'failed', 'error': str(e)}


@shared_task
def run_daily_lead_qualification():
    """Run AI qualification on unqualified leads."""
    try:
        count = executor.run_daily_lead_qualification()
        return {'status': 'completed', 'leads_qualified': count}
    except Exception as e:
        return {'status': 'failed', 'error': str(e)}


@shared_task
def run_followup_reminders():
    """Check for overdue follow-ups and create reminders."""
    try:
        result = executor.run_followup_reminders()
        return {'status': 'completed', **result}
    except Exception as e:
        return {'status': 'failed', 'error': str(e)}


@shared_task
def run_opportunity_stale_detection():
    """Find opportunities stuck in same stage too long."""
    try:
        alerts = executor.run_opportunity_stale_detection()
        return {'status': 'completed', 'stale_opportunities': alerts}
    except Exception as e:
        return {'status': 'failed', 'error': str(e)}


@shared_task
def send_campaign_email(campaign_id, recipient_id):
    """Send a single campaign email (for rate-limited sending)."""
    from .models import SalesCampaign, SalesCampaignRecipient

    try:
        campaign = SalesCampaign.objects.get(id=campaign_id)
        recipient = SalesCampaignRecipient.objects.get(id=recipient_id, campaign=campaign)
        executor._send_campaign_email(campaign, recipient)
        return {'status': 'sent'}
    except Exception as e:
        return {'status': 'failed', 'error': str(e)}


@shared_task
def process_automation_execution(execution_id):
    """Process an automation execution asynchronously."""
    from .models import SalesAutomationExecution
    from .automation.webhooks import execute_automation

    try:
        execution = SalesAutomationExecution.objects.get(id=execution_id)
        if execution.status != 'PENDING':
            return {'status': 'skipped', 'reason': 'Not pending'}

        execute_automation(execution.automation, execution.trigger_data.get('object'), execution.trigger_data)
        return {'status': 'completed'}
    except Exception as e:
        return {'status': 'failed', 'error': str(e)}


@shared_task
def generate_ai_email(communication_id):
    """Generate AI email content for a communication draft."""
    from .models import SalesCommunication
    from .ai_services import OutreachService

    try:
        comm = SalesCommunication.objects.get(id=communication_id)
        service = OutreachService()

        lead_id = str(comm.lead_id) if comm.lead_id else None
        contact_id = str(comm.contact_id) if comm.contact_id else None

        result = service.generate_email(
            comm.tenant,
            lead_id,
            contact_id,
            email_type='INTRO',  # Would be determined from context
            tone='PROFESSIONAL',
        )

        if 'error' not in result:
            comm.subject = result['subject']
            comm.body_html = result['body_html']
            comm.body_text = result['body_text']
            comm.save(update_fields=['subject', 'body_html', 'body_text', 'updated_at'])

        return {'status': 'completed', **result}
    except Exception as e:
        return {'status': 'failed', 'error': str(e)}


@shared_task
def qualify_lead_async(lead_id):
    """Run AI qualification asynchronously."""
    from .models import Lead
    from .ai_services import LeadQualificationService

    try:
        lead = Lead.objects.get(id=lead_id)
        service = LeadQualificationService()
        result = service.qualify_lead(lead.tenant, lead.id)
        return {'status': 'completed', 'score': result.score, 'category': result.category}
    except Exception as e:
        return {'status': 'failed', 'error': str(e)}


@shared_task
def research_company_async(company_id):
    """Run AI company research asynchronously."""
    from .models import Company
    from .ai_services import CompanyResearchService

    try:
        company = Company.objects.get(id=company_id)
        service = CompanyResearchService()
        result = service.research_company(company.tenant, company.id)
        return {'status': 'completed', 'summary': result.summary[:100]}
    except Exception as e:
        return {'status': 'failed', 'error': str(e)}


@shared_task
def discover_leads_async(tenant_id, criteria):
    """Run AI lead discovery asynchronously."""
    from tenants.models import Tenant
    from .ai_services import LeadDiscoveryService, DiscoveryCriteria

    try:
        tenant = Tenant.objects.get(id=tenant_id)
        service = LeadDiscoveryService()
        dc = DiscoveryCriteria(**criteria)
        leads = service.discover_leads(tenant, dc)
        return {'status': 'completed', 'leads_found': len(leads)}
    except Exception as e:
        return {'status': 'failed', 'error': str(e)}


@shared_task
def run_lead_inactivity_detection():
    """Multi-tier lead inactivity detection with escalating alerts."""
    try:
        result = executor.run_lead_inactivity_detection()
        return {'status': 'completed', **result}
    except Exception as e:
        return {'status': 'failed', 'error': str(e)}


@shared_task
def run_lead_score_recheck():
    """Re-qualify leads with stale scores."""
    try:
        count = executor.run_lead_score_recheck()
        return {'status': 'completed', 'leads_rechecked': count}
    except Exception as e:
        return {'status': 'failed', 'error': str(e)}


@shared_task
def execute_followup_sequences():
    """Execute automated follow-up sequences for leads."""
    try:
        executor.execute_followup_sequences()
        return {'status': 'completed'}
    except Exception as e:
        return {'status': 'failed', 'error': str(e)}


@shared_task
def send_meeting_reminders():
    """Send reminders for upcoming meetings."""
    try:
        count = executor.send_meeting_reminders()
        return {'status': 'completed', 'reminders_sent': count}
    except Exception as e:
        return {'status': 'failed', 'error': str(e)}


@shared_task
def process_inbound_replies():
    """Process and classify inbound email replies."""
    try:
        results = executor.process_inbound_replies()
        return {'status': 'completed', 'processed': len(results), 'results': results}
    except Exception as e:
        return {'status': 'failed', 'error': str(e)}


# Periodic task configurations (for celery beat)
CELERY_BEAT_SCHEDULE = {
    'sales-execute-scheduled-campaigns': {
        'task': 'sales_crm.tasks.execute_scheduled_campaigns',
        'schedule': 300.0,  # Every 5 minutes
    },
    'sales-run-daily-lead-qualification': {
        'task': 'sales_crm.tasks.run_daily_lead_qualification',
        'schedule': 86400.0,  # Daily
    },
    'sales-run-followup-reminders': {
        'task': 'sales_crm.tasks.run_followup_reminders',
        'schedule': 3600.0,  # Hourly
    },
    'sales-run-opportunity-stale-detection': {
        'task': 'sales_crm.tasks.run_opportunity_stale_detection',
        'schedule': 86400.0,  # Daily
    },
    'sales-run-lead-inactivity-detection': {
        'task': 'sales_crm.tasks.run_lead_inactivity_detection',
        'schedule': 86400.0,  # Daily
    },
    'sales-run-lead-score-recheck': {
        'task': 'sales_crm.tasks.run_lead_score_recheck',
        'schedule': 86400.0,  # Daily
    },
    'sales-execute-followup-sequences': {
        'task': 'sales_crm.tasks.execute_followup_sequences',
        'schedule': 3600.0,  # Hourly
    },
    'sales-send-meeting-reminders': {
        'task': 'sales_crm.tasks.send_meeting_reminders',
        'schedule': 3600.0,  # Hourly
    },
    'sales-process-inbound-replies': {
        'task': 'sales_crm.tasks.process_inbound_replies',
        'schedule': 300.0,  # Every 5 minutes
    },
}