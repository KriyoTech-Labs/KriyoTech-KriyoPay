"""
Automation Executors - Background Task Execution
"""
import logging
import re
from datetime import timedelta
from django.utils import timezone
from django.db.models import Q
from django.conf import settings

from ..models import (
    SalesAutomation, SalesAutomationExecution, Lead, Opportunity, Task,
    SalesCommunication, SalesCampaign, SalesCampaignRecipient,
    Activity, SalesSuppressionEntry,
)
from ..ai_services import LeadQualificationService, OutreachService

logger = logging.getLogger(__name__)


class ResponseClassifier:
    """Classify email replies using keyword matching and AI."""

    POSITIVE_KEYWORDS = [
        'interested', 'yes', 'meeting', 'call', 'demo', 'proposal',
        'pricing', 'quote', 'schedule', 'available', 'interested in', 'move forward',
        'next step', 'let\'s talk', 'would like', 'sounds good', 'great', 'perfect',
        'looking forward', 'keen', 'eager'
    ]

    NEGATIVE_KEYWORDS = [
        'not interested', 'no thanks', 'unsubscribe', 'remove', 'stop', 'no thank',
        'don\'t contact', 'don\'t email', 'not a good fit', 'not relevant',
        'already have', 'using competitor', 'no budget', 'not now', 'pass',
        'not interested in', 'not looking', 'not at this time', 'not right now',
        'please unsubscribe', 'remove me', 'opt out',
        'don\'t need', 'don\'t want', 'not needed', 'not required'
    ]

    OUT_OF_OFFICE_KEYWORDS = [
        'out of office', 'auto-reply', 'vacation', 'away', 'holiday', 'leave',
        'return on', 'back on', 'limited access', 'slow response',
        'ooo', 'out of the office'
    ]

    WRONG_PERSON_KEYWORDS = [
        'wrong person', 'not the right', 'forward', 'redirect', 'colleague',
        'someone else', 'not responsible', 'different department',
        'not my area', 'not my department'
    ]

    @classmethod
    def classify(cls, body_text: str) -> dict:
        """Classify email reply."""
        if not body_text:
            return {'category': 'UNKNOWN', 'confidence': 0.0, 'reason': 'Empty body'}

        body_lower = body_text.lower()

        # Check for negative phrases FIRST (exact phrase matching)
        negative_score = sum(1 for kw in cls.NEGATIVE_KEYWORDS if kw in body_lower)
        
        # For positive keywords, exclude matches that are part of negative phrases
        positive_score = 0
        for kw in cls.POSITIVE_KEYWORDS:
            if kw in body_lower:
                # Check if this positive keyword is part of a negative phrase
                is_negative = False
                for neg_kw in cls.NEGATIVE_KEYWORDS:
                    if neg_kw in body_lower and kw in neg_kw:
                        is_negative = True
                        break
                # Special case: "please" in "please unsubscribe" should not count as positive
                if kw == 'please' and 'unsubscribe' in body_lower:
                    is_negative = True
                if not is_negative:
                    positive_score += 1
        
        ooo_score = sum(1 for kw in cls.OUT_OF_OFFICE_KEYWORDS if kw in body_lower)
        wrong_person_score = sum(1 for kw in cls.WRONG_PERSON_KEYWORDS if kw in body_lower)

        scores = {
            'INTERESTED': positive_score,
            'NOT_INTERESTED': negative_score,
            'OUT_OF_OFFICE': ooo_score,
            'WRONG_PERSON': wrong_person_score,
        }

        category = max(scores, key=scores.get)
        max_score = scores[category]

        # Low confidence if no strong signals
        if max_score == 0:
            category = 'NEUTRAL'
            confidence = 0.3
        elif max_score == 1:
            confidence = 0.6
        elif max_score == 2:
            confidence = 0.8
        else:
            confidence = 0.95

        return {
            'category': category,
            'confidence': confidence,
            'scores': scores,
            'reason': f'Matched {max_score} keyword(s) for {category}'
        }


class AutomationExecutor:
    """Execute automation workflows."""

    def __init__(self):
        self.qualification_service = LeadQualificationService()
        self.outreach_service = OutreachService()
        self.response_classifier = ResponseClassifier()

    def execute_pending_automations(self):
        """Check and execute scheduled automations."""
        # This would be called by Celery beat
        pass

    def execute_scheduled_campaigns(self):
        """Execute scheduled campaign sends."""
        now = timezone.now()
        campaigns = SalesCampaign.objects.filter(
            status=SalesCampaign.Status.SCHEDULED,
            start_date__lte=now,
        ).exclude(end_date__lt=now)

        for campaign in campaigns:
            self._process_campaign(campaign)

    def _process_campaign(self, campaign: SalesCampaign):
        """Process a single campaign - send approved emails."""
        # Get approved recipients that haven't been sent
        recipients = SalesCampaignRecipient.objects.filter(
            campaign=campaign,
            status=SalesCampaignRecipient.Status.APPROVED,
        )[:campaign.max_per_day]

        if not recipients:
            # No more recipients, complete campaign
            if campaign.recipients.exclude(
                status__in=[SalesCampaignRecipient.Status.PENDING, SalesCampaignRecipient.Status.APPROVED]
            ).count() == campaign.recipients.count():
                campaign.status = SalesCampaign.Status.COMPLETED
            else:
                campaign.status = SalesCampaign.Status.RUNNING
            campaign.save(update_fields=['status', 'updated_at'])
            return

        campaign.status = SalesCampaign.Status.RUNNING
        campaign.save(update_fields=['status', 'updated_at'])

        for recipient in recipients:
            self._send_campaign_email(campaign, recipient)

    def _send_campaign_email(self, campaign: SalesCampaign, recipient: SalesCampaignRecipient):
        """Send a single campaign email."""
        from django.core.mail import send_mail

        lead = recipient.lead
        contact = recipient.contact

        if not lead and not contact:
            recipient.status = SalesCampaignRecipient.Status.FAILED
            recipient.error_message = 'No lead or contact'
            recipient.save(update_fields=['status', 'error_message', 'updated_at'])
            return

        email = lead.email if lead else (contact.email if contact else None)
        if not email:
            recipient.status = SalesCampaignRecipient.Status.FAILED
            recipient.error_message = 'No email address'
            recipient.save(update_fields=['status', 'error_message', 'updated_at'])
            return

        # Check suppression list
        if SalesSuppressionEntry.objects.filter(tenant=campaign.tenant, email=email).exists():
            recipient.status = SalesCampaignRecipient.Status.UNSUBSCRIBED
            recipient.save(update_fields=['status', 'updated_at'])
            return

        # Use personalized content or template
        body = recipient.personalized_content
        if not body and campaign.email_template:
            body = self._render_template(campaign.email_template.body_html, lead, contact)

        subject = campaign.email_template.subject if campaign.email_template else campaign.name

        try:
            send_mail(
                subject=subject,
                message=body,
                from_email=settings.DEFAULT_FROM_EMAIL,
                recipient_list=[email],
                fail_silently=False,
            )

            recipient.status = SalesCampaignRecipient.Status.SENT
            recipient.sent_at = timezone.now()
            recipient.save(update_fields=['status', 'sent_at', 'updated_at'])

            # Create communication record
            SalesCommunication.objects.create(
                tenant=campaign.tenant,
                campaign=campaign,
                lead=lead,
                contact=contact,
                channel='EMAIL',
                direction='OUTBOUND',
                status='SENT',
                subject=subject,
                body_html=body,
                body_text=body,
                to_email=email,
                from_user=campaign.created_by,
                sent_at=timezone.now(),
                external_id=f'campaign_{campaign.id}_{recipient.id}',
            )

            # Create activity
            if lead:
                Activity.objects.create(
                    tenant=campaign.tenant,
                    lead=lead,
                    kind='EMAIL_SENT',
                    subject=f'Campaign: {subject}',
                    details=f'Sent via campaign {campaign.name}',
                    created_by=campaign.created_by,
                )

        except Exception as e:
            logger.error(f"Campaign email failed: {e}")
            recipient.status = SalesCampaignRecipient.Status.FAILED
            recipient.error_message = str(e)
            recipient.save(update_fields=['status', 'error_message', 'updated_at'])

    def _render_template(self, template: str, lead, contact) -> str:
        """Render template with lead/contact data."""
        if not template:
            return ''

        company = lead.company if lead else None

        context = {
            'first_name': contact.first_name if contact else (lead.first_name if lead else ''),
            'last_name': contact.last_name if contact else (lead.last_name if lead else ''),
            'company_name': company.name if company else (lead.company_name if lead else ''),
            'email': lead.email if lead else (contact.email if contact else ''),
            'phone': lead.phone if lead else (contact.phone if contact else ''),
            'industry': lead.industry if lead else '',
            'city': lead.city if lead else '',
        }

        result = template
        for key, value in context.items():
            result = result.replace(f'{{{{{key}}}}}', value or '')

        return result

    # ============================================================
    # Response Classification & Follow-up Automation
    # ============================================================

    def classify_and_handle_reply(self, comm: SalesCommunication) -> dict:
        """Classify a reply and trigger appropriate follow-up actions."""
        classification = self.response_classifier.classify(comm.body_text or '')
        
        # Update communication with classification
        comm.metadata = comm.metadata or {}
        comm.metadata['reply_classification'] = classification
        comm.save(update_fields=['metadata', 'updated_at'])

        actions_taken = []

        if classification['category'] == 'INTERESTED':
            # Create high-priority follow-up task
            if comm.lead:
                task = Task.objects.create(
                    tenant=comm.tenant,
                    lead=comm.lead,
                    title=f'Follow up with interested prospect: {comm.lead.first_name} {comm.lead.last_name}',
                    type='CALL',
                    priority='URGENT',
                    due_at=timezone.now() + timedelta(hours=4),
                    assigned_to=comm.from_user or comm.lead.owner,
                    created_by=comm.from_user,
                )
                actions_taken.append(f'Created urgent follow-up task: {task.id}')

        elif classification['category'] == 'NOT_INTERESTED':
            # Add to suppression list
            if comm.to_email:
                SalesSuppressionEntry.objects.get_or_create(
                    tenant=comm.tenant,
                    email=comm.to_email,
                    defaults={
                        'reason': 'UNSUBSCRIBED',
                        'source_communication': comm,
                    }
                )
                actions_taken.append(f'Added {comm.to_email} to suppression list')

        elif classification['category'] == 'OUT_OF_OFFICE':
            # Schedule follow-up for return date
            # Extract return date if possible (simplified)
            if comm.lead:
                Task.objects.create(
                    tenant=comm.tenant,
                    lead=comm.lead,
                    title=f'Follow up after OOO: {comm.lead.first_name} {comm.lead.last_name}',
                    type='FOLLOW_UP',
                    priority='LOW',
                    due_at=timezone.now() + timedelta(days=7),
                    assigned_to=comm.from_user or comm.lead.owner,
                    created_by=comm.from_user,
                )
                actions_taken.append('Scheduled follow-up after OOO')

        elif classification['category'] == 'WRONG_PERSON':
            # Mark contact as wrong person, try to find right person
            if comm.contact:
                comm.contact.metadata = comm.contact.metadata or {}
                comm.contact.metadata['wrong_person'] = True
                comm.contact.metadata['wrong_person_reason'] = classification.get('reason', '')
                comm.contact.save(update_fields=['metadata', 'updated_at'])
                actions_taken.append('Marked contact as wrong person')

        return {
            'classification': classification,
            'actions_taken': actions_taken,
        }

    def process_inbound_replies(self):
        """Process unprocessed inbound replies."""
        unprocessed = SalesCommunication.objects.filter(
            direction='INBOUND',
            status=SalesCommunication.Status.REPLIED,
            metadata__reply_classification__isnull=True,
        )[:100]

        results = []
        for comm in unprocessed:
            result = self.classify_and_handle_reply(comm)
            results.append({
                'communication_id': str(comm.id),
                'result': result,
            })

        return results

    # ============================================================
    # Follow-up Sequence Automation
    # ============================================================

    def execute_followup_sequences(self):
        """Execute follow-up sequences for leads based on engagement."""
        now = timezone.now()

        # Find leads that need follow-up based on last activity
        # 1. Leads contacted but no response in 3 days
        cutoff_3d = now - timedelta(days=3)
        leads_3d = Lead.objects.filter(
            archived=False,
            status=Lead.Status.CONTACTED,
            last_contacted_at__lt=cutoff_3d,
        ).select_related('owner')[:50]

        for lead in leads_3d:
            self._schedule_followup(lead, 'FOLLOW_UP_3D', 'Follow up after initial contact')

        # 2. Leads responded but no meeting scheduled in 7 days
        cutoff_7d = now - timedelta(days=7)
        leads_7d = Lead.objects.filter(
            archived=False,
            status=Lead.Status.RESPONDED,
            last_contacted_at__lt=cutoff_7d,
        ).exclude(
            company__opportunities__stage__in=['DISCOVERY', 'REQUIREMENTS', 'PROPOSAL', 'NEGOTIATION']
        ).select_related('owner')[:50]

        for lead in leads_7d:
            self._schedule_followup(lead, 'FOLLOW_UP_7D', 'Follow up after response')

        # 3. Qualified leads with no proposal in 14 days
        cutoff_14d = now - timedelta(days=14)
        leads_14d = Lead.objects.filter(
            archived=False,
            status=Lead.Status.QUALIFIED,
            updated_at__lt=cutoff_14d,
        ).exclude(
            company__opportunities__stage__in=['PROPOSAL', 'NEGOTIATION']
        ).select_related('owner')[:50]

        for lead in leads_14d:
            self._schedule_followup(lead, 'FOLLOW_UP_14D', 'Send proposal to qualified lead')

    def _schedule_followup(self, lead: Lead, sequence_name: str, description: str):
        """Schedule a follow-up task for a lead."""
        # Check if recent follow-up task already exists
        recent_task = Task.objects.filter(
            lead=lead,
            type='FOLLOW_UP',
            created_at__gte=timezone.now() - timedelta(days=2),
        ).exists()

        if recent_task:
            return

        Task.objects.create(
            tenant=lead.tenant,
            lead=lead,
            title=f'{sequence_name}: {description} for {lead.first_name} {lead.last_name}',
            type='FOLLOW_UP',
            priority='MEDIUM',
            due_at=timezone.now() + timedelta(hours=2),
            assigned_to=lead.owner,
            created_by=lead.owner,
            metadata={'sequence': sequence_name, 'auto_generated': True},
        )

        Activity.objects.create(
            tenant=lead.tenant,
            lead=lead,
            kind='NOTE',
            subject=f'Auto-scheduled follow-up: {sequence_name}',
            details=description,
            created_by=lead.owner,
        )

    # ============================================================
    # Meeting Reminders
    # ============================================================

    def send_meeting_reminders(self):
        """Send reminders for upcoming meetings."""
        now = timezone.now()
        reminder_window = now + timedelta(hours=2)

        # Find upcoming tasks of type MEETING
        upcoming_meetings = Task.objects.filter(
            type='MEETING',
            completed_at__isnull=True,
            due_at__gte=now,
            due_at__lte=reminder_window,
        ).select_related('assigned_to', 'lead', 'opportunity', 'contact')

        reminders_sent = 0
        for meeting in upcoming_meetings:
            # Check if reminder already sent recently
            recent_reminder = Activity.objects.filter(
                tenant=meeting.tenant,
                lead=meeting.lead,
                opportunity=meeting.opportunity,
                kind='NOTE',
                subject__icontains='Meeting reminder',
                created_at__gte=now - timedelta(hours=1),
            ).exists()

            if not recent_reminder:
                Activity.objects.create(
                    tenant=meeting.tenant,
                    lead=meeting.lead,
                    opportunity=meeting.opportunity,
                    contact=meeting.contact,
                    kind='NOTE',
                    subject=f'Meeting reminder: {meeting.title}',
                    details=f'Meeting in ~2 hours: {meeting.title}. Due at {meeting.due_at}',
                    created_by=meeting.assigned_to,
                )
                reminders_sent += 1

        return reminders_sent

    # ============================================================
    # Lead Inactivity Alerts (Multi-tier)
    # ============================================================

    def run_lead_inactivity_detection(self):
        """Multi-tier inactivity detection with escalating alerts."""
        now = timezone.now()
        results = {'tier1': 0, 'tier2': 0, 'tier3': 0}

        cutoff_7d = now - timedelta(days=7)
        cutoff_21d = now - timedelta(days=21)
        cutoff_45d = now - timedelta(days=45)

        # Tier 1: 7-21 days no activity - Gentle nudge
        tier1_leads = Lead.objects.filter(
            archived=False,
            status__in=[Lead.Status.NEW, Lead.Status.CONTACTED, Lead.Status.RESPONDED],
            last_contacted_at__lt=cutoff_7d,
            last_contacted_at__gte=cutoff_21d,
        ).select_related('owner')

        for lead in tier1_leads:
            # Check if we already sent tier 1 alert recently
            recent_alert = Activity.objects.filter(
                tenant=lead.tenant,
                lead=lead,
                kind='NOTE',
                subject__icontains='Inactivity alert',
                created_at__gte=now - timedelta(days=7),
            ).exists()

            if not recent_alert:
                Task.objects.create(
                    tenant=lead.tenant,
                    lead=lead,
                    title=f'Re-engage lead (7 days inactive): {lead.first_name} {lead.last_name}',
                    type='FOLLOW_UP',
                    priority='LOW',
                    due_at=timezone.now() + timedelta(days=1),
                    assigned_to=lead.owner,
                    created_by=lead.owner,
                )
                Activity.objects.create(
                    tenant=lead.tenant,
                    lead=lead,
                    kind='NOTE',
                    subject='Inactivity alert (Tier 1): 7 days no contact',
                    details=f'Lead has not been contacted for 7 days. Consider re-engagement.',
                    created_by=lead.owner,
                )
                results['tier1'] += 1

        # Tier 2: 21-45 days no activity - Escalation
        cutoff_45d = now - timedelta(days=45)
        tier2_leads = Lead.objects.filter(
            archived=False,
            status__in=[Lead.Status.NEW, Lead.Status.CONTACTED, Lead.Status.RESPONDED],
            last_contacted_at__lt=cutoff_21d,
            last_contacted_at__gte=cutoff_45d,
        ).select_related('owner')

        for lead in tier2_leads:
            recent_alert = Activity.objects.filter(
                tenant=lead.tenant,
                lead=lead,
                kind='NOTE',
                subject__icontains='Inactivity alert (Tier 2)',
                created_at__gte=now - timedelta(days=14),
            ).exists()

            if not recent_alert:
                Task.objects.create(
                    tenant=lead.tenant,
                    lead=lead,
                    title=f'Escalation: Lead inactive 21+ days: {lead.first_name} {lead.last_name}',
                    type='FOLLOW_UP',
                    priority='HIGH',
                    due_at=timezone.now() + timedelta(hours=4),
                    assigned_to=lead.owner,
                    created_by=lead.owner,
                )
                Activity.objects.create(
                    tenant=lead.tenant,
                    lead=lead,
                    kind='NOTE',
                    subject='Inactivity alert (Tier 2): 21 days no contact - ESCALATION',
                    details=f'Lead has not been contacted for 21 days. Requires immediate attention.',
                    created_by=lead.owner,
                )
                results['tier2'] += 1

        # Tier 3: 45 days no activity - Final attempt or archive
        cutoff_45d = now - timedelta(days=45)
        tier3_leads = Lead.objects.filter(
            archived=False,
            status__in=[Lead.Status.NEW, Lead.Status.CONTACTED, Lead.Status.RESPONDED],
            last_contacted_at__lt=cutoff_45d,
        ).select_related('owner')

        for lead in tier3_leads:
            recent_alert = Activity.objects.filter(
                tenant=lead.tenant,
                lead=lead,
                kind='NOTE',
                subject__icontains='Inactivity alert (Tier 3)',
                created_at__gte=now - timedelta(days=30),
            ).exists()

            if not recent_alert:
                # Create final re-engagement task
                Task.objects.create(
                    tenant=lead.tenant,
                    lead=lead,
                    title=f'FINAL ATTEMPT: Lead inactive 45+ days: {lead.first_name} {lead.last_name}',
                    type='FOLLOW_UP',
                    priority='URGENT',
                    due_at=timezone.now() + timedelta(hours=2),
                    assigned_to=lead.owner,
                    created_by=lead.owner,
                )
                Activity.objects.create(
                    tenant=lead.tenant,
                    lead=lead,
                    kind='NOTE',
                    subject='Inactivity alert (Tier 3): 45 days no contact - FINAL ATTEMPT',
                    details=f'Lead has not been contacted for 45 days. Final re-engagement attempt before archiving.',
                    created_by=lead.owner,
                )
                results['tier3'] += 1

        return results

    def run_lead_score_recheck(self):
        """Re-qualify leads with stale scores."""
        # Re-score leads where score is older than 30 days
        cutoff = timezone.now() - timedelta(days=30)
        stale_leads = Lead.objects.filter(
            archived=False,
            ai_score__isnull=False,
            ai_last_scored_at__lt=cutoff,
            status__in=[Lead.Status.NEW, Lead.Status.CONTACTED, Lead.Status.RESPONDED, Lead.Status.QUALIFIED],
        )[:100]

        count = 0
        for lead in stale_leads:
            try:
                self.qualification_service.qualify_lead(lead.tenant, lead.id)
                count += 1
            except Exception as e:
                logger.error(f"Failed to re-qualify lead {lead.id}: {e}")

        return count

    def run_campaign_automation(self):
        """Advanced campaign automation with A/B testing support."""
        # This would handle more complex campaign logic
        # For now, delegate to execute_scheduled_campaigns
        return self.execute_scheduled_campaigns()

    # ============================================================
    # Lead Scoring & Re-qualification
    # ============================================================

    def run_lead_score_recheck(self):
        """Re-qualify leads with stale scores."""
        cutoff = timezone.now() - timedelta(days=30)
        stale_leads = Lead.objects.filter(
            archived=False,
            ai_score__isnull=False,
            ai_last_scored_at__lt=cutoff,
            status__in=[Lead.Status.NEW, Lead.Status.CONTACTED, Lead.Status.RESPONDED, Lead.Status.QUALIFIED],
        )[:100]

        count = 0
        for lead in stale_leads:
            try:
                self.qualification_service.qualify_lead(lead.tenant, lead.id)
                count += 1
            except Exception as e:
                logger.error(f"Failed to re-qualify lead {lead.id}: {e}")

        return count

    def run_campaign_automation(self):
        """Advanced campaign automation with A/B testing support."""
        return self.execute_scheduled_campaigns()

    # ============================================================
    # Inactivity Detection (Enhanced)
    # ============================================================

    def run_inactive_lead_detection(self):
        """Find and flag inactive leads - legacy method."""
        return self.run_lead_inactivity_detection()

    def run_daily_lead_qualification(self):
        """Run AI qualification on unqualified leads."""
        leads = Lead.objects.filter(
            archived=False,
            status__in=[Lead.Status.NEW, Lead.Status.CONTACTED, Lead.Status.RESPONDED],
            ai_score__isnull=True,
        )[:50]

        count = 0
        for lead in leads:
            try:
                self.qualification_service.qualify_lead(lead.tenant, lead.id)
                count += 1
            except Exception as e:
                logger.error(f"Failed to qualify lead {lead.id}: {e}")

        return count

    def run_followup_reminders(self):
        """Check for overdue follow-ups and create reminders."""
        now = timezone.now()

        due_soon = Task.objects.filter(
            completed_at__isnull=True,
            due_at__lte=now + timedelta(hours=2),
            due_at__gte=now,
        ).select_related('assigned_to', 'lead', 'opportunity')

        for task in due_soon:
            if task.reminder_at and task.reminder_at <= now:
                logger.info(f"Reminder: Task {task.id} due soon for {task.assigned_to}")

        overdue = Task.objects.filter(
            completed_at__isnull=True,
            due_at__lt=now,
        ).select_related('assigned_to', 'lead', 'opportunity')

        for task in overdue:
            Activity.objects.create(
                tenant=task.tenant,
                lead=task.lead,
                opportunity=task.opportunity,
                kind='NOTE',
                subject=f'Overdue task: {task.title}',
                details=f'Task was due on {task.due_at}',
                created_by=task.assigned_to,
            )

        return {
            'due_soon': due_soon.count(),
            'overdue': overdue.count(),
        }

    def run_opportunity_stale_detection(self):
        """Find opportunities stuck in same stage too long."""
        stage_thresholds = {
            'NEW': 7,
            'DISCOVERY': 14,
            'REQUIREMENTS': 14,
            'PROPOSAL': 21,
            'NEGOTIATION': 30,
        }

        alerts = 0
        for stage, days in stage_thresholds.items():
            cutoff = timezone.now() - timedelta(days=days)
            stale_opps = Opportunity.objects.filter(
                stage=stage,
                updated_at__lt=cutoff,
            ).select_related('owner', 'company')

            for opp in stale_opps:
                Task.objects.get_or_create(
                    tenant=opp.tenant,
                    opportunity=opp,
                    title=f'Stale opportunity: {opp.name} in {stage} for {days}+ days',
                    defaults={
                        'type': 'FOLLOW_UP',
                        'priority': 'HIGH',
                        'due_at': timezone.now() + timedelta(days=1),
                        'assigned_to': opp.owner,
                        'created_by': opp.owner,
                    }
                )
                alerts += 1

        return alerts


# Celery Tasks (to be registered in sales_crm/tasks.py)
def create_celery_tasks():
    """Create Celery task definitions."""
    return {
        'execute_scheduled_campaigns': {
            'task': 'sales_crm.tasks.execute_scheduled_campaigns',
            'schedule': 300.0,
        },
        'run_inactive_lead_detection': {
            'task': 'sales_crm.tasks.run_inactive_lead_detection',
            'schedule': 86400.0,
        },
        'run_daily_lead_qualification': {
            'task': 'sales_crm.tasks.run_daily_lead_qualification',
            'schedule': 86400.0,
        },
        'run_followup_reminders': {
            'task': 'sales_crm.tasks.run_followup_reminders',
            'schedule': 3600.0,
        },
        'run_opportunity_stale_detection': {
            'task': 'sales_crm.tasks.run_opportunity_stale_detection',
            'schedule': 86400.0,
        },
        'run_lead_inactivity_detection': {
            'task': 'sales_crm.tasks.run_lead_inactivity_detection',
            'schedule': 86400.0,
        },
        'run_lead_score_recheck': {
            'task': 'sales_crm.tasks.run_lead_score_recheck',
            'schedule': 86400.0,
        },
        'execute_followup_sequences': {
            'task': 'sales_crm.tasks.execute_followup_sequences',
            'schedule': 3600.0,
        },
        'send_meeting_reminders': {
            'task': 'sales_crm.tasks.send_meeting_reminders',
            'schedule': 3600.0,
        },
        'process_inbound_replies': {
            'task': 'sales_crm.tasks.process_inbound_replies',
            'schedule': 300.0,
        },
    }


# Singleton instance
executor = AutomationExecutor()