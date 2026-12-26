"""
Tests for Sales CRM Module
"""
import uuid
from decimal import Decimal
from django.test import TestCase
from django.utils import timezone

from tenants.models import Tenant
from accounts.models import User, Membership
from sales_crm.models import (
    Lead, Company, Contact, Opportunity, Task, Activity,
    SalesPipeline, SalesPipelineStage, SalesLeadSource,
    SalesAgentConfiguration, SalesEmailTemplate,
    SalesCampaign, SalesCampaignRecipient, SalesCommunication,
    SalesAutomation, SalesSuppressionEntry,
)


class SalesCRMTestCase(TestCase):
    def setUp(self):
        self.tenant = Tenant.objects.create(
            name='Test Tenant',
            workspace_key='test-tenant',
        )
        self.user = User.objects.create_user(
            email='test@example.com',
            username='testuser',
            password='testpass123',
        )
        self.membership = Membership.objects.create(
            tenant=self.tenant,
            user=self.user,
            role=Membership.Role.OWNER,
            is_active=True,
        )

    def test_lead_creation(self):
        lead = Lead.objects.create(
            tenant=self.tenant,
            first_name='John',
            last_name='Doe',
            company_name='Acme Corp',
            email='john@acme.com',
            phone='+1234567890',
            industry='Manufacturing',
            source='WEBSITE',
            status=Lead.Status.NEW,
            estimated_value=Decimal('50000.00'),
            owner=self.user,
        )
        self.assertEqual(lead.first_name, 'John')
        self.assertEqual(lead.status, Lead.Status.NEW)
        self.assertEqual(lead.tenant, self.tenant)

    def test_lead_conversion(self):
        lead = Lead.objects.create(
            tenant=self.tenant,
            first_name='Jane',
            last_name='Smith',
            company_name='Tech Inc',
            email='jane@tech.com',
            status=Lead.Status.QUALIFIED,
            estimated_value=Decimal('75000.00'),
            owner=self.user,
        )

        # Convert lead
        company = Company.objects.create(
            tenant=self.tenant,
            name=lead.company_name,
            industry=lead.industry,
        )
        contact = Contact.objects.create(
            tenant=self.tenant,
            company=company,
            first_name=lead.first_name,
            last_name=lead.last_name,
            email=lead.email,
        )
        opportunity = Opportunity.objects.create(
            tenant=self.tenant,
            company=company,
            contact=contact,
            name=f'{company.name} opportunity',
            value=lead.estimated_value,
        )

        lead.company = company
        lead.status = Lead.Status.CONVERTED
        lead.save()

        self.assertEqual(lead.status, Lead.Status.CONVERTED)
        self.assertEqual(company.name, 'Tech Inc')
        self.assertEqual(contact.email, 'jane@tech.com')
        self.assertEqual(opportunity.value, Decimal('75000.00'))

    def test_company_creation(self):
        company = Company.objects.create(
            tenant=self.tenant,
            name='Global Logistics',
            industry='Transportation',
            city='Mumbai',
            state='Maharashtra',
            country='India',
            company_size='LARGE',
            relationship_status='PROSPECT',
        )
        self.assertEqual(company.name, 'Global Logistics')
        self.assertEqual(company.relationship_status, 'PROSPECT')

    def test_contact_creation(self):
        company = Company.objects.create(
            tenant=self.tenant,
            name='Test Company',
        )
        contact = Contact.objects.create(
            tenant=self.tenant,
            company=company,
            first_name='Alice',
            last_name='Johnson',
            email='alice@test.com',
            title='CTO',
            decision_maker=True,
            is_primary=True,
        )
        self.assertEqual(contact.first_name, 'Alice')
        self.assertTrue(contact.decision_maker)
        self.assertTrue(contact.is_primary)

    def test_opportunity_pipeline(self):
        pipeline = SalesPipeline.objects.create(
            tenant=self.tenant,
            name='Default Pipeline',
            is_default=True,
        )
        stage = SalesPipelineStage.objects.create(
            pipeline=pipeline,
            name='Discovery',
            order=1,
            probability=20,
        )
        company = Company.objects.create(tenant=self.tenant, name='Client Co')
        contact = Contact.objects.create(
            tenant=self.tenant, company=company, first_name='Bob', email='bob@client.com'
        )
        opportunity = Opportunity.objects.create(
            tenant=self.tenant,
            company=company,
            contact=contact,
            name='New Deal',
            value=Decimal('100000.00'),
            pipeline=pipeline,
            stage='DISCOVERY',
        )
        self.assertEqual(opportunity.pipeline, pipeline)
        self.assertEqual(opportunity.stage, 'DISCOVERY')
        self.assertEqual(opportunity.weighted_value, Decimal('20000.00'))  # 100000 * 20%

    def test_activity_logging(self):
        lead = Lead.objects.create(
            tenant=self.tenant, first_name='Test', last_name='Lead', email='test@lead.com'
        )
        activity = Activity.objects.create(
            tenant=self.tenant,
            lead=lead,
            kind='NOTE',
            subject='Initial contact',
            details='Spoke with decision maker',
            created_by=self.user,
        )
        self.assertEqual(activity.kind, 'NOTE')
        self.assertEqual(activity.lead, lead)

    def test_task_management(self):
        lead = Lead.objects.create(
            tenant=self.tenant, first_name='Task', last_name='Lead', email='task@lead.com'
        )
        task = Task.objects.create(
            tenant=self.tenant,
            lead=lead,
            title='Follow up call',
            type='CALL',
            priority='HIGH',
            due_at=timezone.now() + timezone.timedelta(days=1),
            assigned_to=self.user,
        )
        self.assertEqual(task.title, 'Follow up call')
        self.assertFalse(task.completed_at)

        # Complete task
        task.completed_at = timezone.now()
        task.save()
        self.assertIsNotNone(task.completed_at)

    def test_pipeline_stages(self):
        pipeline = SalesPipeline.objects.create(
            tenant=self.tenant,
            name='Sales Pipeline',
            is_default=True,
        )
        stages = [
            SalesPipelineStage(pipeline=pipeline, name='New', order=1, probability=10),
            SalesPipelineStage(pipeline=pipeline, name='Discovery', order=2, probability=25),
            SalesPipelineStage(pipeline=pipeline, name='Proposal', order=3, probability=50),
            SalesPipelineStage(pipeline=pipeline, name='Negotiation', order=4, probability=75),
            SalesPipelineStage(pipeline=pipeline, name='Won', order=5, probability=100, is_won=True),
            SalesPipelineStage(pipeline=pipeline, name='Lost', order=6, probability=0, is_lost=True),
        ]
        SalesPipelineStage.objects.bulk_create(stages)

        self.assertEqual(pipeline.stages.count(), 6)
        won_stage = pipeline.stages.get(is_won=True)
        self.assertEqual(won_stage.name, 'Won')

    def test_ai_configuration(self):
        config = SalesAgentConfiguration.objects.create(
            tenant=self.tenant,
            enabled=True,
            discovery_enabled=True,
            max_daily_discovery=100,
        )
        self.assertTrue(config.enabled)
        self.assertEqual(config.max_daily_discovery, 100)

    def test_email_template(self):
        template = SalesEmailTemplate.objects.create(
            tenant=self.tenant,
            name='Intro Email',
            subject='Introduction: {{company_name}}',
            body_html='Hi {{first_name}},<br>We offer...',
            category='INTRO',
            tone='PROFESSIONAL',
        )
        self.assertEqual(template.category, 'INTRO')

    def test_campaign_creation(self):
        template = SalesEmailTemplate.objects.create(
            tenant=self.tenant,
            name='Campaign Template',
            subject='Campaign Subject',
            body_html='Campaign body',
        )
        campaign = SalesCampaign.objects.create(
            tenant=self.tenant,
            name='Q1 Outreach',
            channel='EMAIL',
            email_template=template,
            status='DRAFT',
            max_per_day=50,
        )
        lead = Lead.objects.create(
            tenant=self.tenant, first_name='Campaign', last_name='Lead', email='campaign@lead.com'
        )
        recipient = SalesCampaignRecipient.objects.create(
            campaign=campaign,
            lead=lead,
            status='PENDING',
        )
        self.assertEqual(campaign.recipients.count(), 1)
        self.assertEqual(recipient.lead, lead)

    def test_communication_tracking(self):
        lead = Lead.objects.create(
            tenant=self.tenant, first_name='Comm', last_name='Lead', email='comm@lead.com'
        )
        comm = SalesCommunication.objects.create(
            tenant=self.tenant,
            lead=lead,
            channel='EMAIL',
            direction='OUTBOUND',
            status='DRAFT',
            subject='Test Email',
            body_html='<p>Test</p>',
            to_email='comm@lead.com',
            from_user=self.user,
        )
        self.assertEqual(comm.status, 'DRAFT')

        # Approve
        comm.status = SalesCommunication.Status.APPROVED
        comm.approved_by = self.user
        comm.approved_at = timezone.now()
        comm.save()

        # Send
        comm.status = SalesCommunication.Status.SENT
        comm.sent_at = timezone.now()
        comm.save()

        self.assertEqual(comm.status, 'SENT')
        self.assertIsNotNone(comm.sent_at)

    def test_suppression_list(self):
        entry = SalesSuppressionEntry.objects.create(
            tenant=self.tenant,
            email='unsub@example.com',
            reason='UNSUBSCRIBED',
        )
        self.assertTrue(
            SalesSuppressionEntry.objects.filter(tenant=self.tenant, email='unsub@example.com').exists()
        )

        # Duplicate should fail
        with self.assertRaises(Exception):
            SalesSuppressionEntry.objects.create(
                tenant=self.tenant,
                email='unsub@example.com',
                reason='BOUNCED',
            )

    def test_automation_workflow(self):
        automation = SalesAutomation.objects.create(
            tenant=self.tenant,
            name='Welcome Sequence',
            trigger='LEAD_CREATED',
            trigger_config={'source': 'WEBSITE'},
            workflow_definition={
                'steps': [
                    {'name': 'send_email', 'type': 'send_email', 'delay_seconds': 0},
                    {'name': 'create_task', 'type': 'create_task', 'delay_seconds': 86400},
                ]
            },
        )
        self.assertEqual(automation.trigger, 'LEAD_CREATED')

    def test_lead_scoring_history(self):
        lead = Lead.objects.create(
            tenant=self.tenant, first_name='Score', last_name='Lead', email='score@lead.com'
        )
        from sales_crm.models import SalesLeadScore
        score = SalesLeadScore.objects.create(
            lead=lead,
            score=85,
            category='HOT',
            factors={'industry_relevance': 90, 'geographic_relevance': 80},
            reasoning='Strong fit for our services',
            missing_info=['Phone number'],
            recommended_action='Schedule demo call',
        )
        self.assertEqual(lead.score_history.count(), 1)
        self.assertEqual(score.category, 'HOT')


class SalesCRMAPIViewTest(TestCase):
    def setUp(self):
        self.tenant = Tenant.objects.create(
            name='API Test Tenant',
            workspace_key='api-test',
        )
        # Ensure default branch exists
        from tenants.models import Branch
        Branch.objects.get_or_create(
            tenant=self.tenant,
            code='main',
            defaults={'name': 'Main branch', 'active': True, 'is_default': True},
        )
        self.user = User.objects.create_user(
            email='api@example.com',
            username='apiuser',
            password='testpass123',
        )
        self.membership = Membership.objects.create(
            tenant=self.tenant,
            user=self.user,
            role=Membership.Role.SALES_REP,
            is_active=True,
        )

    def test_lead_list_requires_auth(self):
        from rest_framework.test import APIClient
        client = APIClient()
        response = client.get('/api/v1/sales/leads')
        self.assertEqual(response.status_code, 401)

    def test_lead_crud_with_auth(self):
        from rest_framework.test import APIClient
        from rest_framework_simplejwt.tokens import RefreshToken

        client = APIClient()
        refresh = RefreshToken.for_user(self.user)
        client.credentials(HTTP_AUTHORIZATION=f'Bearer {refresh.access_token}',
                          HTTP_X_WORKSPACE=self.tenant.workspace_key)

        # Create lead
        response = client.post('/api/v1/sales/leads', {
            'first_name': 'API',
            'last_name': 'Lead',
            'email': 'api@lead.com',
            'company_name': 'API Corp',
            'status': 'NEW',
        }, format='json')
        self.assertEqual(response.status_code, 201)
        lead_id = response.data['id']

        # List leads
        response = client.get('/api/v1/sales/leads')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data['results']), 1)

        # Get lead
        response = client.get(f'/api/v1/sales/leads/{lead_id}')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['email'], 'api@lead.com')

        # Update lead
        response = client.patch(f'/api/v1/sales/leads/{lead_id}', {
            'status': 'CONTACTED',
        }, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['status'], 'CONTACTED')

        # Delete lead
        response = client.delete(f'/api/v1/sales/leads/{lead_id}')
        self.assertEqual(response.status_code, 204)

    def workspace_client(self, role=None):
        from rest_framework.test import APIClient

        if role:
            self.membership.role = role
            self.membership.save(update_fields=['role'])
        client = APIClient()
        client.force_authenticate(self.user)
        client.credentials(HTTP_X_WORKSPACE=self.tenant.workspace_key)
        return client

    def test_task_lifecycle_and_workspace_isolation(self):
        other = Tenant.objects.create(name='Other company', workspace_key='crm-other')
        foreign_task = Task.objects.create(tenant=other, title='Private follow-up')
        foreign_lead = Lead.objects.create(tenant=other, first_name='Private lead')
        client = self.workspace_client()

        denied = client.post('/api/v1/sales/tasks', {
            'title': 'Invalid link', 'lead': str(foreign_lead.pk),
        }, format='json')
        self.assertEqual(denied.status_code, 400)
        self.assertEqual(client.get(f'/api/v1/sales/tasks/{foreign_task.pk}').status_code, 404)
        created = client.post('/api/v1/sales/tasks', {'title': 'Call buyer'}, format='json')
        self.assertEqual(created.status_code, 201, created.data)
        task_url = f"/api/v1/sales/tasks/{created.data['id']}"
        self.assertEqual(client.get(task_url).status_code, 200)
        self.assertEqual(client.patch(task_url, {'title': 'Call procurement'}, format='json').status_code, 200)
        self.assertEqual(client.get('/api/v1/sales/tasks', {'search': 'procurement'}).data['count'], 1)
        self.assertEqual(client.post(f'{task_url}/complete', {}, format='json').status_code, 200)
        self.assertEqual(client.post(f'{task_url}/complete', {}, format='json').status_code, 400)
        self.assertEqual(Activity.objects.filter(tenant=self.tenant, kind='TASK_COMPLETED').count(), 1)

    def test_bulk_archive_preserves_status(self):
        lead = Lead.objects.create(tenant=self.tenant, first_name='Qualified buyer', status=Lead.Status.QUALIFIED)
        client = self.workspace_client()
        response = client.post('/api/v1/sales/leads/bulk-update', {
            'lead_ids': [str(lead.pk)], 'archived': True,
        }, format='json')
        self.assertEqual(response.status_code, 200)
        lead.refresh_from_db()
        self.assertTrue(lead.archived)
        self.assertEqual(lead.status, Lead.Status.QUALIFIED)
        self.assertEqual(client.get('/api/v1/sales/leads').data['count'], 0)

    def test_dashboard_scope_uses_real_weighted_values(self):
        company = Company.objects.create(tenant=self.tenant, name='Buyer')
        pipeline = SalesPipeline.objects.create(tenant=self.tenant, name='Transport')
        Opportunity.objects.create(
            tenant=self.tenant, company=company, pipeline=pipeline, owner=self.user,
            name='Open deal', value=Decimal('1000'), probability=25,
        )
        Opportunity.objects.create(tenant=self.tenant, company=company, name='Deal outside selected pipeline', value=500)
        client = self.workspace_client()
        response = client.get('/api/v1/sales/dashboard', {'pipeline': pipeline.pk, 'owner': self.user.pk})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['active_opportunities'], 1)
        self.assertEqual(Decimal(response.data['weighted_pipeline_value']), Decimal('250'))
        self.assertEqual(client.get('/api/v1/sales/dashboard', {'start_date': '2030-02-01', 'end_date': '2030-01-01'}).status_code, 400)

    def test_manual_workflow_persists_results_and_rolls_back_partial_failure(self):
        client = self.workspace_client(Membership.Role.OWNER)
        action = {'name': 'follow_up', 'type': 'create_task', 'config': {'title': 'Check booking', 'due_in_days': 1}}
        workflow = SalesAutomation.objects.create(
            tenant=self.tenant, name='Manual follow-up', trigger='MANUAL',
            workflow_definition={'steps': [action]},
        )
        url = f'/api/v1/sales/automations/{workflow.pk}/trigger'
        payload = {'idempotency_key': 'booking-check'}
        first = client.post(url, payload, format='json')
        again = client.post(url, payload, format='json')
        self.assertEqual(first.status_code, 200, first.data)
        self.assertEqual(first.data['status'], 'COMPLETED')
        self.assertEqual(again.data, first.data)
        self.assertEqual(Task.objects.filter(tenant=self.tenant, title='Check booking').count(), 1)
        workflow.workflow_definition = {'steps': [action, {'type': 'send_email'}]}
        workflow.save(update_fields=['workflow_definition'])
        failed = client.post(url, {'idempotency_key': 'failed-run'}, format='json')
        self.assertEqual(failed.data['status'], 'FAILED')
        self.assertEqual(Task.objects.filter(tenant=self.tenant, title='Check booking').count(), 1)
        self.assertEqual(workflow.executions.get(pk=failed.data['execution_id']).steps_completed, [])
        self.assertEqual(self.workspace_client(Membership.Role.SALES_REP).post(url, {}, format='json').status_code, 403)

    def test_workflow_search_combines_status_and_workspace_scope(self):
        other = Tenant.objects.create(name='Other workflow workspace', workspace_key='other-workflow')
        match = SalesAutomation.objects.create(tenant=self.tenant, name='Follow-up', description='Check booking', trigger='MANUAL', is_active=False)
        SalesAutomation.objects.create(tenant=self.tenant, name='Booking reminder', trigger='MANUAL', is_active=True)
        SalesAutomation.objects.create(tenant=other, name='Booking follow-up', trigger='MANUAL', is_active=False)
        client = self.workspace_client(Membership.Role.OWNER)

        response = client.get('/api/v1/sales/automations', {'search': ' Booking ', 'is_active': 'false', 'page_size': 1})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['count'], 1)
        self.assertEqual(response.data['results'][0]['id'], str(match.pk))

    def test_campaign_recipient_and_status_lifecycle(self):
        client = self.workspace_client()
        campaign = SalesCampaign.objects.create(tenant=self.tenant, name='Sample campaign')
        lead = Lead.objects.create(tenant=self.tenant, first_name='Buyer')
        url = f'/api/v1/sales/campaigns/{campaign.pk}'
        recipient = client.post(f'{url}/recipients', {'lead': str(lead.pk)}, format='json')
        self.assertEqual(recipient.status_code, 201, recipient.data)
        approved = client.post(f'{url}/recipients/bulk-approve', {'recipient_ids': [recipient.data['id']]}, format='json')
        self.assertEqual(approved.data['approved'], 1)
        self.assertEqual(client.get(f'{url}/analytics').data['status_breakdown']['APPROVED'], 1)
        self.assertEqual(client.post(f'{url}/launch', {}, format='json').data['status'], 'SCHEDULED')
        self.assertEqual(client.post(f'{url}/pause', {}, format='json').data['status'], 'PAUSED')

    def test_workspace_search_respects_crm_product_and_tenant(self):
        from admin_console.models import CompanyProductAccess, Feature, KriyoProduct, TenantFeatureOverride

        other = Tenant.objects.create(name='Outside tenant', workspace_key='outside-crm')
        visible = Lead.objects.create(tenant=self.tenant, first_name='Regional prospect')
        Lead.objects.create(tenant=other, first_name='Regional prospect')
        feature, _ = Feature.objects.get_or_create(key='lead_management', defaults={'name': 'Lead management'})
        TenantFeatureOverride.objects.create(tenant=self.tenant, feature=feature, enabled=True)
        client = self.workspace_client()
        result = client.get('/api/v1/search/workspace', {'q': 'regional'}).data['results']
        self.assertEqual([row['id'] for row in result if row['kind'] == 'crm-lead'], [str(visible.pk)])
        CompanyProductAccess.objects.create(tenant=self.tenant, product=KriyoProduct.CRM, enabled=False)
        self.assertEqual(client.get('/api/v1/sales/leads').status_code, 403)
        self.assertEqual(client.get('/api/v1/search/workspace', {'q': 'regional'}).data['results'], [])

    def test_lead_import_duplicate_review_and_filtered_export(self):
        from django.core.files.uploadedfile import SimpleUploadedFile

        client = self.workspace_client()
        csv_file = SimpleUploadedFile(
            'leads.csv', b'first_name,email\nAlice,alice@example.invalid\nInvalid,not-an-email\n',
            content_type='text/csv',
        )
        imported = client.post('/api/v1/sales/leads/import', {'file': csv_file}, format='multipart')
        self.assertEqual(imported.data['created'], 1)
        self.assertEqual(len(imported.data['errors']), 1)
        Lead.objects.create(tenant=self.tenant, first_name='Backup', email='ALICE@example.invalid')
        Lead.objects.create(tenant=self.tenant, first_name='No contact')
        Lead.objects.create(tenant=self.tenant, first_name='Another blank contact')
        duplicates = client.get('/api/v1/sales/leads/duplicates').data['duplicates']
        self.assertEqual([(group['email'], group['count']) for group in duplicates], [('alice@example.invalid', 2)])
        export = client.get('/api/v1/sales/leads/export', {'source': 'IMPORT'})
        self.assertIn(b'Alice', export.content)
        self.assertNotIn(b'Backup', export.content)
        review = client.post('/api/v1/sales/ai/discover', {'max_results': 5}, format='json')
        self.assertEqual(review.status_code, 200, review.data)
        self.assertEqual(review.data['leads_found'], 1)
        self.assertEqual(Lead.objects.filter(tenant=self.tenant).count(), 4)

    def test_pipeline_reorder_swaps_unique_positions(self):
        pipeline = SalesPipeline.objects.create(tenant=self.tenant, name='Pipeline')
        first = SalesPipelineStage.objects.create(pipeline=pipeline, name='NEW', order=10)
        second = SalesPipelineStage.objects.create(pipeline=pipeline, name='DISCOVERY', order=20)
        client = self.workspace_client(Membership.Role.OWNER)
        response = client.post(f'/api/v1/sales/pipelines/{pipeline.pk}/reorder', {'stage_orders': [
            {'id': str(first.pk), 'order': 20}, {'id': str(second.pk), 'order': 10},
        ]}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(list(pipeline.stages.values_list('name', flat=True)), ['DISCOVERY', 'NEW'])
