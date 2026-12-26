from config.branch_scope import apply_branch_filter, get_selected_branch, get_user_assigned_branches
from config.branch_scope import scope_to_selected_branch as scope_to_erp_branch
from django.db.models import Exists, OuterRef
from rest_framework.exceptions import PermissionDenied
from accounts.models import Membership
from tenants.models import Branch

from .models import DepartmentScope


def department_scope(request):
    if not hasattr(request, "healthcare_department_scope"):
        request.healthcare_department_scope = DepartmentScope.objects.using("default").filter(
            membership=request.membership,
        ).first()
    return request.healthcare_department_scope


def scope_to_departments(queryset, request, branch_field="branch", department_field="department"):
    scope = department_scope(request)
    if scope is None:
        return queryset
    return queryset.filter(Exists(scope.grants.filter(
        branch_id=OuterRef(f"{branch_field}_id"), branch__tenant=request.tenant,
        department=OuterRef(department_field),
    )))


def require_departments(request, branch, departments):
    scope = department_scope(request)
    if scope is not None:
        allowed = set(scope.grants.using("default").filter(branch=branch).values_list("department", flat=True))
        if not departments <= allowed:
            raise PermissionDenied("One or more departments are outside your Healthcare access.")


def require_shared_access(request):
    if department_scope(request) is not None:
        raise PermissionDenied("This workflow uses shared ERP records that span departments.")


def lock_department_scope(request):
    Membership.objects.select_for_update().get(pk=request.membership.pk)
    if hasattr(request, "healthcare_department_scope"):
        del request.healthcare_department_scope


def scope_to_selected_branch(queryset, request, branch_field="branch"):
    if request.query_params.get("branch") == "all":
        return apply_branch_filter(queryset, request, branch_field)
    return scope_to_erp_branch(queryset, request, branch_field)


def selected_branch(request):
    if request.query_params.get("branch") == "all":
        return None
    return get_selected_branch(request)


def visible_branches(request):
    branches = Branch.objects.using("default").filter(tenant=request.tenant, active=True)
    assigned = get_user_assigned_branches(request)
    if assigned is not None:
        branches = branches.filter(pk__in=assigned)
    branch = selected_branch(request)
    return branches.filter(pk=branch.pk) if branch else branches

