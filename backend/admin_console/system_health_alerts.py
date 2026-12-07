from django.db.models import Case, When
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.browser_sessions import NoStoreAuth

from .models import AdminStaff, SystemHealthAlert
from .permissions import IsAdminStaff


def create_staff_alerts(incident, kind, checked_at):
    recipients = AdminStaff.objects.filter(role=AdminStaff.Role.SUPER_ADMIN, is_active=True, user__is_active=True)
    SystemHealthAlert.objects.bulk_create([
        SystemHealthAlert(incident=incident, recipient_id=recipient_id, kind=kind, created_at=checked_at)
        for recipient_id in recipients.values_list("pk", flat=True)
    ])


class SystemHealthAlerts(NoStoreAuth, APIView):
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN]

    def get(self, request):
        alerts = SystemHealthAlert.objects.filter(recipient=request.admin_staff)
        unread = alerts.filter(read_at__isnull=True).count()
        unread_first = Case(When(read_at__isnull=True, then=0), default=1)
        recent = alerts.select_related("incident").order_by(unread_first, "-created_at", "-pk")[:12]
        return Response({"unread": unread, "alerts": [{
            "id": alert.pk,
            "service": alert.incident.service,
            "kind": alert.kind,
            "created_at": alert.created_at,
            "read": alert.read_at is not None,
        } for alert in recent]})


class ReadSystemHealthAlert(NoStoreAuth, APIView):
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN]

    def post(self, request, alert_id):
        alert = get_object_or_404(SystemHealthAlert, pk=alert_id, recipient=request.admin_staff)
        SystemHealthAlert.objects.filter(pk=alert.pk, read_at__isnull=True).update(read_at=timezone.now())
        return Response(status=204)
