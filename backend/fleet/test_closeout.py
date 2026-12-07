from decimal import Decimal
from urllib.error import URLError

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import BranchMembership, Membership, User
from admin_console.models import CompanyProductAccess, Feature, KriyoProduct, TenantFeatureOverride
from audit.models import AuditLog
from tenants.models import Branch, Tenant
from .models import (
    FleetCustomer,
    FleetDriver,
    FleetFollowUp,
    FleetTrip,
    FleetTripManifestItem,
    FleetVehicle,
    TransportInvoice,
    TransportOrder,
    TripDeliveryProof,
    TripExpenseLine,
)
from .tasks import prepare_pending_transport_drafts


@pytest.fixture
def delivery(db):
    tenant = Tenant.objects.create(name='Closeout', workspace_key='closeout')
    owner = User.objects.create_user(username='closeout-owner', email='closeout-owner@example.test')
    Membership.objects.create(tenant=tenant, user=owner, role=Membership.Role.OWNER)
    driver_user = User.objects.create_user(username='closeout-driver', email='closeout-driver@example.test')
    Membership.objects.create(tenant=tenant, user=driver_user, role=Membership.Role.DRIVER)
    driver = FleetDriver.objects.create(tenant=tenant, name='Driver', user=driver_user)
    vehicle = FleetVehicle.objects.create(
        tenant=tenant, registration_number='KA01CC1001', normalized_registration='KA01CC1001'
    )
    customer = FleetCustomer.objects.create(tenant=tenant, name='Freight customer')
    order = TransportOrder.objects.create(
        tenant=tenant,
        customer=customer,
        order_number='ORDER-100',
        origin='A',
        destination='B',
        status=TransportOrder.Status.DELIVERED,
    )
    trip = FleetTrip.objects.create(
        tenant=tenant,
        driver=driver,
        vehicle=vehicle,
        transport_order=order,
        trip_number='TRIP-100',
        status=FleetTrip.Status.APPROVED,
        delivery_at=timezone.now(),
    )
    client = APIClient(HTTP_X_WORKSPACE=tenant.workspace_key)
    client.force_authenticate(owner)
    return tenant, trip, order, client, driver_user


def test_correction_and_scheduled_retry_after_receipt_review(delivery):
    tenant, trip, order, client, _ = delivery
    path = f'/api/v1/fleet/ready-to-bill/{trip.pk}/correction'
    hold = FleetFollowUp.objects.create(
        tenant=tenant, trip=trip, category='MISSING_RECEIPT', description='Fuel receipt missing'
    )
    TripExpenseLine.objects.create(
        tenant=tenant, trip=trip, amount=Decimal('350.00'), status='APPROVED', description='Diesel', category='FUEL'
    )
    assert (
        client.post(
            path, {'receiver_name': 'Receiver', 'reason': 'From the signed delivery sheet'}, format='json'
        ).status_code
        == HTTPStatus.OK
    )
    result = client.post(
        path, {'order_id': str(order.pk), 'agreed_amount': '1200.00', 'reason': 'Confirmed on booking'}, format='json'
    )
    assert result.status_code == HTTPStatus.OK, result.data
    assert 'receipt' in result.data['orders'][0]['reason']
    assert not TransportInvoice.objects.filter(order=order).exists()
    assert prepare_pending_transport_drafts.run()['drafts_created'] == 0
    hold.status = FleetFollowUp.Status.RESOLVED
    hold.save(update_fields=['status'])
    assert prepare_pending_transport_drafts.run()['drafts_created'] == 1
    assert prepare_pending_transport_drafts.run()['drafts_created'] == 0
    invoice = TransportInvoice.objects.get(order=order)
    assert invoice.status == 'DRAFT'
    assert invoice.amount == Decimal('1200.00')
    row = client.get('/api/v1/fleet/ready-to-bill?q=Freight').data['results']['trips'][0]
    assert row['estimated_margin'] == '850.00'
    assert AuditLog.objects.filter(tenant=tenant, action='FLEET_CLOSEOUT_CORRECTED').count() == 2
    blocked = client.post(
        path, {'order_id': str(order.pk), 'agreed_amount': '1300.00', 'reason': 'Changed'}, format='json'
    )
    assert blocked.status_code == HTTPStatus.CONFLICT


def test_scheduled_invoice_drafting_respects_company_product_access(delivery):
    tenant, trip, order, _, _ = delivery
    trip.delivery_signature_name = "Receiver"
    trip.save(update_fields=["delivery_signature_name"])
    order.agreed_amount = Decimal("1200.00")
    order.save(update_fields=["agreed_amount"])
    access = CompanyProductAccess.objects.create(tenant=tenant, product=KriyoProduct.BILL, enabled=False)

    assert prepare_pending_transport_drafts.run()["drafts_created"] == 0
    assert not TransportInvoice.objects.filter(order=order).exists()

    access.enabled = True
    access.save(update_fields=["enabled"])
    assert prepare_pending_transport_drafts.run()["drafts_created"] == 1
    assert TransportInvoice.objects.filter(order=order).exists()


def test_split_shipment_and_workspace_permissions(delivery):
    tenant, trip, order, client, driver_user = delivery
    trip.delivery_signature_name = 'Receiver'
    trip.save(update_fields=['delivery_signature_name'])
    order.agreed_amount = Decimal('1200.00')
    order.save(update_fields=['agreed_amount'])
    other_trip = FleetTrip.objects.create(
        tenant=tenant,
        vehicle=trip.vehicle,
        driver=trip.driver,
        trip_number='SPLIT',
        status=FleetTrip.Status.APPROVED,
        delivery_at=trip.delivery_at,
        delivery_signature_name='Receiver',
    )
    FleetTripManifestItem.objects.create(tenant=tenant, trip=other_trip, order=order, status='DELIVERED')
    path = f'/api/v1/fleet/ready-to-bill/{trip.pk}/prepare'
    result = client.post(path, {}, format='json')
    assert 'split' in result.data['orders'][0]['reason'].lower()
    assert not TransportInvoice.objects.filter(order=order).exists()
    client.force_authenticate(driver_user)
    assert client.get('/api/v1/fleet/ready-to-bill').status_code == HTTPStatus.FORBIDDEN
    assert client.post(path, {}, format='json').status_code == HTTPStatus.FORBIDDEN

    another = Tenant.objects.create(name='Another workspace', workspace_key='another-closeout')
    owner = User.objects.create_user(username='another-closeout-owner', email='another-closeout@example.test')
    Membership.objects.create(tenant=another, user=owner, role=Membership.Role.OWNER)
    outsider = APIClient(HTTP_X_WORKSPACE=another.workspace_key)
    outsider.force_authenticate(owner)
    assert outsider.get('/api/v1/fleet/ready-to-bill').data['count'] == 0
    assert outsider.post(path, {}, format='json').status_code == HTTPStatus.NOT_FOUND


def test_approval_requires_delivery_exception_note_and_issue_rechecks_holds(delivery):
    tenant, trip, order, client, _ = delivery
    trip.status = FleetTrip.Status.SUBMITTED
    trip.delivery_signature_name = 'Receiver'
    trip.save(update_fields=['status', 'delivery_signature_name'])
    order.agreed_amount = Decimal('1200.00')
    order.save(update_fields=['agreed_amount'])
    TripDeliveryProof.objects.create(
        trip=trip, receiver_name='Receiver', damage='Crushed carton', photo_count=0, pdf=b'proof'
    )
    approval = f'/api/v1/fleet/trips/{trip.pk}/approve'
    assert client.post(approval, {}, format='json').status_code == HTTPStatus.BAD_REQUEST
    assert not TransportInvoice.objects.filter(order=order).exists()
    approved = client.post(approval, {'note': 'Customer accepted delivery at the agreed rate.'}, format='json')
    assert approved.status_code == HTTPStatus.OK, approved.data
    invoice = TransportInvoice.objects.get(order=order)
    hold = FleetFollowUp.objects.create(
        tenant=tenant, trip=trip, category='BUDGET_VARIANCE', description='Check corrected diesel receipt'
    )
    issue = f'/api/v1/fleet/customer-invoices/{invoice.pk}/issue'
    assert client.post(issue, {}, format='json').status_code == HTTPStatus.CONFLICT
    correction = f'/api/v1/fleet/ready-to-bill/{trip.pk}/correction'
    resolved = client.post(
        correction,
        {'followup_id': str(hold.pk), 'followup_action': 'resolve', 'reason': 'Checked against the original receipt.'},
        format='json',
    )
    assert resolved.status_code == HTTPStatus.OK, resolved.data
    hold.refresh_from_db()
    assert hold.status == FleetFollowUp.Status.RESOLVED
    assert TransportInvoice.objects.filter(order=order).count() == 1
    assert client.post(issue, {}, format="json").status_code == 200


def test_attention_and_assistant_follow_the_billing_workflow(delivery, monkeypatch):
    tenant, trip, order, client, _ = delivery
    queue = "/api/v1/fleet/ready-to-bill"
    assistant = f"{queue}/{trip.pk}/assistant"
    assert client.get(queue, {"attention": "1"}).data["results"]["trips"][0]["id"] == trip.pk
    explanation = client.get(assistant)
    assert explanation.status_code == 200
    assert [item.get("order_number") for item in explanation.data["evidence"]] == [None, order.order_number]

    prompts = []
    monkeypatch.setenv("NVIDIA_API_KEY", "test-key")
    feature, _ = Feature.objects.get_or_create(key="ai_copilot", defaults={"name": "AI chatbot"})
    override = TenantFeatureOverride.objects.create(tenant=tenant, feature=feature, enabled=True, reason="Test draft generation")

    def generate(self, messages, **kwargs):
        prompts.append(messages)
        return "Hi team, could you check the delivery evidence and agreed freight?"

    monkeypatch.setattr("fleet.ai_services.LLMClient.complete_nvidia_chat", generate)
    draft = client.post(assistant)
    assert draft.status_code == 200 and draft.data["source"] == "nvidia"
    assert trip.trip_number in draft.data["draft"]
    assert trip.trip_number not in str(prompts) and order.order_number not in str(prompts)
    assert not TransportInvoice.objects.filter(order=order).exists()
    assert not FleetFollowUp.objects.filter(trip=trip).exists()

    def unavailable(self, messages, **kwargs):
        raise URLError("unavailable")

    monkeypatch.setattr("fleet.ai_services.LLMClient.complete_nvidia_chat", unavailable)
    fallback = client.post(assistant)
    assert fallback.data["source"] == "template"
    assert "attach proof of delivery" in fallback.data["draft"]
    override.enabled = False
    override.save(update_fields=["enabled"])
    monkeypatch.setattr("fleet.ai_services.LLMClient.complete_nvidia_chat", generate)
    assert client.post(assistant).data["source"] == "template"
    assert len(prompts) == 1

    correction = f"{queue}/{trip.pk}/correction"
    assert client.post(correction, {"receiver_name": "Receiver", "reason": "Delivery record"}, format="json").status_code == 200
    assert client.post(correction, {"order_id": str(order.pk), "agreed_amount": "1200.00", "reason": "Booking"}, format="json").status_code == 200
    assert client.get(assistant).data["evidence"] == []
    invoice = TransportInvoice.objects.get(order=order)
    assert client.post(f"/api/v1/fleet/customer-invoices/{invoice.pk}/issue", {}, format="json").status_code == 200
    assert client.get(queue, {"attention": "1"}).data["count"] == 0
    assert client.post(assistant).status_code == 409


def test_billing_attention_and_assistant_respect_branch_and_manifest(delivery):
    tenant, trip, order, client, driver_user = delivery
    queue = "/api/v1/fleet/ready-to-bill"
    other_branch = Branch.objects.create(tenant=tenant, code="OTHER", name="Other branch")
    owner_membership = Membership.objects.get(tenant=tenant, role=Membership.Role.OWNER)
    owner_membership.branch_scope_enabled = True
    owner_membership.save(update_fields=["branch_scope_enabled"])
    BranchMembership.objects.create(membership=owner_membership, branch=other_branch)
    trip_url = f"{queue}/{trip.pk}/assistant"
    assert client.get(queue, {"attention": "1"}).data["count"] == 0
    assert client.get(trip_url).status_code == 404
    assert client.post(trip_url).status_code == 404
    trip.branch = other_branch
    trip.save(update_fields=["branch"])
    FleetTripManifestItem.objects.create(tenant=tenant, trip=trip, order=order, status="DELIVERED")
    assert client.get(queue, {"attention": "1", "trip_id": trip.pk}).data["count"] == 1
    client.force_authenticate(driver_user)
    assert client.get(trip_url).status_code == 403
    assert client.post(trip_url).status_code == 403
