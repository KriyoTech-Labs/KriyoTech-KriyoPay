"""HR API smoke and access tests against the current workspace endpoints."""

from unittest.mock import patch

import pytest
from rest_framework.test import APIClient

from accounts.models import Membership, User
from hr.models import HREmployee, HRLeaveType
from tenants.models import Tenant

pytestmark = pytest.mark.django_db

FEATURES = (
    "employee_management", "attendance_tracking", "leave_management",
    "payroll_processing", "compensation_management", "performance_review",
    "recruitment_management", "onboarding", "offboarding", "hr_reports",
    "employee_self_service",
)


@pytest.fixture
def workspace():
    tenant = Tenant.objects.create(name="HR test", workspace_key="hr-api-test")
    user = User.objects.create_user(username="hr-api", email="hr-api@example.test")
    Membership.objects.create(tenant=tenant, user=user, role=Membership.Role.HR)
    employee = HREmployee.objects.create(
        tenant=tenant, user=user, employee_code="HR-001", first_name="Test",
    )
    with (
        patch("admin_console.kriyohr_products.subscription_access", return_value=True),
        patch("hr.hr_permissions.entitlements_for", return_value={
            "features": {feature: {"enabled": True} for feature in FEATURES}
        }),
    ):
        yield tenant, user, employee


@pytest.fixture
def hr_client(workspace):
    tenant, user, _ = workspace
    client = APIClient()
    client.force_authenticate(user)
    client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    return client


@pytest.mark.parametrize("endpoint", [
    "employees", "leave/requests", "payroll/runs", "attendance", "timesheets",
    "recruitment/jobs", "training/courses", "performance/appraisals", "surveys",
    "assets", "documents", "helpdesk/tickets", "announcements", "grievances",
    "gate-passes", "holidays", "departments", "designations",
])
def test_hr_collection_loads(hr_client, endpoint):
    response = hr_client.get(f"/api/v1/hr/{endpoint}")
    assert response.status_code == 200, response.data
    assert isinstance(response.data, list) or isinstance(response.data.get("results"), list)


def test_employee_create_and_retrieve(hr_client):
    response = hr_client.post("/api/v1/hr/employees", {
        "employee_code": "HR-002", "first_name": "New", "last_name": "Employee",
        "work_email": "new@example.test",
    }, format="json")
    assert response.status_code == 201, response.data
    detail = hr_client.get(f"/api/v1/hr/employees/{response.data['id']}")
    assert detail.status_code == 200
    assert detail.data["employee_code"] == "HR-002"


def test_helpdesk_ticket_uses_linked_employee(hr_client, workspace):
    response = hr_client.post("/api/v1/hr/helpdesk/tickets", {
        "subject": "Payroll query", "description": "Question about payslip",
        "category": "Payroll", "priority": "MEDIUM",
    }, format="json")
    assert response.status_code == 201, response.data
    assert str(response.data["employee_id"]) == str(workspace[2].pk)


def test_leave_request_validates_dates_and_workspace(hr_client, workspace):
    leave_type = HRLeaveType.objects.create(tenant=workspace[0], name="Annual")
    payload = {"leave_type_id": str(leave_type.pk), "start_date": "2030-03-15",
               "end_date": "2030-03-14", "reason": "Vacation"}
    response = hr_client.post("/api/v1/hr/leave/requests", payload, format="json")
    assert response.status_code == 400
    payload["end_date"] = "2030-03-16"
    response = hr_client.post("/api/v1/hr/leave/requests", payload, format="json")
    assert response.status_code == 201, response.data
    assert str(response.data["employee_id"]) == str(workspace[2].pk)


def test_unauthenticated_access_denied():
    response = APIClient().get("/api/v1/hr/employees")
    assert response.status_code in (401, 403)


def test_other_workspace_employee_is_not_visible(hr_client):
    other = Tenant.objects.create(name="Other HR", workspace_key="other-hr-test")
    employee = HREmployee.objects.create(tenant=other, first_name="Private", employee_code="OTHER-1")
    response = hr_client.get(f"/api/v1/hr/employees/{employee.pk}")
    assert response.status_code == 404

@pytest.mark.parametrize(("endpoint", "payload"), [
    ("holidays", {"name": "Test holiday", "holiday_date": "2030-01-01", "is_public": True}),
    ("departments", {"name": "Engineering"}),
    ("designations", {"name": "Engineer"}),
    ("training/courses", {"title": "Leadership", "description": "Training", "duration_hours": 4}),
    ("forms", {"name": "Feedback", "schema_json": '{"fields": []}'}),
    ("announcements", {"title": "Update", "content": "Workspace update", "priority": "NORMAL"}),
])
def test_hr_create_records(hr_client, endpoint, payload):
    response = hr_client.post(f"/api/v1/hr/{endpoint}", payload, format="json")
    assert response.status_code == 201, response.data


def test_performance_review_and_survey_creation(hr_client, workspace):
    review = hr_client.post("/api/v1/hr/performance/appraisals", {
        "employee_id": str(workspace[2].pk), "review_period": "2030 H1",
    }, format="json")
    assert review.status_code == 201, review.data
    survey = hr_client.post("/api/v1/hr/surveys", {
        "title": "Engagement", "questions": [
            {"question_text": "How is your experience?", "question_type": "RATING", "is_required": True}
        ],
    }, format="json")
    assert survey.status_code == 201, survey.data


def test_invalid_form_schema_is_rejected(hr_client):
    response = hr_client.post("/api/v1/hr/forms", {
        "name": "Invalid", "schema_json": "{",
    }, format="json")
    assert response.status_code == 400
    assert "schema_json" in response.data

def test_attendance_check_in_and_duplicate_guard(hr_client):
    url = "/api/v1/hr/attendance"
    first = hr_client.post(url, {"action": "CHECK_IN"}, format="json")
    assert first.status_code == 201, first.data
    duplicate = hr_client.post(url, {"action": "CHECK_IN"}, format="json")
    assert duplicate.status_code == 409, duplicate.data
    checkout = hr_client.post(url, {"action": "CHECK_OUT"}, format="json")
    assert checkout.status_code == 200, checkout.data


def test_payroll_rejects_missing_salary(hr_client):
    response = hr_client.post("/api/v1/hr/payroll/runs", {
        "period_year": 2020, "period_month": 1, "currency": "INR",
    }, format="json")
    assert response.status_code == 409, response.data
    assert "salary" in response.data["error"].lower()


def test_recruitment_job_creation(hr_client):
    response = hr_client.post("/api/v1/hr/recruitment/jobs", {
        "title": "Software Engineer", "employment_type": "FULL_TIME", "status": "OPEN",
        "description": "Engineering role",
    }, format="json")
    assert response.status_code == 201, response.data
