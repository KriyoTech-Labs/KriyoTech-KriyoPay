from datetime import timedelta

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import BranchMembership, Membership, User
from admin_console.models import Feature, TenantFeatureOverride
from approvals.models import ApprovalDelegation, ApprovalStep
from fleet.models import FleetCustomer
from fleet_billing.models import TransportOrder
from notifications.models import Notification
from tenants.models import Branch, Tenant

from .models import Invoice


class WorkspaceCommandCenterTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.workspace = Tenant.objects.create(name="Command Center", workspace_key="command")
        cls.foreign = Tenant.objects.create(name="Other", workspace_key="other-command")
        cls.north = Branch.objects.create(tenant=cls.workspace, name="North", code="N")
        cls.south = Branch.objects.create(tenant=cls.workspace, name="South", code="S")
        cls.foreign_branch = Branch.objects.create(tenant=cls.foreign, name="Elsewhere", code="F")
        cls.user = User.objects.create(username="approver", email="approver@example.test")
        cls.submitter = User.objects.create(username="submitter", email="submitter@example.test")
        cls.membership = Membership.objects.create(tenant=cls.workspace, user=cls.user, role="FINANCE")
        for key in ("invoice_upload", "fleet_management", "fleet_orders", "approval_workflow"):
            feature, _ = Feature.objects.get_or_create(key=key, defaults={"name": key})
            TenantFeatureOverride.objects.create(tenant=cls.workspace, feature=feature, enabled=True)

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(self.user)
        self.headers = {"HTTP_X_WORKSPACE": self.workspace.workspace_key}

    def test_search_bounds_results_and_applies_tenant_branch_and_feature_rules(self):
        self.membership.branch_scope_enabled = True
        self.membership.save(update_fields=["branch_scope_enabled"])
        BranchMembership.objects.create(membership=self.membership, branch=self.north)
        for tenant, branch in ((self.workspace, self.north), (self.workspace, self.south), (self.foreign, self.foreign_branch)):
            customer = FleetCustomer.objects.create(tenant=tenant, branch=branch, name=f"Cargo {branch.code}")
            TransportOrder.objects.create(tenant=tenant, branch=branch, customer=customer, order_number=f"Cargo {branch.code}")
            Invoice.objects.create(tenant=tenant, branch=branch, invoice_number=f"Cargo {branch.code}")
        for index in range(8):
            Invoice.objects.create(tenant=self.workspace, branch=self.north, invoice_number=f"Cargo N-{index}")
        url = "/api/v1/search/workspace"
        response = self.client.get(url, {"q": "cargo"}, **self.headers)
        self.assertEqual(response.status_code, 200)
        records = response.json()["results"]
        self.assertEqual(sum(record["kind"] == "invoice" for record in records), 5)
        self.assertEqual({record["kind"] for record in records}, {"invoice", "order", "customer"})
        self.assertTrue(all("Cargo N" in record["label"] for record in records))
        self.assertEqual(self.client.get(url, {"q": "x"}, **self.headers).status_code, 400)
        self.assertEqual(self.client.get(url, {"q": "cargo"}, HTTP_X_BRANCH=str(self.south.pk), **self.headers).status_code, 403)
        self.assertEqual(self.client.get(url, {"q": "cargo"}, HTTP_X_WORKSPACE=self.foreign.workspace_key).status_code, 403)
        TenantFeatureOverride.objects.filter(tenant=self.workspace, feature__key="fleet_orders").update(enabled=False)
        self.assertEqual({r["kind"] for r in self.client.get(url, {"q": "cargo"}, **self.headers).json()["results"]}, {"invoice"})
        self.membership.role = "FLEET"
        self.membership.save(update_fields=["role"])
        self.assertEqual(self.client.get(url, {"q": "cargo"}, **self.headers).json()["results"], [])

    def test_approval_preview_counts_the_same_eligible_invoices_as_the_queue(self):
        def invoice(number, branch=None, user=None):
            return Invoice.objects.create(tenant=self.workspace, branch=branch or self.north, invoice_number=number,
                                          status=Invoice.Status.APPROVAL_PENDING, uploaded_by=user or self.submitter)

        legacy = invoice("Legacy")
        delegated = invoice("Delegated")
        blocked = invoice("Blocked earlier step")
        invoice("Other branch", self.south)
        own = invoice("Self submitted", user=self.user)
        now = timezone.now()
        ApprovalDelegation.objects.create(tenant=self.workspace, delegator=self.submitter, delegate=self.user,
                                         starts_at=now - timedelta(days=1), ends_at=now + timedelta(days=1))
        ApprovalStep.objects.create(tenant=self.workspace, invoice=delegated, sequence=1, approver=self.submitter)
        ApprovalStep.objects.create(tenant=self.workspace, invoice=blocked, sequence=1, approver_role="OWNER")
        ApprovalStep.objects.create(tenant=self.workspace, invoice=blocked, sequence=2, approver=self.user)
        ApprovalStep.objects.create(tenant=self.workspace, invoice=own, sequence=1, approver=self.user)

        url = "/api/v1/approvals/pending"
        scope = {"HTTP_X_BRANCH": str(self.north.pk), **self.headers}
        preview = self.client.get(url, {"preview": "1"}, **scope).json()
        queue = self.client.get(url, **scope).json()
        expected = {str(legacy.pk), str(delegated.pk)}
        self.assertEqual(preview["count"], 2)
        self.assertEqual({item["id"] for item in preview["results"]}, expected)
        self.assertEqual({item["id"] for item in queue}, expected)

    def test_notification_preview_and_bulk_read_are_recipient_and_tenant_scoped(self):
        first = Notification.objects.create(tenant=self.workspace, recipient=self.user)
        second = Notification.objects.create(tenant=self.workspace, recipient=self.user)
        other_recipient = Notification.objects.create(tenant=self.workspace, recipient=self.submitter)
        other_workspace = Notification.objects.create(tenant=self.foreign, recipient=self.user)
        preview = self.client.get("/api/v1/notifications", {"preview": "1", "limit": 1}, **self.headers).json()
        self.assertEqual([row["id"] for row in preview["results"]], [str(second.pk)])
        self.assertTrue(preview["has_more"])
        ids = [str(item.pk) for item in (first, second, other_recipient, other_workspace)]
        result = self.client.patch("/api/v1/notifications/read", {"ids": ids}, format="json", **self.headers)
        self.assertEqual(result.status_code, 200)
        self.assertEqual(set(Notification.objects.filter(read_at__isnull=False).values_list("pk", flat=True)), {first.pk, second.pk})
