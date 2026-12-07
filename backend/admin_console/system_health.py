import json
import logging
from datetime import timedelta
from http.client import HTTPException
from urllib.request import Request, urlopen

from django.conf import settings
from django.core.paginator import Paginator
from django.db import DatabaseError, transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.browser_sessions import NoStoreAuth
from config.health import check_celery, check_database
from .models import AdminAuditLog, AdminStaff, RazorpayWebhookEvent, SystemHealthAlert, SystemHealthIncident, SystemHealthObservation
from .permissions import IsAdminStaff
from .system_health_alerts import create_staff_alerts


logger = logging.getLogger(__name__)
RECENT_ACTIVITY = timedelta(days=1)
WEBHOOK_STALE_AFTER = timedelta(minutes=15)
PERSISTENCE_ALERT_AFTER = timedelta(minutes=5)


def api_status():
    if check_database()["status"] == "healthy":
        return "healthy", "The API responded and the database connection passed.", None
    return "degraded", "The API responded but the database check failed.", None


def sign_in_status():
    last_sign_in = AdminAuditLog.objects.filter(action__in=(
        "ADMIN_LOGIN_SUCCEEDED", "ADMIN_LOGIN_SUCCEEDED_MFA", "ADMIN_MFA_ENABLED",
    )).values_list("created_at", flat=True).first()
    if last_sign_in and last_sign_in >= timezone.now() - RECENT_ACTIVITY:
        return "healthy", "A successful staff sign-in was recorded in the last 24 hours.", last_sign_in
    return "unknown", "No successful staff sign-in was recorded in the last 24 hours.", last_sign_in


def webhook_status():
    if not settings.RAZORPAY_WEBHOOK_SECRET:
        return "not_configured", "Razorpay webhook verification is not configured.", None

    now = timezone.now()
    events = RazorpayWebhookEvent.objects.all()
    status = RazorpayWebhookEvent.Status
    last_processed = events.filter(status=status.PROCESSED, processed_at__isnull=False).order_by(
        "-processed_at"
    ).values_list("processed_at", flat=True).first()
    if events.filter(status=status.FAILED).exists():
        return "degraded", "At least one Razorpay webhook has a processing failure.", last_processed
    if events.filter(status__in=(status.RECEIVED, status.PROCESSING), received_at__lte=now - WEBHOOK_STALE_AFTER).filter(
        Q(next_attempt_at__isnull=True) | Q(next_attempt_at__lte=now)
    ).exists():
        return "degraded", "At least one Razorpay webhook has been waiting to finish for over 15 minutes.", last_processed
    if last_processed and last_processed >= now - RECENT_ACTIVITY:
        return "healthy", "A Razorpay webhook was processed in the last 24 hours, with no failures or overdue events found.", last_processed
    return "unknown", "No successfully processed Razorpay webhook was recorded in the last 24 hours.", last_processed


def background_job_status():
    if check_celery()["status"] == "healthy":
        return "healthy", "At least one background worker responded to the broker check.", None
    return "unavailable", "The broker check did not receive a response from a background worker.", None


class SystemHealth(NoStoreAuth, APIView):
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN]
    http_method_names = ["get", "options"]

    def get(self, request):
        return Response({"checks": collect_checks()})


def collect_checks(api_check=None):
    checks = []
    for key, check in (
        ("api", api_check or api_status), ("sign_in", sign_in_status),
        ("payment_webhooks", webhook_status), ("background_jobs", background_job_status),
    ):
        try:
            status, detail, last_activity_at = check()
        except DatabaseError:
            logger.exception("System health check could not read data for %s", key)
            status, detail, last_activity_at = "unknown", "Health data could not be read.", None
        checks.append({"key": key, "status": status, "detail": detail, "checked_at": timezone.now(),
                       "last_activity_at": last_activity_at})
    return checks


def probe_api(url, host=None):
    request = Request(url, headers={"Host": host} if host else {})
    try:
        with urlopen(request, timeout=3) as response:
            body = json.loads(response.read(4096))
            if response.status != 200 or not isinstance(body, dict) or body.get("alive") is not True or body.get("service") != "kriyopay":
                return "unavailable", "The API liveness endpoint did not confirm availability.", None
    except (OSError, ValueError, HTTPException):
        return "unavailable", "The API liveness endpoint did not confirm availability.", None
    return api_status()


@transaction.atomic
def record_observation(key, status, checked_at):
    if status not in {"healthy", "degraded", "unavailable"}:
        return

    observation, created = SystemHealthObservation.objects.select_for_update().get_or_create(
        service=key, defaults={"checked_at": checked_at},
    )
    if not created:
        if checked_at <= observation.checked_at:
            return
        observation.checked_at = checked_at
        observation.save(update_fields=["checked_at"])

    incidents = SystemHealthIncident.objects.filter(service=key, recovered_at__isnull=True)
    if status == "healthy":
        incident = incidents.first()
        if incident:
            incident.recovered_at = checked_at
            incident.save(update_fields=["recovered_at"])
            create_staff_alerts(incident, SystemHealthAlert.Kind.RECOVERED, checked_at)
    else:
        incident, _ = incidents.get_or_create(service=key, defaults={"started_at": checked_at})
        if incident.persistence_alerted_at is None and checked_at - incident.started_at >= PERSISTENCE_ALERT_AFTER:
            create_staff_alerts(incident, SystemHealthAlert.Kind.PERSISTING, checked_at)
            incident.persistence_alerted_at = checked_at
            incident.save(update_fields=["persistence_alerted_at"])


class SystemHealthHistory(NoStoreAuth, APIView):
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN]
    http_method_names = ["get", "options"]

    def get(self, request):
        incidents = SystemHealthIncident.objects.order_by("-started_at", "-pk")
        page = Paginator(incidents, 20).get_page(request.query_params.get("page", 1))
        now = timezone.now()
        return Response({
            "page": page.number, "pages": page.paginator.num_pages,
            "incidents": [{
                "id": incident.pk, "service": incident.service, "started_at": incident.started_at,
                "recovered_at": incident.recovered_at,
                "duration_seconds": max(0, int(((incident.recovered_at or now) - incident.started_at).total_seconds())),
            } for incident in page],
        })
