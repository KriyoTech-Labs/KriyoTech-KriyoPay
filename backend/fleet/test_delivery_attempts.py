from datetime import timedelta
from decimal import Decimal
from unittest.mock import patch

from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import BranchMembership, Membership, User
from audit.models import AuditLog
from fleet_trips.models import FleetDeliveryAttempt
from tenants.models import Branch

from .models import FleetTrip, FleetTripManifestItem, FleetTripStop, TransportOrder
from .test_operations import workspace  # noqa: F401

BASE = "/api/v1/fleet/"


def step(client, trip, stop, action):
    return client.post(f"{BASE}trips/{trip.pk}/stops/{stop.pk}/{action}", {}, format="json")


def attempt(client, trip, stop=None, **values):
    if stop:
        values["stop_id"] = str(stop.pk)
    return client.post(f"{BASE}trips/{trip.pk}/delivery-attempts", values, format="json")


def active(trip, order=None):
    now = timezone.now()
    FleetTrip.objects.filter(pk=trip.pk).update(status=FleetTrip.Status.IN_PROGRESS, delivery_at=None,
        transport_order=order, pickup_at=now - timedelta(hours=2), starts_at=now - timedelta(hours=2), loaded_at=now - timedelta(hours=1))
    if order:
        order.status = TransportOrder.Status.IN_TRANSIT
        order.save(update_fields=["status"])


def register(client, trip=None):
    response = client.get(BASE + "delivery-operations", {"trip": str(trip.pk)} if trip else {})
    assert response.status_code == 200, response.data
    return response.data


def test_control_tower_failed_delivery_redelivery_and_first_attempt_rate(workspace):
    tenant, _, client, customer, _, _, order, trip = workspace
    active(trip)
    order.status = TransportOrder.Status.IN_TRANSIT
    order.load_quantity = Decimal("3")
    order.delivery_due_at = timezone.now() - timedelta(minutes=30)
    order.save(update_fields=["status", "load_quantity", "delivery_due_at"])
    second_order = TransportOrder.objects.create(tenant=tenant, customer=customer, order_number="ON-TIME",
        origin="Hub", destination="Second dock", load_quantity=1, status=TransportOrder.Status.IN_TRANSIT)
    first = FleetTripStop.objects.create(tenant=tenant, trip=trip, order=order, kind="DELIVERY", sequence=1, address="First dock",
        window_end=order.delivery_due_at)
    second = FleetTripStop.objects.create(tenant=tenant, trip=trip, order=second_order, kind="DELIVERY", sequence=2, address="Second dock")
    for target, quantity in ((order, 3), (second_order, 1)):
        FleetTripManifestItem.objects.create(tenant=tenant, trip=trip, order=target, quantity=quantity, status="IN_TRANSIT")

    assert register(client, trip)["metrics"]["first_attempt_rate"] is None
    assert step(client, trip, second, "arrive").status_code == 409
    assert step(client, trip, first, "arrive").status_code == 200
    assert attempt(client, trip, first, action="fail", attempt_number=1, reason="OTHER").status_code == 400
    payload = {"action": "fail", "attempt_number": 1, "reason": "RECIPIENT_UNAVAILABLE", "note": "Consignee asked for a new slot"}
    failure = attempt(client, trip, first, **payload)
    assert failure.status_code == 200, failure.data
    assert attempt(client, trip, first, **payload).data["id"] == failure.data["id"]
    assert FleetDeliveryAttempt.objects.count() == 1
    order.refresh_from_db()
    first.refresh_from_db()
    assert order.status == TransportOrder.Status.IN_TRANSIT and first.status == FleetTripStop.Status.FAILED
    assert client.post(f"{BASE}trips/{trip.pk}/submit", {}, format="json").status_code == 409
    queue = register(client, trip)
    assert queue["results"][0]["deliveries"][0]["status"] == "NEEDS_SCHEDULING"
    assert client.get(BASE + "delivery-operations", {"view": "needs-retry"}).data["count"] == 1
    assert queue["metrics"] == {"attempted": 1, "first_delivered": 0, "redelivered": 0, "first_attempt_rate": "0.0"}
    alerts = client.get(BASE + "alerts").data["alerts"]
    assert any(row["kind"] == "DELIVERY_ATTEMPT_FAILED" for row in alerts)
    assert step(client, trip, second, "arrive").status_code == 200
    assert step(client, trip, second, "complete").status_code == 200

    starts_at = timezone.now() + timedelta(hours=2)
    ends_at = starts_at + timedelta(hours=1)
    planned = attempt(client, trip, first, action="schedule", attempt_id=failure.data["id"],
        starts_at=starts_at.isoformat(), ends_at=ends_at.isoformat(), driver_hours_confirmed=True)
    assert planned.status_code == 200, planned.data
    first.refresh_from_db()
    order.refresh_from_db()
    assert first.sequence > second.sequence and first.actual_at is None and first.window_end == ends_at
    assert order.delivery_due_at < starts_at
    assert client.get(BASE + "delivery-operations", {"view": "needs-retry"}).data["count"] == 0
    alerts = client.get(BASE + "alerts").data["alerts"]
    assert not any(row["kind"] in {"DELIVERY_ATTEMPT_FAILED", "PREDICTED_DELIVERY_DELAY"} for row in alerts)
    assert not client.get(BASE + "live-locations").data["trips"][0]["delivery_at_risk"]
    assert step(client, trip, first, "arrive").status_code == 409
    assert client.post(f"{BASE}trips/{trip.pk}/complete", {}, format="json").status_code == 409

    with patch("fleet.dispatch_planning.timezone.now", return_value=starts_at + timedelta(minutes=10)):
        assert step(client, trip, first, "arrive").status_code == 200
        assert step(client, trip, first, "complete").status_code == 200
        assert step(client, trip, first, "complete").status_code == 409
        final = register(client, trip)
        assert final["metrics"] == {"attempted": 2, "first_delivered": 1, "redelivered": 1, "first_attempt_rate": "50.0"}
    order.refresh_from_db()
    assert order.status == TransportOrder.Status.DELIVERED
    rows = final["results"][0]["deliveries"]
    retry_history = next(row for row in rows if row["stop_id"] == str(first.pk))
    assert retry_history["first_attempt"] == "FAILED"
    assert [row["outcome"] for row in retry_history["attempts"]] == ["DELIVERED", "FAILED"]
    assert AuditLog.objects.filter(action="FLEET_REDELIVERY_SCHEDULED", branch_id=trip.branch_id).count() == 1


def test_direct_delivery_requires_retry_and_ordinary_closeout_records_success(workspace):
    tenant, _, client, _, _, _, order, trip = workspace
    active(trip, order)
    failure = attempt(client, trip, action="fail", attempt_number=1, reason="RECIPIENT_REFUSED")
    assert failure.status_code == 200, failure.data
    assert client.post(f"{BASE}trips/{trip.pk}/complete", {}, format="json").status_code == 409
    assert client.post(f"{BASE}trips/trips/{trip.pk}/complete", {}, format="json").status_code == 409
    start = timezone.now() + timedelta(hours=1)
    schedule = attempt(client, trip, action="schedule", attempt_id=failure.data["id"],
        starts_at=start.isoformat(), ends_at=(start + timedelta(hours=1)).isoformat(), driver_hours_confirmed=True)
    assert schedule.status_code == 200, schedule.data
    assert client.post(f"{BASE}trips/{trip.pk}/complete", {}, format="json").status_code == 409
    with patch("fleet.views.timezone.now", return_value=start):
        assert client.post(f"{BASE}trips/{trip.pk}/complete", {}, format="json").status_code == 200
        assert client.post(f"{BASE}trips/{trip.pk}/complete", {}, format="json").status_code == 200
        assert register(client, trip)["metrics"]["redelivered"] == 1
    assert FleetDeliveryAttempt.objects.filter(tenant=tenant, trip=trip).count() == 2


def test_delivery_branch_and_assigned_driver_access_and_schedule_conflicts(workspace):
    tenant, _, owner, _, vehicle, driver, order, trip = workspace
    active(trip, order)
    branch = Branch.objects.create(tenant=tenant, name="Other depot", code="other-delivery")
    other_user = User.objects.create_user(username="other-delivery", email="other-delivery@example.test")
    membership = Membership.objects.create(tenant=tenant, user=other_user, role=Membership.Role.FLEET, branch_scope_enabled=True)
    BranchMembership.objects.create(membership=membership, branch=branch)
    other_client = APIClient()
    other_client.force_authenticate(user=other_user)
    other_client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    assert register(other_client)["count"] == 0
    assert attempt(other_client, trip, action="fail", attempt_number=1, reason="ACCESS_BLOCKED").status_code == 404

    driver_user = User.objects.create_user(username="delivery-driver", email="delivery-driver@example.test")
    Membership.objects.create(tenant=tenant, user=driver_user, role=Membership.Role.DRIVER)
    driver_api = APIClient()
    driver_api.force_authenticate(user=driver_user)
    driver_api.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    assert attempt(driver_api, trip, action="fail", attempt_number=1, reason="ACCESS_BLOCKED").status_code == 403
    driver.user = driver_user
    driver.save(update_fields=["user"])
    failure = attempt(driver_api, trip, action="fail", attempt_number=1, reason="ACCESS_BLOCKED")
    assert failure.status_code == 200, failure.data
    start = timezone.now() + timedelta(hours=3)
    end = start + timedelta(hours=1)
    schedule = {"action": "schedule", "attempt_id": failure.data["id"], "starts_at": start.isoformat(), "ends_at": end.isoformat()}
    assert attempt(driver_api, trip, **schedule).status_code == 403
    competing = FleetTrip.objects.create(tenant=tenant, trip_number="COMPETING", vehicle=vehicle, driver=driver,
        starts_at=start, ends_at=end, status=FleetTrip.Status.DRAFT)
    conflict = attempt(owner, trip, **schedule)
    assert conflict.status_code == 409, conflict.data
    competing.status = FleetTrip.Status.CANCELLED
    competing.save(update_fields=["status"])
    assert attempt(owner, trip, **schedule).status_code == 409
    assert attempt(owner, trip, **schedule, driver_hours_confirmed=True).status_code == 200
