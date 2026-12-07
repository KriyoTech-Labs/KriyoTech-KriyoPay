from datetime import timedelta

import pytest
from django.core.management import call_command
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from . import system_health
from .models import AdminAuditLog, AdminStaff, RazorpayWebhookEvent, SystemHealthAlert, SystemHealthIncident
from .test_helpers import authenticate_staff


URL = "/api/v1/admin/operations/system-health"
HISTORY_URL = f"{URL}/incidents"
ALERTS_URL = f"{URL}/alerts"


@pytest.fixture
def health_client(db):
    user = User.objects.create_user(username="health-super", email="health-super@example.test")
    staff = AdminStaff.objects.create(user=user, role=AdminStaff.Role.SUPER_ADMIN)
    client = APIClient()
    authenticate_staff(client, staff)
    return client, staff


def test_system_health_reports_real_evidence_and_check_times(health_client, settings, monkeypatch):
    client, staff = health_client
    monkeypatch.setattr(system_health, "check_celery", lambda: {"status": "healthy"})
    settings.RAZORPAY_WEBHOOK_SECRET = "test-secret"
    start = timezone.now()
    login = AdminAuditLog.objects.create(actor=staff.user, action="ADMIN_LOGIN_SUCCEEDED_MFA")
    webhook = RazorpayWebhookEvent.objects.create(
        event_id="evt_processed", event_type="payment.captured", status="PROCESSED", processed_at=start,
    )

    response = client.get(URL)
    assert response.status_code == 200
    assert "no-store" in response["Cache-Control"]
    checks = {row["key"]: row for row in response.data["checks"]}
    assert set(checks) == {"api", "sign_in", "payment_webhooks", "background_jobs"}
    assert all(row["status"] == "healthy" for row in checks.values())
    assert all(start <= row["checked_at"] <= timezone.now() for row in checks.values())
    assert checks["sign_in"]["last_activity_at"] == login.created_at
    assert checks["payment_webhooks"]["last_activity_at"] == webhook.processed_at
    assert "test-secret" not in response.content.decode()


def test_system_health_distinguishes_missing_signals_and_webhook_failures(health_client, settings, monkeypatch):
    client, _ = health_client
    monkeypatch.setattr(system_health, "check_celery", lambda: {"status": "unhealthy", "error": "private broker error"})
    settings.RAZORPAY_WEBHOOK_SECRET = ""

    response = client.get(URL)
    assert {row["key"]: row["status"] for row in response.data["checks"]} == {
        "api": "healthy", "sign_in": "unknown", "payment_webhooks": "not_configured", "background_jobs": "unavailable",
    }
    assert "private broker error" not in response.content.decode()

    settings.RAZORPAY_WEBHOOK_SECRET = "test-secret"
    assert client.get(URL).data["checks"][2]["status"] == "unknown"
    event = RazorpayWebhookEvent.objects.create(event_id="evt_failed", status="FAILED")
    assert client.get(URL).data["checks"][2]["status"] == "degraded"
    RazorpayWebhookEvent.objects.filter(pk=event.pk).update(
        status="PROCESSING", received_at=timezone.now() - timedelta(minutes=20),
    )
    assert client.get(URL).data["checks"][2]["status"] == "degraded"


def test_system_health_is_super_admin_only_and_read_only(health_client):
    client, staff = health_client
    assert client.post(URL, {}, format="json").status_code == 405
    assert client.post(HISTORY_URL, {}, format="json").status_code == 405
    assert APIClient().get(URL).status_code == 401
    staff.role = AdminStaff.Role.SUPPORT
    staff.save(update_fields=["role"])
    authenticate_staff(client, staff)
    assert client.get(URL).status_code == 403
    assert client.get(HISTORY_URL).status_code == 403


def test_monitor_records_incident_until_recovery_and_history_returns_duration(health_client, monkeypatch):
    from .management.commands import monitor_system_health

    client, _ = health_client
    started = timezone.now() - timedelta(minutes=10)
    current = {"key": "background_jobs", "status": "unavailable", "checked_at": started}
    monkeypatch.setattr(monitor_system_health, "collect_checks", lambda api_check: [current])
    call_command("monitor_system_health", once=True)
    system_health.record_observation("background_jobs", "degraded", started + timedelta(minutes=1))
    system_health.record_observation("background_jobs", "unknown", started + timedelta(minutes=2))
    assert SystemHealthIncident.objects.count() == 1
    response = client.get(HISTORY_URL)
    assert response.status_code == 200
    assert "no-store" in response["Cache-Control"]
    open_incident, = response.data["incidents"]
    assert open_incident["started_at"] == started
    assert open_incident["recovered_at"] is None
    assert open_incident["duration_seconds"] >= 600

    recovered = started + timedelta(minutes=3)
    current.update(status="healthy", checked_at=recovered)
    call_command("monitor_system_health", once=True)
    system_health.record_observation("background_jobs", "unavailable", started + timedelta(minutes=2))
    incident, = client.get(HISTORY_URL).data["incidents"]
    assert incident == {"id": open_incident["id"], "service": "background_jobs", "started_at": started,
                        "recovered_at": recovered, "duration_seconds": 180}

    system_health.record_observation("background_jobs", "unavailable", started + timedelta(minutes=4))
    new_incident, old_incident = client.get(HISTORY_URL).data["incidents"]
    assert new_incident["recovered_at"] is None
    assert old_incident == incident


def test_monitor_reports_unreachable_api(monkeypatch):
    def unavailable(*args, **kwargs):
        raise TimeoutError

    monkeypatch.setattr(system_health, "urlopen", unavailable)
    assert system_health.probe_api("http://localhost:8002/api/v1/health/live")[0] == "unavailable"


def test_incident_alerts_are_sent_once_to_active_super_admins(health_client):
    client, staff = health_client

    def create_staff(username, role=AdminStaff.Role.SUPER_ADMIN, staff_active=True, user_active=True):
        user = User.objects.create_user(username=username, email=f"{username}@example.test", is_active=user_active)
        return AdminStaff.objects.create(user=user, role=role, is_active=staff_active)

    other = create_staff("other-super")
    support = create_staff("health-support", role=AdminStaff.Role.SUPPORT)
    create_staff("inactive-staff", staff_active=False)
    create_staff("inactive-user", user_active=False)
    start = timezone.now() - timedelta(minutes=30)
    for minute, status in ((0, "unavailable"), (4, "degraded"), (5, "unknown")):
        system_health.record_observation("api", status, start + timedelta(minutes=minute))
    assert not SystemHealthAlert.objects.exists()

    for minute, status in ((5, "degraded"), (5, "degraded"), (6, "degraded"), (7, "healthy"), (7, "healthy"), (8, "healthy")):
        system_health.record_observation("api", status, start + timedelta(minutes=minute))
    alerts = SystemHealthAlert.objects.all()
    assert set(alerts.values_list("recipient_id", "kind", "created_at")) == {
        (recipient.pk, kind, start + timedelta(minutes=minute))
        for recipient in (staff, other) for kind, minute in (("persisting", 5), ("recovered", 7))
    }
    assert alerts.count() == 4

    response = client.get(ALERTS_URL)
    assert response.data["unread"] == 2
    assert "no-store" in response["Cache-Control"]
    assert [alert["kind"] for alert in response.data["alerts"]] == ["recovered", "persisting"]
    read_url = f"{ALERTS_URL}/{response.data['alerts'][0]['id']}/read"
    other_client = APIClient()
    authenticate_staff(other_client, other)
    assert other_client.post(read_url).status_code == 404
    assert client.post(read_url).status_code == 204
    assert client.post(read_url).status_code == 204
    assert client.get(ALERTS_URL).data["unread"] == 1
    assert other_client.get(ALERTS_URL).data["unread"] == 2
    authenticate_staff(other_client, support)
    assert other_client.get(ALERTS_URL).status_code == 403

    system_health.record_observation("api", "unavailable", start + timedelta(minutes=9))
    system_health.record_observation("api", "healthy", start + timedelta(minutes=10))
    assert alerts.filter(kind="persisting").count() == 2
    assert alerts.filter(kind="recovered").count() == 4
