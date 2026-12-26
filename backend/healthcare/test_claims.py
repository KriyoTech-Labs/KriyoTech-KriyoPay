from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone

from accounts.models import Membership
from ledger.models import Account, FiscalPeriod, JournalEntry
from ledger.services import create_journal_entry, get_account_balance
from tenants.models import Tenant

from .claim_models import InsuranceClaim
from .tests import client_for, grant, workspace  # noqa: F401

pytestmark = pytest.mark.django_db
URL = "/api/v1/healthcare/insurance/"


def post(client, path, data, expected=201):
    response = client.post(URL + path, data, format="json")
    assert response.status_code == expected, response.data
    return response.data


def action(client, claim, version, name, **fields):
    return post(client, f"claims/{claim}", {"version": version, "action": name, **fields}, expected=200)


def setup_claim(workspace, **overrides):
    tenant, branch, owner, user = workspace
    grant(tenant, "healthcare_claims")
    insurer = post(owner, "providers", {"code": "test-payer", "name": "Synthetic payer", "kind": "INSURER"})
    tpa = post(owner, "providers", {"code": "test-tpa", "name": "Synthetic administrator", "kind": "TPA"})
    today = timezone.localdate()
    policy = post(owner, "policies", {
        "insurer": insurer["id"], "tpa": tpa["id"], "member_reference": "DEMO-MEMBER",
        "policy_reference": "DEMO-POLICY", "valid_from": today - timedelta(days=365),
        "valid_until": today + timedelta(days=365), "department": "diagnostics", "preauthorization_required": True,
    })
    data = {"policy": policy["id"], "source_reference": "DEMO-CLAIM", "service_date": today - timedelta(days=200),
            "billed_amount": "125.00", "contractual_deduction": "25.00", "claimed_amount": "100.00"}
    claim = post(owner, "claims", data | overrides)
    return claim["id"], policy["id"]


def ready_claim(workspace):
    _, _, owner, _ = workspace
    claim, policy = setup_claim(workspace, evidence={"invoice": "QA-INV", "service": "QA-SERVICE"},
                                preauthorization_reference="QA-AUTH", preauthorized_amount="100")
    post(owner, f"policies/{policy}/verify", {"verification_reference": "QA-COVERAGE"}, expected=200)
    validated = action(owner, claim, 1, "VALIDATE")
    assert validated["status"] == "READY"
    return claim


def ledger_accounts(tenant, branch):
    cash = Account.objects.create(tenant=tenant, branch=branch, code="1001", name="QA receipts",
                                  account_type="ASSET", normal_balance="DEBIT")
    ar = Account.objects.create(tenant=tenant, branch=branch, code="1201", name="QA insurer receivables",
                                account_type="ASSET", normal_balance="DEBIT")
    return cash, ar


def receipt_body(cash, ar, version, reference, amount, **extra):
    return {"version": version, "reference": reference, "amount": str(amount), "received_on": timezone.localdate(),
            "cash_account_id": cash.pk, "receivable_account_id": ar.pk, **extra}


def test_claim_review_resubmission_partial_settlement_and_finance_posting(workspace):
    tenant, branch, owner, _ = workspace
    finance, finance_user = client_for(tenant, "FINANCE", branch)
    claim, policy = setup_claim(workspace)
    endpoint = f"claims/{claim}"
    checks = action(owner, claim, 1, "VALIDATE")
    assert checks["status"] == "DRAFT"
    assert {row["rule_code"] for row in checks["checks"] if row["status"] == "FAIL"} == {
        "COVERAGE_VERIFIED", "REQUIRED_EVIDENCE", "PREAUTHORIZATION",
    }
    post(owner, f"policies/{policy}/verify", {"verification_reference": "COVERAGE-QA"}, expected=200)
    edit = {"version": 2, "source_reference": "DEMO-CLAIM", "service_date": timezone.localdate() - timedelta(days=200),
            "billed_amount": "125", "contractual_deduction": "25", "claimed_amount": "100",
            "preauthorization_reference": "AUTH-QA", "preauthorized_amount": "100",
            "evidence": {"invoice": "INV-QA", "service": "SERVICE-QA"}}
    assert owner.put(URL + endpoint, edit, format="json").status_code == 200
    assert action(owner, claim, 3, "VALIDATE")["status"] == "READY"
    first = timezone.localdate() - timedelta(days=45)
    assert action(owner, claim, 4, "SUBMIT", reference="SUB-1", submitted_on=first)["status"] == "SUBMITTED"
    assert action(owner, claim, 5, "REJECT", reference="REMIT-REJECTED", reason="DOCUMENTS")["status"] == "REJECTED"
    assert action(owner, claim, 6, "VALIDATE")["status"] == "READY"
    post(owner, endpoint, {"version": 7, "action": "SUBMIT", "reference": "SUB-1"}, expected=400)
    assert action(owner, claim, 7, "SUBMIT", reference="SUB-2")["status"] == "SUBMITTED"

    cash, ar = ledger_accounts(tenant, branch)
    draft = post(owner, endpoint + "/settlements", receipt_body(cash, ar, 8, "RECEIPT-1", 40))
    entry = JournalEntry.objects.get(pk=draft["journal"])
    assert entry.status == "DRAFT"
    assert owner.get(URL + endpoint).data["outstanding"] == "100.00"
    approve_url = endpoint + f"/settlements/{draft['id']}"
    post(owner, approve_url, {"version": 9}, expected=403)
    response = post(finance, approve_url, {"version": 9}, expected=200)
    assert response["status"] == "RECONCILED"
    entry.refresh_from_db()
    assert (entry.status, entry.posted_by) == ("POSTED", finance_user)
    assert get_account_balance(cash)["amount"] == Decimal("40.00")
    partial = owner.get(URL + endpoint).data
    submissions = [row for row in partial["history"] if row["action"] == "SUBMIT"]
    assert submissions[-1]["detail"]["submitted_evidence"]["references"]["invoice"] == "INV-QA"
    assert (partial["status"], partial["received"], partial["outstanding"], partial["first_submitted_on"]) == (
        "PARTIAL", "40.00", "60.00", first,
    )
    aging = owner.get(URL + "aging").data
    assert aging["buckets"][1] == {"label": "31–60", "count": 1, "outstanding": "60.00"}

    # Match a receipt already posted through ERP accounting. A short final payment stays open.
    journal = create_journal_entry(tenant, branch, timezone.localdate(), "Synthetic receipt", "RECEIPT-2", [
        {"account": cash, "debit": Decimal("50"), "department": "diagnostics"},
        {"account": ar, "credit": Decimal("50"), "department": "diagnostics"},
    ], created_by=finance_user)
    journal.post(finance_user)
    final = post(owner, endpoint + "/settlements", receipt_body(
        cash, ar, 10, "RECEIPT-2", 50, journal_id=journal.pk, final=True, reported_deduction="35",
    ))
    final_result = post(finance, endpoint + f"/settlements/{final['id']}", {"version": 11}, expected=200)
    assert {row["rule_code"] for row in final_result["checks"] if row["status"] == "WARN"} == {
        "FINAL_REMITTANCE", "CONTRACTUAL_DEDUCTION",
    }
    data = owner.get(URL + endpoint).data
    assert (data["status"], data["received"], data["outstanding"]) == ("SHORT_PAID", "90.00", "10.00")
    assert JournalEntry.objects.filter(tenant=tenant, status="POSTED").count() == 2
    supplemental = post(owner, endpoint + "/settlements", receipt_body(
        cash, ar, 12, "RECEIPT-3", 10, final=True, reported_deduction="25",
    ))
    reconciled = post(finance, endpoint + f"/settlements/{supplemental['id']}", {"version": 13}, expected=200)
    assert all(row["status"] == "PASS" for row in reconciled["checks"])
    assert owner.get(URL + endpoint).data["status"] == "SETTLED"


def test_claim_access_and_mismatched_or_unposted_receipt(workspace):
    tenant, branch, owner, user = workspace
    assert owner.get(URL + "claims").status_code == 403
    claim = ready_claim(workspace)
    action(owner, claim, 2, "SUBMIT", reference="SUB-1")
    department_user, department_actor = client_for(tenant, "FINANCE", branch, scoped=True)
    approver, _ = client_for(tenant, "APPROVER", branch)
    member = Membership.objects.get(user=department_actor)
    grant_url = f"/api/v1/healthcare/department-access/{member.pk}"
    assert owner.put(grant_url, {"restricted": True, "grants": []}, format="json").status_code == 204
    assert department_user.get(URL + f"claims/{claim}").status_code == 404
    assert department_user.get(URL + "aging").data["buckets"][0]["count"] == 0
    assert owner.put(grant_url, {"restricted": True, "grants": [{"branch": branch.pk, "department": "diagnostics"}]},
                     format="json").status_code == 204
    assert department_user.get(URL + f"claims/{claim}").status_code == 200
    foreign = Tenant.objects.create(name="Other claims QA", workspace_key="other-claims-qa")
    other, _ = client_for(foreign, "OWNER")
    grant(foreign, "healthcare")
    grant(foreign, "healthcare_claims")
    assert other.get(URL + f"claims/{claim}").status_code == 404
    cash, ar = ledger_accounts(tenant, branch)
    day = timezone.localdate()
    lines = [{"account": cash, "debit": Decimal(100), "department": "other-department"},
             {"account": ar, "credit": Decimal(100), "department": "other-department"}]
    journal = create_journal_entry(tenant, branch, day, "Wrong department", "QA-MISMATCH", lines, created_by=user)
    post(owner, f"claims/{claim}/settlements", receipt_body(cash, ar, 3, "QA-MISMATCH", 100, journal_id=journal.pk), expected=400)
    journal.post(user)
    post(owner, f"claims/{claim}/settlements", receipt_body(cash, ar, 3, "QA-MISMATCH", 100, journal_id=journal.pk), expected=400)
    draft = post(owner, f"claims/{claim}/settlements", receipt_body(cash, ar, 3, "QA-FULL", 100, final=True, reported_deduction="25"))
    endpoint = f"claims/{claim}/settlements/{draft['id']}"
    post(approver, endpoint, {"version": 4}, expected=403)
    period = FiscalPeriod.objects.create(tenant=tenant, branch=branch, name="Closed QA",
                                         period_start=day, period_end=day, fiscal_year=day.year, status="CLOSED")
    post(department_user, endpoint, {"version": 4}, expected=400)
    assert JournalEntry.objects.get(pk=draft["journal"]).status == "DRAFT"
    period.status = "OPEN"
    period.save(update_fields=["status"])
    assert post(department_user, endpoint, {"version": 4}, expected=200)["status"] == "RECONCILED"
    assert owner.get(URL + f"claims/{claim}").data["status"] == "SETTLED"
    assert owner.get(URL + "aging").data["buckets"][0]["outstanding"] == "0.00"
    assert InsuranceClaim.objects.get(pk=claim).first_submitted_on == day

