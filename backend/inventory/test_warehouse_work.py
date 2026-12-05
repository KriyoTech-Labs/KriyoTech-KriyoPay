from decimal import Decimal

import pytest
from rest_framework.test import APIClient

from accounts.models import BranchMembership, Membership, User
from fleet.models import FleetCustomer
from tenants.models import Branch, Tenant

from .models import StockBalance, StockMovement

URL = "/api/v1/warehouse/"
pytestmark = pytest.mark.django_db


@pytest.fixture()
def warehouse():
    tenant = Tenant.objects.create(name="Warehouse QA", workspace_key="warehouse-qa")
    branch = tenant.branches.get(is_default=True)
    user = User.objects.create_user(username="warehouse-operator", email="warehouse-operator@example.test")
    membership = Membership.objects.create(user=user, tenant=tenant, role=Membership.Role.STORE, branch_scope_enabled=True)
    BranchMembership.objects.create(membership=membership, branch=branch)
    client = APIClient()
    client.force_authenticate(user=user)
    client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key, HTTP_X_BRANCH=str(branch.pk))

    def setup(code, **values):
        result = client.post(URL + "setup", {"branch": str(branch.pk), "name": code, "code": code, **values}, format="json")
        assert result.status_code == 201, result.data
        return result.data["id"]

    site = setup("SITE", location_type="WAREHOUSE")
    zone = setup("ZONE", location_type="ZONE", parent=site)
    small = setup("A-SMALL", location_type="BIN", parent=zone, max_capacity="2")
    bin_id = setup("B-BULK", location_type="BIN", parent=zone, max_capacity="50")
    receiving = setup("RECV", location_type="RECEIVING", parent=site)
    packing = setup("PACK", location_type="PACKING", parent=site)
    staging = setup("STAGE", location_type="STAGING", parent=site)
    quarantine = setup("HOLD", location_type="QUARANTINE", parent=site)
    sku = setup("SKU1", track_batch_numbers=True, expiry_tracking=True)
    owner = FleetCustomer.objects.create(tenant=tenant, branch=branch, name="Warehouse client")
    return locals()


def request_work(warehouse, kind, reference, lines, owner=True, **overrides):
    body = {"site": warehouse["site"], "kind": kind, "reference": reference, "lines": lines}
    if owner:
        body["client"] = str(warehouse["owner"].pk)
    body.update({
        "INBOUND": {"receiving": warehouse["receiving"]},
        "OUTBOUND": {"packing": warehouse["packing"], "staging": warehouse["staging"]},
        "RETURN": {"receiving": warehouse["quarantine"]},
        "COUNT": {},
        "TRANSFER": {},
    }[kind])
    return warehouse["client"].post(URL + "work", {**body, **overrides}, format="json")


def open_work(warehouse, kind, reference, lines, **kwargs):
    result = request_work(warehouse, kind, reference, lines, **kwargs)
    assert result.status_code == 201, result.data
    return result.data


def step(warehouse, work, action, ok=True, **fields):
    result = warehouse["client"].post(URL + "work/" + work["id"], {"action": action, **fields}, format="json")
    assert result.status_code == (200 if ok else 400), result.data
    return result.data


def bulk_line(warehouse, quantity, **extra):
    return {"item": warehouse["sku"], "batch": "LOT-A", "expiry": "2099-01-01", "quantity": str(quantity), **extra}


def on_hand(warehouse, location):
    total = StockBalance.objects.get(tenant=warehouse["tenant"], client=warehouse["owner"], location=warehouse[location])
    return total.quantity_on_hand


def receive_bulk(warehouse):
    inbound = open_work(warehouse, "INBOUND", "ASN-100", [bulk_line(warehouse, 10, unit_cost="25.00")])
    inbound = step(warehouse, inbound, "receive", lines=[{"id": inbound["lines"][0]["id"], "quantity": "8", "note": "Two units short"}])
    assert inbound["lines"][0]["suggested_bin"] == warehouse["bin_id"]
    return step(warehouse, inbound, "putaway")


def test_full_warehouse_flow_reuses_stock_ledger_and_isolates_client(warehouse):
    inbound = receive_bulk(warehouse)
    assert inbound["status"] == "CLOSED"
    assert inbound["lines"][0]["bin"] == warehouse["bin_id"]
    assert inbound["lines"][0]["inspection_note"] == "Two units short"
    assert on_hand(warehouse, "bin_id") == 8
    assert on_hand(warehouse, "receiving") == 0
    step(warehouse, inbound, "putaway", ok=False)
    assert StockMovement.objects.filter(reference_id=inbound["id"]).count() == 3

    company = open_work(warehouse, "OUTBOUND", "COMPANY", [bulk_line(warehouse, 1, bin=warehouse["bin_id"])], owner=False)
    step(warehouse, company, "pick", ok=False)
    query = {"site": warehouse["site"], "item": warehouse["sku"]}
    assert warehouse["client"].get(URL + "availability", query).data["stock"] == []
    choices = warehouse["client"].get(URL + "availability", {**query, "client": str(warehouse["owner"].pk)}).data["stock"]
    assert [(row["bin"], row["batch"], row["quantity"]) for row in choices] == [(warehouse["bin_id"], "LOT-A", "8.000000")]
    available = warehouse["client"].get(URL + "balances", {"search": "Warehouse client"})
    assert available.status_code == 200
    assert {row["stock_owner"] for row in available.data["results"]} == {"Warehouse client"}

    outbound = open_work(warehouse, "OUTBOUND", "OUT-100", [bulk_line(warehouse, 5, bin=warehouse["bin_id"])])
    step(warehouse, outbound, "dispatch", ok=False, dispatch_reference="WAYBILL")
    outbound = step(warehouse, outbound, "pick")
    assert on_hand(warehouse, "packing") == 5
    packing_rows = warehouse["client"].get(URL + "balances", {"search": "PACK"})
    assert all(Decimal(row["pickable"]) == 0 for row in packing_rows.data["results"])
    outbound = step(warehouse, outbound, "pack", package_count=2)
    outbound = step(warehouse, outbound, "stage")
    assert on_hand(warehouse, "staging") == 5
    outbound = step(warehouse, outbound, "dispatch", dispatch_reference="WAYBILL")
    assert outbound["package_count"] == 2 and outbound["dispatch_reference"] == "WAYBILL"
    assert on_hand(warehouse, "bin_id") == 3
    source = outbound["lines"][0]["id"]
    returned = open_work(warehouse, "RETURN", "RMA-100", [{"origin_line": source, "quantity": "2"}])
    assert request_work(warehouse, "RETURN", "EXCESS", [{"origin_line": source, "quantity": "4"}]).status_code == 400
    assert request_work(warehouse, "RETURN", "WRONG-CLIENT", [{"origin_line": source, "quantity": "1"}], owner=False).status_code == 400
    returned = step(warehouse, returned, "receive")
    assert on_hand(warehouse, "quarantine") == 2
    line = returned["lines"][0]["id"]
    returned = step(warehouse, returned, "inspect", lines=[{"id": line, "disposition": "QUARANTINE", "note": "Awaiting review"}])
    assert returned["status"] == "RECEIVED"
    returned = step(warehouse, returned, "inspect", lines=[{"id": line, "disposition": "RESTOCK", "note": "Cleared for use", "bin": warehouse["bin_id"]}])
    assert returned["status"] == "CLOSED"
    assert on_hand(warehouse, "quarantine") == 0
    assert on_hand(warehouse, "bin_id") == 5
    assert returned["history"][-1]["action"] == "WAREHOUSE_INSPECT"
    lots = warehouse["client"].get(URL + "lots", {"search": "LOT-A"})
    assert [(row["location"], row["quantity"]) for row in lots.data["results"]] == [("B-BULK", "5.000000")]


def test_cycle_count_approval_and_multi_line_pick_are_atomic(warehouse):
    receive_bulk(warehouse)
    count = open_work(warehouse, "COUNT", "CC-100", [bulk_line(warehouse, 0, bin=warehouse["bin_id"])])
    count = step(warehouse, count, "count", lines=[{"id": count["lines"][0]["id"], "quantity": "6"}])
    assert count["lines"][0]["quantity"] == "8.000000"
    pick = open_work(warehouse, "OUTBOUND", "PICK-FAIL", [bulk_line(warehouse, 3, bin=warehouse["bin_id"]), bulk_line(warehouse, 9, bin=warehouse["bin_id"])])
    step(warehouse, pick, "pick", ok=False)
    assert on_hand(warehouse, "bin_id") == 8
    assert not StockMovement.objects.filter(reference_id=pick["id"]).exists()

    pick = open_work(warehouse, "OUTBOUND", "PICK-OK", [bulk_line(warehouse, 1, bin=warehouse["bin_id"])])
    pick = step(warehouse, pick, "pick")
    step(warehouse, count, "approve", ok=False)
    step(warehouse, pick, "cancel")
    assert on_hand(warehouse, "bin_id") == 8
    count = open_work(warehouse, "COUNT", "CC-101", [bulk_line(warehouse, 0, bin=warehouse["bin_id"])])
    count = step(warehouse, count, "count", lines=[{"id": count["lines"][0]["id"], "quantity": "6"}])
    assert step(warehouse, count, "approve")["status"] == "CLOSED"
    assert on_hand(warehouse, "bin_id") == 6


def test_scope_and_read_only_roles_prevent_cross_branch_warehouse_actions(warehouse):
    work = receive_bulk(warehouse)
    tenant, client = warehouse["tenant"], warehouse["client"]
    foreign = Branch.objects.create(tenant=tenant, code="OTHER", name="Other branch")
    result = client.post(URL + "setup", {"branch": str(foreign.pk), "location_type": "WAREHOUSE", "code": "NO", "name": "Forbidden"}, format="json")
    assert result.status_code == 403
    setup = client.get(URL + "setup")
    assert setup.status_code == 200
    assert [str(branch["id"]) for branch in setup.data["branches"]] == [str(warehouse["branch"].pk)]

    auditor = User.objects.create_user(username="warehouse-auditor", email="warehouse-auditor@example.test")
    Membership.objects.create(user=auditor, tenant=tenant, role=Membership.Role.AUDITOR)
    client.force_authenticate(user=auditor)
    assert client.get(URL + "work/" + work["id"]).status_code == 200
    assert client.post(URL + "work/" + work["id"], {"action": "cancel"}, format="json").status_code == 403
    client.credentials(HTTP_X_WORKSPACE=tenant.workspace_key, HTTP_X_BRANCH=str(foreign.pk))
    assert client.get(URL + "work/" + work["id"]).status_code == 404
    assert client.get(URL + "lots").data["count"] == 0


def test_serial_receipt_and_quarantine_for_expired_inbound(warehouse):
    serial_item = warehouse["setup"]("SERIAL", track_serial_numbers=True)
    inbound = open_work(warehouse, "INBOUND", "SERIAL-ASN", [{"item": serial_item, "quantity": "2"}])
    line_id = inbound["lines"][0]["id"]
    step(warehouse, inbound, "receive", ok=False, lines=[{"id": line_id, "quantity": "2", "serials": ["A", "A"]}])
    inbound = step(warehouse, inbound, "receive", lines=[{"id": line_id, "quantity": "2", "serials": ["A", "B"]}])
    assert step(warehouse, inbound, "putaway")["status"] == "CLOSED"
    duplicate = open_work(warehouse, "INBOUND", "SERIAL-DUP", [{"item": serial_item, "quantity": "1", "serials": ["A"]}])
    step(warehouse, duplicate, "receive", ok=False)

    expired = open_work(warehouse, "INBOUND", "EXPIRED", [bulk_line(warehouse, 1, expiry="2020-01-01")])
    expired = step(warehouse, expired, "receive")
    step(warehouse, expired, "putaway", ok=False)
    line_id = expired["lines"][0]["id"]
    expired = step(warehouse, expired, "putaway", lines=[{"id": line_id, "disposition": "QUARANTINE", "note": "Expired on arrival"}])
    assert on_hand(warehouse, "quarantine") == 1
    assert expired["status"] == "RECEIVED"
    assert step(warehouse, expired, "putaway", lines=[{"id": line_id, "disposition": "SCRAP", "note": "Authorized write-off"}])["status"] == "CLOSED"
    assert on_hand(warehouse, "quarantine") == 0


def test_bin_transfer_checks_capacity_and_keeps_stock_owner_and_lot(warehouse):
    receive_bulk(warehouse)
    line = bulk_line(warehouse, 3, bin=warehouse["bin_id"], destination_bin=warehouse["small"])
    too_large = open_work(warehouse, "TRANSFER", "TRANSFER-LARGE", [line])
    step(warehouse, too_large, "transfer", ok=False)
    assert on_hand(warehouse, "bin_id") == 8
    transfer = open_work(warehouse, "TRANSFER", "TRANSFER-OK", [{**line, "quantity": "2"}])
    assert step(warehouse, transfer, "transfer")["status"] == "CLOSED"
    assert on_hand(warehouse, "bin_id") == 6
    assert on_hand(warehouse, "small") == 2
    edit = warehouse["client"].patch(URL + "setup", {"location": warehouse["small"], "name": "Small bin", "max_capacity": "1"}, format="json")
    assert edit.status_code == 400
    edit = warehouse["client"].patch(URL + "setup", {"location": warehouse["small"], "name": "Small bin", "max_capacity": "4"}, format="json")
    assert edit.status_code == 200
