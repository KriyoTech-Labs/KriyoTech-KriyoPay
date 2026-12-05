import csv
import io
from datetime import datetime

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import Membership, User
from fleet.models import FleetCustomer, FleetDriver, FleetTrip, FleetVehicle, TripProfitabilitySummary
from tenants.models import Tenant

from .models import AdminAuditLog, AdminStaff, Feature, Plan, PlanFeature, Subscription
from .test_helpers import authenticate_staff


@pytest.fixture
def product_workspace(db):
    staff_user = User.objects.create_user(username="product-super-admin", email="product-super-admin@example.test")
    staff = AdminStaff.objects.create(user=staff_user, role=AdminStaff.Role.SUPER_ADMIN)
    admin = APIClient()
    authenticate_staff(admin, staff)
    tenant = Tenant.objects.create(name="Product access test", workspace_key="product-access-test")
    plan = Plan.objects.create(name="Product testing plan", slug="product-test")
    Subscription.objects.create(tenant=tenant, plan=plan, status=Subscription.Status.ACTIVE)
    for key in ("fleet_management", "fleet_reports", "fleet_customer_billing", "fleet_fuel"):
        feature, _ = Feature.objects.get_or_create(key=key, defaults={"name": key})
        PlanFeature.objects.create(plan=plan, feature=feature, enabled=True)
    owner = User.objects.create_user(username="product-workspace-owner", email="product-workspace-owner@example.test")
    Membership.objects.create(user=owner, tenant=tenant, role=Membership.Role.OWNER)
    workspace = APIClient()
    workspace.force_authenticate(user=owner)
    workspace.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    return admin, workspace, staff, tenant, plan


def test_product_defaults_company_overrides_and_inheritance(product_workspace):
    admin, workspace, _, tenant, plan = product_workspace
    plan_url = f"/api/v1/admin/plans/{plan.pk}/products"
    company_url = f"/api/v1/admin/companies/{tenant.pk}/products"
    assert all(item["enabled"] for item in admin.get(plan_url).data.values())
    assert admin.patch(plan_url, {"product": "kriyobill", "enabled": False}, format="json").status_code == 200
    products = workspace.get("/api/v1/auth/me").data["entitlements"]["products"]
    assert products["kriyobill"] == {"enabled": False, "source": "plan"}
    assert products["kriyocollect"]["enabled"] is True
    assert workspace.get("/api/v1/fleet/ready-to-bill").status_code == 403
    assert workspace.get("/api/v1/fleet/customer-invoices").status_code == 200
    assert workspace.post("/api/v1/fleet/customer-invoices", {}, format="json").status_code == 403

    override = admin.patch(company_url, {"product": "kriyobill", "enabled": True}, format="json")
    assert override.data["kriyobill"] == {"enabled": True, "source": "company"}
    assert workspace.get("/api/v1/fleet/ready-to-bill").status_code == 200
    restored = admin.patch(company_url, {"product": "kriyobill", "enabled": None}, format="json")
    assert restored.data["kriyobill"] == {"enabled": False, "source": "plan"}
    assert workspace.get("/api/v1/fleet/ready-to-bill").status_code == 403
    other = Tenant.objects.create(name="Another company", workspace_key="other-product-company")
    Subscription.objects.create(tenant=other, plan=plan, status=Subscription.Status.ACTIVE)
    assert admin.get(f"/api/v1/admin/companies/{other.pk}/products").data["kriyobill"] == {"enabled": False, "source": "plan"}
    assert AdminAuditLog.objects.filter(action="COMPANY_PRODUCT_ACCESS_CHANGED", tenant=tenant).count() == 2
    assert AdminAuditLog.objects.filter(action="PLAN_PRODUCT_ACCESS_CHANGED").count() == 1
    assert PlanFeature.objects.filter(plan=plan, enabled=True).count() == 4


def test_shared_report_and_collection_actions_are_gated_independently(product_workspace):
    admin, workspace, _, tenant, _ = product_workspace
    company_url = f"/api/v1/admin/companies/{tenant.pk}/products"
    report_url = "/api/v1/fleet/trips/report"
    collection_url = "/api/v1/fleet/customer-invoices/collection-accounts"

    assert admin.patch(company_url, {"product": "kriyoroute", "enabled": False}, format="json").status_code == 200
    report = workspace.get(report_url)
    assert report.status_code == 200 and "by_route" not in report.data and "by_cost_category" in report.data
    assert admin.patch(company_url, {"product": "kriyobudget", "enabled": False}, format="json").status_code == 200
    assert workspace.get(report_url).status_code == 403
    assert workspace.get("/api/v1/fleet/fuel").status_code == 200
    assert workspace.put("/api/v1/fleet/fuel", {}, format="json").status_code == 403
    assert admin.patch(company_url, {"product": "kriyoroute", "enabled": True}, format="json").status_code == 200
    report = workspace.get(report_url)
    assert report.status_code == 200 and "by_route" in report.data and "by_cost_category" not in report.data

    assert admin.patch(company_url, {"product": "kriyocollect", "enabled": False}, format="json").status_code == 200
    assert workspace.get(collection_url).status_code == 403
    assert workspace.get("/api/v1/fleet/customer-invoices").status_code == 200
    assert workspace.get("/api/v1/fleet/ready-to-bill").status_code == 200
    assert admin.patch(company_url, {"product": "kriyoverify", "enabled": False}, format="json").status_code == 200
    assert workspace.get("/api/v1/invoices/").status_code == 403
    assert workspace.get("/api/v1/fleet/ar/contracts").status_code == 403


def test_profitability_endpoints_follow_kriyoroute_plan_and_company_settings(product_workspace):
    admin, workspace, _, tenant, plan = product_workspace
    plan_url = f"/api/v1/admin/plans/{plan.pk}/products"
    company_url = f"/api/v1/admin/companies/{tenant.pk}/products"
    fleet = "/api/v1/fleet"
    customer = FleetCustomer.objects.create(tenant=tenant, name="Profitability customer")
    driver = FleetDriver.objects.create(tenant=tenant, name="Profitability driver")
    vehicle = FleetVehicle.objects.create(tenant=tenant, registration_number="MH01AA1234", capacity=10)
    trip = FleetTrip.objects.create(tenant=tenant, trip_number="ROUTE-1", driver=driver, vehicle=vehicle)
    TripProfitabilitySummary.objects.create(
        tenant=tenant, trip=trip, vehicle=vehicle, driver=driver, customer=customer, is_finalized=True,
        period_start=timezone.localdate(), period_end=timezone.localdate(),
    )
    trip_id = trip.pk
    read_paths = (
        f"{fleet}/profitability", f"{fleet}/profitability/aggregate", f"{fleet}/cost-centers",
        f"{fleet}/trips/{trip_id}/profitability", f"{fleet}/billing/trips/{trip_id}/profitability",
        f"{fleet}/billing/cost-centers",
    )
    write_paths = (
        f"{fleet}/trips/{trip_id}/profitability/finalize", f"{fleet}/billing/trips/{trip_id}/profitability",
        f"{fleet}/billing/trips/{trip_id}/profitability/finalize",
        f"{fleet}/billing/trips/{trip_id}/profitability/calculate", f"{fleet}/billing/cost-centers",
    )

    assert admin.patch(plan_url, {"product": "kriyoroute", "enabled": False}, format="json").status_code == 200
    for path in read_paths:
        response = workspace.get(path)
        assert response.status_code == 403 and "Kriyo product" in str(response.data), path
    for path in write_paths:
        response = workspace.post(path, {}, format="json")
        assert response.status_code == 403 and "Kriyo product" in str(response.data), path
    shared = workspace.get(f"{fleet}/trips/report")
    assert shared.status_code == 200 and "by_route" not in shared.data and "by_cost_category" in shared.data

    assert admin.patch(company_url, {"product": "kriyoroute", "enabled": True}, format="json").status_code == 200
    for path in (f"{fleet}/profitability", f"{fleet}/cost-centers", f"{fleet}/billing/cost-centers"):
        assert workspace.get(path).status_code == 200, path
    for path in (f"{fleet}/trips/{trip_id}/profitability", f"{fleet}/billing/trips/{trip_id}/profitability"):
        response = workspace.get(path)
        assert response.status_code == 200, response.data

    assert admin.patch(company_url, {"product": "kriyoroute", "enabled": None}, format="json").status_code == 200
    assert workspace.get(f"{fleet}/profitability").status_code == 403
    assert admin.patch(plan_url, {"product": "kriyoroute", "enabled": True}, format="json").status_code == 200
    assert admin.patch(company_url, {"product": "kriyoroute", "enabled": False}, format="json").status_code == 200
    assert workspace.get(f"{fleet}/profitability").status_code == 403


def test_product_settings_require_super_admin_and_strict_values(product_workspace):
    admin, _, staff, tenant, plan = product_workspace
    plan_url = f"/api/v1/admin/plans/{plan.pk}/products"
    company_url = f"/api/v1/admin/companies/{tenant.pk}/products"
    for payload in ({"product": "unknown", "enabled": True}, {"product": "kriyobill", "enabled": "false"},
                    {"product": "kriyobill", "enabled": None}):
        assert admin.patch(plan_url, payload, format="json").status_code == 400
    staff.role = AdminStaff.Role.ADMIN
    staff.save(update_fields=["role"])
    assert admin.patch(company_url, {"product": "kriyobill", "enabled": False}, format="json").status_code == 403


def test_admin_lists_show_plan_defaults_and_effective_company_access(product_workspace):
    admin, _, staff, tenant, plan = product_workspace
    plan_url = f"/api/v1/admin/plans/{plan.pk}/products"
    company_url = f"/api/v1/admin/companies/{tenant.pk}/products"
    assert admin.patch(plan_url, {"product": "kriyoroute", "enabled": False}, format="json").status_code == 200
    assert admin.patch(company_url, {"product": "kriyoroute", "enabled": True}, format="json").status_code == 200
    assert admin.patch(company_url, {"product": "kriyobill", "enabled": False}, format="json").status_code == 200

    plan_row = next(row for row in admin.get("/api/v1/admin/plans").data if str(row["id"]) == str(plan.pk))
    company_row = next(row for row in admin.get("/api/v1/admin/companies").data["results"] if str(row["id"]) == str(tenant.pk))
    assert plan_row["products"] == admin.get(plan_url).data
    assert company_row["products"] == admin.get(company_url).data
    assert plan_row["products"]["kriyoroute"] == {"enabled": False, "source": "plan"}
    assert company_row["products"]["kriyoroute"] == {"enabled": True, "source": "company"}
    assert company_row["products"]["kriyobill"] == {"enabled": False, "source": "company"}

    staff.role = AdminStaff.Role.ADMIN
    staff.save(update_fields=["role"])
    assert "products" not in admin.get("/api/v1/admin/plans").data[0]
    assert "products" not in admin.get("/api/v1/admin/companies").data["results"][0]


def test_company_detail_subscription_and_product_sources_use_the_latest_plan(product_workspace):
    admin, _, _, tenant, _ = product_workspace
    plan = Plan.objects.create(name="New subscription plan", slug="new-product-plan")
    latest = Subscription.objects.create(tenant=tenant, plan=plan, status=Subscription.Status.PAST_DUE)
    assert admin.patch(f"/api/v1/admin/plans/{plan.pk}/products", {"product": "kriyobill", "enabled": False}, format="json").status_code == 200
    assert admin.patch(f"/api/v1/admin/companies/{tenant.pk}/products", {"product": "kriyobudget", "enabled": False}, format="json").status_code == 200

    response = admin.get(f"/api/v1/admin/companies/{tenant.pk}")
    assert response.status_code == 200, response.data
    assert str(response.data["subscriptions"][0]["id"]) == str(latest.pk)
    assert response.data["subscriptions"][0]["status"] == "PAST_DUE"
    products = response.data["entitlements"]["products"]
    assert len(products) == 5
    assert products["kriyobill"] == {"enabled": False, "source": "plan"}
    assert products["kriyobudget"] == {"enabled": False, "source": "company"}
    assert products["kriyocollect"] == {"enabled": True, "source": "default"}


def test_company_product_filter_resolves_overrides_before_pagination(product_workspace):
    admin, _, staff, tenant, plan = product_workspace
    tenant.name = "A Logistics"
    tenant.save(update_fields=["name"])
    product = "kriyoroute"
    admin.patch(f"/api/v1/admin/plans/{plan.pk}/products", {"product": product, "enabled": False}, format="json")
    enabled = Tenant.objects.create(name="B Logistics", workspace_key="product-filter-enabled")
    Subscription.objects.create(tenant=enabled, plan=plan, status=Subscription.Status.ACTIVE)
    admin.patch(f"/api/v1/admin/companies/{enabled.pk}/products", {"product": product, "enabled": True}, format="json")
    default = Tenant.objects.create(name="C Logistics", workspace_key="product-filter-default")
    other_plan = Plan.objects.create(name="Other product plan", slug="other-product-plan")
    disabled = Tenant.objects.create(name="D Logistics", workspace_key="product-filter-disabled")
    Subscription.objects.create(tenant=disabled, plan=other_plan, status=Subscription.Status.ACTIVE)
    admin.patch(f"/api/v1/admin/companies/{disabled.pk}/products", {"product": product, "enabled": False}, format="json")

    base = "/api/v1/admin/companies"
    first = admin.get(base, {"product": product, "page_size": 1})
    assert first.status_code == 200, first.data
    assert first.data["total"] == 2 and first.data["pages"] == 2
    assert [row["id"] for row in first.data["results"]] == [str(enabled.pk)]
    second = admin.get(base, {"product": product, "page_size": 1, "page": 2})
    assert [row["id"] for row in second.data["results"]] == [str(default.pk)]
    assert admin.get(base, {"product": product, "q": "A Logistics"}).data["total"] == 0
    assert admin.get(base, {"product": "unknown"}).status_code == 400

    staff.role = AdminStaff.Role.ADMIN
    staff.save(update_fields=["role"])
    assert admin.get(base, {"product": product}).status_code == 403


def test_company_list_and_csv_use_the_same_filters_and_export_all_matching_pages(product_workspace):
    admin, _, staff, tenant, plan = product_workspace
    tenant.name = "=A Logistics"
    tenant.save(update_fields=["name"])
    other_plan = Plan.objects.create(name="Other plan", slug="company-export-other")
    for name, workspace, selected_plan, status, created_at in [
        ("=A Logistics", tenant.workspace_key, None, None, "2026-12-04T18:30:00+00:00"),
        ("B Logistics", "company-export-b", plan, "ACTIVE", "2026-12-05T18:29:59+00:00"),
        ("C Logistics", "company-export-c", plan, "ACTIVE", "2026-12-05T18:30:00+00:00"),
        ("D Logistics", "company-export-d", other_plan, "ACTIVE", "2026-12-05T12:00:00+00:00"),
        ("E Logistics", "company-export-e", plan, "TRIAL", "2026-12-05T12:00:00+00:00"),
        ("F Services", "company-export-f", plan, "ACTIVE", "2026-12-05T12:00:00+00:00"),
        ("G Logistics", "company-export-g", plan, "ACTIVE", "2026-12-05T12:00:00+00:00"),
    ]:
        if selected_plan is None:
            company = tenant
        else:
            company = Tenant.objects.create(name=name, workspace_key=workspace)
            Subscription.objects.create(tenant=company, plan=selected_plan, status=status)
        Tenant.objects.filter(pk=company.pk).update(created_at=datetime.fromisoformat(created_at))
        if workspace == "company-export-g":
            admin.patch(f"/api/v1/admin/companies/{company.pk}/products", {"product": "kriyoroute", "enabled": False}, format="json")
    changed = Tenant.objects.create(name="H Logistics", workspace_key="company-export-h")
    Tenant.objects.filter(pk=changed.pk).update(created_at=datetime.fromisoformat("2026-12-05T12:00:00+00:00"))
    Subscription.objects.create(tenant=changed, plan=plan, status=Subscription.Status.ACTIVE)
    Subscription.objects.create(tenant=changed, plan=other_plan, status=Subscription.Status.TRIAL)

    url = "/api/v1/admin/companies"
    filters = {"q": "Logistics", "status": "ACTIVE", "plan": str(plan.pk), "product": "kriyoroute",
               "created_from": "2026-12-05", "created_to": "2026-12-05", "page_size": 1}
    first = admin.get(url, filters)
    assert first.data["total"] == 2
    assert first.data["results"][0]["name"] == "=A Logistics"
    assert first.data["results"][0]["plan_name"] == plan.name
    exported = admin.get(url, {**filters, "export": "csv", "page": 2})
    assert exported.status_code == 200
    rows = list(csv.DictReader(io.StringIO(exported.content.decode("utf-8-sig"))))
    assert [row["Company"] for row in rows] == ["'=A Logistics", "B Logistics"]
    assert all(row["Created date"] == "2026-12-05" and "KriyoRoute" in row["Enabled Kriyo products"] for row in rows)
    assert admin.get(url, {"created_from": "2026-12-06", "created_to": "2026-12-05"}).status_code == 400
    assert admin.get(url, {"export": "csv", "created_from": "2026-02-31"}).status_code == 400

    staff.role = AdminStaff.Role.ADMIN
    staff.save(update_fields=["role"])
    assert admin.get(url, {"export": "csv"}).status_code == 403
