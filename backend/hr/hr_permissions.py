from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import BasePermission

from accounts.models import Membership
from admin_console.kriyohr_products import subscription_access, workspace_hr_subscription
from tenants.models import Tenant

from .models import HREmployee


class KriyoHRBillingMembership(BasePermission):
    message = 'Workspace owner, finance, or HR role required.'

    def has_permission(self, request, view):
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
        if membership.role not in {Membership.Role.OWNER, Membership.Role.FINANCE, Membership.Role.HR}:
            raise PermissionDenied(self.message)
        request.tenant = membership.tenant
        request.membership = membership
        request.kriyohr_subscription = workspace_hr_subscription(membership.tenant)
        return True


class KriyoHREntitlement(KriyoHRBillingMembership):
    message = 'An active KriyoHR subscription or trial is required.'

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        if request.membership.role == Membership.Role.FINANCE:
            raise PermissionDenied('HR role or workspace owner permission required.')
        if not subscription_access(request.kriyohr_subscription):
            raise PermissionDenied(self.message)
        return True


class KriyoHRLeaveAccess(BasePermission):
    """HR/owners manage leave; linked Connect members can access their own leave."""
    message = 'An active KriyoHR subscription and a linked employee profile are required.'

    def has_permission(self, request, view):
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
        employee = HREmployee.objects.filter(tenant=membership.tenant, user=request.user, status=HREmployee.Status.ACTIVE).select_related('manager').first()
        if not employee:
            raise PermissionDenied(self.message)
        request.tenant = membership.tenant
        request.membership = membership
        request.kriyohr_subscription = subscription
        request.hr_employee = employee
        request.hr_leave_admin = False
        return True
