import hashlib
import hmac
import json
from datetime import timedelta
from unittest.mock import Mock
from urllib.parse import urlsplit

from django.utils import timezone

from .customer_notifications import process_notices
from .models import FleetTripStop, ShipmentAccessLink, ShipmentNotice, TransportOrder
from .test_delivery_attempts import active, attempt, register, step
from .test_operations import workspace  # noqa: F401

LINKS = "/api/v1/fleet/shipment-links"
NOTICES = "/api/v1/fleet/customer-notifications"


def create_link(client, trip, email, *, order=None, phone=""):
    data = {"trip_id": str(trip.pk), "notify_email": email, "notify_phone": phone,
            "customer_consented": True, "consent_note": "Customer requested shipment notices"}
    if order:
        data["order_id"] = str(order.pk)
    response = client.post(LINKS, data, format="json")
    assert response.status_code == 201, response.data
    return response.data["id"], urlsplit(response.data["url"]).path.rsplit("/", 1)[-1]


def reschedule(client, trip, failed, start, stop=None):
    return attempt(client, trip, stop, action="schedule", attempt_id=failed.data["id"],
                   starts_at=start.isoformat(), ends_at=(start + timedelta(hours=1)).isoformat(), driver_hours_confirmed=True)


def test_customer_notices_scoped_to_dispatched_order_deduplicated_and_updated(workspace, monkeypatch):
    tenant, _, client, customer, _, _, lead, trip = workspace
    active(trip, lead)
    delivery = TransportOrder.objects.create(tenant=tenant, customer=customer, order_number="SECOND",
        origin="Origin", destination="Second dock", status=TransportOrder.Status.IN_TRANSIT)
    stop = FleetTripStop.objects.create(tenant=tenant, trip=trip, order=delivery, kind="DELIVERY", sequence=1, address="Second dock")
    create_link(client, trip, "lead@example.test")
    _, token = create_link(client, trip, "recipient@example.test", order=delivery, phone="+919876543210")
    create_link(client, trip, "RECIPIENT@example.test", order=delivery)
    ShipmentAccessLink.objects.create(tenant=tenant, trip=trip, order=delivery, token_hash="2" * 64,
        notify_email="no-consent@example.test", expires_at=timezone.now() + timedelta(days=1))
    ShipmentAccessLink.objects.create(tenant=tenant, trip=trip, order=delivery, token_hash="3" * 64,
        notify_email="expired@example.test", consent_note="Consent", expires_at=timezone.now() - timedelta(days=1))
    choices = client.get(LINKS).data["trips"][0]["orders"]
    assert {row["number"] for row in choices} == {"O-1", "SECOND"}
    assert step(client, trip, stop, "arrive").status_code == 200
    fails = {"action": "fail", "attempt_number": 1, "reason": "RECIPIENT_UNAVAILABLE", "note": "Private dispatcher note"}
    failure = attempt(client, trip, stop, **fails)
    assert failure.status_code == 200
    assert attempt(client, trip, stop, **fails).status_code == 200
    assert ShipmentNotice.objects.count() == 2
    assert {row["recipient"].casefold() for row in ShipmentNotice.objects.values_list("payload", flat=True)} == {
        "recipient@example.test", "+919876543210",
    }
    assert all("Private dispatcher note" not in str(payload) for payload in ShipmentNotice.objects.values_list("payload", flat=True))

    start = timezone.now() + timedelta(hours=3)
    assert reschedule(client, trip, failure, start, stop).status_code == 200
    assert reschedule(client, trip, failure, start, stop).status_code == 200
    assert ShipmentNotice.objects.count() == 4
    changed = start + timedelta(hours=2)
    assert reschedule(client, trip, failure, changed, stop).status_code == 200
    assert ShipmentNotice.objects.filter(event_key__startswith="redelivery-scheduled:", status="CANCELLED").count() == 2
    assert ShipmentNotice.objects.filter(event_key__startswith="redelivery-changed:", status="PENDING").count() == 2
    data = register(client, trip)["results"][0]["deliveries"][0]["attempts"][0]["customer_notices"]
    assert {(row["event"], row["status"]) for row in data} == {
        ("attempt-failed", "PENDING"), ("redelivery-scheduled", "CANCELLED"), ("redelivery-changed", "PENDING"),
    }
    assert all("recipient" not in row for row in data)

    route = "/api/v1/fleet/public/shipment/"
    public = client.get(route + token).data
    assert public["order_number"] == "SECOND" and public["redelivery_starts_at"] == changed
    assert not public["pod_pdf_available"] and not public["invoice_available"]
    assert client.get(route + token + "/invoice").status_code == 404
    scoped_v2 = client.get(route + "v2/" + token).data
    assert scoped_v2["shipment"]["order_number"] == "SECOND"
    assert scoped_v2["gps_history"] == []

    import fleet.customer_notifications as module
    from django.conf import settings
    monkeypatch.setattr(settings, "EMAIL_BACKEND", "django.core.mail.backends.smtp.EmailBackend")
    monkeypatch.setattr(settings, "EMAIL_HOST", "smtp.example.test")
    for key, value in {"WHATSAPP_ACCESS_TOKEN": "fixture", "WHATSAPP_PHONE_NUMBER_ID": "12345",
                       "WHATSAPP_GRAPH_VERSION": "v22.0", "WHATSAPP_SHIPMENT_TEMPLATE": "shipping",
                       "WHATSAPP_APP_SECRET": "webhook-fixture"}.items():
        monkeypatch.setenv(key, value)
    send_mail = Mock(return_value=1)
    monkeypatch.setattr(module, "send_mail", send_mail)
    requests = []

    def send_whatsapp(request, timeout):
        requests.append(json.loads(request.data))
        response = Mock()
        response.__enter__ = Mock(return_value=response)
        response.__exit__ = Mock(return_value=False)
        response.read.return_value = json.dumps({"messages": [{"id": f"notice-{len(requests)}"}]}).encode()
        return response

    monkeypatch.setattr(module, "urlopen", send_whatsapp)
    assert process_notices() == 4
    assert send_mail.call_count == 2 and len(requests) == 2
    subjects = [item.args[0] for item in send_mail.call_args_list]
    assert any("Delivery attempt failed" in subject for subject in subjects)
    assert any("Redelivery window changed" in subject for subject in subjects)
    assert not any("scheduled" in subject for subject in subjects)
    assert all(item.args[3][0].casefold() == "recipient@example.test" for item in send_mail.call_args_list)
    text_parameters = [item["text"] for item in requests[-1]["template"]["components"][0]["parameters"]]
    assert text_parameters[:2] == ["SECOND", "Redelivery window changed"] and "IST" in text_parameters[2]
    accepted = client.get(NOTICES).data["notices"]
    assert len([row for row in accepted if row["status"] == "ACCEPTED"]) == 4
    changed_wa = ShipmentNotice.objects.get(event_key__startswith="redelivery-changed:", channel="WHATSAPP")
    payload = json.dumps({"entry": [{"changes": [{"value": {"statuses": [
        {"id": changed_wa.provider_reference, "status": "delivered"},
    ]}}]}]}).encode()
    signature = "sha256=" + hmac.new(b"webhook-fixture", payload, hashlib.sha256).hexdigest()
    assert client.generic("POST", "/api/v1/fleet/public/whatsapp-status", payload, content_type="application/json",
        HTTP_X_HUB_SIGNATURE_256=signature).status_code == 200
    changed_wa.refresh_from_db()
    assert changed_wa.status == "DELIVERED"


def test_unsubscribe_revokes_only_selected_order_and_cancels_queued_notices(workspace, monkeypatch):
    tenant, _, client, customer, _, _, lead, trip = workspace
    active(trip, lead)
    second = TransportOrder.objects.create(tenant=tenant, customer=customer, order_number="UNSUB",
        origin="Origin", destination="Second dock", status=TransportOrder.Status.IN_TRANSIT)
    stop = FleetTripStop.objects.create(tenant=tenant, trip=trip, order=second, kind="DELIVERY", sequence=1, address="Dock")
    direct, _ = create_link(client, trip, "same@example.test")
    _, token = create_link(client, trip, "same@example.test", order=second)
    assert step(client, trip, stop, "arrive").status_code == 200
    assert attempt(client, trip, stop, action="fail", attempt_number=1, reason="OTHER", note="Private").status_code == 200
    assert client.post("/api/v1/fleet/public/shipment/" + token, {"action": "unsubscribe"}, format="json").status_code == 200
    assert ShipmentAccessLink.objects.get(pk=direct).notify_email == "same@example.test"
    send = Mock()
    monkeypatch.setattr("fleet.customer_notifications.send_notice", send)
    assert process_notices() == 0
    assert ShipmentNotice.objects.get().status == "CANCELLED"
    send.assert_not_called()


def test_direct_shipments_send_the_initial_redelivery_window(workspace, monkeypatch):
    from django.conf import settings
    from .tasks import maintain_customer_notices, send_customer_notice

    _, _, client, _, _, _, order, trip = workspace
    active(trip, order)
    create_link(client, trip, "direct@example.test")
    failure = attempt(client, trip, action="fail", attempt_number=1, reason="ACCESS_BLOCKED")
    assert failure.status_code == 200
    start = timezone.now() + timedelta(hours=1)
    assert reschedule(client, trip, failure, start).status_code == 200
    send = Mock(return_value=("ACCEPTED", "", ""))
    monkeypatch.setattr("fleet.customer_notifications.send_notice", send)
    monkeypatch.setattr(send_customer_notice, "delay", process_notices)
    configured = settings.CELERY_BEAT_SCHEDULE["fleet-customer-delivery-notices"]
    assert configured["task"] == maintain_customer_notices.name and configured["schedule"] == 60.0
    assert maintain_customer_notices(**configured["kwargs"])["send_jobs"] == 2
    notice = ShipmentNotice.objects.get(event_key__startswith="redelivery-scheduled:")
    assert notice.status == "ACCEPTED"
    assert notice.payload["status"] == "Redelivery window scheduled"
    assert timezone.localtime(start).strftime("%d %b %Y, %H:%M") in notice.payload["eta"]
