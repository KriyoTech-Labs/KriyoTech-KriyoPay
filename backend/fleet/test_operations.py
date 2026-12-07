import hashlib
import hmac
import json
import secrets
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from http import HTTPStatus
from unittest.mock import patch

import pytest
from django.utils import timezone
from rest_framework.test import APIClient
from accounts.models import BranchMembership, Membership, User
from admin_console.models import Feature, TenantFeatureOverride
from notifications.models import Notification, NotificationPreference
from tenants.models import Branch, Tenant
from audit.models import AuditLog
from .operating_kpis import target_status
from .tasks import check_operating_kpi_targets
from .tasks import notify_fleet_eta_risks, refresh_fleet_routes
from .models import (FleetCustomer,FleetDriver,FleetVehicle,FleetTrip,TransportOrder,
    FleetExceptionCase,FleetDock,DockAppointment,ReturnLoadOffer,ShipmentAccessLink,ShipmentNotice,
    FleetTripLocation,FleetMaintenanceRecord,FleetStopEpisode,FleetRouteSnapshot,FleetRouteProviderAttempt,TripExpenseLine)
from .models import FleetTripStop, TripRevenueLine


@pytest.fixture
def workspace(db):
    tenant = Tenant.objects.create(name='Operations', workspace_key='operations-test')
    user = User.objects.create_user(username='ops-test', email='ops@example.test', password='test-pass')
    Membership.objects.create(tenant=tenant, user=user, role='OWNER')
    client = APIClient()
    client.force_authenticate(user=user)
    client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    customer = FleetCustomer.objects.create(
        tenant=tenant, name='Customer', dock_free_minutes=60, detention_rate_per_hour=100
    )
    vehicle = FleetVehicle.objects.create(
        tenant=tenant, registration_number='TEST123', normalized_registration='TEST123', capacity=10
    )
    driver = FleetDriver.objects.create(tenant=tenant, name='Driver')
    order = TransportOrder.objects.create(
        tenant=tenant,
        customer=customer,
        order_number='O-1',
        origin='Hub A',
        destination='Hub B',
        agreed_amount=1000,
        status='DELIVERED',
    )
    trip = FleetTrip.objects.create(
        tenant=tenant,
        trip_number='T-1',
        vehicle=vehicle,
        driver=driver,
        transport_order=order,
        status='COMPLETED',
        delivery_at=timezone.now(),
        delivery_signature_name='Receiver',
    )
    return tenant, user, client, customer, vehicle, driver, order, trip


def test_trip_report_groups_approved_financials_by_directional_route(workspace):
    tenant, _, client, _, vehicle, driver, _, booked_trip = workspace
    booked_trip.status = FleetTrip.Status.APPROVED
    booked_trip.save(update_fields=["status"])
    other_branch = Branch.objects.create(tenant=tenant, name="Other depot", code="rps-other")
    for number, origin, destination, branch, status in [
        ("T-2", " hub  a ", "hub b", booked_trip.branch, FleetTrip.Status.APPROVED),
        ("T-3", "Hub B", "Hub A", booked_trip.branch, FleetTrip.Status.APPROVED),
        ("T-4", "Hub A", "", booked_trip.branch, FleetTrip.Status.APPROVED),
        ("T-5", "Hub A", "Hub B", booked_trip.branch, FleetTrip.Status.COMPLETED),
        ("T-6", "Hub A", "Hub B", other_branch, FleetTrip.Status.APPROVED),
    ]:
        trip = FleetTrip.objects.create(tenant=tenant, branch=branch, trip_number=number, vehicle=vehicle,
            driver=driver, origin=origin, destination=destination, status=status)
        TripRevenueLine.objects.create(tenant=tenant, trip=trip, amount="50", status="APPROVED")

    TripRevenueLine.objects.create(tenant=tenant, trip=booked_trip, amount="100", status="APPROVED")
    for amount, status, refund in [("40", "APPROVED", False), ("5", "APPROVED", True), ("80", "DRAFT", False)]:
        TripExpenseLine.objects.create(tenant=tenant, trip=booked_trip, category="FUEL", amount=amount,
            status=status, is_refund=refund)

    response = client.get("/api/v1/fleet/trips/report", HTTP_X_BRANCH=str(booked_trip.branch_id))
    assert response.status_code == 200, response.data
    groups = {row["name"].casefold(): row for row in response.data["by_route"]}
    assert set(groups) == {"hub a → hub b", "hub b → hub a", "unassigned route"}
    outbound = groups["hub a → hub b"]
    assert [outbound[key] for key in ("trips", "income", "costs", "margin")] == [2, "150.00", "35.00", "115.00"]
    assert response.data["trip_count"] == 4


def test_operating_kpis_count_approved_costs_merge_downtime_and_scope_branch(workspace):
    tenant, _, client, customer, vehicle, driver, order, trip = workspace
    day = date(2026, 1, 1)
    start = timezone.make_aware(datetime.combine(day, time.min))
    now = start + timedelta(hours=12)
    FleetVehicle.objects.filter(pk=vehicle.pk).update(created_at=start)
    FleetTrip.objects.filter(pk=trip.pk).update(delivery_at=now, load_state=FleetTrip.LoadState.EMPTY)
    return_trip = FleetTrip.objects.create(tenant=tenant, branch=trip.branch, trip_number="T-return", vehicle=vehicle,
        driver=driver, status=FleetTrip.Status.APPROVED, load_state=FleetTrip.LoadState.LOADED, delivery_at=now)

    for category, amount, refund, status in [
        ("FUEL", "45.00", False, "APPROVED"), ("FUEL", "5.00", True, "APPROVED"),
        ("REPAIR", "20.00", False, "APPROVED"), ("TOLL", "40.00", False, "APPROVED"),
        ("FUEL", "80.00", False, "DRAFT"),
    ]:
        TripExpenseLine.objects.create(tenant=tenant, trip=trip, category=category, amount=amount,
            is_refund=refund, status=status, incurred_at=day)
    TripExpenseLine.objects.create(tenant=tenant, trip=trip, category="FUEL", amount="250", status="APPROVED",
        is_estimated=True, incurred_at=day)
    for first, last in [(-2, 2), (1, 3), (10, None)]:
        FleetMaintenanceRecord.objects.create(tenant=tenant, vehicle=vehicle, service_date=day,
            breakdown_at=start + timedelta(hours=first), returned_to_service_at=start + timedelta(hours=last) if last is not None else None)
    other_order = TransportOrder.objects.create(tenant=tenant, customer=customer, order_number="O-2", origin="Hub B", destination="Hub A")
    offers = [
        ReturnLoadOffer.objects.create(tenant=tenant, source_trip=trip, order=order, status="BOOKED", trip=return_trip, proposed_amount=100),
        ReturnLoadOffer.objects.create(tenant=tenant, source_trip=trip, order=other_order, status="DECLINED", proposed_amount=100),
    ]
    ReturnLoadOffer.objects.filter(pk__in=[offer.pk for offer in offers]).update(created_at=start)
    other_branch = Branch.objects.create(tenant=tenant, name="Other depot", code="other-depot")
    other_trip = FleetTrip.objects.create(tenant=tenant, branch=other_branch, trip_number="T-other", vehicle=vehicle,
        driver=driver, status=FleetTrip.Status.APPROVED, load_state=FleetTrip.LoadState.LOADED, delivery_at=now)
    TripExpenseLine.objects.create(tenant=tenant, trip=other_trip, category="FUEL", amount="999", status="APPROVED", incurred_at=day)

    with patch("fleet.operating_kpis.timezone.now", return_value=now):
        response = client.get("/api/v1/fleet/operating-kpis", HTTP_X_BRANCH=str(trip.branch_id))
    assert response.status_code == 200, response.data
    assert response.data["percentages"] == {
        "fuel": "40.00", "repair": "20.00", "downtime": "41.67", "empty_trips": "50.00", "return_bookings": "100.00",
    }
    assert response.data["basis"]["trip_cost"] == "100.00"
    assert response.data["basis"]["downtime_hours"] == "5.00"
    assert response.data["basis"]["offered_source_trips"] == 1
    assert response["Cache-Control"] == "no-store"


def test_operating_kpis_show_insufficient_data_for_empty_scope(workspace):
    tenant, _, client, *_ = workspace
    branch = Branch.objects.create(tenant=tenant, name="Empty depot", code="empty-depot")
    response = client.get("/api/v1/fleet/operating-kpis", HTTP_X_BRANCH=str(branch.pk))
    assert response.status_code == 200
    assert set(response.data["percentages"].values()) == {None}


def test_operating_kpi_targets_are_shared_scoped_validated_and_versioned(workspace):
    tenant, _, client, _, vehicle, *_ = workspace
    branch = vehicle.branch
    other = Branch.objects.create(tenant=tenant, name="South", code="south")
    url = "/api/v1/fleet/operating-kpis"
    first = {"revision": 0, "targets": {"fuel": "35.25", "return_bookings": 50}}
    assert client.patch(url, first, format="json").status_code == 400
    assert client.patch(url, {"revision": 0, "targets": {"fuel": "100.01"}}, format="json", HTTP_X_BRANCH=str(branch.pk)).status_code == 400
    response = client.patch(url, first, format="json", HTTP_X_BRANCH=str(branch.pk))
    assert response.status_code == 200, response.data
    assert response.data == {"targets": {"fuel": "35.25", "return_bookings": "50.00"}, "target_revision": 1}
    assert client.patch(url, first, format="json", HTTP_X_BRANCH=str(branch.pk)).status_code == 409
    assert client.get(url, HTTP_X_BRANCH=str(other.pk)).data["targets"] == {}
    assert AuditLog.objects.get(action="FLEET_KPI_TARGETS_UPDATED").branch_id == branch.pk

    fleet_user = User.objects.create_user(username="kpi-fleet-user", email="kpi-fleet@example.test")
    membership = Membership.objects.create(tenant=tenant, user=fleet_user, role="FLEET", branch_scope_enabled=True)
    BranchMembership.objects.create(membership=membership, branch=branch)
    reader = APIClient()
    reader.force_authenticate(user=fleet_user)
    reader.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    shared = reader.get(url, HTTP_X_BRANCH=str(branch.pk))
    assert shared.status_code == 200, shared.data
    assert shared.data["targets"] == response.data["targets"] and not shared.data["can_edit_targets"]
    assert reader.get(url, HTTP_X_BRANCH=str(other.pk)).status_code == 403
    assert reader.patch(url, first, format="json", HTTP_X_BRANCH=str(branch.pk)).status_code == 403
    removed = client.patch(url, {"revision": 1, "targets": {"fuel": None}}, format="json", HTTP_X_BRANCH=str(branch.pk))
    assert removed.data["targets"] == {"return_bookings": "50.00"}


def test_return_booking_target_uses_a_minimum_and_accepts_equality():
    assert target_status("return_bookings", "49.99", "50.00") == "BELOW_TARGET"
    assert target_status("return_bookings", "50.00", "50.00") == "WITHIN_TARGET"
    assert target_status("return_bookings", "50.01", "50.00") == "WITHIN_TARGET"


def test_background_kpi_alerts_deduplicate_until_recovery_and_respect_branch_access(workspace):
    tenant, owner, client, _, vehicle, _, _, trip = workspace
    branch = vehicle.branch
    for key in ("fleet_management", "fleet_maintenance"):
        feature, _ = Feature.objects.get_or_create(key=key, defaults={"name": key})
        TenantFeatureOverride.objects.create(tenant=tenant, feature=feature, enabled=True)

    def fleet_member(name, assigned_branch):
        user = User.objects.create_user(username=name, email=f"{name}@example.test")
        membership = Membership.objects.create(tenant=tenant, user=user, role="FLEET", branch_scope_enabled=True)
        assignment = BranchMembership.objects.create(membership=membership, branch=assigned_branch)
        return user, assignment

    allowed, assignment = fleet_member("kpi-allowed", branch)
    muted, _ = fleet_member("kpi-muted", branch)
    other, _ = fleet_member("kpi-other", Branch.objects.create(tenant=tenant, name="East", code="east"))
    NotificationPreference.objects.create(tenant=tenant, user=muted, preferences={"fleet": False})
    url = "/api/v1/fleet/operating-kpis"
    assert client.patch(url, {"revision": 0, "targets": {"fuel": 40}}, format="json",
        HTTP_X_BRANCH=str(branch.pk)).status_code == 200
    today = timezone.localdate()
    fuel = TripExpenseLine.objects.create(tenant=tenant, trip=trip, category="FUEL", amount=60,
        status="APPROVED", incurred_at=today)
    toll = TripExpenseLine.objects.create(tenant=tenant, trip=trip, category="TOLL", amount=40,
        status="APPROVED", incurred_at=today)
    assert check_operating_kpi_targets.run()["notifications_created"] == 2
    assert check_operating_kpi_targets.run()["notifications_created"] == 0
    assert set(Notification.objects.filter(payload__metric="fuel").values_list("recipient_id", flat=True)) == {owner.pk, allowed.pk}
    assert not Notification.objects.filter(recipient__in=[muted, other]).exists()
    assert client.get(url, HTTP_X_BRANCH=str(branch.pk)).data["target_statuses"]["fuel"] == "ABOVE_TARGET"

    # Losing evidence temporarily preserves the existing episode. An actual recovery re-arms it.
    TripExpenseLine.objects.filter(pk__in=[fuel.pk, toll.pk]).update(status="DRAFT")
    assert check_operating_kpi_targets.run()["notifications_created"] == 0
    TripExpenseLine.objects.filter(pk__in=[fuel.pk, toll.pk]).update(status="APPROVED")
    assert check_operating_kpi_targets.run()["notifications_created"] == 0
    TripExpenseLine.objects.filter(pk=fuel.pk).update(amount=20)
    assert check_operating_kpi_targets.run()["notifications_created"] == 0
    TripExpenseLine.objects.filter(pk=fuel.pk).update(amount=60)
    assert check_operating_kpi_targets.run()["notifications_created"] == 2

    reader = APIClient()
    reader.force_authenticate(user=allowed)
    reader.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    Notification.objects.create(tenant=tenant, recipient=allowed, channel="IN_APP", status="UNREAD",
        payload={"title": "Unscoped notification", "link": "/attention"})
    inbox = reader.get("/api/v1/notifications")
    assert len(inbox.data) == 2 and inbox.data[0]["payload"]["link"] == "/fleet/reliability"
    assignment.is_active = False
    assignment.save(update_fields=["is_active"])
    assert reader.get("/api/v1/notifications").data == []


def test_exception_review_rejects_foreign_assignment_stale_decision_and_keeps_history(workspace):
    tenant, user, client, *_ = workspace
    case = FleetExceptionCase.objects.create(
        tenant=tenant, source_key='fuel:test', category='FUEL', evidence={'message': 'Review fuel'}
    )
    path = f'/api/v1/fleet/exceptions/{case.id}'
    foreign = User.objects.create_user(username='foreign', email='foreign@example.test')
    response = client.patch(
        path,
        {
            'action': 'assign',
            'note': 'Assign review',
            'owner_id': str(foreign.id),
            'due_at': timezone.now().isoformat(),
            'expected_updated_at': case.updated_at.isoformat(),
        },
        format='json',
    )
    assert response.status_code == HTTPStatus.BAD_REQUEST
    version = case.updated_at.isoformat()
    response = client.patch(
        path, {'action': 'confirm', 'note': 'Receipt verified', 'expected_updated_at': version}, format='json'
    )
    assert response.status_code == HTTPStatus.OK, response.data
    stale = client.patch(
        path, {'action': 'dismiss', 'note': 'Stale decision', 'expected_updated_at': version}, format='json'
    )
    assert stale.status_code == HTTPStatus.CONFLICT
    assert client.get(path).data['history'][0]['details']['note'] == 'Receipt verified'
    other = Tenant.objects.create(name='Other', workspace_key='other-test')
    foreign_case = FleetExceptionCase.objects.create(tenant=other, source_key='foreign', category='FUEL')
    assert client.get(f'/api/v1/fleet/exceptions/{foreign_case.id}').status_code == HTTPStatus.NOT_FOUND
    export = client.get('/api/v1/fleet/exceptions?export=csv')
    assert export.status_code == HTTPStatus.OK
    assert 'foreign' not in export.content.decode()


def test_trip_edit_cannot_reassign_a_resource_used_by_an_active_trip(workspace):
    tenant, user, client, customer, vehicle, driver, order, trip = workspace
    other_vehicle = FleetVehicle.objects.create(
        tenant=tenant, registration_number='TEST456', normalized_registration='TEST456', capacity=10
    )
    other_driver = FleetDriver.objects.create(tenant=tenant, name='Second Driver')
    FleetTrip.objects.create(
        tenant=tenant, trip_number='T-2', vehicle=other_vehicle, driver=other_driver, status=FleetTrip.Status.DRAFT
    )
    response = client.patch(
        f'/api/v1/fleet/trips/{trip.id}',
        {
            'vehicle_id': str(other_vehicle.id),
            'driver_id': str(other_driver.id),
        },
        format='json',
    )
    assert response.status_code == HTTPStatus.CONFLICT, response.data
    trip.refresh_from_db()
    assert trip.vehicle_id == vehicle.id and trip.driver_id == driver.id


def test_portal_is_scoped_revocable_and_hides_driver_and_gps(workspace):
    tenant, user, client, customer, vehicle, driver, order, trip = workspace
    created = client.post('/api/v1/fleet/shipment-links', {'trip_id': str(trip.id)}, format='json')
    assert created.status_code == HTTPStatus.CREATED, created.data
    token = created.data['url'].rsplit('/', 1)[-1]
    public = APIClient()
    path = f'/api/v1/fleet/public/shipment/{token}'
    result = public.get(path)
    assert result.status_code == HTTPStatus.OK
    assert not {'driver', 'latitude', 'longitude', 'vehicle'} & set(result.data)
    assert result['Cache-Control'] == 'no-store'
    issue = public.post(path, {'description': 'Delivery package damaged'}, format='json')
    assert issue.status_code == HTTPStatus.CREATED
    assert FleetExceptionCase.objects.get(id=issue.data['reference']).tenant_id == tenant.id
    case = FleetExceptionCase.objects.get(id=issue.data['reference'])
    resolved = client.patch(
        f'/api/v1/fleet/exceptions/{case.id}',
        {
            'action': 'resolve',
            'note': 'Private operator review',
            'public_resolution': 'Replacement delivery arranged.',
            'expected_updated_at': case.updated_at.isoformat(),
        },
        format='json',
    )
    assert resolved.status_code == HTTPStatus.OK, resolved.data
    visible = public.get(path).data['issues'][0]
    assert visible['resolution'] == 'Replacement delivery arranged.' and 'review_note' not in visible
    assert public.get(path + '/invoice').status_code == HTTPStatus.NOT_FOUND
    client.delete('/api/v1/fleet/shipment-links', {'id': created.data['id']}, format='json')
    assert public.get(path).status_code == HTTPStatus.NOT_FOUND
    assert (
        client.post('/api/v1/fleet/shipment-links', {'trip_id': 'bad-id'}, format='json').status_code
        == HTTPStatus.BAD_REQUEST
    )


def test_detention_terms_are_snapshotted_and_billing_is_idempotent(workspace):
    tenant, user, client, customer, vehicle, driver, order, trip = workspace
    dock = FleetDock.objects.create(tenant=tenant, site_name='Hub', code='1', name='Bay')
    row = DockAppointment.objects.create(
        tenant=tenant,
        dock=dock,
        order=order,
        starts_at=timezone.now(),
        ends_at=timezone.now() + timedelta(hours=1),
        idempotency_key=secrets.token_hex(16),
    )
    url = f'/api/v1/fleet/dock-appointments/{row.id}'
    assert client.post(url + '/arrive', {}, format='json').status_code == HTTPStatus.OK
    row.refresh_from_db()
    assert row.free_minutes_snapshot == 60 and row.rate_snapshot == 100
    customer.detention_rate_per_hour = 500
    customer.save()
    row.checked_in_at = timezone.now() - timedelta(hours=3)
    row.save()
    assert client.post(url + '/start', {}, format='json').status_code == HTTPStatus.OK
    assert (
        client.post(f'/api/v1/fleet/detention/{row.id}/finish-loading', {}, format='json').status_code == HTTPStatus.OK
    )
    assert (
        client.post(url + '/complete', {'delay_reason': 'Loading bay unavailable'}, format='json').status_code
        == HTTPStatus.OK
    )
    row.refresh_from_db()
    assert row.loading_started_at and row.loading_finished_at
    first = client.post(
        f'/api/v1/fleet/detention/{row.id}/prepare-billing', {'reason': 'Customer detention terms'}, format='json'
    )
    assert first.status_code == HTTPStatus.OK, first.data
    second = client.post(f'/api/v1/fleet/detention/{row.id}/prepare-billing', {}, format='json')
    assert second.data['detention_revenue_id'] == first.data['detention_revenue_id']
    row.refresh_from_db()
    assert row.detention_revenue.amount == Decimal('200')
    blocked = client.post('/api/v1/fleet/customer-invoices', {'trip_id': str(trip.id)}, format='json')
    assert blocked.status_code == HTTPStatus.CONFLICT
    row.detention_revenue.status = 'APPROVED'
    row.detention_revenue.save()
    invoiced = client.post('/api/v1/fleet/customer-invoices', {'trip_id': str(trip.id)}, format='json')
    assert invoiced.status_code == HTTPStatus.CREATED, invoiced.data
    assert Decimal(invoiced.data['amount']) == 1200


def test_return_load_booking_blocks_double_assignment_and_preserves_cancelled_history(workspace):
    tenant, user, client, customer, vehicle, driver, order, trip = workspace
    target = TransportOrder.objects.create(
        tenant=tenant,
        customer=customer,
        order_number='O-2',
        origin='Hub B',
        destination='Hub C',
        agreed_amount=1500,
        load_quantity=5,
    )
    path = f'/api/v1/fleet/return-loads/{trip.id}/{target.id}'
    offered = client.post(path + '/offer', {'proposed_amount': '1600'}, format='json')
    assert offered.status_code == HTTPStatus.CREATED
    booking = client.post(path + '/confirm', {'customer_accepted': True, 'suitability_confirmed': True}, format='json')
    assert booking.status_code == HTTPStatus.CREATED, booking.data
    duplicate = client.post(
        path + '/confirm', {'customer_accepted': True, 'suitability_confirmed': True}, format='json'
    )
    assert duplicate.status_code == HTTPStatus.CONFLICT
    direct = client.post(
        '/api/v1/fleet/trips',
        {'trip_number': 'DOUBLE', 'vehicle_id': str(vehicle.id), 'driver_id': str(driver.id)},
        format='json',
    )
    assert direct.status_code == HTTPStatus.CONFLICT, direct.data
    cancelled = client.post(
        f'/api/v1/fleet/booking-history/{offered.data["id"]}/cancel', {'reason': 'Customer rescheduled'}, format='json'
    )
    assert cancelled.status_code == HTTPStatus.OK, cancelled.data
    target.refresh_from_db()
    assert target.status == 'OPEN'
    assert FleetTrip.objects.get(id=booking.data['trip_id']).status == 'CANCELLED'
    assert client.post(path + '/offer', {'proposed_amount': '1700'}, format='json').status_code == HTTPStatus.CREATED
    assert ReturnLoadOffer.objects.filter(order=target).count() == 2


def test_customer_notice_deduplication_and_unknown_send_is_not_retried(workspace, monkeypatch):
    from .customer_notifications import process_notices, queue_customer_notices

    tenant, user, client, customer, vehicle, driver, order, trip = workspace
    for _ in range(2):
        ShipmentAccessLink.objects.create(
            tenant=tenant,
            trip=trip,
            token_hash=hashlib.sha256(secrets.token_bytes(16)).hexdigest(),
            expires_at=timezone.now() + timedelta(days=1),
            notify_email='customer@example.test',
            consent_note='Customer form consent',
        )
    assert queue_customer_notices() == 1
    monkeypatch.setattr('fleet.customer_notifications.send_notice', lambda notice: ('UNKNOWN', 'Provider timeout', ''))
    assert process_notices() == 1
    assert process_notices() == 0
    notice = ShipmentNotice.objects.get()
    assert notice.status == 'UNKNOWN'
    denied = client.post(
        '/api/v1/fleet/customer-notifications', {'notice_id': str(notice.id), 'reason': 'Check'}, format='json'
    )
    assert denied.status_code == HTTPStatus.CONFLICT
    assert AuditLog.objects.filter(object_type='ShipmentNotice', action='CUSTOMER_NOTICE_ATTEMPT').count() == 1
    from .customer_notifications import recover_stale_notices

    ShipmentNotice.objects.filter(id=notice.id).update(
        status='PROCESSING', updated_at=timezone.now() - timedelta(minutes=6)
    )
    assert recover_stale_notices() == 1
    notice.refresh_from_db()
    assert notice.status == 'UNKNOWN'
    assert recover_stale_notices() == 0


def test_route_missing_configuration_and_stubbed_google_response(workspace, monkeypatch):
    from .routing import refresh_route
    tenant,user,client,customer,vehicle,driver,order,trip=workspace
    monkeypatch.delenv("GOOGLE_MAPS_ROUTES_API_KEY",raising=False)
    assert refresh_route(trip)["status"]=="NOT_CONFIGURED"
    tenant.settings={"fleet_controls":{"route_eta_enabled":True}};tenant.save()
    trip.tenant=tenant;trip.status="IN_PROGRESS";trip.delivery_at=None;trip.save()
    FleetTripLocation.objects.create(tenant=tenant,trip=trip,reported_by=user,latitude=19.1,longitude=72.9,accuracy_m=10,captured_at=timezone.now(),client_event_id=secrets.token_hex(16))
    monkeypatch.setenv("GOOGLE_MAPS_ROUTES_API_KEY","test-only-key")
    class FakeResponse:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self):
            return json.dumps(
                {'routes': [{'duration': '600s', 'distanceMeters': 10000, 'polyline': {'encodedPolyline': '???_ibE'}}]}
            ).encode()

    with patch('fleet.routing.urlopen', return_value=FakeResponse()):
        result = refresh_route(trip)
    assert result['status'] == 'UPDATED' and result['route_version'] == 1, result
    assert FleetRouteSnapshot.objects.filter(tenant=tenant, trip=trip).count() == 1
    trip.refresh_from_db()
    assert trip.eta_source == 'GOOGLE_TRAFFIC' and trip.route_distance_m == 10000
    history = client.get(f'/api/v1/fleet/trips/{trip.id}/eta-history')
    assert history.status_code == HTTPStatus.OK and history.data['eta_source'] == 'GOOGLE_TRAFFIC'
    assert history.data['history'][0]['status'] == 'UPDATED'


def test_fresh_gps_and_stop_milestones_queue_new_eta_without_repeating_processed_inputs(workspace, monkeypatch):
    from .routing import refresh_route

    tenant, user, client, _, _, _, order, trip = workspace
    now = timezone.now()
    tenant.settings = {"fleet_controls": {"route_eta_enabled": True}}
    tenant.save(update_fields=["settings"])
    monkeypatch.setenv("GOOGLE_MAPS_ROUTES_API_KEY", "fixture-key")
    FleetTrip.objects.filter(pk=trip.pk).update(status=FleetTrip.Status.IN_PROGRESS, delivery_at=None,
        route_attempted_at=now - timedelta(minutes=2))
    location = FleetTripLocation.objects.create(tenant=tenant, trip=trip, reported_by=user,
        latitude=19.1, longitude=72.9, captured_at=now, client_event_id=secrets.token_hex(16))
    pickup = FleetTripStop.objects.create(tenant=tenant, trip=trip, order=order, sequence=1,
        kind=FleetTripStop.Kind.PICKUP, address="Pickup depot")
    delivery = FleetTripStop.objects.create(tenant=tenant, trip=trip, order=order, sequence=2,
        kind=FleetTripStop.Kind.DELIVERY, address="Delivery depot", window_end=now+timedelta(minutes=5))
    with patch("fleet.tasks.refresh_fleet_route.delay") as enqueue:
        refresh_fleet_routes.run()
        enqueue.assert_called_once_with(str(trip.pk))

    class RouteReply:
        def __enter__(self): return self
        def __exit__(self, *args): pass
        def read(self): return b'{"routes":[{"duration":"600s","distanceMeters":10000}]}'

    trip.refresh_from_db()
    with patch("fleet.routing.urlopen", return_value=RouteReply()) as provider:
        assert refresh_route(trip)["status"] == "UPDATED"
        body = json.loads(provider.call_args.args[0].data)
        assert body["destination"] == {"address": delivery.address}
        assert body["intermediates"] == [{"address": pickup.address}]
    trip.refresh_from_db()
    assert trip.next_stop_eta_at and trip.predicted_arrival_at is None

    FleetTrip.objects.filter(pk=trip.pk).update(route_attempted_at=now - timedelta(minutes=2))
    FleetTripLocation.objects.filter(pk=location.pk).update(received_at=now - timedelta(minutes=3))
    with patch("fleet.tasks.refresh_fleet_route.delay") as enqueue:
        refresh_fleet_routes.run()
        enqueue.assert_not_called()
    path = f"/api/v1/fleet/trips/{trip.pk}/stops/{pickup.pk}/arrive"
    assert client.post(path, {}, format="json").status_code == 200
    trip.refresh_from_db()
    assert trip.eta_refresh_requested_at > trip.next_stop_eta_updated_at
    feed = client.get("/api/v1/fleet/live-locations").data["trips"][0]
    assert feed["estimated_arrival_at"] is None and feed["eta_destination"] == delivery.address
    with patch("fleet.tasks.refresh_fleet_route.delay") as enqueue:
        refresh_fleet_routes.run()
        enqueue.assert_called_once_with(str(trip.pk))


def test_control_tower_and_notifications_use_same_fresh_eta_and_overdue_status(workspace):
    tenant, owner, client, _, vehicle, _, order, trip = workspace
    now = timezone.now()
    tenant.settings = {"fleet_controls": {"route_eta_enabled": True}}
    tenant.save(update_fields=["settings"])
    order.delivery_due_at = now + timedelta(minutes=10)
    order.save(update_fields=["delivery_due_at"])
    FleetTrip.objects.filter(pk=trip.pk).update(status=FleetTrip.Status.IN_PROGRESS, delivery_at=None,
        eta_source="GOOGLE_TRAFFIC", route_refreshed_at=now, predicted_arrival_at=now+timedelta(minutes=30))
    location = FleetTripLocation.objects.create(tenant=tenant, trip=trip, reported_by=owner,
        latitude=19.1, longitude=72.9, captured_at=now, client_event_id=secrets.token_hex(16))
    other_branch = Branch.objects.create(tenant=tenant, name="Remote", code="remote")
    other_user = User.objects.create_user(username="other-eta", email="other-eta@example.test")
    other_membership = Membership.objects.create(tenant=tenant, user=other_user, role="FLEET", branch_scope_enabled=True)
    BranchMembership.objects.create(membership=other_membership, branch=other_branch)

    feed = client.get("/api/v1/fleet/live-locations", HTTP_X_BRANCH=str(vehicle.branch_id)).data["trips"][0]
    alerts = client.get("/api/v1/fleet/alerts", HTTP_X_BRANCH=str(vehicle.branch_id)).data["alerts"]
    risk = next(alert for alert in alerts if alert["kind"] == "PREDICTED_DELIVERY_DELAY")
    assert risk["risk_status"] == feed["delivery_risk_status"] == "AT_RISK"
    assert risk["estimated_arrival_at"] == feed["estimated_arrival_at"]
    assert "Google Maps traffic estimate" in risk["message"]
    assert notify_fleet_eta_risks.run()["notifications_created"] == 1
    assert notify_fleet_eta_risks.run()["notifications_created"] == 0
    notification = Notification.objects.get(payload__title="Delivery timing alert")
    assert notification.recipient_id == owner.pk
    assert notification.payload["link"] == f"/fleet/live-tracking?trip={trip.pk}"
    assert notification.payload["branch_id"] == str(vehicle.branch_id)

    FleetTripLocation.objects.filter(pk=location.pk).update(captured_at=now-timedelta(minutes=4))
    stale = client.get("/api/v1/fleet/live-locations").data["trips"][0]
    assert stale["estimated_arrival_at"] is None and not stale["delivery_at_risk"]
    order.delivery_due_at = now - timedelta(minutes=5)
    order.save(update_fields=["delivery_due_at"])
    overdue = client.get("/api/v1/fleet/live-locations").data["trips"][0]
    assert overdue["delivery_risk_status"] == "OVERDUE" and overdue["estimated_arrival_at"] is None
    FleetTrip.objects.filter(pk=trip.pk).update(status=FleetTrip.Status.COMPLETED, delivery_at=now)
    assert notify_fleet_eta_risks.run()["notifications_created"] == 0


def test_route_provider_budget_and_failure_circuit(workspace,monkeypatch):
    from urllib.error import URLError

    from .routing import refresh_route
    tenant,user,client,customer,vehicle,driver,order,trip=workspace
    tenant.settings={"fleet_controls":{"route_eta_enabled":True}};tenant.save()
    trip.tenant=tenant;trip.status="IN_PROGRESS";trip.delivery_at=None;trip.save()
    FleetTripLocation.objects.create(tenant=tenant,trip=trip,reported_by=user,latitude=19.1,longitude=72.9,
        accuracy_m=10,captured_at=timezone.now(),client_event_id=secrets.token_hex(16))
    monkeypatch.setenv("GOOGLE_MAPS_ROUTES_API_KEY","test-only-key")
    monkeypatch.setenv("GOOGLE_ROUTES_DAILY_REQUEST_BUDGET","10")
    with patch("fleet.routing.urlopen",side_effect=URLError("quota")) as provider:
        for _ in range(3):
            FleetTrip.objects.filter(id=trip.id).update(route_attempted_at=timezone.now() - timedelta(minutes=2))
            trip.refresh_from_db()
            assert refresh_route(trip)['status'] == 'PROVIDER_ERROR'
        FleetTrip.objects.filter(id=trip.id).update(route_attempted_at=timezone.now() - timedelta(minutes=2))
        trip.refresh_from_db()
        blocked = refresh_route(trip)
    assert blocked['status'] == 'CIRCUIT_OPEN' and blocked['retry_after_seconds'] > 0
    assert provider.call_count == 3
    attempts = list(FleetRouteProviderAttempt.objects.filter(tenant=tenant).order_by('requested_at'))
    assert len(attempts) == 3 and all(row.status == 'FAILED' for row in attempts)


def test_route_provider_budget_stops_additional_calls(workspace, monkeypatch):
    from .routing import refresh_route
    tenant,user,client,customer,vehicle,driver,order,trip=workspace
    tenant.settings={"fleet_controls":{"route_eta_enabled":True}};tenant.save()
    trip.tenant=tenant;trip.status="IN_PROGRESS";trip.delivery_at=None;trip.save()
    FleetTripLocation.objects.create(tenant=tenant,trip=trip,reported_by=user,latitude=19.1,longitude=72.9,
        accuracy_m=10,captured_at=timezone.now(),client_event_id=secrets.token_hex(16))
    monkeypatch.setenv("GOOGLE_MAPS_ROUTES_API_KEY","test-only-key")
    monkeypatch.setenv("GOOGLE_ROUTES_DAILY_REQUEST_BUDGET","1")
    class FakeResponse:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self):
            return json.dumps({'routes': [{'duration': '600s', 'distanceMeters': 10000}]}).encode()

    with patch('fleet.routing.urlopen', return_value=FakeResponse()) as provider:
        assert refresh_route(trip)['status'] == 'UPDATED'
        FleetTrip.objects.filter(id=trip.id).update(route_attempted_at=timezone.now() - timedelta(minutes=2))
        trip.refresh_from_db()
        result = refresh_route(trip)
    assert result['status'] == 'BUDGET_EXCEEDED' and result['retry_after_seconds'] > 0
    assert provider.call_count == 1
    assert FleetRouteProviderAttempt.objects.filter(tenant=tenant).count() == 1


def test_open_breakdown_blocks_assignment_and_return_to_service_unblocks(workspace):
    tenant, user, client, customer, vehicle, driver, order, trip = workspace
    repair = FleetMaintenanceRecord.objects.create(
        tenant=tenant,
        vehicle=vehicle,
        category='REPAIR',
        description='Brake repair',
        service_date=timezone.localdate(),
        failure_code='BRAKES',
        breakdown_at=timezone.now() - timedelta(hours=2),
    )
    payload = {'trip_number': 'NEW', 'vehicle_id': str(vehicle.id), 'driver_id': str(driver.id)}
    assert client.post('/api/v1/fleet/trips', payload, format='json').status_code == HTTPStatus.CONFLICT
    assert (
        client.post(
            f'/api/v1/fleet/maintenance/{repair.id}/return-to-service', {'reason': 'Inspection passed'}, format='json'
        ).status_code
        == HTTPStatus.OK
    )
    assert client.post('/api/v1/fleet/trips', payload, format='json').status_code == HTTPStatus.CREATED


def test_vehicle_type_and_capacity_conversion(workspace):
    from .compatibility import load_compatibility

    tenant, user, client, customer, vehicle, driver, order, trip = workspace
    vehicle.capacity = Decimal('10')
    vehicle.capacity_unit = 'TONNE'
    vehicle.vehicle_type = 'TRAILER'
    order.load_quantity = Decimal('9000')
    order.load_unit = 'kg'
    order.required_vehicle_type = 'TRAILER'
    assert load_compatibility(vehicle, order)[0] is True
    order.load_quantity = Decimal('11000')
    assert load_compatibility(vehicle, order)[0] is False
    order.load_quantity = Decimal('9000')
    order.required_vehicle_type = 'REFRIGERATED'
    assert load_compatibility(vehicle, order)[0] is False


def test_whatsapp_webhook_requires_signature_and_does_not_regress_delivery(workspace, monkeypatch):

    tenant, user, client, customer, vehicle, driver, order, trip = workspace
    link = ShipmentAccessLink.objects.create(
        tenant=tenant,
        trip=trip,
        token_hash=hashlib.sha256(b'webhook-test').hexdigest(),
        expires_at=timezone.now() + timedelta(days=1),
    )
    notice = ShipmentNotice.objects.create(
        link=link,
        event_key='status:test',
        delivery_key=hashlib.sha256(b'test-notice').hexdigest(),
        channel='WHATSAPP',
        status='ACCEPTED',
        provider_reference='test-provider-id',
    )
    monkeypatch.setenv('WHATSAPP_APP_SECRET', 'test-secret')
    public = APIClient()
    path = '/api/v1/fleet/public/whatsapp-status'
    payload = {'entry': [{'changes': [{'value': {'statuses': [{'id': 'test-provider-id', 'status': 'delivered'}]}}]}]}
    body = json.dumps(payload).encode()
    assert public.post(path, body, content_type='application/json').status_code == HTTPStatus.FORBIDDEN
    signature = 'sha256=' + hmac.new(b'test-secret', body, hashlib.sha256).hexdigest()
    assert (
        public.post(path, body, content_type='application/json', HTTP_X_HUB_SIGNATURE_256=signature).status_code
        == HTTPStatus.OK
    )
    notice.refresh_from_db()
    assert notice.status == 'DELIVERED'
    payload['entry'][0]['changes'][0]['value']['statuses'][0]['status'] = 'sent'
    body = json.dumps(payload).encode()
    signature = 'sha256=' + hmac.new(b'test-secret', body, hashlib.sha256).hexdigest()
    public.post(path, body, content_type='application/json', HTTP_X_HUB_SIGNATURE_256=signature)
    notice.refresh_from_db()
    assert notice.status == 'DELIVERED'


def test_assigned_reviewer_can_review_and_changed_evidence_reopens_closed_case(workspace, monkeypatch):
    from types import SimpleNamespace

    from rest_framework.response import Response

    from .exceptions import sync_cases

    tenant, user, client, customer, vehicle, driver, order, trip = workspace
    reviewer = User.objects.create_user(username='reviewer', email='reviewer@example.test')
    membership = Membership.objects.create(tenant=tenant, user=reviewer, role='APPROVER')
    signal = {'id': 'fuel:sample', 'kind': 'FUEL_COST_PER_KM_ANOMALY', 'message': 'Cost per km 50', 'amount': '50'}
    monkeypatch.setattr('fleet.views.FleetAlerts.get', lambda self, req: Response({'alerts': [signal]}))
    monkeypatch.setattr('fleet.views.FleetRevenueLeakage.get', lambda self, req: Response({'items': []}))
    request = SimpleNamespace(tenant=tenant, membership=membership, user=reviewer)
    sync_cases(request)
    case = FleetExceptionCase.objects.get(source_key='alert:fuel:sample')
    client.force_authenticate(user=reviewer)
    response = client.patch(
        f'/api/v1/fleet/exceptions/{case.id}',
        {'action': 'dismiss', 'note': 'Receipt checked', 'expected_updated_at': case.updated_at.isoformat()},
        format='json',
    )
    assert response.status_code == HTTPStatus.OK, response.data
    signal['amount'] = '100'
    signal['message'] = 'Cost per km 100'
    sync_cases(request)
    case.refresh_from_db()
    assert case.status == 'OPEN'
    assert AuditLog.objects.filter(
        object_type='FleetExceptionCase', object_id=str(case.id), action='FLEET_EXCEPTION_SOURCE_CHANGED'
    ).exists()


def test_contextual_fuel_signal_requires_matching_vehicle_lane_and_load_history(workspace):
    from .anomalies import contextual_fuel_alerts
    from .models import TripExpenseLine

    tenant, user, client, customer, vehicle, driver, order, trip = workspace
    for index in range(7):
        o = TransportOrder.objects.create(
            tenant=tenant,
            customer=customer,
            order_number=f'FUEL-{index}',
            origin='A',
            destination='B',
            load_quantity=5,
            load_unit='TONNE',
            status='DELIVERED',
        )
        t = FleetTrip.objects.create(
            tenant=tenant,
            trip_number=f'FUEL-{index}',
            vehicle=vehicle,
            driver=driver,
            transport_order=o,
            origin='A',
            destination='B',
            status='APPROVED',
            delivery_at=timezone.now() - timedelta(days=7 - index),
            odometer_start=1000,
            odometer_end=1100,
        )
        TripExpenseLine.objects.create(
            tenant=tenant,
            trip=t,
            category='FUEL',
            description='Fuel',
            amount=1000,
            quantity_litres=30 if index == 6 else 10,
            status='APPROVED',
        )
    signals = contextual_fuel_alerts(tenant)
    assert len(signals) == 1
    assert signals[0]['trip_number'] == 'FUEL-6' and signals[0]['reference_sample_count'] == 6


def test_revenue_review_distinguishes_partial_collection_from_confirmed_bank_reconciliation(workspace):
    from phase3.models import BankStatement, BankTransaction

    from .models import TransportCollection, TransportInvoice

    tenant, user, client, customer, vehicle, driver, order, trip = workspace
    invoice = TransportInvoice.objects.create(
        tenant=tenant,
        customer=customer,
        order=order,
        trip=trip,
        invoice_number='CUSTOMER-1',
        amount=1000,
        status='PARTIALLY_PAID',
    )
    collection = TransportCollection.objects.create(
        tenant=tenant, invoice=invoice, amount=300, method='BANK', reference='BANK-REF'
    )
    statement = BankStatement.objects.create(
        tenant=tenant, filename='bank.csv', content_hash=hashlib.sha256(b'bank-test').hexdigest()
    )
    bank = BankTransaction.objects.create(
        tenant=tenant,
        statement=statement,
        transaction_date=timezone.localdate(),
        description='Collection',
        amount=300,
        fingerprint=hashlib.sha256(b'row-test').hexdigest(),
        transport_collection=collection,
        status='MATCHED',
    )
    first = client.get('/api/v1/fleet/revenue-leakage')
    assert first.status_code == HTTPStatus.OK
    kinds = {row['issue'] for row in first.data['items']}
    assert 'PARTIAL_CUSTOMER_COLLECTION' in kinds and 'COLLECTION_NOT_BANK_RECONCILED' in kinds
    bank.status = 'RECONCILED'
    bank.save()
    second = client.get('/api/v1/fleet/revenue-leakage')
    assert 'COLLECTION_NOT_BANK_RECONCILED' not in {row['issue'] for row in second.data['items']}


def test_real_exception_evidence_collection_is_idempotent_and_assigns_an_owner(workspace):
    tenant, user, client, *_ = workspace
    first = client.post('/api/v1/fleet/exceptions', {}, format='json')
    assert first.status_code == HTTPStatus.OK and first.data['created'] > 0, first.data
    second = client.post('/api/v1/fleet/exceptions', {}, format='json')
    assert second.status_code == HTTPStatus.OK and second.data['created'] == 0, second.data
    assert not FleetExceptionCase.objects.filter(tenant=tenant, owner__isnull=True).exists()


def test_stop_detection_persists_continuous_accurate_samples(workspace):
    from types import SimpleNamespace

    from .routing import distance_to_path, record_motion

    tenant, user, client, customer, vehicle, driver, order, trip = workspace
    start = timezone.now() - timedelta(minutes=16)
    for minute in range(17):
        record_motion(
            trip,
            SimpleNamespace(
                latitude=Decimal('19.1'),
                longitude=Decimal('72.9'),
                accuracy_m=Decimal('10'),
                captured_at=start + timedelta(minutes=minute),
            ),
        )
    assert FleetExceptionCase.objects.filter(tenant=tenant, category='PROLONGED_STOP').count() == 1
    episode = FleetStopEpisode.objects.get(tenant=tenant, trip=trip, ended_at__isnull=True)
    assert episode.sample_count == 17 and episode.exception_case.category == 'PROLONGED_STOP'
    assert distance_to_path((0, 0.5), [(0, 0), (0, 1)]) < 1
    assert distance_to_path((0.03, 0.5), [(0, 0), (0, 1)]) > 2000
