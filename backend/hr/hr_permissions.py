from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import BasePermission

from accounts.models import Membership
from admin_console.services import entitlements_for
from tenants.models import Tenant

from .models import HREmployee, HRFeatureAssignment


def hr_assignment_for_path(path):
    """Map employee facing HR routes to permissions an HR admin can grant."""
    path = path.split('/api/v1/hr/', 1)[-1].strip('/')
    assignments = {
        'VIEW_LEAVE': ('leave',),
        'VIEW_PAYROLL': ('payroll', 'tax-declarations'),
        'VIEW_PERFORMANCE': ('performance', 'certifications', 'surveys', 'training'),
        'SET_GOALS': ('goals',),
        'VIEW_KPIS': ('kpis',),
        'UPLOAD_DOCUMENTS': ('documents',),
        'REPORT_ACCESS': ('dashboard',),
        'REIMBURSEMENT_ACCESS': ('reimbursements',),
        'ATTENDANCE_ACCESS': ('attendance', 'shift-assignments'),
        'TIMESHEET_ACCESS': ('timesheets',),
        'OVERTIME_ACCESS': ('overtime-requests',),
        'HOLIDAY_CALENDAR_ACCESS': ('holidays',),
        'ANNOUNCEMENT_ACCESS': ('announcements',),
        'GATE_PASS_ACCESS': ('gate-passes',),
        'HR_SELF_SERVICE': ('helpdesk', 'grievances'),
    }
    matches = sorted(
        ((len(root), feature) for feature, roots in assignments.items()
         for root in roots if path == root or path.startswith(root + '/')),
        reverse=True,
    )
    return matches[0][1] if matches else None


class KriyoHRBillingMembership(BasePermission):
    message = 'Workspace owner, finance, or HR role required.'

    def has_permission(self, request, view):
        from admin_console.kriyohr_products import workspace_hr_subscription

        if not request.user or not request.user.is_authenticated:
            return False
        memberships = Membership.objects.filter(user=request.user, is_active=True, tenant__is_deleted=False)
        workspace = request.headers.get('X-Workspace')
        if workspace:
            memberships = memberships.filter(tenant__workspace_key=workspace)
        membership = memberships.select_related('tenant').first()
        if not membership:
            return False
        if membership.branch_scope_enabled:
            raise PermissionDenied('Branch-scoped membership is not supported for this HR entry point.')
        if membership.role not in {Membership.Role.OWNER, Membership.Role.FINANCE, Membership.Role.HR, Membership.Role.EMPLOYEE}:
            raise PermissionDenied(self.message)
        request.tenant = membership.tenant
        request.membership = membership
        request.kriyohr_subscription = workspace_hr_subscription(membership.tenant)
        if membership.role == Membership.Role.EMPLOYEE:
            employee = HREmployee.objects.filter(
                tenant=membership.tenant, user=request.user, status=HREmployee.Status.ACTIVE,
            ).first()
            required_assignment = hr_assignment_for_path(request.path)
            if not employee or not required_assignment or not HRFeatureAssignment.objects.filter(
                tenant=membership.tenant, employee=employee, feature=required_assignment, is_active=True,
            ).exists():
                raise PermissionDenied('Your HR administrator has not assigned access to this feature.')
        return True


class KriyoHREntitlement(KriyoHRBillingMembership):
    message = 'An active KriyoHR subscription or trial is required.'

    def has_permission(self, request, view):
        from admin_console.kriyohr_products import subscription_access

        if not super().has_permission(request, view):
            return False
        if request.membership.role == Membership.Role.FINANCE:
            raise PermissionDenied('HR role or workspace owner permission required.')
        if not subscription_access(request.kriyohr_subscription):
            raise PermissionDenied(self.message)
        feature = hr_feature_for_path(request.path)
        if feature and not entitlements_for(request.tenant)['features'].get(feature, {}).get('enabled', False):
            raise PermissionDenied('This KriyoHR feature is disabled for your company.')
        return True


def hr_feature_for_path(path):
    path = path.split('/api/v1/hr/', 1)[-1].strip('/')
    prefixes = {
        'employee_management': ('employees', 'departments', 'designations', 'assets', 'documents', 'forms'),
        'attendance_tracking': ('attendance', 'shifts', 'shift-assignments', 'timesheets', 'overtime-requests'),
        'leave_management': ('leave', 'loans'),
        'payroll_processing': ('payroll/runs', 'payroll/statements', 'payroll/workweek', 'tax-declarations', 'reimbursements'),
        'compensation_management': ('payroll/salaries', 'payroll/components', 'payroll/employee-components'),
        'performance_review': ('performance', 'certifications', 'surveys', 'training', 'announcements', 'grievances', 'helpdesk'),
        'recruitment_management': ('recruitment',),
        'onboarding': ('onboarding',),
        'offboarding': ('offboarding',),
        'hr_reports': ('dashboard',),
    }
    matches = sorted(
        ((len(root), feature) for feature, roots in prefixes.items()
         for root in roots if path == root or path.startswith(root + '/')),
        reverse=True,
    )
    return matches[0][1] if matches else None


class KriyoHRLeaveAccess(BasePermission):
    """HR/owners manage leave; linked Connect members can access their own leave."""
    message = 'An active KriyoHR subscription and a linked employee profile are required.'

    def has_permission(self, request, view):
        from admin_console.kriyohr_products import subscription_access, workspace_hr_subscription

        if not request.user or not request.user.is_authenticated:
            return False
        workspace = request.headers.get('X-Workspace')
        memberships = Membership.objects.filter(user=request.user, is_active=True, tenant__is_deleted=False)
        if workspace:
            memberships = memberships.filter(tenant__workspace_key=workspace)
        membership = memberships.select_related('tenant').first()
        if not membership:
            return False
        if membership.role in {Membership.Role.OWNER, Membership.Role.HR}:
            if not KriyoHREntitlement().has_permission(request, view):
                return False
            request.hr_employee = HREmployee.objects.filter(tenant=request.tenant, user=request.user, status=HREmployee.Status.ACTIVE).first()
            request.hr_leave_admin = True
            return True
        if membership.branch_scope_enabled:
            raise PermissionDenied('Branch-scoped membership is not supported for HR leave requests.')
        subscription = workspace_hr_subscription(membership.tenant)
        if not subscription_access(subscription):
            raise PermissionDenied('An active KriyoHR subscription or trial is required.')
        feature = hr_feature_for_path(request.path)
        if feature and not entitlements_for(membership.tenant)['features'].get(feature, {}).get('enabled', False):
            raise PermissionDenied('This KriyoHR feature is disabled for your company.')
        if not entitlements_for(membership.tenant)['features'].get('employee_self_service', {}).get('enabled', False):
            raise PermissionDenied('KriyoHR employee self-service is disabled for your company.')
        employee = HREmployee.objects.filter(tenant=membership.tenant, user=request.user, status=HREmployee.Status.ACTIVE).select_related('manager').first()
        if not employee:
            raise PermissionDenied(self.message)
        required_assignment = hr_assignment_for_path(request.path)
        if not required_assignment or not HRFeatureAssignment.objects.filter(
            tenant=membership.tenant, employee=employee, feature=required_assignment, is_active=True,
        ).exists():
            raise PermissionDenied('Your HR administrator has not assigned access to this feature.')
        request.tenant = membership.tenant
        request.membership = membership
        request.kriyohr_subscription = subscription
        request.hr_employee = employee
        request.hr_leave_admin = False
        return True
