from django.db import transaction
from django.db.models import OuterRef, Subquery
from django.shortcuts import get_object_or_404
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.browser_sessions import NoStoreAuth

from .models import AdminAuditLog, AdminStaff
from .permissions import IsAdminStaff
from .totp import decrypt_secret
from .views import audit


class AdminStaffList(NoStoreAuth, APIView):
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN]

    def get(self, request):
        last_login = AdminAuditLog.objects.filter(actor_id=OuterRef("user_id"), action__in=(
            "ADMIN_LOGIN_SUCCEEDED", "ADMIN_LOGIN_SUCCEEDED_MFA", "ADMIN_MFA_ENABLED",
        )).order_by("-created_at").values("created_at")[:1]
        staff = AdminStaff.objects.select_related("user").annotate(last_admin_login=Subquery(last_login)).order_by("user__email", "pk")
        return Response([{
            "id": row.pk,
            "name": row.user.get_full_name(),
            "email": row.user.email,
            "role": row.role,
            "active": row.is_active and row.user.is_active,
            "mfa_enabled": bool(row.mfa_enabled and decrypt_secret(row.mfa_secret)),
            "last_login": row.last_admin_login,
            "is_current": row.pk == request.admin_staff.pk,
        } for row in staff])


class RevokeAdminSessions(NoStoreAuth, APIView):
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN]

    @transaction.atomic
    def post(self, request, staff_id):
        target = get_object_or_404(AdminStaff.objects.select_for_update(), pk=staff_id)
        target.session_version += 1
        target.save(update_fields=["session_version"])
        audit(request, "ADMIN_SESSIONS_REVOKED", obj=target, metadata={"target_user_id": str(target.user_id)})
        return Response(status=204)


class AdminStaffUpdate(NoStoreAuth, APIView):
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN]

    @transaction.atomic
    def patch(self, request, staff_id):
        target = get_object_or_404(AdminStaff.objects.select_for_update().select_related('user'), pk=staff_id)
        role = request.data.get('role', target.role)
        active = request.data.get('active', target.is_active and target.user.is_active)
        reason = str(request.data.get('reason', '')).strip()
        if role not in AdminStaff.Role.values or type(active) is not bool or len(reason) < 8:
            return Response({'error': 'Choose a valid role and active state, and provide a reason of at least 8 characters.'}, status=400)
        if target.pk == request.admin_staff.pk and (role != target.role or not active):
            return Response({'error': 'You cannot change your own role or deactivate your own account.'}, status=409)
        if target.role == AdminStaff.Role.SUPER_ADMIN and (role != target.role or not active):
            remaining = AdminStaff.objects.filter(role=AdminStaff.Role.SUPER_ADMIN, is_active=True, user__is_active=True).exclude(pk=target.pk).count()
            if remaining == 0:
                return Response({'error': 'At least one active Super Admin must remain.'}, status=409)
        before = {'role': target.role, 'active': target.is_active and target.user.is_active}
        target.role = role
        target.is_active = active
        target.mfa_enforced = True
        if not active or role != before['role']:
            target.session_version += 1
        target.save(update_fields=['role', 'is_active', 'mfa_enforced', 'session_version'])
        account_active_changed = target.user.is_active != active
        if account_active_changed:
            target.user.is_active = active
            target.user.save(update_fields=['is_active'])
        audit(request, 'ADMIN_STAFF_ACCESS_UPDATED', obj=target, reason=reason[:500], metadata={
            'before': before, 'after': {'role': role, 'active': active},
            'account_active_changed': account_active_changed,
            'sessions_revoked': not active or role != before['role'],
        })
        return Response({'id': target.pk, 'role': target.role, 'active': active, 'sessions_revoked': not active or role != before['role']})
