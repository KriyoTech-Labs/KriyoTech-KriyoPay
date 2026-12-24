"""
Tests for Sales CRM Automation Features
"""
from datetime import timedelta
from django.test import TestCase
from django.utils import timezone
import importlib

from tenants.models import Tenant
from accounts.models import User, Membership
from sales_crm.models import (
    Lead, Company, Contact, Opportunity, Task, Activity,
    SalesCampaign, SalesCampaignRecipient, SalesCommunication,
    SalesSuppressionEntry,
)
from sales_crm.ai_services import (
    SalesAIConfig, LeadDiscoveryService, DiscoveryCriteria,
    CompanyResearchService, LeadQualificationService,
    SalesAssistantService, OutreachService,
)


class AutomationTestCase(TestCase):
    def setUp(self):
        # Reload modules to ensure fresh code
        import sales_crm.automation.executors
        importlib.reload(sales_crm.automation.executors)
        from sales_crm.automation.executors import (
            AutomationExecutor, ResponseClassifier,
        )
        
        self.tenant = Tenant.objects.create(
            name='Test Tenant',
            workspace_key='test-tenant-auto',
        )
        self.user = User.objects.create_user(
            email='auto@example.com',
            username='autouser',
            password='testpass123',
        )
        self.membership = Membership.objects.create(
            tenant=self.tenant,
            user=self.user,
            role=Membership.Role.OWNER,
            is_active=True,
        )
        self.executor = AutomationExecutor()
        self.ResponseClassifier = ResponseClassifier

    def test_response_classifier_positive(self):
        """Test classification of positive replies."""
        replies = [
            "Yes, I'm very interested in your services. Let's schedule a meeting.",
            "Thanks for reaching out. What are your pricing options?",
            "Sounds great! Let's move forward with a demo.",
            "I'd like to know more about your proposal.",
        ]
        for reply in replies:
            result = self.ResponseClassifier.classify(reply)
            self.assertEqual(result['category'], 'INTERESTED')
            self.assertGreater(result['confidence'], 0.5)

    def test_response_classifier_negative(self):
        """Test classification of negative replies."""
        # Import fresh to avoid caching issues
        import sales_crm.automation.executors
        import importlib
        importlib.reload(sales_crm.automation.executors)
        from sales_crm.automation.executors import ResponseClassifier
        
        print(f"DEBUG: ResponseClassifier module = {ResponseClassifier.__module__}")
        
        replies = [
            "No thanks, we are not interested at this time.",
            "Please unsubscribe me from your list.",
            "Not interested, stop emailing me.",
            "We don't need your services.",
        ]
        for reply in replies:
            result = ResponseClassifier.classify(reply)
            print(f"DEBUG: Reply='{reply}' -> Category={result['category']}, Scores={result.get('scores', {})}")
            self.assertEqual(result['category'], 'NOT_INTERESTED')
            self.assertGreater(result['confidence'], 0.5)

    def test_response_classifier_out_of_office(self):
        """Test classification of out of office replies."""
        import sales_crm.automation.executors
        import importlib
        importlib.reload(sales_crm.automation.executors)
        from sales_crm.automation.executors import ResponseClassifier
        
        replies = [
            "I am out of office until Monday. Will respond then.",
            "Auto-reply: I'm on vacation until next week.",
            "Away on holiday, back on Friday.",
        ]
        for reply in replies:
            result = ResponseClassifier.classify(reply)
            self.assertEqual(result['category'], 'OUT_OF_OFFICE')

    def test_response_classifier_wrong_person(self):
        """Test classification of wrong person replies."""
        import sales_crm.automation.executors
        import importlib
        importlib.reload(sales_crm.automation.executors)
        from sales_crm.automation.executors import ResponseClassifier
        
        replies = [
            "Wrong person, please contact my colleague John.",
            "Not the right person, please forward to Jane.",
            "I'm not the right person for this.",
        ]
        for reply in replies:
            result = ResponseClassifier.classify(reply)
            self.assertEqual(result['category'], 'WRONG_PERSON')

    def test_response_classifier_neutral(self):
        """Test classification of neutral/empty replies."""
        import sales_crm.automation.executors
        import importlib
        importlib.reload(sales_crm.automation.executors)
        from sales_crm.automation.executors import ResponseClassifier
        
        result = ResponseClassifier.classify("")
        self.assertEqual(result['category'], 'UNKNOWN')

    def test_classify_and_handle_reply_interested(self):
        """Test handling of interested replies."""
        lead = Lead.objects.create(
            tenant=self.tenant,
            first_name='John',
            last_name='Doe',
            email='john@test.com',
            status=Lead.Status.CONTACTED,
            owner=self.user,
        )
        comm = SalesCommunication.objects.create(
            tenant=self.tenant,
            lead=lead,
            channel='EMAIL',
            direction='INBOUND',
            status=SalesCommunication.Status.REPLIED,
            body_text="Yes, I'm very interested! Let's schedule a call.",
            from_user=self.user,
        )

        result = self.executor.classify_and_handle_reply(comm)

        self.assertEqual(result['classification']['category'], 'INTERESTED')
        self.assertTrue(len(result['actions_taken']) > 0)
        self.assertTrue(any('Created urgent follow-up task' in a for a in result['actions_taken']))

        # Check task was created
        task = Task.objects.filter(lead=lead, type='CALL', priority='URGENT').first()
        self.assertIsNotNone(task)

    def test_classify_and_handle_reply_not_interested(self):
        """Test handling of not interested replies."""
        lead = Lead.objects.create(
            tenant=self.tenant,
            first_name='Jane',
            last_name='Smith',
            email='jane@test.com',
            status=Lead.Status.CONTACTED,
            owner=self.user,
        )
        comm = SalesCommunication.objects.create(
            tenant=self.tenant,
            lead=lead,
            channel='EMAIL',
            direction='INBOUND',
            status=SalesCommunication.Status.REPLIED,
            body_text="No thanks, not interested. Please remove me.",
            to_email='jane@test.com',
            from_user=self.user,
        )

        result = self.executor.classify_and_handle_reply(comm)

        self.assertEqual(result['classification']['category'], 'NOT_INTERESTED')
        self.assertTrue(any('suppression list' in a for a in result['actions_taken']))

        # Check suppression entry created
        suppression = SalesSuppressionEntry.objects.filter(
            tenant=self.tenant, email='jane@test.com'
        ).first()
        self.assertIsNotNone(suppression)

    def test_classify_and_handle_reply_oof(self):
        """Test handling of out of office replies."""
        lead = Lead.objects.create(
            tenant=self.tenant,
            first_name='Bob',
            last_name='Wilson',
            email='bob@test.com',
            status=Lead.Status.CONTACTED,
            owner=self.user,
        )
        comm = SalesCommunication.objects.create(
            tenant=self.tenant,
            lead=lead,
            channel='EMAIL',
            direction='INBOUND',
            status=SalesCommunication.Status.REPLIED,
            body_text="I'm out of office until next Monday.",
            from_user=self.user,
        )

        result = self.executor.classify_and_handle_reply(comm)

        self.assertEqual(result['classification']['category'], 'OUT_OF_OFFICE')
        self.assertTrue(any('OOO' in a for a in result['actions_taken']))

        # Check follow-up task scheduled for 7 days
        task = Task.objects.filter(lead=lead, type='FOLLOW_UP').first()
        self.assertIsNotNone(task)

    def test_classify_and_handle_reply_wrong_person(self):
        """Test handling of wrong person replies."""
        lead = Lead.objects.create(
            tenant=self.tenant,
            first_name='Alice',
            last_name='Brown',
            email='alice@test.com',
            status=Lead.Status.CONTACTED,
            owner=self.user,
        )
        company = Company.objects.create(
            tenant=self.tenant,
            name='Test Company',
        )
        contact = Contact.objects.create(
            tenant=self.tenant,
            company=company,
            first_name='Alice',
            last_name='Brown',
            email='alice@test.com',
        )
        comm = SalesCommunication.objects.create(
            tenant=self.tenant,
            lead=lead,
            contact=contact,
            channel='EMAIL',
            direction='INBOUND',
            status=SalesCommunication.Status.REPLIED,
            body_text="Wrong person, please contact my colleague.",
            from_user=self.user,
        )

        result = self.executor.classify_and_handle_reply(comm)

        self.assertEqual(result['classification']['category'], 'WRONG_PERSON')
        self.assertTrue(any('wrong person' in a.lower() for a in result['actions_taken']))

        # Check contact marked
        contact.refresh_from_db()
        self.assertTrue(contact.metadata.get('wrong_person'))

    def test_process_inbound_replies(self):
        """Test batch processing of inbound replies."""
        lead = Lead.objects.create(
            tenant=self.tenant,
            first_name='Test',
            last_name='User',
            email='test@batch.com',
            status=Lead.Status.CONTACTED,
            owner=self.user,
        )
        
        # Create multiple replies - use different leads for each
        lead1 = Lead.objects.create(
            tenant=self.tenant, first_name='Test1', last_name='User', email='test1@batch.com', 
            status=Lead.Status.CONTACTED, owner=self.user
        )
        lead2 = Lead.objects.create(
            tenant=self.tenant, first_name='Test2', last_name='User', email='test2@batch.com', 
            status=Lead.Status.CONTACTED, owner=self.user
        )
        lead3 = Lead.objects.create(
            tenant=self.tenant, first_name='Test3', last_name='User', email='test3@batch.com', 
            status=Lead.Status.CONTACTED, owner=self.user
        )
        
        for i, (body, lead_obj) in enumerate([
            ("Yes, interested!", lead1),
            ("Not interested", lead2),
            ("Out of office until Friday", lead3),
        ]):
            SalesCommunication.objects.create(
                tenant=self.tenant,
                lead=lead_obj,
                channel='EMAIL',
                direction='INBOUND',
                status=SalesCommunication.Status.REPLIED,
                body_text=body,
                from_user=self.user,
            )

        results = self.executor.process_inbound_replies()

        self.assertEqual(len(results), 3)
        categories = [r['result']['classification']['category'] for r in results]
        self.assertIn('INTERESTED', categories)
        self.assertIn('NOT_INTERESTED', categories)
        self.assertIn('OUT_OF_OFFICE', categories)

    def test_execute_followup_sequences(self):
        """Test automated follow-up sequence execution."""
        now = timezone.now()
        cutoff_3d = now - timedelta(days=3)
        cutoff_7d = now - timedelta(days=7)
        cutoff_14d = now - timedelta(days=14)

        # Create leads at different stages
        lead_3d = Lead.objects.create(
            tenant=self.tenant,
            first_name='Lead3',
            last_name='D',
            email='lead3@test.com',
            status=Lead.Status.CONTACTED,
            last_contacted_at=timezone.now() - timedelta(days=4),
            owner=self.user,
        )
        lead_7d = Lead.objects.create(
            tenant=self.tenant,
            first_name='Lead7',
            last_name='D',
            email='lead7@test.com',
            status=Lead.Status.RESPONDED,
            last_contacted_at=timezone.now() - timedelta(days=8),
            owner=self.user,
        )
        lead_14d = Lead.objects.create(
            tenant=self.tenant,
            first_name='Lead14',
            last_name='D',
            email='lead14@test.com',
            status=Lead.Status.QUALIFIED,
            updated_at=timezone.now() - timedelta(days=15),
            owner=self.user,
        )

        self.executor.execute_followup_sequences()

        # Check tasks created
        task_3d = Task.objects.filter(lead__email='lead3@test.com', type='FOLLOW_UP').first()
        self.assertIsNotNone(task_3d)
        self.assertEqual(task_3d.type, 'FOLLOW_UP')

        task_7d = Task.objects.filter(lead__email='lead7@test.com', type='FOLLOW_UP').first()
        self.assertIsNotNone(task_7d)

        task_14d = Task.objects.filter(lead__email='lead14@test.com', type='FOLLOW_UP').first()
        self.assertIsNotNone(task_14d)

    def test_send_meeting_reminders(self):
        """Test meeting reminder creation."""
        now = timezone.now()
        meeting = Task.objects.create(
            tenant=self.tenant,
            title='Client Meeting',
            type='MEETING',
            due_at=now + timedelta(hours=1),
            assigned_to=self.user,
            created_by=self.user,
        )

        reminders = self.executor.send_meeting_reminders()

        self.assertEqual(reminders_sent, 1)

        # Check activity created
        activity = Activity.objects.filter(
            kind='NOTE',
            subject__icontains='Meeting reminder',
        ).first()
        self.assertIsNotNone(activity)

    def test_run_lead_inactivity_detection(self):
        """Test multi-tier inactivity detection."""
        now = timezone.now()

        # Create leads at different inactivity levels for different tiers
        # Tier 1: 7-21 days inactive (8 days)
        lead_tier1 = Lead.objects.create(
            tenant=self.tenant,
            first_name='InactiveTier1',
            last_name='A',
            email='tier1@test.com',
            status=Lead.Status.NEW,
            last_contacted_at=timezone.now() - timedelta(days=10),
            owner=self.user,
        )
        # Tier 2: 21-45 days inactive (30 days)
        lead_tier2 = Lead.objects.create(
            tenant=self.tenant,
            first_name='InactiveTier2',
            last_name='B',
            email='tier2@test.com',
            status=Lead.Status.CONTACTED,
            last_contacted_at=timezone.now() - timedelta(days=30),
            owner=self.user,
        )
        # Tier 3: 45+ days inactive (50 days)
        lead_tier3 = Lead.objects.create(
            tenant=self.tenant,
            first_name='InactiveTier3',
            last_name='C',
            email='tier3@test.com',
            status=Lead.Status.RESPONDED,
            last_contacted_at=timezone.now() - timedelta(days=50),
            owner=self.user,
        )

        result = self.executor.run_lead_inactivity_detection()

        self.assertEqual(result['tier1'], 1)
        self.assertEqual(result['tier2'], 1)
        self.assertEqual(result['tier3'], 1)

        # Check tasks created with correct priorities
        task_tier1 = Task.objects.filter(lead__email='tier1@test.com', type='FOLLOW_UP').first()
        self.assertEqual(task_tier1.priority, 'LOW')

        task_tier2 = Task.objects.filter(lead__email='tier2@test.com', type='FOLLOW_UP').first()
        self.assertEqual(task_tier2.priority, 'HIGH')

        task_tier3 = Task.objects.filter(lead__email='tier3@test.com', type='FOLLOW_UP').first()
        self.assertEqual(task_tier3.priority, 'URGENT')

    def test_run_lead_score_recheck(self):
        """Test re-qualification of stale scores."""
        lead = Lead.objects.create(
            tenant=self.tenant,
            first_name='Stale',
            last_name='Score',
            email='stale@test.com',
            status=Lead.Status.QUALIFIED,
            ai_score=85,
            ai_last_scored_at=timezone.now() - timedelta(days=45),
            owner=self.user,
        )

        # Mock qualification service to avoid AI calls
        from unittest.mock import patch
        with patch.object(self.executor.qualification_service, 'qualify_lead') as mock_qualify:
            count = self.executor.run_lead_score_recheck()
            self.assertEqual(count, 1)
            mock_qualify.assert_called_once()

    def test_execute_followup_sequences(self):
        """Test automated follow-up sequences for different lead stages."""
        now = timezone.now()

        lead_3d = Lead.objects.create(
            tenant=self.tenant,
            first_name='Seq3',
            last_name='D',
            email='seq3@test.com',
            status=Lead.Status.CONTACTED,
            last_contacted_at=timezone.now() - timedelta(days=4),
            owner=self.user,
        )
        lead_7d = Lead.objects.create(
            tenant=self.tenant,
            first_name='Seq7',
            last_name='D',
            email='seq7@test.com',
            status=Lead.Status.RESPONDED,
            last_contacted_at=timezone.now() - timedelta(days=8),
            owner=self.user,
        )
        lead_14d = Lead.objects.create(
            tenant=self.tenant,
            first_name='Seq14',
            last_name='D',
            email='seq14@test.com',
            status=Lead.Status.QUALIFIED,
            updated_at=timezone.now() - timedelta(days=15),
            owner=self.user,
        )

        self.executor.execute_followup_sequences()

        # Check tasks created for each sequence
        task_3d = Task.objects.filter(lead__email='seq3@test.com', metadata__sequence='FOLLOW_UP_3D').first()
        self.assertIsNotNone(task_3d)

        task_7d = Task.objects.filter(lead__email='seq7@test.com', metadata__sequence='FOLLOW_UP_7D').first()
        self.assertIsNotNone(task_7d)

        task_14d = Task.objects.filter(lead__email='seq14@test.com', metadata__sequence='FOLLOW_UP_14D').first()
        self.assertIsNotNone(task_14d)

    def test_send_meeting_reminders(self):
        """Test meeting reminders are sent 2 hours before."""
        now = timezone.now()
        meeting = Task.objects.create(
            tenant=self.tenant,
            title='Client Meeting',
            type='MEETING',
            due_at=timezone.now() + timedelta(hours=1),
            assigned_to=self.user,
            created_by=self.user,
        )

        reminders_sent = self.executor.send_meeting_reminders()

        self.assertEqual(reminders_sent, 1)

        activity = Activity.objects.filter(
            kind='NOTE',
            subject__icontains='Meeting reminder',
        ).first()
        self.assertIsNotNone(activity)

    def test_run_lead_inactivity_detection(self):
        """Test multi-tier inactivity detection."""
        now = timezone.now()

        lead_7d = Lead.objects.create(
            tenant=self.tenant,
            first_name='Inactive7',
            last_name='A',
            email='tier1@test.com',
            status=Lead.Status.NEW,
            last_contacted_at=timezone.now() - timedelta(days=8),
            owner=self.user,
        )
        lead_21d = Lead.objects.create(
            tenant=self.tenant,
            first_name='Inactive21',
            last_name='B',
            email='tier2@test.com',
            status=Lead.Status.CONTACTED,
            last_contacted_at=timezone.now() - timedelta(days=22),
            owner=self.user,
        )
        lead_45d = Lead.objects.create(
            tenant=self.tenant,
            first_name='Inactive45',
            last_name='C',
            email='tier3@test.com',
            status=Lead.Status.RESPONDED,
            last_contacted_at=timezone.now() - timedelta(days=46),
            owner=self.user,
        )

        result = self.executor.run_lead_inactivity_detection()

        self.assertEqual(result['tier1'], 1)
        self.assertEqual(result['tier2'], 1)
        self.assertEqual(result['tier3'], 1)

        # Check correct priorities
        task_tier1 = Task.objects.filter(lead__email='tier1@test.com', type='FOLLOW_UP').first()
        self.assertEqual(task_tier1.priority, 'LOW')

        task_tier2 = Task.objects.filter(lead__email='tier2@test.com', type='FOLLOW_UP').first()
        self.assertEqual(task_tier2.priority, 'HIGH')

        task_tier3 = Task.objects.filter(lead__email='tier3@test.com', type='FOLLOW_UP').first()
        self.assertEqual(task_tier3.priority, 'URGENT')

    def test_run_lead_score_recheck(self):
        """Test re-qualification of stale scores."""
        lead = Lead.objects.create(
            tenant=self.tenant,
            first_name='Stale',
            last_name='Score',
            email='stale@test.com',
            status=Lead.Status.QUALIFIED,
            ai_score=85,
            ai_last_scored_at=timezone.now() - timedelta(days=45),
            owner=self.user,
        )

        from unittest.mock import patch
        with patch.object(self.executor.qualification_service, 'qualify_lead') as mock_qualify:
            count = self.executor.run_lead_score_recheck()
            self.assertEqual(count, 1)
            mock_qualify.assert_called_once()

    def test_execute_followup_sequences(self):
        """Test automated follow-up sequences for different lead stages."""
        now = timezone.now()

        lead_3d = Lead.objects.create(
            tenant=self.tenant,
            first_name='Seq3',
            last_name='D',
            email='seq3@test.com',
            status=Lead.Status.CONTACTED,
            last_contacted_at=timezone.now() - timedelta(days=4),
            owner=self.user,
        )
        lead_7d = Lead.objects.create(
            tenant=self.tenant,
            first_name='Seq7',
            last_name='D',
            email='seq7@test.com',
            status=Lead.Status.RESPONDED,
            last_contacted_at=timezone.now() - timedelta(days=8),
            owner=self.user,
        )
        # 3. Qualified lead with no proposal in 14+ days
        # Note: updated_at is auto_now=True, so we need to set it after creation
        lead_14d = Lead.objects.create(
            tenant=self.tenant,
            first_name='Seq14',
            last_name='D',
            email='seq14@test.com',
            status=Lead.Status.QUALIFIED,
            owner=self.user,
        )
        # Manually set updated_at to 15 days ago
        Lead.objects.filter(id=lead_14d.id).update(updated_at=timezone.now() - timedelta(days=15))

        self.executor.execute_followup_sequences()

        task_3d = Task.objects.filter(lead__email='seq3@test.com', metadata__sequence='FOLLOW_UP_3D').first()
        self.assertIsNotNone(task_3d)

        task_7d = Task.objects.filter(lead__email='seq7@test.com', metadata__sequence='FOLLOW_UP_7D').first()
        self.assertIsNotNone(task_7d)

        task_14d = Task.objects.filter(lead__email='seq14@test.com', metadata__sequence='FOLLOW_UP_14D').first()
        self.assertIsNotNone(task_14d)

    def test_send_meeting_reminders(self):
        """Test meeting reminders are sent 2 hours before."""
        meeting = Task.objects.create(
            tenant=self.tenant,
            title='Client Meeting',
            type='MEETING',
            due_at=timezone.now() + timedelta(hours=1),
            assigned_to=self.user,
            created_by=self.user,
        )

        reminders_sent = self.executor.send_meeting_reminders()

        self.assertEqual(reminders_sent, 1)

        activity = Activity.objects.filter(
            kind='NOTE',
            subject__icontains='Meeting reminder',
        ).first()
        self.assertIsNotNone(activity)

    def test_run_lead_inactivity_detection(self):
        """Test multi-tier inactivity detection."""
        now = timezone.now()

        lead_7d = Lead.objects.create(
            tenant=self.tenant,
            first_name='Inactive7',
            last_name='A',
            email='tier1@test.com',
            status=Lead.Status.NEW,
            last_contacted_at=timezone.now() - timedelta(days=8),
            owner=self.user,
        )
        lead_21d = Lead.objects.create(
            tenant=self.tenant,
            first_name='Inactive21',
            last_name='B',
            email='tier2@test.com',
            status=Lead.Status.CONTACTED,
            last_contacted_at=timezone.now() - timedelta(days=22),
            owner=self.user,
        )
        lead_45d = Lead.objects.create(
            tenant=self.tenant,
            first_name='Inactive45',
            last_name='C',
            email='tier3@test.com',
            status=Lead.Status.RESPONDED,
            last_contacted_at=timezone.now() - timedelta(days=46),
            owner=self.user,
        )

        result = self.executor.run_lead_inactivity_detection()

        self.assertEqual(result['tier1'], 1)
        self.assertEqual(result['tier2'], 1)
        self.assertEqual(result['tier3'], 1)

        task_tier1 = Task.objects.filter(lead__email='tier1@test.com', type='FOLLOW_UP').first()
        self.assertEqual(task_tier1.priority, 'LOW')

        task_tier2 = Task.objects.filter(lead__email='tier2@test.com', type='FOLLOW_UP').first()
        self.assertEqual(task_tier2.priority, 'HIGH')

        task_tier3 = Task.objects.filter(lead__email='tier3@test.com', type='FOLLOW_UP').first()
        self.assertEqual(task_tier3.priority, 'URGENT')

    def test_run_lead_score_recheck(self):
        """Test re-qualification of stale scores."""
        lead = Lead.objects.create(
            tenant=self.tenant,
            first_name='Stale',
            last_name='Score',
            email='stale@test.com',
            status=Lead.Status.QUALIFIED,
            ai_score=85,
            ai_last_scored_at=timezone.now() - timedelta(days=45),
            owner=self.user,
        )

        from unittest.mock import patch
        with patch.object(self.executor.qualification_service, 'qualify_lead') as mock_qualify:
            count = self.executor.run_lead_score_recheck()
            self.assertEqual(count, 1)
            mock_qualify.assert_called_once()