from datetime import date, datetime, time, timedelta
from decimal import Decimal, ROUND_HALF_UP

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import Membership, User
from hr.models import HRAttendance, HRAttendanceCorrection, HRCandidate, HRAnnouncement, HRCertification, HRDepartment, HREmployee, HREmployeeAsset, HREmployeeGatePass, HREmployeeGrievance, HREmployeeSalary, HREmployeeSalaryComponent, HREmployeeTraining, HRFormTemplate, HRGoal, HRHelpdeskTicket, HRHoliday, HRInterview, HRJobApplication, HRJobOffer, HRJobPosting, HRKPI, HRLeaveRequest, HRLeaveType, HROnboardingPlan, HROvertimeRequest, HRPerformanceAppraisal, HRSalaryComponent, HRTimesheet, HRTrainingCourse, HRSurvey, HRSurveyAnswer, HRPayrollRun, HRPayrollStatement, HRTaxDeclaration
from tenants.models import Tenant
from fleet.models import DriverSalaryRecord

from .billing import activate_paid_subscription
from .models import AdminAuditLog, AdminStaff, KriyoHRPrice, KriyoHRSubscription, Payment, Plan, Subscription
from .test_helpers import authenticate_staff


@pytest.fixture
def kriyohr_workspace(db):
    admin_user = User.objects.create_user(username='hr-admin', email='hr-admin@example.test')
    staff = AdminStaff.objects.create(user=admin_user, role=AdminStaff.Role.SUPER_ADMIN)
    admin = APIClient()
    authenticate_staff(admin, staff)
    tenant = Tenant.objects.create(name='HR tenant', workspace_key='hr-tenant')
    owner = User.objects.create_user(username='hr-owner', email='hr-owner@example.test')
    Membership.objects.create(user=owner, tenant=tenant, role=Membership.Role.OWNER)
    workspace = APIClient()
    workspace.force_authenticate(user=owner)
    workspace.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    hr_user = User.objects.create_user(username='hr-manager', email='hr-manager@example.test')
    Membership.objects.create(user=hr_user, tenant=tenant, role=Membership.Role.HR)
    hr = APIClient()
    hr.force_authenticate(user=hr_user)
    hr.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    return admin, workspace, hr, tenant, staff


def test_kriyohr_source_tiers_are_super_admin_configurable(kriyohr_workspace):
    admin, _, _, _, staff = kriyohr_workspace
    price, _ = KriyoHRPrice.objects.get_or_create(defaults={'active': True, 'currency': 'INR'})
    assert price.active
    assert price.monthly_price is None
    source_tiers = {plan['code']: plan for plan in price.plan_catalog}
    assert source_tiers['standard']['monthly_price'] == 299900
    assert source_tiers['standard']['quarterly_price'] == 809730
    assert source_tiers['standard']['semi_annual_price'] == 1529490
    assert source_tiers['standard']['annual_price'] == 2879040
    assert source_tiers['growth']['monthly_price'] == 599900
    assert source_tiers['enterprise']['monthly_price'] == 1299900
    assert source_tiers['trail']['max_employees'] == 5
    loaded = admin.get('/api/v1/admin/products/kriyohr/pricing')
    assert loaded.status_code == 200 and len(loaded.data['plans']) == 4
    edited_catalog = [dict(plan) for plan in price.plan_catalog]
    edited_catalog[1]['monthly_price'] = 310000
    response = admin.patch('/api/v1/admin/products/kriyohr/pricing', {
        'active': True, 'plans': edited_catalog, 'reason': 'Copied KriyoHR source plan catalog',
    }, format='json')
    assert response.status_code == 200, response.data
    price.refresh_from_db()
    assert price.plan_catalog[1]['monthly_price'] == 310000 and price.monthly_price is None and price.active
    assert AdminAuditLog.objects.filter(action='KRIYOHR_PRICE_UPDATED', actor=staff.user).count() == 1
    staff.role = AdminStaff.Role.ADMIN
    staff.save(update_fields=['role'])
    assert admin.patch('/api/v1/admin/products/kriyohr/pricing', {
        'monthly_price': 1, 'reason': 'Unauthorized edit attempt',
    }, format='json').status_code == 403


def test_kriyohr_checkout_uses_selected_source_plan_and_snapshots_it(kriyohr_workspace):
    from unittest.mock import patch
    from django.test import override_settings

    _, owner, _, tenant, _ = kriyohr_workspace
    KriyoHRPrice.objects.get_or_create(defaults={'active': True, 'currency': 'INR'})
    order = {'id': 'order_kriyohr_standard', 'amount': 299900, 'currency': 'INR'}
    with override_settings(RAZORPAY_KEY_ID='rzp_test', RAZORPAY_KEY_SECRET='secret', RAZORPAY_API_BASE_URL='https://api.razorpay.test/v1'):
        with patch('admin_console.kriyohr_products.razorpay_request', return_value=order):
            response = owner.post('/api/v1/hr/billing/create-order', {
                'plan_code': 'standard', 'billing_cycle': 'MONTHLY',
            }, format='json')
    assert response.status_code == 201, response.data
    assert response.data['amount'] == 299900 and response.data['plan_name'] == 'Standard'
    payment = Payment.objects.get(tenant=tenant, razorpay_order_id=order['id'])
    assert (payment.kriyohr_plan_code, payment.kriyohr_plan_name, payment.kriyohr_employee_limit) == ('standard', 'Standard', 50)
    assert payment.kriyohr_price_revision == KriyoHRPrice.objects.first().revision
    activate_paid_subscription(payment)
    subscription = KriyoHRSubscription.objects.get(tenant=tenant)
    assert (subscription.plan_code, subscription.plan_name, subscription.employee_limit) == ('standard', 'Standard', 50)
    assert subscription.price_revision == payment.kriyohr_price_revision


def test_hr_api_requires_hr_entitlement_then_enforces_role_and_tenant(kriyohr_workspace):
    admin, owner, hr, tenant, _ = kriyohr_workspace
    assert hr.get('/api/v1/hr/employees').status_code == 403
    grant = admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Approved onboarding trial',
    }, format='json')
    assert grant.status_code == 200
    assert AdminAuditLog.objects.filter(action='KRIYOHR_TRIAL_GRANTED', tenant=tenant).count() == 1
    department = hr.post('/api/v1/hr/departments', {'name': 'People'}, format='json')
    designation = hr.post('/api/v1/hr/designations', {'name': 'HR Partner'}, format='json')
    assert department.status_code == 201, department.data
    assert designation.status_code == 201, designation.data
    created = hr.post('/api/v1/hr/employees', {
        'first_name': 'Asha', 'last_name': 'Rao', 'employee_code': 'E-100', 'work_email': 'asha@example.test',
        'department_id': department.data['id'], 'designation_id': designation.data['id'],
    }, format='json')
    assert created.status_code == 201, created.data
    assert created.data['department'] == 'People' and str(created.data['department_id']) == str(department.data['id'])
    assert hr.get('/api/v1/hr/employees').data['count'] == 1
    renamed = hr.patch(f"/api/v1/hr/departments/{department.data['id']}", {'name': 'People Operations'}, format='json')
    assert renamed.status_code == 200
    assert hr.get(f"/api/v1/hr/employees/{created.data['id']}").data['department'] == 'People Operations'
    assert owner.get(f"/api/v1/hr/employees/{created.data['id']}").status_code == 200
    finance_user = User.objects.create_user(username='hr-finance', email='hr-finance@example.test')
    Membership.objects.create(user=finance_user, tenant=tenant, role=Membership.Role.FINANCE)
    finance = APIClient()
    finance.force_authenticate(user=finance_user)
    finance.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    assert finance.get('/api/v1/hr/departments').status_code == 403
    other = Tenant.objects.create(name='Other HR tenant', workspace_key='other-hr-tenant')
    foreign_department = HRDepartment.objects.create(tenant=other, name='Foreign department')
    cross_tenant = hr.post('/api/v1/hr/employees', {
        'first_name': 'Wrong', 'department_id': str(foreign_department.pk),
    }, format='json')
    assert cross_tenant.status_code == 400
    other_owner = User.objects.create_user(username='other-owner', email='other-owner@example.test')
    Membership.objects.create(user=other_owner, tenant=other, role=Membership.Role.OWNER)
    other_workspace = APIClient()
    other_workspace.force_authenticate(user=other_owner)
    other_workspace.credentials(HTTP_X_WORKSPACE=other.workspace_key)
    assert other_workspace.get(f"/api/v1/hr/employees/{created.data['id']}").status_code == 403
    assert HREmployee.objects.filter(tenant=tenant).count() == 1


def test_hr_trial_enables_modules_independently_of_connect_plan(kriyohr_workspace):
    from .models import Feature, PlanFeature, TenantFeatureOverride
    from .services import entitlements_for

    admin, _, hr, tenant, _ = kriyohr_workspace
    plan = Plan.objects.create(name='Connect only', slug='connect-only')
    Subscription.objects.create(tenant=tenant, plan=plan, status=Subscription.Status.ACTIVE)
    feature, _ = Feature.objects.update_or_create(
        key='employee_management', defaults={'name': 'Employee management', 'solution_name': 'KriyoHR', 'is_active': True}
    )
    PlanFeature.objects.update_or_create(plan=plan, feature=feature, defaults={'enabled': False})
    assert not entitlements_for(tenant)['features'][feature.key]['enabled']
    response = admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Approved HR pilot',
    }, format='json')
    assert response.status_code == 200
    assert entitlements_for(tenant)['features'][feature.key]['enabled']
    assert hr.get('/api/v1/hr/employees').status_code == 200
    TenantFeatureOverride.objects.create(tenant=tenant, feature=feature, enabled=False, reason='Module disabled')
    assert not entitlements_for(tenant)['features'][feature.key]['enabled']
    assert hr.get('/api/v1/hr/employees').status_code == 403


def test_hr_entitlement_and_payment_do_not_change_connect_subscription(kriyohr_workspace):
    admin, owner, _, tenant, _ = kriyohr_workspace
    plan = Plan.objects.create(name='Connect plan', slug='hr-isolation')
    connect_sub = Subscription.objects.create(tenant=tenant, plan=plan, status=Subscription.Status.SUSPENDED)
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Approved onboarding trial',
    }, format='json')
    assert owner.get('/api/v1/hr/employees').status_code == 200

    product_sub = KriyoHRSubscription.objects.get(tenant=tenant)
    payment = Payment.objects.create(
        tenant=tenant, kriyohr_subscription=product_sub, billing_cycle=Subscription.Cycle.MONTHLY,
        amount=19900, currency='INR', status=Payment.Status.PENDING,
    )
    payment.status = Payment.Status.PAID
    payment.paid_at = timezone.now()
    activate_paid_subscription(payment, {'source': 'test_verified_payment'})
    connect_sub.refresh_from_db()
    product_sub.refresh_from_db()
    assert connect_sub.status == Subscription.Status.SUSPENDED
    assert product_sub.status == KriyoHRSubscription.Status.ACTIVE
    assert product_sub.current_period_end > timezone.now()


def test_trial_cannot_replace_active_paid_product_subscription(kriyohr_workspace):
    admin, _, _, tenant, _ = kriyohr_workspace
    sub = KriyoHRSubscription.objects.create(
        tenant=tenant, status=KriyoHRSubscription.Status.ACTIVE,
        current_period_end=timezone.now() + timedelta(days=30),
    )
    response = admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Trial should not replace paid access',
    }, format='json')
    assert response.status_code == 409
    sub.refresh_from_db()
    assert sub.status == KriyoHRSubscription.Status.ACTIVE
    assert not AdminAuditLog.objects.filter(action='KRIYOHR_TRIAL_GRANTED', tenant=tenant).exists()


def test_employee_leave_is_tenant_scoped_audited_and_manager_approved(kriyohr_workspace):
    admin, owner, hr, tenant, _ = kriyohr_workspace
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Approved leave workflow trial',
    }, format='json')
    leave_type_response = hr.post('/api/v1/hr/leave/types', {
        'name': 'Annual leave', 'description': 'Planned time away', 'is_paid': True, 'annual_allowance_days': '3.00',
    }, format='json')
    assert leave_type_response.status_code == 201, leave_type_response.data
    invalid_policy = hr.post('/api/v1/hr/leave/types', {
        'name': 'Conflicting leave', 'is_paid': True, 'annual_allowance_days': '12.00',
        'monthly_accrual_days': '1.00', 'carry_forward_limit_days': '5.00',
    }, format='json')
    assert invalid_policy.status_code == 400
    accrual_policy = hr.post('/api/v1/hr/leave/types', {
        'name': 'Accrued leave', 'is_paid': True, 'monthly_accrual_days': '1.25',
        'carry_forward_limit_days': '8.00',
    }, format='json')
    assert accrual_policy.status_code == 201, accrual_policy.data
    assert accrual_policy.data['monthly_accrual_days'] == '1.25'
    assert accrual_policy.data['carry_forward_limit_days'] == '8.00'
    newly_created_employee = hr.post('/api/v1/hr/employees', {
        'first_name': 'Initial', 'last_name': 'Grant', 'status': 'ACTIVE',
    }, format='json')
    assert newly_created_employee.status_code == 201, newly_created_employee.data
    initial_balance = hr.get('/api/v1/hr/leave/balances', {'employee_id': newly_created_employee.data['id']})
    assert initial_balance.status_code == 200 and len(initial_balance.data) == 1
    assert str(initial_balance.data[0]['granted_days']) == '3.00' and str(initial_balance.data[0]['used_days']) == '0.00'

    manager_user = User.objects.create_user(username='leave-manager', email='leave-manager@example.test')
    employee_user = User.objects.create_user(username='leave-employee', email='leave-employee@example.test')
    for user in (manager_user, employee_user):
        Membership.objects.create(user=user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    manager = HREmployee.objects.create(tenant=tenant, user=manager_user, first_name='Mina', last_name='Manager')
    employee = HREmployee.objects.create(tenant=tenant, user=employee_user, manager=manager, first_name='Noor', last_name='Staff')

    employee_client = APIClient()
    employee_client.force_authenticate(user=employee_user)
    employee_client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    assert employee_client.get('/api/v1/auth/me').status_code == 200
    from datetime import date, timedelta
    # Keep both requests in the same leave-balance year near New Year's Day.
    start = date(date.today().year + 1, 1, 10)
    payload = {
        'leave_type_id': str(leave_type_response.data['id']),
        'start_date': start.isoformat(), 'end_date': (start + timedelta(days=1)).isoformat(),
        'reason': 'Personal time away',
    }
    created = employee_client.post('/api/v1/hr/leave/requests', payload, format='json')
    assert created.status_code == 201, created.data
    assert created.data['status'] == HRLeaveRequest.Status.PENDING
    assert created.data['can_cancel'] is True
    from notifications.models import Notification, NotificationPreference
    manager_alert = Notification.objects.get(tenant=tenant, recipient=manager_user, payload__category='hr')
    assert manager_alert.payload['link'] == '/hr/leave'
    assert 'Personal time away' not in str(manager_alert.payload)
    assert employee_client.get('/api/v1/hr/leave/requests').data['count'] == 1

    overlap = employee_client.post('/api/v1/hr/leave/requests', payload, format='json')
    assert overlap.status_code == 409
    self_decision = employee_client.post(f"/api/v1/hr/leave/requests/{created.data['id']}/decision", {'action': 'APPROVE'}, format='json')
    assert self_decision.status_code == 403

    manager_client = APIClient()
    manager_client.force_authenticate(user=manager_user)
    manager_client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    Notification.objects.create(
        tenant=tenant, recipient=manager_user, channel='IN_APP', status='UNREAD',
        payload={'title': 'Non-HR notice', 'body': 'Should stay outside the HR inbox.', 'link': '/notifications', 'category': 'custom'},
    )
    inbox = manager_client.get('/api/v1/notifications')
    assert inbox.status_code == 200
    assert any(row['payload']['link'] == '/hr/leave' for row in inbox.data)
    assert all(row['payload'].get('category') == 'hr' for row in inbox.data)
    team = manager_client.get('/api/v1/hr/leave/requests')
    assert team.status_code == 200 and team.data['count'] == 1 and team.data['results'][0]['can_decide'] is True
    approved = manager_client.post(f"/api/v1/hr/leave/requests/{created.data['id']}/decision", {'action': 'APPROVE'}, format='json')
    assert approved.status_code == 200, approved.data
    assert approved.data['status'] == HRLeaveRequest.Status.APPROVED
    assert approved.data['decided_by_id'] == manager_user.pk
    employee_alert = Notification.objects.get(tenant=tenant, recipient=employee_user, payload__category='hr')
    assert employee_alert.payload['title'] == 'Leave request reviewed'
    assert 'Personal time away' not in str(employee_alert.payload)
    employee_inbox = employee_client.get('/api/v1/notifications')
    assert employee_inbox.status_code == 200
    assert any(row['payload']['title'] == 'Leave request reviewed' for row in employee_inbox.data)
    NotificationPreference.objects.create(tenant=tenant, user=employee_user, preferences={'hr': False})
    from hr.notifications import notify_hr_employee
    notify_hr_employee(employee, 'Should be suppressed', 'Preference check.', '/hr/leave')
    assert Notification.objects.filter(tenant=tenant, recipient=employee_user, payload__category='hr').count() == 1
    balance = employee_client.get('/api/v1/hr/leave/balances')
    assert balance.status_code == 200 and len(balance.data) == 1
    assert str(balance.data[0]['granted_days']) == '3.00'
    assert str(balance.data[0]['used_days']) == '2.00'
    assert str(balance.data[0]['available_days']) == '1.00'
    excess = employee_client.post('/api/v1/hr/leave/requests', {
        **payload, 'start_date': (start + timedelta(days=5)).isoformat(),
        'end_date': (start + timedelta(days=6)).isoformat(),
    }, format='json')
    assert excess.status_code == 201
    insufficient = manager_client.post(f"/api/v1/hr/leave/requests/{excess.data['id']}/decision", {'action': 'APPROVE'}, format='json')
    assert insufficient.status_code == 409
    assert employee_client.get('/api/v1/hr/leave/balances').data[0]['used_days'] == '2.00'
    from audit.models import AuditLog
    allocation = {
        'employee_id': str(employee.pk), 'leave_type_id': str(leave_type_response.data['id']),
        'year': start.year, 'granted_days': '4.00',
    }
    assert manager_client.put('/api/v1/hr/leave/balances', allocation, format='json').status_code == 403
    allocated = hr.put('/api/v1/hr/leave/balances', allocation, format='json')
    assert allocated.status_code == 200, allocated.data
    assert str(allocated.data['granted_days']) == '4.00' and str(allocated.data['used_days']) == '2.00'
    assert str(allocated.data['available_days']) == '2.00' and allocated.data['employee_name'] == 'Noor Staff'
    lowered = owner.put('/api/v1/hr/leave/balances', {**allocation, 'granted_days': '1.00'}, format='json')
    assert lowered.status_code == 409
    additional = employee_client.post('/api/v1/hr/leave/requests', {
        **payload, 'start_date': (start + timedelta(days=3)).isoformat(),
        'end_date': (start + timedelta(days=3)).isoformat(),
    }, format='json')
    assert additional.status_code == 201
    assert manager_client.post(f"/api/v1/hr/leave/requests/{additional.data['id']}/decision", {'action': 'APPROVE'}, format='json').status_code == 200
    current_balance = employee_client.get('/api/v1/hr/leave/balances').data[0]
    assert str(current_balance['granted_days']) == '4.00' and str(current_balance['used_days']) == '3.00'
    foreign_tenant = Tenant.objects.create(name='Foreign leave workspace', workspace_key='foreign-leave-workspace')
    foreign_employee = HREmployee.objects.create(tenant=foreign_tenant, first_name='Foreign', last_name='Employee')
    assert hr.put('/api/v1/hr/leave/balances', {**allocation, 'employee_id': str(foreign_employee.pk)}, format='json').status_code == 404
    allocation_audit = AuditLog.objects.get(tenant=tenant, action='HR_LEAVE_BALANCE_ALLOCATED')
    assert allocation_audit.metadata == {'changed_fields': ['granted_days']}
    assert AdminAuditLog.objects.filter(action='KRIYOHR_TRIAL_GRANTED', tenant=tenant).exists()
    audit = AuditLog.objects.filter(tenant=tenant, action='HR_LEAVE_REQUEST_CREATED').latest('created_at')
    assert 'Personal time away' not in str(audit.metadata)
    assert owner.get('/api/v1/hr/leave/requests').data['count'] == 3


def test_comp_off_requests_are_tenant_scoped_audited_and_do_not_change_leave_balances(kriyohr_workspace):
    from audit.models import AuditLog
    from hr.models import HRCompOffRequest, HRLeaveBalance

    admin, _, _, tenant, _ = kriyohr_workspace
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Comp-off workflow verification',
    }, format='json')
    manager_user = User.objects.create_user(username='comp-off-manager', email='comp-off-manager@example.test')
    employee_user = User.objects.create_user(username='comp-off-employee', email='comp-off-employee@example.test')
    peer_user = User.objects.create_user(username='comp-off-peer', email='comp-off-peer@example.test')
    for user in (manager_user, employee_user, peer_user):
        Membership.objects.create(user=user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    manager = HREmployee.objects.create(tenant=tenant, user=manager_user, first_name='Comp', last_name='Manager')
    employee = HREmployee.objects.create(tenant=tenant, user=employee_user, manager=manager, first_name='Comp', last_name='Employee')
    HREmployee.objects.create(tenant=tenant, user=peer_user, first_name='Comp', last_name='Peer')

    def client_for(user):
        client = APIClient()
        client.force_authenticate(user=user)
        client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
        return client

    employee_client, manager_client, peer_client = client_for(employee_user), client_for(manager_user), client_for(peer_user)
    path = '/api/v1/hr/leave/comp-off'
    payload = {'worked_date': (date.today() - timedelta(days=1)).isoformat(), 'reason': 'Worked weekend coverage'}
    created = employee_client.post(path, payload, format='json')
    assert created.status_code == 201, created.data
    assert created.data['status'] == HRCompOffRequest.Status.PENDING and created.data['can_cancel'] is True
    assert employee_client.post(f"{path}/{created.data['id']}/decision", {'action': 'APPROVE'}, format='json').status_code == 403
    assert peer_client.get(path).data['count'] == 0
    team = manager_client.get(path)
    assert team.status_code == 200 and team.data['count'] == 1
    assert team.data['results'][0]['can_decide'] is True
    duplicate = employee_client.post(path, payload, format='json')
    assert duplicate.status_code == 409
    future = employee_client.post(path, {'worked_date': (date.today() + timedelta(days=1)).isoformat()}, format='json')
    assert future.status_code == 400
    approved = manager_client.post(f"{path}/{created.data['id']}/decision", {'action': 'APPROVE'}, format='json')
    assert approved.status_code == 200 and approved.data['status'] == HRCompOffRequest.Status.APPROVED
    assert not HRLeaveBalance.objects.filter(tenant=tenant, employee=employee).exists()
    assert AuditLog.objects.filter(tenant=tenant, action='HR_COMPOFF_REQUEST_APPROVED').exists()
    created_audit = AuditLog.objects.get(tenant=tenant, action='HR_COMPOFF_REQUEST_CREATED')
    assert created_audit.metadata == {'changed_fields': ['worked_date']}
    assert 'Worked weekend coverage' not in str(created_audit.metadata)


def test_hr_loan_applications_are_private_and_approval_does_not_disburse_or_change_payroll(kriyohr_workspace):
    from audit.models import AuditLog
    from hr.models import HRLoanApplication, HRPayrollRun

    admin, owner, hr_client, tenant, _ = kriyohr_workspace
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Loan application workflow verification',
    }, format='json')
    employee_user = User.objects.create_user(username='loan-employee', email='loan-employee@example.test')
    peer_user = User.objects.create_user(username='loan-peer', email='loan-peer@example.test')
    for user in (employee_user, peer_user):
        Membership.objects.create(user=user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    HREmployee.objects.create(tenant=tenant, user=employee_user, first_name='Loan', last_name='Applicant')
    HREmployee.objects.create(tenant=tenant, user=peer_user, first_name='Loan', last_name='Peer')

    def client_for(user):
        client = APIClient()
        client.force_authenticate(user=user)
        client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
        return client

    employee_client, peer_client = client_for(employee_user), client_for(peer_user)
    path = '/api/v1/hr/loans'
    payload = {
        'loan_type': 'Personal', 'amount': '10000.00', 'interest_rate': '1.50',
        'emi_amount': '1000.00', 'reason': 'Urgent family expense',
    }
    invalid = employee_client.post(path, {**payload, 'amount': '0'}, format='json')
    assert invalid.status_code == 400
    created = employee_client.post(path, payload, format='json')
    assert created.status_code == 201, created.data
    assert created.data['status'] == HRLoanApplication.Status.PENDING
    assert peer_client.get(path).data == []
    assert hr_client.get(path).data[0]['id'] == created.data['id']
    assert peer_client.post(f"{path}/{created.data['id']}/decision", {'action': 'APPROVE'}, format='json').status_code == 403
    approved = hr_client.post(f"{path}/{created.data['id']}/decision", {'action': 'APPROVE'}, format='json')
    assert approved.status_code == 200 and approved.data['status'] == HRLoanApplication.Status.APPROVED
    assert employee_client.get(path).data[0]['status'] == HRLoanApplication.Status.APPROVED
    assert not Payment.objects.filter(tenant=tenant).exists()
    assert not HRPayrollRun.objects.filter(tenant=tenant).exists()
    audit = AuditLog.objects.get(tenant=tenant, action='HR_LOAN_APPLICATION_SUBMITTED')
    assert audit.metadata == {'changed_fields': ['application_submitted']}
    assert '10000.00' not in str(audit.metadata) and 'Urgent family expense' not in str(audit.metadata)
    assert AuditLog.objects.filter(tenant=tenant, action='HR_LOAN_APPLICATION_APPROVED').exists()
    pending = employee_client.post(path, {**payload, 'amount': '5000.00'}, format='json')
    assert pending.status_code == 201
    cancelled = employee_client.post(f"{path}/{pending.data['id']}/cancel", {}, format='json')
    assert cancelled.status_code == 200 and cancelled.data['status'] == HRLoanApplication.Status.CANCELLED
    assert hr_client.post(f"{path}/{pending.data['id']}/decision", {'action': 'APPROVE'}, format='json').status_code == 409
    assert AuditLog.objects.filter(tenant=tenant, action='HR_LOAN_APPLICATION_CANCELLED').exists()

    other_tenant = Tenant.objects.create(name='Other loan workspace', workspace_key='other-loan-workspace')
    admin.post(f'/api/v1/admin/companies/{other_tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Loan tenant isolation verification',
    }, format='json')
    other_owner = User.objects.create_user(username='loan-other-owner', email='loan-other-owner@example.test')
    Membership.objects.create(user=other_owner, tenant=other_tenant, role=Membership.Role.OWNER)
    other_client = client_for(other_owner)
    other_client.credentials(HTTP_X_WORKSPACE=other_tenant.workspace_key)
    assert other_client.get(path).status_code == 200 and other_client.get(path).data == []
    assert other_client.post(f"{path}/{created.data['id']}/decision", {'action': 'REJECT'}, format='json').status_code == 404


def test_attendance_self_service_is_tenant_scoped_and_audited(kriyohr_workspace):
    admin, owner, _, tenant, _ = kriyohr_workspace
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Attendance workflow verification',
    }, format='json')
    employee_user = User.objects.create_user(username='attendance-employee', email='attendance-employee@example.test')
    Membership.objects.create(user=employee_user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    employee = HREmployee.objects.create(tenant=tenant, user=employee_user, first_name='Ari', last_name='Worker')
    client = APIClient()
    client.force_authenticate(user=employee_user)
    client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)

    checked_in = client.post('/api/v1/hr/attendance', {'action': 'CHECK_IN', 'work_from_home': True}, format='json')
    assert checked_in.status_code == 201, checked_in.data
    assert str(checked_in.data['employee_id']) == str(employee.pk)
    assert checked_in.data['check_out_at'] is None
    assert checked_in.data['status'] == HRAttendance.Status.WORK_FROM_HOME
    duplicate = client.post('/api/v1/hr/attendance', {'action': 'CHECK_IN'}, format='json')
    assert duplicate.status_code == 409
    assert client.get('/api/v1/hr/attendance').data['today']['id'] == checked_in.data['id']
    assert client.get('/api/v1/hr/attendance', {'date': 'not-a-date'}).status_code == 400
    attendance_day = checked_in.data['attendance_date']
    assert len(client.get('/api/v1/hr/attendance', {'date': attendance_day}).data['results']) == 1

    checked_out = client.post('/api/v1/hr/attendance', {'action': 'CHECK_OUT'}, format='json')
    assert checked_out.status_code == 200, checked_out.data
    assert checked_out.data['check_out_at']
    assert client.post('/api/v1/hr/attendance', {'action': 'CHECK_OUT'}, format='json').status_code == 409
    assert owner.get('/api/v1/hr/attendance').status_code == 200
    other_tenant = Tenant.objects.create(name='Other HR tenant', workspace_key='other-hr-tenant')
    admin.post(f'/api/v1/admin/companies/{other_tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Tenant-isolation test setup',
    }, format='json')
    other_owner = User.objects.create_user(username='attendance-other-owner', email='attendance-other-owner@example.test')
    Membership.objects.create(user=other_owner, tenant=other_tenant, role=Membership.Role.OWNER)
    other_client = APIClient()
    other_client.force_authenticate(user=other_owner)
    other_client.credentials(HTTP_X_WORKSPACE=other_tenant.workspace_key)
    assert other_client.get('/api/v1/hr/attendance').data['results'] == []
    from audit.models import AuditLog
    assert AuditLog.objects.filter(tenant=tenant, action='HR_ATTENDANCE_CHECKED_IN').count() == 1
    assert AuditLog.objects.filter(tenant=tenant, action='HR_ATTENDANCE_CHECKED_OUT').count() == 1


def test_hr_shifts_and_assignments_are_workspace_scoped_and_role_checked(kriyohr_workspace):
    admin, _, hr, tenant, _ = kriyohr_workspace
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Shift workflow verification',
    }, format='json')
    first = HREmployee.objects.create(tenant=tenant, first_name='Sam', last_name='One')
    second = HREmployee.objects.create(tenant=tenant, first_name='Taylor', last_name='Two')
    shift_response = hr.post('/api/v1/hr/shifts', {
        'name': 'Morning', 'start_time': '09:00:00', 'end_time': '18:00:00', 'grace_period_minutes': 5,
    }, format='json')
    assert shift_response.status_code == 201, shift_response.data
    shift_id = shift_response.data['id']
    from datetime import date, timedelta
    start_date = date.today() + timedelta(days=2)
    payload = {'employee_id': str(first.pk), 'shift_id': shift_id, 'start_date': start_date.isoformat()}
    assigned = hr.post('/api/v1/hr/shift-assignments', payload, format='json')
    assert assigned.status_code == 201, assigned.data
    assert assigned.data['employee_name'] == 'Sam One'
    overlapping = hr.post('/api/v1/hr/shift-assignments', payload, format='json')
    assert overlapping.status_code == 409
    ended = hr.patch(f"/api/v1/hr/shift-assignments/{assigned.data['id']}", {
        'end_date': start_date.isoformat(), 'is_active': False,
    }, format='json')
    assert ended.status_code == 200 and ended.data['is_active'] is False
    second_assignment = hr.post('/api/v1/hr/shift-assignments', {
        'employee_id': str(second.pk), 'shift_id': shift_id, 'start_date': start_date.isoformat(),
    }, format='json')
    assert second_assignment.status_code == 201, second_assignment.data
    assert hr.post('/api/v1/hr/shifts', {
        'name': 'MORNING', 'start_time': '10:00:00', 'end_time': '19:00:00',
    }, format='json').status_code == 400

    employee_user = User.objects.create_user(username='shift-employee', email='shift-employee@example.test')
    Membership.objects.create(user=employee_user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    first.user = employee_user
    first.save(update_fields=['user'])
    client = APIClient()
    client.force_authenticate(user=employee_user)
    client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    assignments = client.get('/api/v1/hr/shift-assignments')
    assert assignments.status_code == 200 and len(assignments.data) == 1
    assert client.post('/api/v1/hr/shifts', {
        'name': 'Unauthorized', 'start_time': '08:00:00', 'end_time': '17:00:00',
    }, format='json').status_code == 403

    other_tenant = Tenant.objects.create(name='Shift other tenant', workspace_key='shift-other-tenant')
    admin.post(f'/api/v1/admin/companies/{other_tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Shift tenant-isolation test setup',
    }, format='json')
    other_owner = User.objects.create_user(username='shift-other-owner', email='shift-other-owner@example.test')
    Membership.objects.create(user=other_owner, tenant=other_tenant, role=Membership.Role.OWNER)
    other_client = APIClient()
    other_client.force_authenticate(user=other_owner)
    other_client.credentials(HTTP_X_WORKSPACE=other_tenant.workspace_key)
    assert other_client.get('/api/v1/hr/shifts').data == []
    assert other_client.get('/api/v1/hr/shift-assignments').data == []


def test_attendance_correction_requires_manager_review_and_audits_without_reason(kriyohr_workspace):
    admin, _, _, tenant, _ = kriyohr_workspace
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Attendance correction workflow verification',
    }, format='json')
    manager_user = User.objects.create_user(username='correction-manager', email='correction-manager@example.test')
    employee_user = User.objects.create_user(username='correction-employee', email='correction-employee@example.test')
    for user in (manager_user, employee_user):
        Membership.objects.create(user=user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    manager = HREmployee.objects.create(tenant=tenant, user=manager_user, first_name='Casey', last_name='Lead')
    employee = HREmployee.objects.create(tenant=tenant, user=employee_user, manager=manager, first_name='Rin', last_name='Worker')
    correction_date = timezone.localdate() - timedelta(days=2)
    original_check_in = timezone.make_aware(datetime.combine(correction_date, time(9, 0)))
    original_check_out = original_check_in + timedelta(hours=8)
    attendance = HRAttendance.objects.create(tenant=tenant, employee=employee, attendance_date=correction_date,
        check_in_at=original_check_in, check_out_at=original_check_out)
    requested_check_in = original_check_in - timedelta(minutes=15)
    requested_check_out = original_check_out + timedelta(minutes=15)
    client = APIClient()
    client.force_authenticate(user=employee_user)
    client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    payload = {
        'attendance_date': correction_date.isoformat(), 'requested_check_in': requested_check_in.isoformat(),
        'requested_check_out': requested_check_out.isoformat(), 'reason': 'The time clock missed my arrival.',
    }
    created = client.post('/api/v1/hr/attendance/corrections', payload, format='json')
    assert created.status_code == 201, created.data
    assert created.data['can_decide'] is False
    duplicate = client.post('/api/v1/hr/attendance/corrections', payload, format='json')
    assert duplicate.status_code == 409
    assert client.post(f"/api/v1/hr/attendance/corrections/{created.data['id']}/decision", {'action': 'APPROVE'}, format='json').status_code == 403

    manager_client = APIClient()
    manager_client.force_authenticate(user=manager_user)
    manager_client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    queue = manager_client.get('/api/v1/hr/attendance/corrections')
    assert queue.status_code == 200 and queue.data[0]['can_decide'] is True
    approved = manager_client.post(f"/api/v1/hr/attendance/corrections/{created.data['id']}/decision", {'action': 'APPROVE'}, format='json')
    assert approved.status_code == 200, approved.data
    assert approved.data['status'] == HRAttendanceCorrection.Status.APPROVED
    attendance.refresh_from_db()
    assert attendance.check_in_at == requested_check_in and attendance.check_out_at == requested_check_out
    from audit.models import AuditLog
    audit = AuditLog.objects.get(tenant=tenant, action='HR_ATTENDANCE_CORRECTION_APPROVED')
    assert 'missed my arrival' not in str(audit.metadata)


def test_timesheet_draft_submission_and_manager_approval_are_workspace_scoped(kriyohr_workspace):
    admin, _, _, tenant, _ = kriyohr_workspace
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Timesheet workflow verification',
    }, format='json')
    manager_user = User.objects.create_user(username='timesheet-manager', email='timesheet-manager@example.test')
    employee_user = User.objects.create_user(username='timesheet-employee', email='timesheet-employee@example.test')
    for user in (manager_user, employee_user):
        Membership.objects.create(user=user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    manager = HREmployee.objects.create(tenant=tenant, user=manager_user, first_name='Robin', last_name='Lead')
    employee = HREmployee.objects.create(tenant=tenant, user=employee_user, manager=manager, first_name='Ash', last_name='Contributor')
    client = APIClient()
    client.force_authenticate(user=employee_user)
    client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    entry_date = timezone.localdate() - timedelta(days=1)
    first = client.post('/api/v1/hr/timesheets', {
        'entry_date': entry_date.isoformat(), 'project_reference': 'LEGACY-PROJECT-42',
        'task_description': 'Prepared API integration notes', 'hours_worked': '6.00',
    }, format='json')
    assert first.status_code == 201, first.data
    assert first.data['status'] == HRTimesheet.Status.DRAFT
    own_entries = client.get('/api/v1/hr/timesheets')
    assert own_entries.status_code == 200 and len(own_entries.data) == 1 and own_entries.data[0]['can_edit'] is True
    updated = client.patch(f"/api/v1/hr/timesheets/{first.data['id']}", {
        'task_description': 'Prepared Connect integration notes', 'hours_worked': '7.50',
    }, format='json')
    assert updated.status_code == 200, updated.data
    second = client.post('/api/v1/hr/timesheets', {
        'entry_date': entry_date.isoformat(), 'task_description': 'Reviewed tests', 'hours_worked': '16.50',
    }, format='json')
    assert second.status_code == 201, second.data
    too_many = client.post('/api/v1/hr/timesheets', {
        'entry_date': entry_date.isoformat(), 'task_description': 'Exceeded daily limit', 'hours_worked': '0.01',
    }, format='json')
    assert too_many.status_code == 400
    submitted = client.post(f"/api/v1/hr/timesheets/{first.data['id']}/submit", {}, format='json')
    assert submitted.status_code == 200 and submitted.data['status'] == HRTimesheet.Status.SUBMITTED
    assert client.patch(f"/api/v1/hr/timesheets/{first.data['id']}", {'hours_worked': '5.00'}, format='json').status_code == 409
    assert client.post(f"/api/v1/hr/timesheets/{first.data['id']}/decision", {'action': 'APPROVE'}, format='json').status_code == 403

    manager_client = APIClient()
    manager_client.force_authenticate(user=manager_user)
    manager_client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    queue = manager_client.get('/api/v1/hr/timesheets?status=SUBMITTED')
    assert queue.status_code == 200 and len(queue.data) == 1 and queue.data[0]['can_decide'] is True
    approved = manager_client.post(f"/api/v1/hr/timesheets/{first.data['id']}/decision", {'action': 'APPROVE'}, format='json')
    assert approved.status_code == 200, approved.data
    assert approved.data['status'] == HRTimesheet.Status.APPROVED
    assert str(approved.data['approver_id']) == str(manager_user.pk)
    from audit.models import AuditLog
    audit = AuditLog.objects.filter(tenant=tenant, action='HR_TIMESHEET_CREATED').latest('created_at')
    assert 'Prepared API integration notes' not in str(audit.metadata)
    assert HRTimesheet.objects.filter(tenant=tenant, employee=employee, status=HRTimesheet.Status.APPROVED).count() == 1
    other_tenant = Tenant.objects.create(name='Timesheet other tenant', workspace_key='timesheet-other-tenant')
    admin.post(f'/api/v1/admin/companies/{other_tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Timesheet tenant-isolation test setup',
    }, format='json')
    other_owner = User.objects.create_user(username='timesheet-other-owner', email='timesheet-other-owner@example.test')
    Membership.objects.create(user=other_owner, tenant=other_tenant, role=Membership.Role.OWNER)
    other_client = APIClient()
    other_client.force_authenticate(user=other_owner)
    other_client.credentials(HTTP_X_WORKSPACE=other_tenant.workspace_key)
    assert other_client.get('/api/v1/hr/timesheets').data == []


def test_overtime_request_checks_attendance_owner_and_manager_approval(kriyohr_workspace):
    admin, _, _, tenant, _ = kriyohr_workspace
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Overtime workflow verification',
    }, format='json')
    manager_user = User.objects.create_user(username='overtime-manager', email='overtime-manager@example.test')
    employee_user = User.objects.create_user(username='overtime-employee', email='overtime-employee@example.test')
    for user in (manager_user, employee_user):
        Membership.objects.create(user=user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    manager = HREmployee.objects.create(tenant=tenant, user=manager_user, first_name='Drew', last_name='Lead')
    employee = HREmployee.objects.create(tenant=tenant, user=employee_user, manager=manager, first_name='Lee', last_name='Worker')
    other_employee = HREmployee.objects.create(tenant=tenant, first_name='Other', last_name='Worker')
    request_date = timezone.localdate() - timedelta(days=1)
    attendance = HRAttendance.objects.create(tenant=tenant, employee=employee, attendance_date=request_date,
        check_in_at=timezone.now() - timedelta(days=1), check_out_at=timezone.now())
    foreign_attendance = HRAttendance.objects.create(tenant=tenant, employee=other_employee, attendance_date=request_date,
        check_in_at=timezone.now() - timedelta(days=1), check_out_at=timezone.now())
    client = APIClient()
    client.force_authenticate(user=employee_user)
    client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    payload = {'attendance_id': str(attendance.pk), 'request_date': request_date.isoformat(), 'hours': '2.50', 'reason': 'Urgent customer release work.'}
    created = client.post('/api/v1/hr/overtime-requests', payload, format='json')
    assert created.status_code == 201, created.data
    assert created.data['status'] == HROvertimeRequest.Status.PENDING
    invalid_attendance = client.post('/api/v1/hr/overtime-requests', {
        **payload, 'attendance_id': str(foreign_attendance.pk), 'hours': '1.00',
    }, format='json')
    assert invalid_attendance.status_code == 400
    assert client.post(f"/api/v1/hr/overtime-requests/{created.data['id']}/decision", {'action': 'APPROVE'}, format='json').status_code == 403
    manager_client = APIClient()
    manager_client.force_authenticate(user=manager_user)
    manager_client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    queue = manager_client.get('/api/v1/hr/overtime-requests')
    assert queue.status_code == 200 and len(queue.data) == 1 and queue.data[0]['can_decide'] is True
    approved = manager_client.post(f"/api/v1/hr/overtime-requests/{created.data['id']}/decision", {'action': 'APPROVE'}, format='json')
    assert approved.status_code == 200 and approved.data['status'] == HROvertimeRequest.Status.APPROVED
    assert str(approved.data['decided_by_id']) == str(manager_user.pk)
    from audit.models import AuditLog
    audit = AuditLog.objects.get(tenant=tenant, action='HR_OVERTIME_REQUESTED')
    assert 'Urgent customer release' not in str(audit.metadata)


def test_hr_dashboard_returns_only_tenant_aggregate_counts(kriyohr_workspace):
    from hr.models import HRCompOffRequest, HRDepartment, HRLoanApplication, HRReimbursementClaim

    admin, _, hr, tenant, _ = kriyohr_workspace
    assert hr.get('/api/v1/hr/dashboard').status_code == 403
    grant = admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'HR dashboard aggregate access test',
    }, format='json')
    assert grant.status_code == 200

    department = HRDepartment.objects.create(tenant=tenant, name='Engineering')
    employee = HREmployee.objects.create(tenant=tenant, first_name='Private', last_name='Person', department_ref=department)
    HREmployee.objects.create(tenant=tenant, first_name='Inactive', last_name='Person', department='Operations', status=HREmployee.Status.INACTIVE)
    HREmployee.objects.create(tenant=tenant, first_name='Leave', last_name='Person', status=HREmployee.Status.ON_LEAVE)
    from hr.models import HRAttendance
    HRAttendance.objects.create(
        tenant=tenant, employee=employee, attendance_date=timezone.localdate(),
        status=HRAttendance.Status.PRESENT,
    )
    job = HRJobPosting.objects.create(
        tenant=tenant, title='HR dashboard role', description='Private role description',
        status=HRJobPosting.Status.OPEN,
    )
    candidate = HRCandidate.objects.create(
        tenant=tenant, first_name='Private', last_name='Candidate', email='private-candidate@example.test',
    )
    HRJobApplication.objects.create(tenant=tenant, job=job, candidate=candidate)
    HRCompOffRequest.objects.create(tenant=tenant, employee=employee, worked_date=timezone.localdate())
    HRReimbursementClaim.objects.create(tenant=tenant, employee=employee, category='OTHER',
        expense_date=timezone.localdate(), amount='50.00', currency='INR', description='Private expense')
    HRLoanApplication.objects.create(tenant=tenant, employee=employee, loan_type='Personal',
        amount='1000.00', interest_rate='0.00', emi_amount='100.00', reason='Private reason')

    response = hr.get('/api/v1/hr/dashboard')
    assert response.status_code == 200
    assert response.data['total_employees'] == 3
    assert response.data['active_employees'] == 1
    assert response.data['on_leave_employees'] == 1
    assert response.data['inactive_employees'] == 1
    assert response.data['department_count'] == 1
    assert {row['department_name']: row['total_employees'] for row in response.data['department_breakdown']} == {
        'Engineering': 1, 'Operations': 1, 'Unassigned': 1,
    }
    assert response.data['pending_approvals'] == {
        'leave': 0, 'attendance_corrections': 0, 'overtime': 0, 'timesheets': 0,
        'comp_off': 1, 'reimbursements': 1, 'loans': 1,
    }
    assert response.data['attendance_today']['present'] == 1
    assert response.data['recruitment'] == {'open_roles': 1, 'active_applications': 1}
    assert 'Private' not in str(response.data)

    other_tenant = Tenant.objects.create(name='Dashboard isolated workspace', workspace_key='dashboard-isolated')
    admin.post(f'/api/v1/admin/companies/{other_tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'HR dashboard isolation test setup',
    }, format='json')
    other_user = User.objects.create_user(username='dashboard-other-hr', email='dashboard-other-hr@example.test')
    Membership.objects.create(user=other_user, tenant=other_tenant, role=Membership.Role.HR)
    other_client = APIClient()
    other_client.force_authenticate(user=other_user)
    other_client.credentials(HTTP_X_WORKSPACE=other_tenant.workspace_key)
    other_response = other_client.get('/api/v1/hr/dashboard')
    assert other_response.status_code == 200
    assert other_response.data['total_employees'] == 0
    assert other_response.data['active_employees'] == 0
    assert other_response.data['department_breakdown'] == []
    assert other_response.data['attendance_today']['present'] == 0
    assert other_response.data['recruitment'] == {'open_roles': 0, 'active_applications': 0}


def test_recruitment_workflow_is_private_and_tenant_scoped(kriyohr_workspace):
    admin, _, hr, tenant, _ = kriyohr_workspace
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Recruitment workflow verification',
    }, format='json')
    job = hr.post('/api/v1/hr/recruitment/jobs', {
        'title': 'People Operations Specialist', 'location': 'Remote', 'employment_type': 'Full-time',
        'description': 'Support employee programs.', 'requirements': 'Experience supporting HR teams.', 'status': 'OPEN',
    }, format='json')
    assert job.status_code == 201, job.data
    candidate = hr.post('/api/v1/hr/recruitment/candidates', {
        'first_name': 'Mira', 'last_name': 'Candidate', 'email': 'MIRA@example.test',
        'phone': '+1-555-0100', 'parsed_skills': ['People operations', 'HRIS'], 'source': 'Referral',
    }, format='json')
    assert candidate.status_code == 201, candidate.data
    assert candidate.data['email'] == 'mira@example.test'
    application = hr.post('/api/v1/hr/recruitment/applications', {
        'job_id': job.data['id'], 'candidate_id': candidate.data['id'],
    }, format='json')
    assert application.status_code == 201, application.data
    assert application.data['status'] == HRJobApplication.Status.APPLIED
    duplicate = hr.post('/api/v1/hr/recruitment/applications', {
        'job_id': job.data['id'], 'candidate_id': candidate.data['id'],
    }, format='json')
    assert duplicate.status_code == 409

    interviewer = User.objects.get(email='hr-manager@example.test')
    interview = hr.post('/api/v1/hr/recruitment/interviews', {
        'application_id': application.data['id'], 'interviewer_id': str(interviewer.pk),
        'scheduled_at': timezone.now().isoformat(), 'meeting_link': 'https://meet.example.test/room',
    }, format='json')
    assert interview.status_code == 201, interview.data
    updated_interview = hr.patch(f"/api/v1/hr/recruitment/interviews/{interview.data['id']}", {
        'status': HRInterview.Status.COMPLETED, 'feedback': 'Good collaboration examples.', 'rating': 4,
    }, format='json')
    assert updated_interview.status_code == 200 and updated_interview.data['rating'] == 4
    hired = hr.patch(f"/api/v1/hr/recruitment/applications/{application.data['id']}/status", {
        'status': HRJobApplication.Status.HIRED,
    }, format='json')
    assert hired.status_code == 200 and hired.data['status'] == HRJobApplication.Status.HIRED
    assert hr.patch(f"/api/v1/hr/recruitment/applications/{application.data['id']}/status", {
        'status': HRJobApplication.Status.REJECTED,
    }, format='json').status_code == 409
    assert not HREmployee.objects.filter(tenant=tenant, work_email='mira@example.test').exists()

    employee_user = User.objects.create_user(username='recruitment-employee', email='recruitment-employee@example.test')
    Membership.objects.create(user=employee_user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    employee_client = APIClient()
    employee_client.force_authenticate(user=employee_user)
    employee_client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    assert employee_client.get('/api/v1/hr/recruitment/candidates').status_code == 403

    other_tenant = Tenant.objects.create(name='Recruitment other tenant', workspace_key='recruitment-other-tenant')
    admin.post(f'/api/v1/admin/companies/{other_tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Recruitment tenant-isolation test setup',
    }, format='json')
    other_hr_user = User.objects.create_user(username='recruitment-other-hr', email='recruitment-other-hr@example.test')
    Membership.objects.create(user=other_hr_user, tenant=other_tenant, role=Membership.Role.HR)
    other_hr = APIClient()
    other_hr.force_authenticate(user=other_hr_user)
    other_hr.credentials(HTTP_X_WORKSPACE=other_tenant.workspace_key)
    assert other_hr.get('/api/v1/hr/recruitment/jobs').data == []
    assert other_hr.get('/api/v1/hr/recruitment/candidates').data == []
    cross_tenant_application = other_hr.post('/api/v1/hr/recruitment/applications', {
        'job_id': job.data['id'], 'candidate_id': candidate.data['id'],
    }, format='json')
    assert cross_tenant_application.status_code == 400

    from audit.models import AuditLog
    audit = AuditLog.objects.get(tenant=tenant, action='HR_CANDIDATE_CREATED')
    assert 'mira@example.test' not in str(audit.metadata)


def test_job_offers_are_workspace_scoped_audited_and_isolated_from_employee_payroll(kriyohr_workspace):
    admin, _, hr, tenant, _ = kriyohr_workspace
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Offer workflow verification',
    }, format='json')
    job = hr.post('/api/v1/hr/recruitment/jobs', {
        'title': 'Analyst', 'description': 'Analyze data.', 'status': 'OPEN',
    }, format='json')
    candidate = hr.post('/api/v1/hr/recruitment/candidates', {
        'first_name': 'Ravi', 'last_name': 'Applicant', 'email': 'ravi@example.test',
    }, format='json')
    application = hr.post('/api/v1/hr/recruitment/applications', {
        'job_id': job.data['id'], 'candidate_id': candidate.data['id'],
    }, format='json')
    offer = hr.post('/api/v1/hr/recruitment/offers', {
        'application_id': application.data['id'], 'title': 'Data Analyst', 'salary_amount': '850000.00',
        'joining_date': '2026-12-20', 'notes': 'Private compensation discussion',
    }, format='json')
    assert offer.status_code == 201, offer.data
    assert offer.data['salary_amount'] == '850000.00'
    application_record = HRJobApplication.objects.get(pk=application.data['id'])
    assert application_record.status == HRJobApplication.Status.OFFERED
    assert HRJobOffer.objects.filter(tenant=tenant, application=application_record).count() == 1
    assert hr.post('/api/v1/hr/recruitment/offers', {
        'application_id': application.data['id'], 'title': 'Duplicate offer', 'salary_amount': '1.00',
    }, format='json').status_code == 409

    accepted = hr.patch(f"/api/v1/hr/recruitment/offers/{offer.data['id']}", {'status': HRJobOffer.Status.ACCEPTED}, format='json')
    assert accepted.status_code == 200, accepted.data
    assert not HREmployee.objects.filter(tenant=tenant, work_email='ravi@example.test').exists()
    assert hr.patch(f"/api/v1/hr/recruitment/offers/{offer.data['id']}", {'status': HRJobOffer.Status.SENT}, format='json').status_code == 400

    other_tenant = Tenant.objects.create(name='Offers other tenant', workspace_key='offers-other-tenant')
    admin.post(f'/api/v1/admin/companies/{other_tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Offer tenant-isolation test setup',
    }, format='json')
    other_user = User.objects.create_user(username='offers-other-hr', email='offers-other-hr@example.test')
    Membership.objects.create(user=other_user, tenant=other_tenant, role=Membership.Role.HR)
    other_hr = APIClient()
    other_hr.force_authenticate(user=other_user)
    other_hr.credentials(HTTP_X_WORKSPACE=other_tenant.workspace_key)
    assert other_hr.get('/api/v1/hr/recruitment/offers').data == []
    assert other_hr.post('/api/v1/hr/recruitment/offers', {
        'application_id': application.data['id'], 'title': 'Cross tenant', 'salary_amount': '1.00',
    }, format='json').status_code == 400

    from audit.models import AuditLog
    created_audit = AuditLog.objects.get(tenant=tenant, action='HR_JOB_OFFER_CREATED', object_id=offer.data['id'])
    assert '850000.00' not in str(created_audit.metadata)
    assert 'Private compensation discussion' not in str(created_audit.metadata)


def test_resume_text_parser_is_workspace_gated_transient_and_audited_without_content(kriyohr_workspace):
    admin, _, hr, tenant, _ = kriyohr_workspace
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Resume parsing workflow verification',
    }, format='json')
    resume_text = 'Experienced Python and React engineer with strong communication skills.'
    parsed = hr.post('/api/v1/hr/recruitment/candidates/parse-resume', {'resume_text': resume_text}, format='json')
    assert parsed.status_code == 200, parsed.data
    assert parsed.data['parsed_skills'] == ['python', 'react', 'communication']
    assert 'python, react, communication' in parsed.data['summary']
    assert HRCandidate.objects.filter(tenant=tenant).count() == 0
    assert hr.post('/api/v1/hr/recruitment/candidates/parse-resume', {'resume_text': 'short text'}, format='json').status_code == 400

    from audit.models import AuditLog
    audit = AuditLog.objects.get(tenant=tenant, action='HR_CANDIDATE_RESUME_PARSED')
    assert resume_text not in str(audit.metadata)
    assert 'python' not in str(audit.metadata).lower()

    employee_user = User.objects.create_user(username='resume-employee', email='resume-employee@example.test')
    Membership.objects.create(user=employee_user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    employee = APIClient()
    employee.force_authenticate(user=employee_user)
    employee.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    assert employee.post('/api/v1/hr/recruitment/candidates/parse-resume', {'resume_text': resume_text}, format='json').status_code == 403


def test_hr_form_templates_are_tenant_scoped_and_only_hr_can_create(kriyohr_workspace):
    admin, _, hr, tenant, _ = kriyohr_workspace
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'HR form template workflow verification',
    }, format='json')
    schema = '[{"name":"reason","type":"text","required":true}]'
    created = hr.post('/api/v1/hr/forms', {
        'name': 'Employee request', 'description': 'General request form', 'schema_json': schema,
    }, format='json')
    assert created.status_code == 201, created.data
    assert HRFormTemplate.objects.filter(tenant=tenant, name='Employee request').exists()
    assert hr.post('/api/v1/hr/forms', {
        'name': 'Invalid schema', 'schema_json': '{not json',
    }, format='json').status_code == 400

    employee_user = User.objects.create_user(username='form-employee', email='form-employee@example.test')
    Membership.objects.create(user=employee_user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    HREmployee.objects.create(tenant=tenant, user=employee_user, first_name='Form', last_name='Employee')
    employee = APIClient()
    employee.force_authenticate(user=employee_user)
    employee.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    assert employee.get('/api/v1/hr/forms').data[0]['id'] == created.data['id']
    assert employee.post('/api/v1/hr/forms', {
        'name': 'Unauthorized form', 'schema_json': '[]',
    }, format='json').status_code == 403

    other_tenant = Tenant.objects.create(name='Other forms workspace', workspace_key='other-forms-workspace')
    admin.post(f'/api/v1/admin/companies/{other_tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Form tenant-isolation test setup',
    }, format='json')
    other_user = User.objects.create_user(username='other-forms-hr', email='other-forms-hr@example.test')
    Membership.objects.create(user=other_user, tenant=other_tenant, role=Membership.Role.HR)
    other_hr = APIClient()
    other_hr.force_authenticate(user=other_user)
    other_hr.credentials(HTTP_X_WORKSPACE=other_tenant.workspace_key)
    assert other_hr.get('/api/v1/hr/forms').data == []

    from audit.models import AuditLog
    audit = AuditLog.objects.get(tenant=tenant, action='HR_FORM_TEMPLATE_CREATED', object_id=created.data['id'])
    assert schema not in str(audit.metadata)


def test_hr_assets_are_tenant_scoped_and_assignments_are_private_and_audited(kriyohr_workspace):
    admin, _, hr, tenant, _ = kriyohr_workspace
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'HR asset inventory workflow verification',
    }, format='json')
    employee_user = User.objects.create_user(username='asset-employee', email='asset-employee@example.test')
    Membership.objects.create(user=employee_user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    employee = HREmployee.objects.create(tenant=tenant, user=employee_user, first_name='Asset', last_name='Holder')
    secret_serial = 'SERIAL-PRIVATE-927'
    created = hr.post('/api/v1/hr/assets', {
        'asset_tag': 'IT-100', 'name': 'Work laptop', 'category': 'Computer', 'serial_number': secret_serial,
        'employee_id': str(employee.pk), 'notes': 'Return with charger',
    }, format='json')
    assert created.status_code == 201, created.data
    assert created.data['status'] == HREmployeeAsset.Status.ASSIGNED
    assert created.data['assigned_on']
    other_asset = hr.post('/api/v1/hr/assets', {
        'asset_tag': 'IT-101', 'name': 'Monitor', 'category': 'Computer',
    }, format='json')
    assert other_asset.status_code == 201, other_asset.data
    assert hr.post('/api/v1/hr/assets', {
        'asset_tag': 'IT-100', 'name': 'Duplicate', 'category': 'Computer',
    }, format='json').status_code == 400

    employee_client = APIClient()
    employee_client.force_authenticate(user=employee_user)
    employee_client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    employee_assets = employee_client.get('/api/v1/hr/assets')
    assert employee_assets.status_code == 200 and [row['id'] for row in employee_assets.data] == [created.data['id']]
    assert employee_client.post('/api/v1/hr/assets', {
        'asset_tag': 'IT-102', 'name': 'Unauthorized', 'category': 'Computer',
    }, format='json').status_code == 403

    returned = hr.patch(f"/api/v1/hr/assets/{created.data['id']}", {'status': HREmployeeAsset.Status.AVAILABLE}, format='json')
    assert returned.status_code == 200, returned.data
    record = HREmployeeAsset.objects.get(pk=created.data['id'])
    assert record.employee_id is None and record.assigned_on is None

    other_tenant = Tenant.objects.create(name='Other asset workspace', workspace_key='other-asset-workspace')
    other_employee = HREmployee.objects.create(tenant=other_tenant, first_name='Cross', last_name='Tenant')
    cross_tenant = hr.post('/api/v1/hr/assets', {
        'asset_tag': 'IT-103', 'name': 'Cross tenant', 'category': 'Computer', 'employee_id': str(other_employee.pk),
    }, format='json')
    assert cross_tenant.status_code == 400

    from audit.models import AuditLog
    audit = AuditLog.objects.get(tenant=tenant, action='HR_EMPLOYEE_ASSET_CREATED', object_id=created.data['id'])
    assert secret_serial not in str(audit.metadata)
    assert 'Return with charger' not in str(audit.metadata)


def test_tax_declarations_are_private_reviewed_and_proof_upload_fails_closed(kriyohr_workspace, tmp_path):
    from unittest.mock import patch
    from django.core.files.storage import FileSystemStorage
    from hr.receipt_scanning import ReceiptScannerUnavailable

    admin, _, hr, tenant, _ = kriyohr_workspace
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Tax declaration workflow verification',
    }, format='json')
    employee_user = User.objects.create_user(username='tax-employee', email='tax-employee@example.test')
    Membership.objects.create(user=employee_user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    employee = HREmployee.objects.create(tenant=tenant, user=employee_user, first_name='Tax', last_name='Employee')
    employee_client = APIClient()
    employee_client.force_authenticate(user=employee_user)
    employee_client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)

    created = employee_client.post('/api/v1/hr/tax-declarations', {
        'financial_year': 2026, 'category': 'Housing investment', 'declared_amount': '1000.00',
    }, format='json')
    assert created.status_code == 201, created.data
    assert created.data['status'] == HRTaxDeclaration.Status.DRAFT and not created.data['has_proof']
    assert employee_client.post('/api/v1/hr/tax-declarations', {
        'financial_year': 2026, 'category': 'Invalid amount', 'declared_amount': '-1.00',
    }, format='json').status_code == 400

    own_rows = employee_client.get('/api/v1/hr/tax-declarations?financial_year=2026')
    assert own_rows.status_code == 200 and own_rows.data['can_create']
    assert [row['id'] for row in own_rows.data['results']] == [created.data['id']]
    hr_rows = hr.get('/api/v1/hr/tax-declarations?financial_year=2026')
    assert hr_rows.status_code == 200 and len(hr_rows.data['results']) == 1
    assert hr_rows.data['results'][0]['declared_amount'] == '1000.00'

    upload = SimpleUploadedFile('proof.pdf', b'private proof contents', content_type='application/pdf')
    with patch('hr.storage.HRPrivateStorage._backend', return_value=FileSystemStorage(location=tmp_path)), patch('hr.views.scan_receipt', side_effect=ReceiptScannerUnavailable):
        unavailable = employee_client.post(f"/api/v1/hr/tax-declarations/{created.data['id']}/proof", {'file': upload}, format='multipart')
    assert unavailable.status_code == 503
    assert not HRTaxDeclaration.objects.get(pk=created.data['id']).proof_file

    submitted = employee_client.post(f"/api/v1/hr/tax-declarations/{created.data['id']}/submit", format='json')
    assert submitted.status_code == 200 and submitted.data['status'] == HRTaxDeclaration.Status.SUBMITTED
    approval_without_proof = hr.post(f"/api/v1/hr/tax-declarations/{created.data['id']}/review", {
        'approve': True, 'approved_amount': '900.00', 'note': 'Proof is required',
    }, format='json')
    assert approval_without_proof.status_code == 409
    rejected = hr.post(f"/api/v1/hr/tax-declarations/{created.data['id']}/review", {
        'approve': False, 'note': 'Please attach the supporting proof.',
    }, format='json')
    assert rejected.status_code == 200 and rejected.data['status'] == HRTaxDeclaration.Status.REJECTED
    edited = employee_client.put(f"/api/v1/hr/tax-declarations/{created.data['id']}", {
        'financial_year': 2026, 'category': 'Housing investment', 'declared_amount': '1000.00',
    }, format='json')
    assert edited.status_code == 200 and edited.data['status'] == HRTaxDeclaration.Status.DRAFT

    upload = SimpleUploadedFile('proof.pdf', b'private proof contents', content_type='application/pdf')
    with patch('hr.storage.HRPrivateStorage._backend', return_value=FileSystemStorage(location=tmp_path)), patch('hr.views.scan_receipt', return_value=True):
        accepted_upload = employee_client.post(f"/api/v1/hr/tax-declarations/{created.data['id']}/proof", {'file': upload}, format='multipart')
        assert accepted_upload.status_code == 201 and accepted_upload.data['has_proof'] is True
        downloaded = hr.get(f"/api/v1/hr/tax-declarations/{created.data['id']}/proof/download")
        assert downloaded.status_code == 200 and b''.join(downloaded.streaming_content) == b'private proof contents'
        downloaded_owner = employee_client.get(f"/api/v1/hr/tax-declarations/{created.data['id']}/proof/download")
        assert downloaded_owner.status_code == 200

    submitted_with_proof = employee_client.post(f"/api/v1/hr/tax-declarations/{created.data['id']}/submit", format='json')
    assert submitted_with_proof.status_code == 200 and submitted_with_proof.data['has_proof']

    approved = hr.post(f"/api/v1/hr/tax-declarations/{created.data['id']}/review", {
        'approve': True, 'approved_amount': '900.00', 'note': 'Amount and proof reviewed',
    }, format='json')
    assert approved.status_code == 200 and approved.data['status'] == HRTaxDeclaration.Status.APPROVED
    assert approved.data['approved_amount'] == '900.00'
    assert HRTaxDeclaration.objects.filter(tenant=tenant).count() == 1

    from audit.models import AuditLog
    audit = AuditLog.objects.get(tenant=tenant, action='HR_TAX_DECLARATION_CREATED', object_id=created.data['id'])
    assert '1000.00' not in str(audit.metadata) and 'Housing investment' not in str(audit.metadata)
    proof_audit = AuditLog.objects.get(tenant=tenant, action='HR_TAX_PROOF_UPLOADED', object_id=created.data['id'])
    assert 'proof.pdf' not in str(proof_audit.metadata) and 'private proof contents' not in str(proof_audit.metadata)


def test_reimbursement_claims_are_private_approved_without_payment_and_audited(kriyohr_workspace):
    from hr.models import HRReimbursementClaim

    admin, _, hr, tenant, _ = kriyohr_workspace
    grant = admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Reimbursement workflow verification',
    }, format='json')
    assert grant.status_code == 200

    manager_user = User.objects.create_user(username='reimbursement-manager', email='reimbursement-manager@example.test')
    employee_user = User.objects.create_user(username='reimbursement-employee', email='reimbursement-employee@example.test')
    second_employee_user = User.objects.create_user(username='reimbursement-peer', email='reimbursement-peer@example.test')
    for user in (manager_user, employee_user, second_employee_user):
        Membership.objects.create(user=user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    manager = HREmployee.objects.create(tenant=tenant, user=manager_user, first_name='Ravi', last_name='Manager')
    employee = HREmployee.objects.create(tenant=tenant, user=employee_user, manager=manager, first_name='Asha', last_name='Employee')
    peer = HREmployee.objects.create(tenant=tenant, user=second_employee_user, first_name='Peer', last_name='Employee')

    employee_client = APIClient()
    employee_client.force_authenticate(user=employee_user)
    employee_client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    request_data = {
        'category': 'TRAVEL', 'expense_date': date.today().isoformat(), 'amount': '125.50',
        'currency': 'INR', 'description': 'Travel to client office',
    }
    claim = employee_client.post('/api/v1/hr/reimbursements', request_data, format='json')
    assert claim.status_code == 201, claim.data
    assert claim.data['status'] == 'PENDING' and claim.data['can_decide'] is False

    peer_client = APIClient()
    peer_client.force_authenticate(user=second_employee_user)
    peer_client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    peer_claim = peer_client.post('/api/v1/hr/reimbursements', {
        **request_data, 'description': 'Peer travel expense',
    }, format='json')
    assert peer_claim.status_code == 201
    assert [row['id'] for row in employee_client.get('/api/v1/hr/reimbursements').data] == [claim.data['id']]

    self_decision = employee_client.post(f"/api/v1/hr/reimbursements/{claim.data['id']}/decision", {'action': 'APPROVE'}, format='json')
    assert self_decision.status_code == 403
    manager_client = APIClient()
    manager_client.force_authenticate(user=manager_user)
    manager_client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    manager_claims = manager_client.get('/api/v1/hr/reimbursements')
    assert manager_claims.status_code == 200
    first_claim = next(row for row in manager_claims.data if row['id'] == claim.data['id'])
    assert first_claim['can_decide'] is True and first_claim['amount'] == '125.50'
    approved = manager_client.post(f"/api/v1/hr/reimbursements/{claim.data['id']}/decision", {'action': 'APPROVE'}, format='json')
    assert approved.status_code == 200 and approved.data['status'] == 'APPROVED'
    assert approved.data['decided_at'] and 'payment' not in approved.data
    assert manager_client.post(f"/api/v1/hr/reimbursements/{claim.data['id']}/decision", {'action': 'REJECT'}, format='json').status_code == 409

    from audit.models import AuditLog
    audits = AuditLog.objects.filter(tenant=tenant, action='HR_REIMBURSEMENT_SUBMITTED')
    assert audits.count() == 2
    assert all('125.50' not in str(audit.metadata) and 'Travel to client office' not in str(audit.metadata)
               and 'Peer travel expense' not in str(audit.metadata) for audit in audits)
    assert AuditLog.objects.filter(tenant=tenant, action='HR_REIMBURSEMENT_APPROVED').exists()
    from notifications.models import Notification
    assert Notification.objects.filter(tenant=tenant, recipient=employee_user, payload__category='hr', payload__link='/hr/reimbursements').exists()
    assert Notification.objects.filter(tenant=tenant, recipient=manager_user, payload__category='hr', payload__link='/hr/reimbursements').exists()
    assert HRReimbursementClaim.objects.get(pk=peer_claim.data['id']).status == HRReimbursementClaim.Status.PENDING
    assert not Payment.objects.filter(tenant=tenant).exists()


def test_reimbursement_receipts_are_scanned_private_and_visible_only_to_claimant_manager_and_hr(kriyohr_workspace, tmp_path):
    from unittest.mock import patch
    from django.core.files.uploadedfile import SimpleUploadedFile
    from django.test import override_settings
    from audit.models import AuditLog
    from hr.models import HRReimbursementReceipt

    admin, _, hr_client, tenant, _ = kriyohr_workspace
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Receipt attachment access verification',
    }, format='json')
    manager_user = User.objects.create_user(username='receipt-manager', email='receipt-manager@example.test')
    employee_user = User.objects.create_user(username='receipt-employee', email='receipt-employee@example.test')
    peer_user = User.objects.create_user(username='receipt-peer', email='receipt-peer@example.test')
    for user in (manager_user, employee_user, peer_user):
        Membership.objects.create(user=user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    manager = HREmployee.objects.create(tenant=tenant, user=manager_user, first_name='Receipt', last_name='Manager')
    HREmployee.objects.create(tenant=tenant, user=employee_user, manager=manager, first_name='Receipt', last_name='Employee')
    HREmployee.objects.create(tenant=tenant, user=peer_user, first_name='Receipt', last_name='Peer')
    def client_for(user):
        client = APIClient()
        client.force_authenticate(user=user)
        client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
        return client

    employee_client, manager_client, peer_client = client_for(employee_user), client_for(manager_user), client_for(peer_user)
    claim_response = employee_client.post('/api/v1/hr/reimbursements', {
        'category': 'TRAVEL', 'expense_date': date.today().isoformat(), 'amount': '125.50',
        'currency': 'INR', 'description': 'Receipt test expense',
    }, format='json')
    assert claim_response.status_code == 201
    claim_id = claim_response.data['id']
    receipt_url = f'/api/v1/hr/reimbursements/{claim_id}/receipts'
    download_url = lambda receipt_id: f'{receipt_url}/{receipt_id}/download'
    content = b'%PDF-1.4\nprivate receipt payload\n%%EOF'
    with override_settings(BASE_DIR=tmp_path):
        with patch('hr.views.scan_receipt', return_value=True):
            upload = employee_client.post(receipt_url, {'file': SimpleUploadedFile('travel-proof.pdf', content, content_type='application/pdf')}, format='multipart')
        assert upload.status_code == 201, upload.data
        receipt_id = upload.data['id']
        assert upload.data['original_filename'] == 'travel-proof.pdf'
        assert 'url' not in upload.data and 'file' not in upload.data
        assert employee_client.get('/api/v1/hr/reimbursements').data[0]['can_upload_receipt'] is True
        assert manager_client.post(receipt_url, {'file': SimpleUploadedFile('manager.pdf', content, content_type='application/pdf')}, format='multipart').status_code == 403
        assert peer_client.post(receipt_url, {'file': SimpleUploadedFile('peer.pdf', content, content_type='application/pdf')}, format='multipart').status_code == 404
        assert employee_client.get(receipt_url).status_code == 200
        assert manager_client.get(receipt_url).status_code == 200
        assert hr_client.get(receipt_url).status_code == 200
        assert peer_client.get(receipt_url).status_code == 404
        assert peer_client.get(download_url(receipt_id)).status_code == 404
        downloaded = manager_client.get(download_url(receipt_id))
        assert downloaded.status_code == 200
        assert downloaded['X-Content-Type-Options'] == 'nosniff'
        assert downloaded['Cache-Control'] == 'private, no-store'
        assert b''.join(downloaded.streaming_content) == content
        invalid = employee_client.post(receipt_url, {'file': SimpleUploadedFile('spoof.pdf', b'not pdf', content_type='application/pdf')}, format='multipart')
        assert invalid.status_code == 400
        with patch('hr.views.scan_receipt', side_effect=__import__('hr.receipt_scanning', fromlist=['ReceiptScannerUnavailable']).ReceiptScannerUnavailable()):
            unavailable = employee_client.post(receipt_url, {'file': SimpleUploadedFile('retry.pdf', content, content_type='application/pdf')}, format='multipart')
        assert unavailable.status_code == 503
        with patch('hr.views.scan_receipt', side_effect=__import__('hr.receipt_scanning', fromlist=['InfectedReceipt']).InfectedReceipt()):
            infected = employee_client.post(receipt_url, {'file': SimpleUploadedFile('infected.pdf', content, content_type='application/pdf')}, format='multipart')
        assert infected.status_code == 400
        assert HRReimbursementReceipt.objects.filter(tenant=tenant, claim_id=claim_id).count() == 1
        assert manager_client.post(f'/api/v1/hr/reimbursements/{claim_id}/decision', {'action': 'APPROVE'}, format='json').status_code == 200
        assert employee_client.post(receipt_url, {'file': SimpleUploadedFile('late.pdf', content, content_type='application/pdf')}, format='multipart').status_code == 409
        audit_rows = AuditLog.objects.filter(tenant=tenant, action__in=['HR_REIMBURSEMENT_RECEIPT_UPLOADED', 'HR_REIMBURSEMENT_RECEIPT_DOWNLOADED', 'HR_REIMBURSEMENT_RECEIPT_REJECTED'])
        assert audit_rows.count() == 3
        assert all('travel-proof.pdf' not in str(row.metadata) and 'private receipt payload' not in str(row.metadata) for row in audit_rows)


def test_training_courses_and_enrollments_are_tenant_scoped_and_role_checked(kriyohr_workspace):
    admin, _, hr, tenant, _ = kriyohr_workspace
    employee_user = User.objects.create_user(username='training-employee', email='training-employee@example.test')
    Membership.objects.create(user=employee_user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    employee_client = APIClient()
    employee_client.force_authenticate(user=employee_user)
    employee_client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    assert employee_client.get('/api/v1/hr/training/courses').status_code == 403
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {'trial_days': 14, 'reason': 'Training workflow test'}, format='json')
    employee = hr.post('/api/v1/hr/employees', {'first_name': 'Tara', 'last_name': 'Mishra', 'user_id': str(employee_user.pk)}, format='json')
    assert employee.status_code == 201, employee.data
    course = hr.post('/api/v1/hr/training/courses', {
        'title': 'Workplace safety', 'description': 'Annual safety module', 'duration_hours': '2.50',
    }, format='json')
    assert course.status_code == 201, course.data
    enrollment = employee_client.post('/api/v1/hr/training/enrollments', {'course_id': course.data['id']}, format='json')
    assert enrollment.status_code == 201, enrollment.data
    assert enrollment.data['employee_id'] == employee.data['id']
    assert employee_client.patch(f"/api/v1/hr/training/enrollments/{enrollment.data['id']}", {'status': 'COMPLETED'}, format='json').status_code == 403
    completed = hr.patch(f"/api/v1/hr/training/enrollments/{enrollment.data['id']}", {'status': 'COMPLETED'}, format='json')
    assert completed.status_code == 200 and completed.data['completion_date']
    assert HREmployeeTraining.objects.get(pk=enrollment.data['id']).status == HREmployeeTraining.Status.COMPLETED
    assert hr.post('/api/v1/hr/training/enrollments', {'course_id': course.data['id'], 'employee_id': str(employee_user.pk)}, format='json').status_code == 404
    assert hr.get('/api/v1/hr/training/enrollments').data[0]['course_title'] == 'Workplace safety'
    other = Tenant.objects.create(name='Other training tenant', workspace_key='other-training-tenant')
    foreign_course = HRTrainingCourse.objects.create(tenant=other, title='Foreign course')
    assert hr.post('/api/v1/hr/training/enrollments', {'course_id': str(foreign_course.pk), 'employee_id': employee.data['id']}, format='json').status_code == 404
    assert employee_client.get('/api/v1/hr/training/enrollments').data[0]['employee_id'] == employee.data['id']


def test_performance_reviews_are_sensitive_tenant_scoped_and_hr_managed(kriyohr_workspace):
    admin, _, hr, tenant, _ = kriyohr_workspace
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {'trial_days': 14, 'reason': 'Performance workflow test'}, format='json')
    employee_user = User.objects.create_user(username='review-employee', email='review-employee@example.test')
    Membership.objects.create(user=employee_user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    employee_client = APIClient()
    employee_client.force_authenticate(user=employee_user)
    employee_client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    employee = hr.post('/api/v1/hr/employees', {'first_name': 'Rohan', 'last_name': 'Review', 'user_id': str(employee_user.pk)}, format='json')
    assert employee.status_code == 201
    review = hr.post('/api/v1/hr/performance/appraisals', {
        'employee_id': employee.data['id'], 'review_period': 'Q4 2026', 'rating': '4.2',
        'comments': 'Consistently supports the team.', 'status': 'DRAFT',
    }, format='json')
    assert review.status_code == 201, review.data
    assert employee_client.get('/api/v1/hr/performance/appraisals').data[0]['comments'] == 'Consistently supports the team.'
    assert employee_client.patch(f"/api/v1/hr/performance/appraisals/{review.data['id']}", {'rating': 5}, format='json').status_code == 403
    assert hr.patch(f"/api/v1/hr/performance/appraisals/{review.data['id']}", {'rating': 7}, format='json').status_code == 400
    updated = hr.patch(f"/api/v1/hr/performance/appraisals/{review.data['id']}", {'status': 'COMPLETED'}, format='json')
    assert updated.status_code == 200 and updated.data['status'] == HRPerformanceAppraisal.Status.COMPLETED
    other = Tenant.objects.create(name='Other appraisal tenant', workspace_key='other-appraisal-tenant')
    foreign_employee = HREmployee.objects.create(tenant=other, first_name='Foreign', last_name='Person')
    assert hr.post('/api/v1/hr/performance/appraisals', {
        'employee_id': str(foreign_employee.pk), 'review_period': 'Q4 2026',
    }, format='json').status_code == 400
    from audit.models import AuditLog
    audit = AuditLog.objects.get(tenant=tenant, action='HR_PERFORMANCE_APPRAISAL_CREATED')
    assert 'Consistently supports the team' not in str(audit.metadata)


def test_announcements_are_workspace_private_and_hr_published(kriyohr_workspace):
    admin, _, hr, tenant, _ = kriyohr_workspace
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {'trial_days': 14, 'reason': 'Announcement workflow test'}, format='json')
    employee_user = User.objects.create_user(username='announcement-employee', email='announcement-employee@example.test')
    Membership.objects.create(user=employee_user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    employee = hr.post('/api/v1/hr/employees', {'first_name': 'Ari', 'last_name': 'Employee', 'user_id': str(employee_user.pk)}, format='json')
    assert employee.status_code == 201
    employee_client = APIClient()
    employee_client.force_authenticate(user=employee_user)
    employee_client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    assert employee_client.post('/api/v1/hr/announcements', {'title': 'Unauthorized', 'content': 'No'}, format='json').status_code == 403
    created = hr.post('/api/v1/hr/announcements', {
        'title': 'Office update', 'content': 'The office will open at 9:30.', 'priority': 'HIGH',
    }, format='json')
    assert created.status_code == 201, created.data
    assert employee_client.get('/api/v1/hr/announcements').data[0]['title'] == 'Office update'
    unpublished = hr.patch(f"/api/v1/hr/announcements/{created.data['id']}", {'is_active': False}, format='json')
    assert unpublished.status_code == 200 and not unpublished.data['is_active']
    assert employee_client.get('/api/v1/hr/announcements').data == []
    assert HRAnnouncement.objects.filter(pk=created.data['id'], tenant=tenant).exists()
    other = Tenant.objects.create(name='Other announcements tenant', workspace_key='other-announcements-tenant')
    admin.post(f'/api/v1/admin/companies/{other.pk}/products/kriyohr/trial', {'trial_days': 14, 'reason': 'Announcement isolation test'}, format='json')
    other_hr_user = User.objects.create_user(username='other-announcement-hr', email='other-announcement-hr@example.test')
    Membership.objects.create(user=other_hr_user, tenant=other, role=Membership.Role.HR)
    other_hr = APIClient()
    other_hr.force_authenticate(user=other_hr_user)
    other_hr.credentials(HTTP_X_WORKSPACE=other.workspace_key)
    assert other_hr.get('/api/v1/hr/announcements').data == []
    assert other_hr.patch(f"/api/v1/hr/announcements/{created.data['id']}", {'is_active': True}, format='json').status_code == 404


def test_helpdesk_tickets_are_private_to_employee_and_managed_by_hr(kriyohr_workspace):
    admin, _, hr, tenant, _ = kriyohr_workspace
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {'trial_days': 14, 'reason': 'Helpdesk workflow test'}, format='json')
    employee_user = User.objects.create_user(username='ticket-employee', email='ticket-employee@example.test')
    Membership.objects.create(user=employee_user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    employee = hr.post('/api/v1/hr/employees', {'first_name': 'Elena', 'last_name': 'Employee', 'user_id': str(employee_user.pk)}, format='json')
    assert employee.status_code == 201
    employee_client = APIClient()
    employee_client.force_authenticate(user=employee_user)
    employee_client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    ticket = employee_client.post('/api/v1/hr/helpdesk/tickets', {
        'subject': 'Payroll portal access', 'description': 'Sensitive employee support details.', 'category': 'Payroll', 'priority': 'HIGH',
    }, format='json')
    assert ticket.status_code == 201, ticket.data
    assert employee_client.get('/api/v1/hr/helpdesk/tickets').data[0]['id'] == ticket.data['id']
    assert employee_client.patch(f"/api/v1/hr/helpdesk/tickets/{ticket.data['id']}", {'status': 'RESOLVED'}, format='json').status_code == 403
    queue = hr.get('/api/v1/hr/helpdesk/tickets')
    assert queue.status_code == 200 and len(queue.data) == 1
    updated = hr.patch(f"/api/v1/hr/helpdesk/tickets/{ticket.data['id']}", {'status': 'IN_PROGRESS'}, format='json')
    assert updated.status_code == 200 and updated.data['status'] == HRHelpdeskTicket.Status.IN_PROGRESS
    assert hr.patch(f"/api/v1/hr/helpdesk/tickets/{ticket.data['id']}", {'status': 'invalid'}, format='json').status_code == 400
    other_user = User.objects.create_user(username='other-ticket-employee', email='other-ticket-employee@example.test')
    Membership.objects.create(user=other_user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    other_employee = hr.post('/api/v1/hr/employees', {'first_name': 'Milan', 'last_name': 'Other', 'user_id': str(other_user.pk)}, format='json')
    other_client = APIClient()
    other_client.force_authenticate(user=other_user)
    other_client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    assert other_client.get('/api/v1/hr/helpdesk/tickets').data == []
    assert HRHelpdeskTicket.objects.filter(pk=ticket.data['id'], employee_id=employee.data['id']).exists()
    from audit.models import AuditLog
    audit = AuditLog.objects.get(tenant=tenant, action='HR_HELPDESK_TICKET_CREATED')
    assert 'Sensitive employee support details' not in str(audit.metadata)


def test_grievances_are_reporter_private_and_investigation_notes_are_hr_only(kriyohr_workspace):
    admin, _, hr, tenant, _ = kriyohr_workspace
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {'trial_days': 14, 'reason': 'Grievance workflow test'}, format='json')
    reporter_user = User.objects.create_user(username='grievance-reporter', email='grievance-reporter@example.test')
    Membership.objects.create(user=reporter_user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    reporter = hr.post('/api/v1/hr/employees', {'first_name': 'Sana', 'last_name': 'Reporter', 'user_id': str(reporter_user.pk)}, format='json')
    target = hr.post('/api/v1/hr/employees', {'first_name': 'Nikhil', 'last_name': 'Subject'}, format='json')
    investigator = hr.post('/api/v1/hr/employees', {'first_name': 'Riya', 'last_name': 'Investigator', 'user_id': str(User.objects.get(email='hr-manager@example.test').pk)}, format='json')
    assert reporter.status_code == target.status_code == investigator.status_code == 201
    reporter_client = APIClient()
    reporter_client.force_authenticate(user=reporter_user)
    reporter_client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    grievance = reporter_client.post('/api/v1/hr/grievances', {
        'against_employee_id': target.data['id'], 'subject': 'Workplace concern', 'description': 'Private report details.',
    }, format='json')
    assert grievance.status_code == 201, grievance.data
    assert grievance.data['status'] == HREmployeeGrievance.Status.SUBMITTED
    assert reporter_client.patch(f"/api/v1/hr/grievances/{grievance.data['id']}", {'status': 'RESOLVED'}, format='json').status_code == 403
    updated = hr.patch(f"/api/v1/hr/grievances/{grievance.data['id']}", {
        'status': 'INVESTIGATING', 'investigator_id': investigator.data['id'], 'investigation_notes': 'Private HR notes.',
    }, format='json')
    assert updated.status_code == 200, updated.data
    assert updated.data['investigation_notes'] == 'Private HR notes.'
    reporter_view = reporter_client.get(f"/api/v1/hr/grievances/{grievance.data['id']}")
    assert reporter_view.status_code == 200 and reporter_view.data['investigation_notes'] is None
    outsider_user = User.objects.create_user(username='grievance-outsider', email='grievance-outsider@example.test')
    Membership.objects.create(user=outsider_user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    outsider_employee = hr.post('/api/v1/hr/employees', {'first_name': 'Aman', 'last_name': 'Outsider', 'user_id': str(outsider_user.pk)}, format='json')
    outsider = APIClient()
    outsider.force_authenticate(user=outsider_user)
    outsider.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    assert outsider.get('/api/v1/hr/grievances').data == []
    assert outsider.get(f"/api/v1/hr/grievances/{grievance.data['id']}").status_code == 403
    other = Tenant.objects.create(name='Other grievance tenant', workspace_key='other-grievance-tenant')
    foreign_employee = HREmployee.objects.create(tenant=other, first_name='Foreign', last_name='Employee')
    assert hr.patch(f"/api/v1/hr/grievances/{grievance.data['id']}", {'investigator_id': str(foreign_employee.pk)}, format='json').status_code == 400
    from audit.models import AuditLog
    audit = AuditLog.objects.get(tenant=tenant, action='HR_GRIEVANCE_CREATED')
    assert 'Private report details' not in str(audit.metadata)


def test_goals_and_kpis_are_tenant_scoped_and_score_uses_active_weighted_kpis(kriyohr_workspace):
    admin, _, hr, tenant, _ = kriyohr_workspace
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {'trial_days': 14, 'reason': 'Goals and KPI workflow test'}, format='json')
    employee_user = User.objects.create_user(username='goals-employee', email='goals-employee@example.test')
    Membership.objects.create(user=employee_user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    employee = hr.post('/api/v1/hr/employees', {'first_name': 'Gita', 'last_name': 'Goals', 'user_id': str(employee_user.pk)}, format='json')
    assert employee.status_code == 201
    employee_client = APIClient()
    employee_client.force_authenticate(user=employee_user)
    employee_client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    goal = employee_client.post('/api/v1/hr/performance/goals', {
        'title': 'Improve onboarding', 'description': 'Reduce time to productivity.', 'start_date': '2026-01-01',
        'end_date': '2026-12-31', 'target_value': '10', 'achieved_value': '5',
    }, format='json')
    assert goal.status_code == 201, goal.data
    assert str(goal.data['employee_id']) == employee.data['id'] and goal.data['achievement_percentage'] == 50
    assert employee_client.post('/api/v1/hr/performance/kpis', {}, format='json').status_code == 403
    kpi = hr.post('/api/v1/hr/performance/kpis', {
        'employee_id': employee.data['id'], 'goal_id': goal.data['id'], 'title': 'Onboarding completion rate',
        'target_value': '100', 'achieved_value': '60', 'weightage': '40', 'start_date': '2026-01-01', 'end_date': '2026-12-31',
    }, format='json')
    assert kpi.status_code == 201, kpi.data
    score = employee_client.get(f"/api/v1/hr/performance/scores/{employee.data['id']}")
    assert score.status_code == 200 and score.data == {'score': 60.0, 'total_weight': 40.0, 'kpi_count': 1}
    assert employee_client.get('/api/v1/hr/performance/kpis').data[0]['id'] == kpi.data['id']
    assert employee_client.patch(f"/api/v1/hr/performance/goals/{goal.data['id']}", {'achieved_value': 8}, format='json').status_code == 403
    other = Tenant.objects.create(name='Other goals tenant', workspace_key='other-goals-tenant')
    foreign_goal = HRGoal.objects.create(tenant=other, employee=HREmployee.objects.create(tenant=other, first_name='Foreign', last_name='Goal'), title='Foreign', start_date='2026-01-01', end_date='2026-12-31')
    cross_tenant = hr.post('/api/v1/hr/performance/kpis', {
        'employee_id': employee.data['id'], 'goal_id': str(foreign_goal.pk), 'title': 'Invalid cross-workspace link',
        'target_value': 1, 'start_date': '2026-01-01', 'end_date': '2026-12-31',
    }, format='json')
    assert cross_tenant.status_code == 400
    assert HRKPI.objects.filter(tenant=tenant, employee_id=employee.data['id']).count() == 1


def test_certifications_are_workspace_private_and_verification_does_not_reveal_employee_identity(kriyohr_workspace):
    admin, _, hr, tenant, _ = kriyohr_workspace
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {'trial_days': 14, 'reason': 'Certification workflow test'}, format='json')
    employee_user = User.objects.create_user(username='cert-employee', email='cert-employee@example.test')
    Membership.objects.create(user=employee_user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    employee = hr.post('/api/v1/hr/employees', {'first_name': 'Neel', 'last_name': 'Certified', 'user_id': str(employee_user.pk)}, format='json')
    assert employee.status_code == 201
    employee_client = APIClient()
    employee_client.force_authenticate(user=employee_user)
    employee_client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    cert = employee_client.post('/api/v1/hr/certifications', {
        'name': 'First Aid Certificate', 'issuing_authority': 'Safety Council', 'issue_date': '2026-01-10', 'expiry_date': '2027-01-10',
    }, format='json')
    assert cert.status_code == 201, cert.data
    assert str(cert.data['employee_id']) == employee.data['id'] and cert.data['verification_id'].startswith('CERT-')
    verification = employee_client.get(f"/api/v1/hr/certifications/verify/{cert.data['verification_id'].lower()}")
    assert verification.status_code == 200 and verification.data['is_valid'] is True
    assert 'employee_id' not in verification.data and 'employee_name' not in verification.data
    assert employee_client.patch(f"/api/v1/hr/certifications/{cert.data['id']}", {'expiry_date': '2028-01-10'}, format='json').status_code == 403
    invalid = hr.patch(f"/api/v1/hr/certifications/{cert.data['id']}", {'expiry_date': '2025-01-01'}, format='json')
    assert invalid.status_code == 400
    updated = hr.patch(f"/api/v1/hr/certifications/{cert.data['id']}", {'expiry_date': '2028-01-10'}, format='json')
    assert updated.status_code == 200 and updated.data['expiry_date'] == '2028-01-10'
    other = Tenant.objects.create(name='Other certifications tenant', workspace_key='other-cert-tenant')
    admin.post(f'/api/v1/admin/companies/{other.pk}/products/kriyohr/trial', {'trial_days': 14, 'reason': 'Certification tenant isolation test'}, format='json')
    other_hr_user = User.objects.create_user(username='other-cert-hr', email='other-cert-hr@example.test')
    Membership.objects.create(user=other_hr_user, tenant=other, role=Membership.Role.HR)
    other_hr = APIClient()
    other_hr.force_authenticate(user=other_hr_user)
    other_hr.credentials(HTTP_X_WORKSPACE=other.workspace_key)
    assert other_hr.get('/api/v1/hr/certifications').data == []
    assert other_hr.get(f"/api/v1/hr/certifications/verify/{cert.data['verification_id']}").status_code == 404
    foreign_employee = HREmployee.objects.create(tenant=other, first_name='Foreign', last_name='Cert')
    assert hr.post('/api/v1/hr/certifications', {
        'employee_id': str(foreign_employee.pk), 'name': 'Foreign credential', 'issuing_authority': 'Council', 'issue_date': '2025-01-01',
    }, format='json').status_code == 400
    from audit.models import AuditLog
    verify_audit = AuditLog.objects.get(tenant=tenant, action='HR_CERTIFICATION_VERIFIED')
    assert cert.data['verification_id'] not in str(verify_audit.metadata)


def test_surveys_are_single_submission_and_results_are_aggregate_only(kriyohr_workspace):
    admin, _, hr, tenant, _ = kriyohr_workspace
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {'trial_days': 14, 'reason': 'Survey workflow test'}, format='json')
    created = hr.post('/api/v1/hr/surveys', {
        'title': 'Employee onboarding survey', 'description': 'Quarterly process feedback.',
        'questions': [
            {'question_text': 'Rate the onboarding experience', 'question_type': 'RATING'},
            {'question_text': 'What worked best?', 'question_type': 'MULTIPLE_CHOICE', 'options': ['Guidance', 'Documentation']},
            {'question_text': 'Other feedback', 'question_type': 'TEXT', 'is_required': False},
        ],
    }, format='json')
    assert created.status_code == 201, created.data
    survey = HRSurvey.objects.get(pk=created.data['id'], tenant=tenant)
    assert survey.status == HRSurvey.Status.DRAFT and len(created.data['questions']) == 3
    assert hr.patch(f"/api/v1/hr/surveys/{survey.pk}/status", {'status': 'ACTIVE'}, format='json').status_code == 200
    questions = created.data['questions']
    people = []
    first_response = None
    secret_answer = 'free text contains sensitive personal details 7462'
    for index in range(5):
        user = User.objects.create_user(username=f'survey-employee-{index}', email=f'survey-employee-{index}@example.test')
        Membership.objects.create(user=user, tenant=tenant, role=Membership.Role.EMPLOYEE)
        employee = hr.post('/api/v1/hr/employees', {'first_name': f'Survey{index}', 'last_name': 'Participant', 'user_id': str(user.pk)}, format='json')
        assert employee.status_code == 201
        client = APIClient()
        client.force_authenticate(user=user)
        client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
        assert client.get('/api/v1/hr/surveys').data[0]['status'] == HRSurvey.Status.ACTIVE
        submitted = client.post(f'/api/v1/hr/surveys/{survey.pk}/responses', {'answers': [
            {'question_id': questions[0]['id'], 'rating_value': 4, 'answer_text': ''},
            {'question_id': questions[1]['id'], 'answer_text': 'Documentation' if index == 4 else 'Guidance'},
            {'question_id': questions[2]['id'], 'answer_text': secret_answer if index == 0 else 'General comments'},
        ]}, format='json')
        assert submitted.status_code == 201, submitted.data
        if index == 0:
            first_response = (client, questions)
            assert client.post(f'/api/v1/hr/surveys/{survey.pk}/responses', {'answers': []}, format='json').status_code == 409
        people.append((user, employee))
        if index == 3:
            partial_results = hr.get(f'/api/v1/hr/surveys/{survey.pk}/results')
            assert partial_results.status_code == 200 and partial_results.data['results_suppressed'] is True
    results = hr.get(f'/api/v1/hr/surveys/{survey.pk}/results')
    assert results.status_code == 200 and results.data['response_count'] == 5 and not results.data['results_suppressed']
    assert results.data['questions'][0]['rating_distribution'] == [{'rating_value': 4, 'count': 5}]
    assert results.data['questions'][1]['aggregate_suppressed'] is True
    assert results.data['questions'][2]['text_response_count'] == 5
    text_summary = results.data['questions'][2]
    assert text_summary['text_response_content'] == 'HIDDEN' and text_summary['text_response_count'] == 5
    assert secret_answer not in str(results.data)
    employee_user, employee = people[0]
    employee_client = first_response[0]
    assert employee_client.get(f'/api/v1/hr/surveys/{survey.pk}/results').status_code == 403
    assert HRSurveyAnswer.objects.filter(response__survey=survey).count() == 15
    from audit.models import AuditLog
    audit = AuditLog.objects.filter(tenant=tenant, action='HR_SURVEY_RESPONSE_SUBMITTED').first()
    assert secret_answer not in str(audit.metadata) and str(employee.data['id']) not in str(audit.metadata)
    assert hr.patch(f'/api/v1/hr/surveys/{survey.pk}/status', {'status': 'CLOSED'}, format='json').status_code == 200
    assert employee_client.post(f'/api/v1/hr/surveys/{survey.pk}/responses', {'answers': []}, format='json').status_code == 409
    assert hr.patch(f'/api/v1/hr/surveys/{survey.pk}/status', {'status': 'ACTIVE'}, format='json').status_code == 409


def test_employee_documents_are_private_tenant_scoped_and_self_service(kriyohr_workspace, tmp_path, settings):
    from django.core.files.uploadedfile import SimpleUploadedFile

    admin, _, hr, tenant, _ = kriyohr_workspace
    settings.BASE_DIR = tmp_path
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Private document access verification',
    }, format='json')
    user = User.objects.create_user(username='document-employee', email='document-employee@example.test')
    Membership.objects.create(user=user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    employee = HREmployee.objects.create(tenant=tenant, user=user, first_name='Alex', last_name='Employee')
    client = APIClient()
    client.force_authenticate(user=user)
    client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    uploaded = client.post('/api/v1/hr/documents', {
        'document_type': 'Identity document',
        'file': SimpleUploadedFile('identity.txt', b'private test content', content_type='text/plain'),
    }, format='multipart')
    assert uploaded.status_code == 201, uploaded.data
    document_id = uploaded.data['id']
    assert str(uploaded.data['employee']) == str(employee.pk)
    assert client.get('/api/v1/hr/documents').data[0]['id'] == document_id
    own_download = client.get(f'/api/v1/hr/documents/{document_id}/download')
    assert own_download.status_code == 200
    assert b''.join(own_download.streaming_content) == b'private test content'
    assert hr.get('/api/v1/hr/documents').data[0]['id'] == document_id
    from audit.models import AuditLog
    assert AuditLog.objects.filter(tenant=tenant, action='HR_EMPLOYEE_DOCUMENT_UPLOADED').count() == 1
    assert AuditLog.objects.filter(tenant=tenant, action='HR_EMPLOYEE_DOCUMENT_DOWNLOADED').count() == 1

    other_tenant = Tenant.objects.create(name='Other document tenant', workspace_key='other-doc-tenant')
    admin.post(f'/api/v1/admin/companies/{other_tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Tenant isolation document test',
    }, format='json')
    other_owner = User.objects.create_user(username='document-other-owner', email='document-other@example.test')
    Membership.objects.create(user=other_owner, tenant=other_tenant, role=Membership.Role.OWNER)
    outsider = APIClient()
    outsider.force_authenticate(user=other_owner)
    outsider.credentials(HTTP_X_WORKSPACE=other_tenant.workspace_key)
    assert outsider.get(f'/api/v1/hr/documents/{document_id}/download').status_code == 404
    assert outsider.get('/api/v1/hr/documents').data == []


def test_holiday_calendar_is_workspace_scoped_and_hr_managed(kriyohr_workspace):
    admin, owner, hr, tenant, _ = kriyohr_workspace
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Holiday calendar workflow test',
    }, format='json')
    created = hr.post('/api/v1/hr/holidays', {
        'name': 'Founders Day', 'holiday_date': '2027-03-15', 'is_public': True,
    }, format='json')
    assert created.status_code == 201, created.data
    assert hr.get('/api/v1/hr/holidays?year=2027').data[0]['id'] == created.data['id']
    assert hr.get('/api/v1/hr/holidays?year=bad').status_code == 400

    employee_user = User.objects.create_user(username='holiday-employee', email='holiday-employee@example.test')
    Membership.objects.create(user=employee_user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    HREmployee.objects.create(tenant=tenant, user=employee_user, first_name='Holiday', last_name='Employee')
    employee = APIClient()
    employee.force_authenticate(user=employee_user)
    employee.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    assert employee.get('/api/v1/hr/holidays').data[0]['id'] == created.data['id']
    assert employee.post('/api/v1/hr/holidays', {
        'name': 'Unauthorized', 'holiday_date': '2027-03-16',
    }, format='json').status_code == 403
    assert owner.delete(f"/api/v1/hr/holidays/{created.data['id']}").status_code == 204
    assert not HRHoliday.objects.filter(pk=created.data['id']).exists()


def test_gate_passes_are_self_scoped_and_hr_decisions_are_audited(kriyohr_workspace):
    admin, _, hr, tenant, _ = kriyohr_workspace
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Gate pass workflow verification',
    }, format='json')
    user = User.objects.create_user(username='gatepass-employee', email='gatepass-employee@example.test')
    Membership.objects.create(user=user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    employee_profile = HREmployee.objects.create(tenant=tenant, user=user, first_name='Gate', last_name='Pass')
    employee = APIClient()
    employee.force_authenticate(user=user)
    employee.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    created = employee.post('/api/v1/hr/gate-passes', {
        'category': 'Medical', 'reason': 'Sensitive personal reason 9873',
        'exit_time': '2027-04-01T10:00:00Z', 'expected_return_time': '2027-04-01T13:00:00Z',
    }, format='json')
    assert created.status_code == 201, created.data
    assert created.data['employee_id'] == str(employee_profile.pk) and created.data['status'] == 'PENDING'
    assert employee.get('/api/v1/hr/gate-passes').data[0]['id'] == created.data['id']
    decision = hr.post(f"/api/v1/hr/gate-passes/{created.data['id']}/decision", {
        'status': 'APPROVED', 'admin_comments': 'Approved for today',
    }, format='json')
    assert decision.status_code == 200 and decision.data['status'] == 'APPROVED'
    assert hr.post(f"/api/v1/hr/gate-passes/{created.data['id']}/decision", {'status': 'REJECTED'}, format='json').status_code == 409
    from audit.models import AuditLog
    audit_rows = AuditLog.objects.filter(tenant=tenant, object_type='HREmployeeGatePass')
    assert audit_rows.count() == 2
    assert 'Sensitive personal reason 9873' not in str(list(audit_rows.values_list('metadata', flat=True)))
    assert not HREmployeeGatePass.objects.filter(tenant__workspace_key='other-gatepass-tenant').exists()


def test_hr_salary_revisions_are_self_scoped_and_isolated_from_driver_payroll(kriyohr_workspace):
    from datetime import timedelta
    from audit.models import AuditLog

    admin, _, hr, tenant, _ = kriyohr_workspace
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'HR compensation workflow verification',
    }, format='json')
    user = User.objects.create_user(username='salary-employee', email='salary-employee@example.test')
    Membership.objects.create(user=user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    employee = HREmployee.objects.create(tenant=tenant, user=user, first_name='Salary', last_name='Employee')
    driver_count_before = DriverSalaryRecord.objects.filter(tenant=tenant).count()
    today = timezone.localdate()
    created = hr.post('/api/v1/hr/payroll/salaries', {
        'employee_id': str(employee.pk), 'base_salary': '45000.00', 'currency': 'INR',
        'grade': 'G1', 'effective_from': today.isoformat(), 'reason_for_change': 'Initial compensation',
    }, format='json')
    assert created.status_code == 201, created.data
    future_date = today + timedelta(days=1)
    next_revision = hr.post('/api/v1/hr/payroll/salaries', {
        'employee_id': str(employee.pk), 'base_salary': '50000.00', 'currency': 'INR',
        'grade': 'G2', 'effective_from': future_date.isoformat(), 'reason_for_change': 'Scheduled review',
    }, format='json')
    assert next_revision.status_code == 201, next_revision.data
    assert next_revision.data['effective_from'] == future_date.isoformat()
    assert len(hr.get('/api/v1/hr/payroll/salaries').data) == 1
    assert len(hr.get('/api/v1/hr/payroll/salaries?history=true').data) == 2

    employee_client = APIClient()
    employee_client.force_authenticate(user=user)
    employee_client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    own_salary = employee_client.get('/api/v1/hr/payroll/salaries')
    assert own_salary.status_code == 200 and len(own_salary.data) == 1
    other_employee = HREmployee.objects.create(tenant=tenant, first_name='Other', last_name='Person')
    assert employee_client.get(f'/api/v1/hr/payroll/salaries?employee_id={other_employee.pk}').status_code == 403
    revisions = HREmployeeSalary.objects.filter(tenant=tenant, employee=employee).order_by('effective_from')
    assert list(revisions.values_list('effective_to', flat=True)) == [future_date - timedelta(days=1), None]
    assert DriverSalaryRecord.objects.filter(tenant=tenant).count() == driver_count_before
    logs = AuditLog.objects.filter(tenant=tenant, action='HR_SALARY_REVISION_CREATED')
    assert logs.count() == 2
    assert '45000.00' not in str(list(logs.values_list('metadata', flat=True)))
    assert 'Initial compensation' not in str(list(logs.values_list('metadata', flat=True)))


def test_salary_components_are_workspace_scoped_and_self_visible(kriyohr_workspace):
    from audit.models import AuditLog

    admin, _, hr, tenant, _ = kriyohr_workspace
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'HR salary component workflow verification',
    }, format='json')
    user = User.objects.create_user(username='component-employee', email='component-employee@example.test')
    Membership.objects.create(user=user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    employee = HREmployee.objects.create(tenant=tenant, user=user, first_name='Component', last_name='Employee')
    component = hr.post('/api/v1/hr/payroll/components', {
        'name': 'Housing allowance', 'component_type': 'EARNING', 'description': 'Recurring housing allowance',
    }, format='json')
    assert component.status_code == 201, component.data
    assigned = hr.post('/api/v1/hr/payroll/employee-components', {
        'employee_id': str(employee.pk), 'component_id': component.data['id'], 'amount': '8000.00', 'is_fixed': True,
    }, format='json')
    assert assigned.status_code == 201, assigned.data
    assert assigned.data['amount'] == '8000.00' and assigned.data['is_fixed'] is True
    employee_client = APIClient()
    employee_client.force_authenticate(user=user)
    employee_client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    own_assignments = employee_client.get('/api/v1/hr/payroll/employee-components')
    assert own_assignments.status_code == 200 and len(own_assignments.data) == 1
    assert employee_client.post('/api/v1/hr/payroll/employee-components', {
        'employee_id': str(employee.pk), 'component_id': component.data['id'], 'amount': '9000.00',
    }, format='json').status_code == 403
    deactivated = hr.patch(f"/api/v1/hr/payroll/employee-components/{assigned.data['id']}", {'is_active': False}, format='json')
    assert deactivated.status_code == 200 and deactivated.data['is_active'] is False
    assert employee_client.get('/api/v1/hr/payroll/employee-components').data == []
    assert len(hr.get('/api/v1/hr/payroll/employee-components?include_inactive=true').data) == 1
    logs = AuditLog.objects.filter(tenant=tenant, object_type='HREmployeeSalaryComponent')
    assert logs.count() == 2
    assert '8000.00' not in str(list(logs.values_list('metadata', flat=True)))
    assert HREmployeeSalaryComponent.objects.filter(tenant=tenant, employee=employee, component__tenant=tenant).count() == 1
    assert HRSalaryComponent.objects.filter(tenant=tenant, pk=component.data['id']).exists()


def test_payroll_draft_snapshots_full_month_amounts_and_employee_self_access(kriyohr_workspace):
    from audit.models import AuditLog

    admin, _, hr, tenant, _ = kriyohr_workspace
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Payroll draft workflow verification',
    }, format='json')
    assert hr.get('/api/v1/hr/payroll/workweek').data['working_days'] == [0, 1, 2, 3, 4]
    assert hr.patch('/api/v1/hr/payroll/workweek', {'working_days': [0, 0, 1]}, format='json').status_code == 400
    assert hr.patch('/api/v1/hr/payroll/workweek', {'working_days': [0, 1, 2, 3, 4]}, format='json').status_code == 200
    today = timezone.localdate()
    target_year, target_month = (today.year - 1, 12) if today.month == 1 else (today.year, today.month - 1)
    period_start = date(target_year, target_month, 1)
    period_end = date(target_year, target_month, __import__('calendar').monthrange(target_year, target_month)[1])
    user = User.objects.create_user(username='payroll-employee', email='payroll-employee@example.test')
    Membership.objects.create(user=user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    employee = HREmployee.objects.create(tenant=tenant, user=user, first_name='Payroll', last_name='Employee', employee_code='P-1')
    manager_user = Membership.objects.get(tenant=tenant, role=Membership.Role.HR).user
    salary = HREmployeeSalary.objects.create(tenant=tenant, employee=employee, base_salary='40000.00', currency='INR', effective_from=period_start, created_by=manager_user)
    earning = HRSalaryComponent.objects.create(tenant=tenant, name='Monthly allowance', component_type='EARNING', created_by=manager_user)
    deduction = HRSalaryComponent.objects.create(tenant=tenant, name='Recovery', component_type='DEDUCTION', created_by=manager_user)
    tax = HRSalaryComponent.objects.create(tenant=tenant, name='Tax provision', component_type='TAX', created_by=manager_user)
    for component, amount in [(earning, '5000.00'), (deduction, '1000.00'), (tax, '500.00')]:
        HREmployeeSalaryComponent.objects.create(tenant=tenant, employee=employee, component=component, amount=amount,
            effective_from=period_start, effective_to=period_end, assigned_by=user)
    workdays = [date.fromordinal(period_start.toordinal() + offset) for offset in range((period_end - period_start).days + 1)
        if date.fromordinal(period_start.toordinal() + offset).weekday() < 5]
    leave_type = HRLeaveType.objects.create(tenant=tenant, name='Paid payroll leave', is_paid=True)
    HRLeaveRequest.objects.create(tenant=tenant, employee=employee, leave_type=leave_type, start_date=workdays[1],
        end_date=workdays[1], status=HRLeaveRequest.Status.APPROVED, deducted_days=1)
    HRAttendance.objects.bulk_create([
        HRAttendance(tenant=tenant, employee=employee, attendance_date=day, status=HRAttendance.Status.PRESENT)
        for day in workdays[2:]
    ])
    driver_count = DriverSalaryRecord.objects.filter(tenant=tenant).count()
    created = hr.post('/api/v1/hr/payroll/runs', {'period_month': target_month, 'period_year': target_year}, format='json')
    assert created.status_code == 201, created.data
    assert created.data['status'] == 'DRAFT' and created.data['employee_count'] == 1
    factor = Decimal(len(workdays) - 1) / Decimal(len(workdays))
    expected_base = (Decimal('40000.00') * factor).quantize(Decimal('.01'), rounding=ROUND_HALF_UP)
    expected_earning = (Decimal('5000.00') * factor).quantize(Decimal('.01'), rounding=ROUND_HALF_UP)
    expected_deduction = (Decimal('1000.00') * factor).quantize(Decimal('.01'), rounding=ROUND_HALF_UP)
    expected_tax = (Decimal('500.00') * factor).quantize(Decimal('.01'), rounding=ROUND_HALF_UP)
    expected_net = expected_base + expected_earning - expected_deduction - expected_tax
    assert created.data['total_base_salary'] == str(expected_base)
    assert created.data['total_earnings'] == str(expected_earning) and created.data['total_net_pay'] == str(expected_net)
    run = HRPayrollRun.objects.get(pk=created.data['id'])
    statement = HRPayrollStatement.objects.get(payroll_run=run, employee=employee)
    assert statement.component_snapshot and statement.gross_earnings == expected_base + expected_earning and statement.net_pay == expected_net
    assert statement.workdays_in_period == len(workdays) and statement.eligible_workdays == len(workdays)
    assert statement.attendance_days == len(workdays) - 2 and statement.paid_leave_days == 1 and statement.credited_days == len(workdays) - 1
    assert salary.base_salary == '40000.00' and DriverSalaryRecord.objects.filter(tenant=tenant).count() == driver_count
    assert hr.post('/api/v1/hr/payroll/runs', {'period_month': target_month, 'period_year': target_year}, format='json').status_code == 409
    employee_client = APIClient()
    employee_client.force_authenticate(user=user)
    employee_client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    assert employee_client.patch('/api/v1/hr/payroll/workweek', {'working_days': [0, 1]}, format='json').status_code == 403
    own = employee_client.get('/api/v1/hr/payroll/statements')
    assert own.status_code == 200 and len(own.data) == 1 and own.data[0]['net_pay'] == str(expected_net)
    logs = AuditLog.objects.filter(tenant=tenant, action='HR_PAYROLL_DRAFT_CREATED')
    assert logs.count() == 1 and str(expected_net) not in str(list(logs.values_list('metadata', flat=True)))


def test_onboarding_plan_is_tenant_scoped_and_cannot_complete_open_tasks(kriyohr_workspace):
    admin, _, hr, tenant, _ = kriyohr_workspace
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Employee onboarding workflow verification',
    }, format='json')
    user = User.objects.create_user(username='onboarding-employee', email='onboarding-employee@example.test')
    Membership.objects.create(user=user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    employee = HREmployee.objects.create(tenant=tenant, user=user, first_name='Onboard', last_name='Employee')
    created = hr.post('/api/v1/hr/onboarding', {
        'employee_id': str(employee.pk), 'status': 'INITIATED',
        'checklist': [{'label': 'Review handbook', 'done': False}, {'label': 'Set up equipment', 'done': False}],
    }, format='json')
    assert created.status_code == 201, created.data
    plan_id = created.data['id']
    incomplete = hr.patch(f'/api/v1/hr/onboarding/{plan_id}', {
        'status': 'COMPLETED', 'checklist': created.data['checklist'],
    }, format='json')
    assert incomplete.status_code == 400
    completed = hr.patch(f'/api/v1/hr/onboarding/{plan_id}', {
        'status': 'COMPLETED', 'checklist': [{'label': 'Review handbook', 'done': True}, {'label': 'Set up equipment', 'done': True}],
    }, format='json')
    assert completed.status_code == 200 and completed.data['status'] == 'COMPLETED'
    reopen = hr.patch(f'/api/v1/hr/onboarding/{plan_id}', {'status': 'IN_PROGRESS'}, format='json')
    assert reopen.status_code == 400
    employee_client = APIClient()
    employee_client.force_authenticate(user=user)
    employee_client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    assert employee_client.get('/api/v1/hr/onboarding').data[0]['id'] == plan_id
    assert employee_client.patch(f'/api/v1/hr/onboarding/{plan_id}', {'status': 'IN_PROGRESS'}, format='json').status_code == 403
    from audit.models import AuditLog
    audit = AuditLog.objects.filter(tenant=tenant, action='HR_ONBOARDING_PLAN_CREATED').first()
    assert 'Review handbook' not in str(audit.metadata)
    assert HROnboardingPlan.objects.filter(tenant=tenant, employee=employee, status=HROnboardingPlan.Status.COMPLETED).count() == 1


def test_offboarding_clearance_and_access_are_scoped(kriyohr_workspace):
    admin, _, hr, tenant, _ = kriyohr_workspace
    admin.post(f'/api/v1/admin/companies/{tenant.pk}/products/kriyohr/trial', {
        'trial_days': 14, 'reason': 'Offboarding workflow verification',
    }, format='json')
    user = User.objects.create_user(username='exiting-employee')
    Membership.objects.create(user=user, tenant=tenant, role=Membership.Role.EMPLOYEE)
    employee = HREmployee.objects.create(tenant=tenant, user=user, first_name='Exit', last_name='Employee')
    employee_client = APIClient()
    employee_client.force_authenticate(user=user)
    employee_client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    assert employee_client.get('/api/v1/hr/offboarding').status_code == 403
    created = hr.post('/api/v1/hr/offboarding', {'employee_id': str(employee.pk),
        'resignation_date': '2027-01-01', 'last_working_day': '2027-01-31'}, format='json')
    assert created.status_code == 201, created.data
    assert len(created.data['checklist']) > 0
    assert hr.post('/api/v1/hr/offboarding', {'employee_id': str(employee.pk)}, format='json').status_code == 409
    url = f"/api/v1/hr/offboarding/{created.data['id']}"
    assert hr.patch(url, {'status': 'COMPLETED'}, format='json').status_code == 400
    tasks = [{**task, 'done': True} for task in created.data['checklist']]
    finished = hr.patch(url, {'status': 'COMPLETED', 'checklist': tasks}, format='json')
    assert finished.status_code == 200 and finished.data['completed_at']
    assert hr.patch(url, {'status': 'IN_PROGRESS'}, format='json').status_code == 400
    foreign = Tenant.objects.create(name='Other offboarding tenant', workspace_key='other-offboarding')
    foreign_employee = HREmployee.objects.create(tenant=foreign, first_name='Other', last_name='Employee')
    assert hr.post('/api/v1/hr/offboarding', {'employee_id': str(foreign_employee.pk)}, format='json').status_code == 404
