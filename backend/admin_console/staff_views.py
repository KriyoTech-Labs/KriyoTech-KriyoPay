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
