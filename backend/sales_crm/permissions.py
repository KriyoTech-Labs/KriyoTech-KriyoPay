from rest_framework.permissions import BasePermission, SAFE_METHODS

from accounts.models import Membership


class CanAccessLead(BasePermission):
    """
    Object-level permission for Lead access.
    - OWNER, FINANCE, SALES_MANAGER: Full access
    - SALES_REP: Access to owned or shared leads
    - AUDITOR: Read-only access
    """
    def has_object_permission(self, request, view, obj):
        if not hasattr(request, 'membership'):
            return False

        role = request.membership.role
        user = request.user

        # Full access roles
        if role in {Membership.Role.OWNER, Membership.Role.FINANCE}:
            return True

        # Sales Manager - full access to team leads
        if role == 'SALES_MANAGER':
            return True

        # Sales Rep - own leads only
        if role == 'SALES_REP':
            if obj.owner == user:
                return True
            # Check if lead is shared with user (future enhancement)
            # if obj.shared_with.filter(id=user.id).exists():
            #     return True
            return False

        # Auditor - read only
        if role == Membership.Role.AUDITOR:
            return request.method in SAFE_METHODS

        return False


class CanAccessCompany(BasePermission):
    """
    Object-level permission for Company access.
    """
    def has_object_permission(self, request, view, obj):
        if not hasattr(request, 'membership'):
            return False

        role = request.membership.role
        user = request.user

        if role in {Membership.Role.OWNER, Membership.Role.FINANCE, 'SALES_MANAGER'}:
            return True

        if role == 'SALES_REP':
            # Check if user owns any lead/opportunity for this company
            from .models import Lead, Opportunity
            has_lead = Lead.objects.filter(tenant=request.tenant, company=obj, owner=user).exists()
            has_opp = Opportunity.objects.filter(tenant=request.tenant, company=obj, owner=user).exists()
            return has_lead or has_opp

        if role == Membership.Role.AUDITOR:
            return request.method in SAFE_METHODS

        return False


class CanAccessOpportunity(BasePermission):
    """
    Object-level permission for Opportunity access.
    """
    def has_object_permission(self, request, view, obj):
        if not hasattr(request, 'membership'):
            return False

        role = request.membership.role
        user = request.user

        if role in {Membership.Role.OWNER, Membership.Role.FINANCE, 'SALES_MANAGER'}:
            return True

        if role == 'SALES_REP':
            return obj.owner == user

        if role == Membership.Role.AUDITOR:
            return request.method in SAFE_METHODS

        return False


class CanAccessCampaign(BasePermission):
    """
    Object-level permission for Campaign access.
    """
    def has_object_permission(self, request, view, obj):
        if not hasattr(request, 'membership'):
            return False

        role = request.membership.role
        user = request.user

        if role in {Membership.Role.OWNER, Membership.Role.FINANCE, 'SALES_MANAGER'}:
            return True

        if role == 'SALES_REP':
            return obj.created_by == user

        if role == Membership.Role.AUDITOR:
            return request.method in SAFE_METHODS

        return False


class CanAccessCommunication(BasePermission):
    """
    Object-level permission for Communication access.
    """
    def has_object_permission(self, request, view, obj):
        if not hasattr(request, 'membership'):
            return False

        role = request.membership.role
        user = request.user

        if role in {Membership.Role.OWNER, Membership.Role.FINANCE, 'SALES_MANAGER'}:
            return True

        if role == 'SALES_REP':
            # Can access if they own the related lead/opportunity or created the communication
            if obj.from_user == user:
                return True
            if obj.lead and obj.lead.owner == user:
                return True
            if obj.opportunity and obj.opportunity.owner == user:
                return True
            return False

        if role == Membership.Role.AUDITOR:
            return request.method in SAFE_METHODS

        return False


class CanManagePipeline(BasePermission):
    """
    Permission for pipeline management (create/edit stages).
    Only OWNER, FINANCE, SALES_MANAGER
    """
    def has_permission(self, request, view):
        if not hasattr(request, 'membership'):
            return False
        return request.membership.role in {Membership.Role.OWNER, Membership.Role.FINANCE, 'SALES_MANAGER'}


class CanManageAutomation(BasePermission):
    """
    Permission for automation management.
    Only OWNER, FINANCE, SALES_MANAGER
    """
    def has_permission(self, request, view):
        if not hasattr(request, 'membership'):
            return False
        return request.membership.role in {Membership.Role.OWNER, Membership.Role.FINANCE, 'SALES_MANAGER'}


class CanReadOrManagePipeline(CanManagePipeline):
    def has_permission(self, request, view):
        return request.method in SAFE_METHODS or super().has_permission(request, view)


class CanReadOrManageAutomation(CanManageAutomation):
    def has_permission(self, request, view):
        return request.method in SAFE_METHODS or super().has_permission(request, view)


class CanApproveCommunication(BasePermission):
    """
    Permission to approve communications.
    OWNER, FINANCE, SALES_MANAGER, or designated approvers
    """
    def has_permission(self, request, view):
        if not hasattr(request, 'membership'):
            return False
        role = request.membership.role
        return role in {Membership.Role.OWNER, Membership.Role.FINANCE, 'SALES_MANAGER', Membership.Role.APPROVER}


class CanSendCommunication(BasePermission):
    """
    Permission to send communications.
    """
    def has_permission(self, request, view):
        if not hasattr(request, 'membership'):
            return False
        role = request.membership.role
        return role in {Membership.Role.OWNER, Membership.Role.FINANCE, 'SALES_MANAGER', 'SALES_REP'}


# Helper function to check if user can access CRM features
def user_can_access_crm(user, tenant):
    """Check if user has any CRM access in the tenant."""
    if not user or not user.is_authenticated:
        return False
    membership = Membership.objects.filter(user=user, tenant=tenant, is_active=True).first()
    if not membership:
        return False
    # All roles except DRIVER, HR, EMPLOYEE can access CRM
    return membership.role not in {Membership.Role.DRIVER, Membership.Role.HR, Membership.Role.EMPLOYEE}


# Role choices for CRM (to be added to Membership.Role)
CRM_ROLES = [
    ('SALES_MANAGER', 'Sales Manager'),
    ('SALES_REP', 'Sales Representative'),
]
