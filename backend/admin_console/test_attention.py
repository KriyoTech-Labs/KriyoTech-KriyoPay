from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import Invitation, Membership, User
from tenants.models import Tenant
from .models import AdminStaff, InvitationDelivery, Payment, Plan, Subscription
from .test_helpers import authenticate_staff


@pytest.mark.django_db
def test_attention_returns_actionable_records_and_links_to_exact_records():
    user = User.objects.create_user(username="attention-admin", email="attention-admin@example.test")
    staff = AdminStaff.objects.create(user=user, role=AdminStaff.Role.SUPER_ADMIN)
    client = APIClient()
    authenticate_staff(client, staff)
    plan = Plan.objects.create(name="Attention plan", slug="attention-plan")
    due = Tenant.objects.create(name="Past due company", workspace_key="attention-due")
    trial = Tenant.objects.create(name="Trial company", workspace_key="attention-trial")
    outdated = Tenant.objects.create(name="Outdated status", workspace_key="attention-outdated")
    late_trial = Tenant.objects.create(name="Trial beyond window", workspace_key="attention-late-trial")
    now = timezone.now()
    past_due = Subscription.objects.create(tenant=due, plan=plan, status=Subscription.Status.PAST_DUE)
    trial_end = Subscription.objects.create(tenant=trial, plan=plan, status=Subscription.Status.TRIAL, trial_ends_at=now + timedelta(days=2))
    Subscription.objects.create(tenant=outdated, plan=plan, status=Subscription.Status.PAST_DUE)
    Subscription.objects.create(tenant=outdated, plan=plan, status=Subscription.Status.ACTIVE)
    Subscription.objects.create(tenant=late_trial, plan=plan, status=Subscription.Status.TRIAL, trial_ends_at=now + timedelta(days=8))
    payments = [Payment.objects.create(tenant=due, amount=120000, status=Payment.Status.FAILED) for _ in range(5)]
    for index, (role, accepted) in enumerate([(Membership.Role.OWNER, None), (Membership.Role.OWNER, now), (Membership.Role.FINANCE, None)]):
        invitation = Invitation.objects.create(tenant=trial, email=f"attention-{index}@example.test", role=role,
                                               token_hash=f"test-invitation-{index}", expires_at=now + timedelta(days=1), accepted_at=accepted)
        InvitationDelivery.objects.create(invitation=invitation, status=InvitationDelivery.Status.FAILED)
        if index == 0:
            owner_invitation = invitation

    endpoint = "/api/v1/admin/dashboard/attention"
    response = client.get(endpoint)
    assert response.status_code == 200, response.data
    groups = {group["category"]: group for group in response.data["groups"]}
    assert [item["id"] for item in groups["past_due"]["items"]] == [past_due.pk]
    assert [item["id"] for item in groups["trials"]["items"]] == [trial_end.pk]
    assert [item["id"] for item in groups["invitations"]["items"]] == [owner_invitation.pk]
    assert groups["invitations"]["items"][0]["href"].endswith(f"/{trial.pk}#invitation-{owner_invitation.pk}")
    assert groups["payments"]["total"] == 5 and len(groups["payments"]["items"]) == 4
    second = {group["category"]: group for group in client.get(endpoint, {"payments_page": 2}).data["groups"]}
    assert [item["id"] for item in second["payments"]["items"]] == [payments[0].pk]
    assert second["trials"] == groups["trials"]
    assert [str(row["id"]) for row in client.get("/api/v1/admin/subscriptions", {"record": past_due.pk}).data] == [str(past_due.pk)]
    assert [str(row["id"]) for row in client.get("/api/v1/admin/payments", {"record": payments[0].pk}).data["results"]] == [str(payments[0].pk)]

    staff.role = AdminStaff.Role.SUPPORT
    staff.save(update_fields=["role"])
    assert {group["category"] for group in client.get(endpoint).data["groups"]} == {"past_due", "trials"}
    staff.role = AdminStaff.Role.BILLING_ADMIN
    staff.save(update_fields=["role"])
    assert {group["category"] for group in client.get(endpoint).data["groups"]} == {"past_due", "payments", "trials"}
