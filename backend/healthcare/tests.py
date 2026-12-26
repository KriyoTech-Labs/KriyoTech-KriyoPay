import csv
from datetime import timedelta
from io import BytesIO, StringIO

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from openpyxl import Workbook
from rest_framework.test import APIClient

from accounts.models import BranchMembership, Membership, User
from admin_console.models import Feature, TenantFeatureOverride
from invoices.models import Invoice
from inventory.models import StockBalance, StockItem, StockLocation, WarehouseLot, WarehouseWork
from rule_reconciliation.models import RuleResult
from rule_reconciliation.tests_universal import make_invoice, make_po_and_grn, make_vendor
from tenants.models import Branch, Tenant

from .models import HealthcareInvoice, ReportSchedule, RevenueException, ServiceEvent
from .revenue import EXTENDED_FIELDS, IMPORT_FIELDS
from .tasks import generate_due_reports

pytestmark = pytest.mark.django_db
URL = "/api/v1/healthcare/"


def grant(tenant, key):
    feature, _ = Feature.objects.get_or_create(key=key, defaults={"name": key})
    TenantFeatureOverride.objects.create(tenant=tenant, feature=feature, reason="Synthetic test")


def client_for(tenant, role, branch=None, scoped=False):
    username = f"{tenant.workspace_key}-{role}"
    user = User.objects.create_user(username=username, email=f"{username.lower()}@example.test")
    membership = Membership.objects.create(user=user, tenant=tenant, role=role, branch_scope_enabled=scoped)
    if scoped:
        BranchMembership.objects.create(membership=membership, branch=branch)
    client = APIClient()
    client.force_authenticate(user=user)
    client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key, HTTP_X_BRANCH=str(branch.pk) if branch else "")
    return client, user


@pytest.fixture
def workspace():
    tenant = Tenant.objects.create(name="Synthetic hospital", workspace_key="health-qa")
    branch = tenant.branches.get(is_default=True)
    owner, user = client_for(tenant, "OWNER", branch)
    grant(tenant, "healthcare")
    return tenant, branch, owner, user


def event(source_id, billed="0", collected="0", department="diagnostics"):
    return ("qa-his", source_id, department, "2026-11-01", "LAB", "QA-INVOICE" if billed != "0" else "",
            "100.00", billed, collected, "0", "false")


def upload(client, rows, workbook=False, fields=IMPORT_FIELDS):
    if workbook:
        book = Workbook()
        book.active.append(fields)
        for row in rows:
            book.active.append(row)
        buffer = BytesIO()
        book.save(buffer)
        filename, data = "evidence.xlsx", buffer.getvalue()
    else:
        buffer = StringIO()
        writer = csv.writer(buffer)
        writer.writerows([fields, *rows])
        filename, data = "evidence.csv", buffer.getvalue().encode()
    return client.post(URL + "import", {"file": SimpleUploadedFile(filename, data)}, format="multipart")


def extended(row, **evidence):
    columns = dict(zip(IMPORT_FIELDS, row))
    return tuple((columns | evidence).get(field, "") for field in EXTENDED_FIELDS)


def test_advanced_revenue_evidence_and_duplicate_scope(workspace):
    _, _, owner, _ = workspace
    rows = [
        extended(event("first", "100", "80"), charge_group="performed-1", billing_line_id="posted-1"),
        extended(event("second", "100", "80"), charge_group="performed-1", billing_line_id="posted-2",
                 tariff_reference="tariff-1", tariff_total="120", claim_reference="claim-01",
                 claim_expected="100", claim_paid="80", claim_final="true",
                 refund_reference="refund-1", refund_authorized="0", refund_paid="5",
                 receipt_reference="receipt-1", receipt_total="70"),
        extended(event("outside", "100", "80", "pharmacy"), charge_group="performed-1", billing_line_id="posted-3",
                 claim_reference="claim-02", claim_expected="100", claim_paid="80", claim_final="false"),
    ]
    response = upload(owner, rows, fields=EXTENDED_FIELDS)
    assert response.status_code == 201, response.data
    assert response.data["exceptions"] == 6
    findings = dict(RevenueException.objects.filter(event__source_id="second").values_list("code", "difference"))
    assert findings == {"UNDERBILLED": 20, "TARIFF_VARIANCE": 20, "CLAIM_UNDERPAYMENT": 20,
                        "REFUND_VARIANCE": -5, "RECEIPT_VARIANCE": -10, "DUPLICATE_CHARGE": -100}
    assert upload(owner, rows, workbook=True, fields=EXTENDED_FIELDS).data["replayed"] == 3
    repeated_line = extended(event("repeated-line", "100", "80"), charge_group="performed-1", billing_line_id="posted-1")
    assert upload(owner, [repeated_line], fields=EXTENDED_FIELDS).status_code == 400
    assert not ServiceEvent.objects.filter(source_id="repeated-line").exists()
    assert upload(owner, [extended(event("invalid"), claim_reference="unpaired")], fields=EXTENDED_FIELDS).status_code == 400
    assert upload(owner, [event("second", "100", "80")]).status_code == 400
    detail = owner.get(URL + f"exceptions/{RevenueException.objects.get(code='CLAIM_UNDERPAYMENT').pk}")
    assert detail.data["evidence"]["claim_reference"] == "claim-01"
    totals = owner.get(URL + "overview").data["revenue"]
    assert totals["potential"] == "20.00"
    assert totals["claim_potential"] == "20.00"


def test_department_grants_apply_to_objects_imports_procurement_and_exports(workspace):
    tenant, branch, owner, user = workspace
    finance, finance_user = client_for(tenant, "FINANCE", branch)
    member = Membership.objects.get(user=finance_user)
    access_path = URL + f"department-access/{member.pk}"
    grants = {"restricted": True, "grants": [{"branch": branch.pk, "department": "diagnostics"}]}
    assert finance.put(access_path, grants, format="json").status_code == 403
    foreign = Tenant.objects.create(name="Other test organization", workspace_key="health-other-grants")
    foreign_branch = foreign.branches.get(is_default=True)
    assert owner.put(access_path, {"restricted": True, "grants": [
        {"branch": foreign_branch.pk, "department": "diagnostics"},
    ]}, format="json").status_code == 400
    assert owner.put(access_path, grants, format="json").status_code == 204
    assert owner.get(URL + "department-access").data["count"] == 2
    assert finance.get("/api/v1/auth/me").data["healthcare_department_scoped"] is True
    assert upload(owner, [event("accessible"), event("hidden", department="pharmacy")]).status_code == 201
    secondary = Branch.objects.create(tenant=tenant, name="Other campus", code="other")
    owner.credentials(HTTP_X_WORKSPACE=tenant.workspace_key, HTTP_X_BRANCH=str(secondary.pk))
    assert upload(owner, [event("same-department-other-branch")]).status_code == 201
    owner.credentials(HTTP_X_WORKSPACE=tenant.workspace_key, HTTP_X_BRANCH=str(branch.pk))
    assert finance.get(URL + "exceptions?branch=all").data["count"] == 1
    assert upload(finance, [event("allowed-batch"), event("denied-batch", department="pharmacy")]).status_code == 403
    assert not ServiceEvent.objects.filter(source_id="allowed-batch").exists()
    hidden = RevenueException.objects.get(event__source_id="hidden")
    assert finance.get(URL + f"exceptions/{hidden.pk}").status_code == 404
    assert finance.post(URL + f"exceptions/{hidden.pk}", {"status": "UNDER_REVIEW", "version": 1,
                        "evidence_reference": "QA"}, format="json").status_code == 404
    assert finance.get(URL + "overview").data["revenue"]["potential"] == "100.00"
    assert finance.get(URL + "inventory").status_code == 403
    grant(tenant, "po_grn_matching")
    vendor = make_vendor(tenant)
    for number, department in [("visible", "diagnostics"), ("invisible", "pharmacy")]:
        invoice = make_invoice(tenant, user, vendor, invoice_number=number)
        HealthcareInvoice.objects.create(invoice=invoice, department=department)
    assert finance.get(URL + "procurement").data["count"] == 1
    assert finance.get(URL + "procurement?candidates=1").status_code == 403
    purchasing = finance.get(URL + "reports?report=procurement").data
    assert [row[1] for row in purchasing["rows"]] == ["diagnostics"]
    csv_export = finance.get(URL + "reports?report=exceptions&export=csv")
    assert csv_export.status_code == 200
    assert b"diagnostics" in csv_export.content and b"pharmacy" not in csv_export.content
    Invoice.objects.filter(tenant=tenant, invoice_number="visible").update(supplier_name="=1+1")
    suppliers = finance.get(URL + "reports?report=suppliers&export=csv")
    assert suppliers.status_code == 200 and b"'=1+1" in suppliers.content
    assert finance.get(URL + "reports?report=inventory&export=csv").status_code == 403
    pdf_export = finance.get(URL + "reports?report=revenue&export=pdf")
    assert pdf_export.status_code == 200 and pdf_export.content.startswith(b"%PDF-")
    assert owner.put(access_path, {"restricted": True, "grants": []}, format="json").status_code == 204
    assert finance.get(URL + "exceptions").data["count"] == 0
    assert owner.put(access_path, {"restricted": False, "grants": []}, format="json").status_code == 204
    assert finance.get(URL + "exceptions").data["count"] == 2


def test_scheduled_export_uses_current_department_grants_and_owner(workspace):
    tenant, branch, owner, _ = workspace
    finance, user = client_for(tenant, "FINANCE", branch)
    membership = Membership.objects.get(user=user)
    access_path = URL + f"department-access/{membership.pk}"
    assert owner.put(access_path, {"restricted": True, "grants": [
        {"branch": branch.pk, "department": "diagnostics"},
    ]}, format="json").status_code == 204
    today = timezone.localdate().isoformat()
    rows = [list(event("scheduled", "100", "80")), list(event("hidden-scheduled", "100", "80", "pharmacy"))]
    for row in rows:
        row[3] = today
    assert upload(owner, rows).status_code == 201
    created = finance.post(URL + "report-schedules", {"report": "revenue", "interval_days": 7}, format="json")
    assert created.status_code == 201
    pk = created.data["id"]
    generate_due_reports()
    result = ReportSchedule.objects.get(pk=pk)
    assert result.last_run is not None
    endpoint = URL + f"report-schedules/{pk}"
    assert finance.get(endpoint).data["rows"][0][1] == "diagnostics"
    assert finance.get(endpoint + "?export=csv").status_code == 200
    assert owner.get(endpoint).status_code == 404
    assert owner.put(access_path, {"restricted": True, "grants": []}, format="json").status_code == 204
    assert finance.get(endpoint).status_code == 403
    assert finance.get(URL + "report-schedules").data[0]["ready"] is False
    assert finance.delete(endpoint).status_code == 204


def test_import_detect_review_approve_and_recover(workspace):
    tenant, _, owner, _ = workspace
    rows = [event("unbilled"), event("billed", "100.00", "70.00")]
    imported = upload(owner, rows)
    assert imported.status_code == 201, imported.data
    assert imported.data == {"created": 2, "replayed": 0, "exceptions": 1}
    assert upload(owner, rows, workbook=True).data == {"created": 0, "replayed": 2, "exceptions": 0}
    invalid = upload(owner, [event("third"), event("billed", "99")])
    assert invalid.status_code == 400
    assert not ServiceEvent.objects.filter(source_id="third").exists()
    queue = owner.get(URL + "exceptions?department=diagnostics").data["results"]
    assert len(queue) == 1
    assert queue[0]["code"] == "UNBILLED"
    endpoint = URL + f"exceptions/{queue[0]['id']}"

    def transition(client, state, version, **extra):
        return client.post(endpoint, {"status": state, "version": version,
                                     "evidence_reference": f"QA-{state}", **extra}, format="json")

    assert transition(owner, "UNDER_REVIEW", 1).status_code == 200
    assert transition(owner, "CONFIRMED", 1).status_code == 400
    assert transition(owner, "CONFIRMED", 2).status_code == 200
    assert transition(owner, "CORRECTION_APPROVED", 3).status_code == 403
    checker, _ = client_for(tenant, "APPROVER")
    assert transition(checker, "CORRECTION_APPROVED", 3).status_code == 200
    assert transition(owner, "RECOVERY_PENDING", 4).status_code == 200
    assert transition(owner, "RECOVERED", 5, recovered_amount="101").status_code == 400
    assert transition(owner, "RECOVERED", 5, recovered_amount="45").status_code == 200
    assert len(owner.get(endpoint).data["history"]) == 5
    totals = owner.get(URL + "overview?start=2026-11-01&end=2026-11-01").data["revenue"]
    assert totals == {"billed": "100.00", "collected": "70.00", "receivables": "30.00",
                      "potential": "0.00", "confirmed": "100.00", "recovered": "45.00"}


def test_feature_branch_role_and_cross_tenant_isolation(workspace):
    tenant, branch, owner, _ = workspace
    hidden = Branch.objects.create(tenant=tenant, name="Other site", code="other")
    assert upload(owner, [event("visible")]).status_code == 201
    owner.credentials(HTTP_X_WORKSPACE=tenant.workspace_key, HTTP_X_BRANCH=str(hidden.pk))
    assert upload(owner, [event("hidden")]).status_code == 201
    hidden_exception = RevenueException.objects.get(event__source_id="hidden")
    finance, _ = client_for(tenant, "FINANCE", branch, scoped=True)
    assert [row["id"] for row in finance.get(URL + "options?branch=all").data["branches"]] == [branch.pk]
    assert finance.get(URL + "exceptions?branch=all").data["count"] == 1
    assert finance.get(URL + f"exceptions/{hidden_exception.pk}").status_code == 404
    assert finance.get(URL + f"overview?branch={hidden.pk}").status_code == 403
    store, _ = client_for(tenant, "STORE")
    assert store.get(URL + "exceptions").status_code == 403
    other = Tenant.objects.create(name="Other tenant", workspace_key="health-other")
    other_owner, _ = client_for(other, "OWNER")
    assert other_owner.get(URL + "overview").status_code == 403
    grant(other, "healthcare")
    assert other_owner.get(URL + f"exceptions/{hidden_exception.pk}").status_code == 404
    assert other_owner.get(URL + "exceptions").data["count"] == 0


def test_tenant_rule_effective_date_and_tolerance(workspace):
    _, _, owner, _ = workspace
    response = owner.post(URL + "rules", {"code": "UNDERBILLED", "kind": "LAB", "source": "qa-his",
                                          "effective_date": "2026-10-01", "severity": "MEDIUM",
                                          "tolerance": "5.00", "enabled": True}, format="json")
    assert response.status_code == 201, response.data
    assert upload(owner, [event("within", "95"), event("above", "94")]).data["exceptions"] == 1
    row = owner.get(URL + "exceptions").data["results"][0]
    assert row["severity"] == "MEDIUM"
    assert row["difference"] == "6.00"


def test_supplier_reconciliation_uses_erp_checks(workspace):
    tenant, _, owner, user = workspace
    assert owner.get(URL + "procurement").status_code == 403
    grant(tenant, "po_grn_matching")
    vendor = make_vendor(tenant)
    make_po_and_grn(tenant, vendor, received=3)
    invoice = make_invoice(tenant, user, vendor)
    make_invoice(tenant, user, vendor)
    response = owner.post(URL + f"procurement/{invoice.pk}", {"department": "pharmacy"}, format="json")
    assert response.status_code == 201, response.data
    rows = RuleResult.objects.filter(run__reconciliation_id=response.data["id"])
    assert rows.filter(rule_code="DUPLICATE_MATCH", status="FAIL").exists()
    assert rows.filter(rule_code="GRN_THREE_WAY", status="FAIL").exists()
    assert owner.get(URL + "procurement?department=pharmacy").data["count"] == 1


def test_fefo_picks_earliest_safe_stock_and_reports_shortage(workspace):
    tenant, branch, owner, _ = workspace
    today = timezone.localdate()
    item = StockItem.objects.create(tenant=tenant, branch=branch, code="QA-MED", name="Synthetic medicine",
                                    expiry_tracking=True, track_batch_numbers=True, reorder_level=10)

    def location(code, kind, parent=None):
        return StockLocation.objects.create(tenant=tenant, branch=branch, code=code, name=code,
                                            location_type=kind, parent=parent)

    site = location("SITE", "WAREHOUSE")
    bin_location = location("BIN", "BIN", site)
    quarantine = location("HOLD", "QUARANTINE", site)
    packing = location("PACK", "PACKING", site)
    staging = location("STAGE", "STAGING", site)
    balance = StockBalance.objects.create(tenant=tenant, branch=branch, stock_item=item, location=bin_location,
                                          quantity_on_hand=8, average_cost=10)
    held = StockBalance.objects.create(tenant=tenant, branch=branch, stock_item=item, location=quarantine,
                                       quantity_on_hand=4, average_cost=10)
    for row_balance, batch, age, quantity in [(balance, "EXPIRED", 0, 4), (held, "HELD", 1, 4),
                                               (balance, "EARLY", 2, 2), (balance, "LATER", 15, 2)]:
        WarehouseLot.objects.create(balance=row_balance, batch=batch, expiry=today + timedelta(days=age), quantity=quantity)
    snapshot = owner.get(URL + "inventory").data
    assert (snapshot["expired_count"], snapshot["expiring_count"], snapshot["low_count"]) == (1, 3, 1)
    body = {"site": site.pk, "item": item.pk, "packing": packing.pk, "staging": staging.pk,
            "quantity": "5", "reference": "QA-PICK"}
    assert owner.post(URL + "inventory", body, format="json").status_code == 400
    assert not WarehouseWork.objects.exists()
    body["quantity"] = "3"
    picked = owner.post(URL + "inventory", body, format="json")
    assert picked.status_code == 201, picked.data
    work = WarehouseWork.objects.get(pk=picked.data["id"])
    assert work.status == "PICKED"
    assert dict(work.lines.values_list("batch", "quantity")) == {"EARLY": 2, "LATER": 1}
    assert WarehouseLot.objects.get(balance=balance, batch="EXPIRED").quantity == 4
    assert WarehouseLot.objects.get(balance=held, batch="HELD").quantity == 4

