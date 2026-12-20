from unittest.mock import patch

from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import Membership, User
from tenants.models import Tenant
from hr.models import HREmployee, WorkflowDefinition, WorkflowNode, WorkflowConnection
from hr.models import KriyoConnectIntegration


class WorkflowExecutionTests(TestCase):
    def setUp(self):
        self.tenant = Tenant.objects.create(name='Workflow test', workspace_key='workflow-test')
        self.other = Tenant.objects.create(name='Other test', workspace_key='workflow-other')
        self.author = User.objects.create_user(username='author', email='author@example.test')
        self.reviewer = User.objects.create_user(username='reviewer', email='reviewer@example.test')
        for user in (self.author, self.reviewer):
            Membership.objects.create(tenant=self.tenant, user=user, role=Membership.Role.HR)
        self.client = APIClient()
        self.client.force_authenticate(self.author)
        self.client.credentials(HTTP_X_WORKSPACE=self.tenant.workspace_key)
        self.subscription = patch('admin_console.kriyohr_products.subscription_access', return_value=True)
        self.subscription.start()
        self.addCleanup(self.subscription.stop)

    def test_branch_and_separate_approval(self):
        response = self.client.post('/api/v1/hr/workflows', {
            'name': 'Review', 'trigger_type': 'leave_request',
            'nodes': [
                {'name': 'Start', 'node_type': 'start'},
                {'name': 'Check', 'node_type': 'condition', 'condition_field': 'skip',
                 'condition_value': 'yes', 'true_target': 3},
                {'name': 'Review', 'node_type': 'approval'},
                {'name': 'End', 'node_type': 'end'},
            ],
        }, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        workflow_id = response.data['id']
        self.assertEqual(self.client.post(f'/api/v1/hr/workflows/{workflow_id}/publish').status_code, 200)
        run = self.client.post(f'/api/v1/hr/workflows/{workflow_id}/run', {'input': {'skip': 'yes'}}, format='json')
        self.assertEqual(run.data['status'], 'completed')
        run = self.client.post(f'/api/v1/hr/workflows/{workflow_id}/run', {'input': {'skip': 'no'}}, format='json')
        self.assertEqual(run.data['status'], 'paused')
        decision = f"/api/v1/hr/workflows/runs/{run.data['id']}/decision"
        self.assertEqual(self.client.post(decision, {'decision': 'approve'}, format='json').status_code, 403)
        self.client.force_authenticate(self.reviewer)
        self.assertEqual(self.client.post(decision, {'decision': 'approve'}, format='json').data['status'], 'completed')

    def test_other_workspace_cannot_read_workflow(self):
        workflow = WorkflowDefinition.objects.create(tenant=self.other, name='Private', created_by=self.reviewer)
        response = self.client.get(f'/api/v1/hr/workflows/{workflow.pk}')
        self.assertEqual(response.status_code, 404)

    @patch('hr.kriyoconnect_integration.requests.post')
    def test_sync_retries_failed_employee(self, post):
        employee = HREmployee.objects.create(tenant=self.tenant, first_name='Test', employee_code='TEST-1')
        integration = KriyoConnectIntegration.objects.create(
            tenant=self.tenant, name='Test', api_base_url='https://example.test',
            client_id='test', client_secret='test', created_by=self.author,
            status='connected', is_verified=True,
        )
        post.return_value.status_code = 500
        url = f'/api/v1/kriyoconnect/integrations/{integration.pk}/sync-employees'
        first = self.client.post(url, {}, format='json')
        self.assertEqual(first.status_code, 200, first.content)
        self.assertEqual(first.data['summary']['records_failed'], 1)
        post.return_value.status_code = 201
        retry = self.client.post(url, {'retry_failed': True}, format='json')
        self.assertEqual(retry.data['summary']['records_successful'], 1)
        again = self.client.post(url, {'retry_failed': True}, format='json')
        self.assertEqual(again.data['summary']['records_processed'], 0)

    @patch('hr.voice_views.entitlements_for', return_value={'features': {
        'attendance_tracking': {'enabled': True}, 'payroll_processing': {'enabled': True},
        'leave_management': {'enabled': True},
    }})
    def test_voice_uses_linked_employee(self, _features):
        HREmployee.objects.create(tenant=self.tenant, user=self.author, first_name='Test', employee_code='TEST-2')
        response = self.client.post('/api/v1/hr/voice/query', {'query': 'my attendance'}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertIn('No attendance', response.data['text'])

    @patch('hr.workflow_actions.notify_hr_employee')
    def test_event_runs_published_hr_task_once(self, notify):
        from hr.workflow_actions import schedule_hr_event
        from hr.models import WorkflowEvent, WorkflowInstance
        employee = HREmployee.objects.create(tenant=self.tenant, first_name='Test', employee_code='TEST-3')
        response = self.client.post('/api/v1/hr/workflows', {
            'name': 'Welcome', 'trigger_type': 'employee_join',
            'nodes': [
                {'name': 'Start', 'node_type': 'start'},
                {'name': 'Welcome', 'node_type': 'task', 'task_type': 'employee_notify'},
                {'name': 'End', 'node_type': 'end'},
            ],
        }, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(self.client.post(f"/api/v1/hr/workflows/{response.data['id']}/publish").status_code, 200)
        with self.captureOnCommitCallbacks(execute=True):
            for _ in range(2):
                schedule_hr_event(self.tenant.pk, 'employee_join', employee.pk, employee.pk, self.author.pk)
        self.assertEqual(WorkflowEvent.objects.get(tenant=self.tenant).status, 'processed')
        self.assertEqual(WorkflowInstance.objects.filter(tenant=self.tenant).count(), 1)
        notify.assert_called_once()
