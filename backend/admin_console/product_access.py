import re
from collections import defaultdict

from rest_framework.exceptions import PermissionDenied

from .models import CompanyProductAccess, KriyoProduct, PlanProductAccess


def resolve_product_access(plan, company=None):
    company = company or {}
    return {
        product.value: {
            "enabled": company.get(product, plan.get(product, True)),
            "source": "company" if product in company else "plan" if product in plan else "default",
        }
        for product in KriyoProduct
    }


def plan_product_settings(plan_ids):
    settings = defaultdict(dict)
    for plan_id, product, enabled in PlanProductAccess.objects.filter(plan_id__in=plan_ids).values_list("plan_id", "product", "enabled"):
        settings[plan_id][product] = enabled
    return settings


def companies_product_access(tenant_plans):
    plans = plan_product_settings({plan_id for plan_id in tenant_plans.values() if plan_id is not None})
    companies = defaultdict(dict)
    for tenant_id, product, enabled in CompanyProductAccess.objects.filter(tenant_id__in=tenant_plans).values_list("tenant_id", "product", "enabled"):
        companies[tenant_id][product] = enabled
    return {tenant_id: resolve_product_access(plans[plan_id], companies[tenant_id]) for tenant_id, plan_id in tenant_plans.items()}


def company_product_access(tenant_id, plan_id):
    return companies_product_access({tenant_id: plan_id})[tenant_id]


PRODUCT_API_RULES = (
    (r"/sales/.*", {KriyoProduct.CRM}, {KriyoProduct.CRM}),
    (r"/fleet/(?:ready-to-bill(?:/.*)?|ar/orders/[^/]+/draft)", {KriyoProduct.BILL}, {KriyoProduct.BILL}),
    (r"/fleet/(?:customer-invoices/collection-accounts|customer-invoices/[^/]+/collections|billing/collections(?:/.*)?)", {KriyoProduct.COLLECT}, {KriyoProduct.COLLECT}),
    (r"/fleet/(?:customer-invoices|billing/invoices)(?:/.*)?", {KriyoProduct.BILL, KriyoProduct.COLLECT}, {KriyoProduct.BILL}),
    (r"/fleet/billing/credit-notes(?:/.*)?", {KriyoProduct.BILL, KriyoProduct.COLLECT}, {KriyoProduct.BILL}),
    (r"/fleet/(?:ar/contracts|billing/billing-contracts|billing/service-rates)(?:/.*)?", {KriyoProduct.VERIFY, KriyoProduct.COLLECT}, {KriyoProduct.VERIFY}),
    (r"/fleet/ar/(?:billing-readiness|trips/[^/]+/services)", {KriyoProduct.BILL, KriyoProduct.COLLECT}, {KriyoProduct.BILL, KriyoProduct.COLLECT}),
    (r"/(?:invoices|purchase-orders|grns|matching/run|reconciliation)(?:/.*)?", {KriyoProduct.VERIFY}, {KriyoProduct.VERIFY}),
    (r"/fleet/trips/report", {KriyoProduct.ROUTE, KriyoProduct.BUDGET}, {KriyoProduct.ROUTE, KriyoProduct.BUDGET}),
    (r"/fleet/(?:profitability(?:/aggregate)?|(?:billing/)?cost-centers|(?:billing/)?trips/[^/]+/profitability(?:/[^/]+)?)",
     {KriyoProduct.ROUTE}, {KriyoProduct.ROUTE}),
    (r"/fleet/fuel/budgets(?:/.*)?", {KriyoProduct.BUDGET}, {KriyoProduct.BUDGET}),
    (r"/fleet/fuel", set(), {KriyoProduct.BUDGET}),
)
PRODUCT_API_RULES = tuple((re.compile(pattern), reads, writes) for pattern, reads, writes in PRODUCT_API_RULES)


def enforce_product_access(request, path, read_only):
    if not path.startswith("/api/v1/"):
        return
    path = path.removeprefix("/api/v1")
    for pattern, reads, writes in PRODUCT_API_RULES:
        if pattern.fullmatch(path):
            subscription = request.subscription
            access = company_product_access(request.tenant.pk, subscription.plan_id if subscription else None)
            request.kriyo_product_access = access
            # Fuel expense entry is an operational workflow. Only its settings update changes budgets.
            required = reads if read_only else writes if path != "/fleet/fuel" or request.method == "PUT" else set()
            if required and not any(access[product]["enabled"] for product in required):
                raise PermissionDenied("This Kriyo product is disabled for your company.")
            return


def request_product_enabled(request, product):
    return getattr(request, "kriyo_product_access", {}).get(product, {}).get("enabled", True)
