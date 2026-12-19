import pytest
from django.urls import resolve
from rest_framework.views import APIView


@pytest.mark.parametrize('resource', [
    'access', 'dashboard', 'employees', 'departments', 'designations',
    'attendance', 'attendance/corrections', 'shifts', 'shift-assignments',
    'timesheets', 'overtime-requests', 'payroll/runs', 'reimbursements',
    'loans', 'recruitment/jobs', 'onboarding', 'training/courses', 'forms',
    'assets', 'tax-declarations', 'performance/appraisals', 'performance/goals', 'certifications',
    'surveys', 'documents', 'announcements', 'helpdesk/tickets', 'grievances',
    'gate-passes', 'leave/types', 'leave/requests', 'holidays',
])
def test_hr_api_routes_resolve_to_rest_views(resource):
    match = resolve(f'/api/v1/hr/{resource}')
    assert issubclass(match.func.view_class, APIView)
