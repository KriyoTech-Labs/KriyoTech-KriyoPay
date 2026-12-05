import csv
from datetime import date, timedelta
from decimal import Decimal
from io import BytesIO, StringIO

from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from openpyxl import load_workbook
from pypdfium2 import PdfDocument
from rest_framework.test import APIClient

from accounts.models import BranchMembership, Membership, User
from admin_console.models import Feature, TenantFeatureOverride
from audit.models import AuditLog
from fleet.models import FleetCustomer
from fleet_billing.models import TransportCollection, TransportCreditNote, TransportInvoice, TransportOrder
from fleet_drivers.models import FleetDriver
from fleet_trips.models import FleetTrip
from fleet_vehicles.models import FleetVehicle
from invoices.models import Invoice
from ledger.models import Account, JournalEntry, JournalEntryLine
from tenants.models import Branch, Tenant

from .intelligence import delivery_projection
from .periods import reporting_dates


class WorkspaceAnalyticsTests(TestCase):
    endpoint = "/api/v1/analytics/overview"

    @classmethod
    def setUpTestData(cls):
        cls.tenant = Tenant.objects.create(name="=1+1", workspace_key="reporting")
        cls.foreign = Tenant.objects.create(name="Other company", workspace_key="other-company")
        cls.branch = Branch.objects.create(tenant=cls.tenant, name="North", code="north")
        cls.other_branch = Branch.objects.create(tenant=cls.tenant, name="South", code="south")
        cls.foreign_branch = Branch.objects.create(tenant=cls.foreign, name="Foreign", code="foreign")
        cls.user = User.objects.create(username="finance", email="finance@example.test")
        cls.membership = Membership.objects.create(tenant=cls.tenant, user=cls.user, role="FINANCE", branch_scope_enabled=True)
        BranchMembership.objects.create(membership=cls.membership, branch=cls.branch)
        cls.today = timezone.localdate()
        for key in ["advanced_reports", "invoice_upload", "approval_workflow", "payment_tracking"]:
            feature, _ = Feature.objects.get_or_create(key=key, defaults={"name": key})
            TenantFeatureOverride.objects.create(tenant=cls.tenant, feature=feature, enabled=True)
        cls.pending = Invoice.objects.create(tenant=cls.tenant, branch=cls.branch, invoice_number="N-123",
                                             status=Invoice.Status.APPROVAL_PENDING, invoice_total=Decimal("150.35"))
        Invoice.objects.create(tenant=cls.tenant, branch=cls.other_branch, invoice_number="S-456", status=Invoice.Status.APPROVAL_PENDING)
        Invoice.objects.create(tenant=cls.foreign, branch=cls.foreign_branch, invoice_number="F-789", status=Invoice.Status.APPROVAL_PENDING)
        cls.ledger(cls.today, cls.branch, "REV", "REVENUE", "1234.56", credit=True)
        cls.ledger(cls.today, cls.branch, "COGS", "COGS", "345.67")
        cls.ledger(cls.today, cls.branch, "DRAFT", "REVENUE", "3000.00", credit=True, status="DRAFT")
        cls.ledger(cls.today - timedelta(days=1), cls.branch, "PREV", "REVENUE", "617.28", credit=True)
        cls.ledger(cls.today, cls.other_branch, "HIDDEN", "REVENUE", "10000.00", credit=True)

    @classmethod
    def ledger(cls, day, branch, code, account_type, amount, credit=False, status="POSTED"):
        account = Account.objects.create(tenant=cls.tenant, branch=branch, code=code, name=code, account_type=account_type,
                                         normal_balance="CREDIT" if credit else "DEBIT")
        entry = JournalEntry.objects.create(tenant=cls.tenant, branch=branch, entry_number=code, date=day, description=code,
                                            period=day.strftime("%Y-%m"), fiscal_year=day.year, status=status)
        JournalEntryLine.objects.create(tenant=cls.tenant, journal_entry=entry, account=account, line_number=1,
                                        credit=Decimal(amount) if credit else 0, debit=0 if credit else Decimal(amount))

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def get(self, **params):
        return self.client.get(self.endpoint, params, HTTP_X_WORKSPACE=self.tenant.workspace_key)

    def test_exact_ledger_totals_prior_period_and_branch_scoped_alerts(self):
        response = self.get(period="today")
        self.assertEqual(response.status_code, 200, response.content)
        data = response.json()
        metrics = {metric["id"]: metric for section in data["sections"] for metric in section["metrics"]}
        self.assertEqual(metrics["ledger_revenue"]["value"], "1234.56")
        self.assertEqual(metrics["ledger_revenue"]["previous"], "617.28")
        self.assertEqual(metrics["ledger_revenue"]["change"], 100.0)
        self.assertEqual(metrics["ledger_expenses"]["value"], "345.67")
        self.assertEqual(metrics["ledger_result"]["value"], "888.89")
        self.assertEqual(metrics["invoice_uploads"]["value"], 1)
        self.assertEqual(data["alerts"][0]["href"], f"/invoices?invoice={self.pending.pk}")
        self.assertEqual(data["branches"], [{"id": str(self.branch.pk), "name": "North"}])
        self.assertIn("no-store", response["Cache-Control"])

    def test_scope_and_filter_validation(self):
        for branch in [self.other_branch, self.foreign_branch]:
            self.assertEqual(self.get(branch=str(branch.pk)).status_code, 403)
        self.assertEqual(self.get(branch="not-a-uuid").status_code, 400)
        self.assertEqual(self.get(period="custom", start="2020-01-01", end="2021-12-30").status_code, 400)
        self.assertEqual(self.client.get(self.endpoint, HTTP_X_WORKSPACE=self.foreign.workspace_key).status_code, 403)
        self.assertEqual(self.get(period="last7", granularity="month", compare="false").json()["previous"], None)

    def test_exports_share_calculations_and_protect_spreadsheet_cells(self):
        csv_response = self.get(period="today", export="csv")
        self.assertEqual(csv_response.status_code, 200)
        rows = list(csv.reader(StringIO(csv_response.content.decode("utf-8-sig"))))
        self.assertIn(["Organization", "'=1+1"], rows)
        self.assertTrue(any(row[:3] == ["Financial analytics", "Ledger net result", "888.89"] for row in rows))
        xlsx = self.get(period="today", export="xlsx")
        workbook = load_workbook(BytesIO(xlsx.content))
        self.assertEqual(workbook["Report"]["B1"].data_type, "s")
        self.assertEqual(workbook["Report"]["B1"].value, "=1+1")
        pdf = PdfDocument(self.get(period="today", export="pdf").content)
        try:
            text = "\n".join(page.get_textpage().get_text_range() for page in pdf)
            self.assertIn("Ledger net result", text)
            self.assertIn("888.89", text)
        finally:
            pdf.close()
        self.assertEqual(AuditLog.objects.filter(tenant=self.tenant, action="ANALYTICS_EXPORTED").count(), 3)

    def test_role_restrictions_and_empty_series(self):
        self.membership.role = "STORE"
        self.membership.save(update_fields=["role"])
        data = self.get(period="yesterday").json()
        self.assertNotIn("finance", {section["id"] for section in data["sections"]})
        invoices = next(section for section in data["sections"] if section["id"] == "invoices")
        self.assertEqual(invoices["metrics"][0]["value"], 0)
        self.assertEqual(invoices["metrics"][0]["change"], None)
        self.assertEqual(self.get(export="csv").status_code, 403)

    def test_customer_balance_ages_collections_and_credits_within_the_branch(self):
        for key in ["fleet_management", "fleet_customer_billing", "fleet_orders", "fleet_trips"]:
            feature, _ = Feature.objects.get_or_create(key=key, defaults={"name": key})
            TenantFeatureOverride.objects.create(tenant=self.tenant, feature=feature)
        customer = FleetCustomer.objects.create(tenant=self.tenant, branch=self.branch, name="Customer A")
        driver = FleetDriver.objects.create(tenant=self.tenant, branch=self.branch, name="Driver A")
        vehicle = FleetVehicle.objects.create(tenant=self.tenant, branch=self.branch, registration_number="KA01AB1234",
                                             normalized_registration="KA01AB1234")
        trip = FleetTrip.objects.create(tenant=self.tenant, branch=self.branch, vehicle=vehicle, driver=driver,
                                        trip_number="T-001", delivery_at=timezone.now(), status="COMPLETED")
        for index, branch in enumerate([self.branch, self.branch, self.other_branch], start=1):
            order = TransportOrder.objects.create(tenant=self.tenant, branch=branch, customer=customer,
                                                  order_number=f"BK-{index}", status="DELIVERED")
            invoice = TransportInvoice.objects.create(tenant=self.tenant, order=order, trip=trip, customer=customer,
                                                        amount="100.00", due_date=self.today - timedelta(days=12),
                                                        status="PARTIALLY_PAID", invoice_number=f"BILL-{index}")
            TransportCollection.objects.create(tenant=self.tenant, invoice=invoice, amount="20.48", currency="INR")
            TransportCreditNote.objects.create(tenant=self.tenant, invoice=invoice, credit_note_number=f"CN-{index}",
                                                amount="79.52" if index == 2 else "10.00")
        response = self.get(period="today")
        self.assertEqual(response.status_code, 200, response.content)
        data = response.json()
        finance = next(section for section in data["sections"] if section["id"] == "finance")
        metrics = {metric["id"]: metric["value"] for metric in finance["metrics"]}
        self.assertEqual(metrics["transport_billed"], "200.00")
        self.assertEqual(metrics["transport_collected"], "40.96")
        self.assertEqual(metrics["customer_overdue"], "69.52")
        self.assertEqual(data["aging"]["series"]["Customer receivables"][2], "69.52")
        self.assertEqual([row["title"] for row in data["alerts"] if row["reason"] == "Customer invoice overdue"], ["BILL-1"])
        self.assertIsNone(data["forecast"])
        invoices = self.client.get("/api/v1/fleet/customer-invoices", HTTP_X_WORKSPACE=self.tenant.workspace_key)
        self.assertEqual(invoices.status_code, 200)
        self.assertEqual({row["invoice_number"] for row in invoices.json()}, {"BILL-1", "BILL-2"})

    def test_financial_year_and_forecast_require_data_and_backtesting(self):
        self.assertEqual(reporting_dates("previous_financial_year", {}, date(2026, 2, 10)),
                         (date(2024, 4, 1), date(2025, 3, 31)))
        self.assertIsNone(delivery_projection([0] * 12, self.today))
        self.assertIsNone(delivery_projection(list(range(2, 14)), self.today))
        projection = delivery_projection([3, 5] * 6, self.today)
        self.assertEqual((projection["low"], projection["estimate"], projection["high"]), (3, 4, 5))

    def test_large_invoice_cohort_preserves_bounded_payload_and_query_count(self):
        with CaptureQueriesContext(connection) as small:
            self.get(period="last7")
        Invoice.objects.bulk_create([
            Invoice(tenant=self.tenant, branch=self.branch, invoice_number=f"BULK-{index}",
                    status=Invoice.Status.APPROVAL_PENDING)
            for index in range(3000)
        ], batch_size=500)
        with CaptureQueriesContext(connection) as large:
            response = self.get(period="last7")
        self.assertLessEqual(len(large), len(small))
        data = response.json()
        invoices = next(section for section in data["sections"] if section["id"] == "invoices")
        uploads = invoices["metrics"][0]
        self.assertEqual(uploads["value"], 3001)
        self.assertEqual(len(uploads["points"]), 7)
        self.assertEqual(len(data["alerts"]), 5)
