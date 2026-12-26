from django.db.models import Q
from django.utils.cache import add_never_cache_headers
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView

from accounts.permissions import HasTenantMembership
from admin_console.services import entitlements_for
from config.branch_scope import selected_branch_ids
from fleet.models import FleetCustomer
from fleet_billing.models import TransportOrder
from sales_crm.models import Company, Contact, Lead, Opportunity, Task, Activity

from .models import Invoice


class SearchParams(serializers.Serializer):
    q = serializers.CharField(min_length=2, max_length=100)


class WorkspaceSearchThrottle(UserRateThrottle):
    scope = "workspace_search"
    rate = "90/minute"


class WorkspaceSearch(APIView):
    permission_classes = [HasTenantMembership]
    throttle_classes = [WorkspaceSearchThrottle]

    def finalize_response(self, request, response, *args, **kwargs):
        add_never_cache_headers(response)
        return super().finalize_response(request, response, *args, **kwargs)

    def get(self, request):
        params = SearchParams(data=request.query_params)
        params.is_valid(raise_exception=True)
        query = params.validated_data["q"]
        branches = selected_branch_ids(request)
        entitlements = entitlements_for(request.tenant, include_products=True)
        features = entitlements["features"]

        def enabled(feature):
            return features.get(feature, {}).get("enabled") is True

        def scoped(model):
            rows = model.objects.filter(tenant=request.tenant)
            return rows if branches is None else rows.filter(branch_id__in=branches)

        results = []
        if enabled("invoice_upload") and request.membership.role in {
            "OWNER", "FINANCE", "AUDITOR", "APPROVER", "PURCHASE", "STORE",
        }:
            rows = scoped(Invoice).filter(Q(invoice_number__icontains=query) | Q(supplier_name__icontains=query))
            for pk, number, supplier in rows.order_by("-created_at", "pk").values_list("pk", "invoice_number", "supplier_name")[:5]:
                results.append({"kind": "invoice", "id": pk, "label": number or supplier or "Invoice", "detail": supplier or ""})

        if enabled("fleet_management") and enabled("fleet_orders"):
            customers = scoped(FleetCustomer)
            for pk, name in customers.filter(name__icontains=query).order_by("name", "pk").values_list("pk", "name")[:5]:
                results.append({"kind": "customer", "id": pk, "label": name, "detail": ""})

            orders = scoped(TransportOrder).filter(customer__tenant=request.tenant).filter(
                Q(order_number__icontains=query) | Q(customer_reference__icontains=query) | Q(customer__in=customers.filter(name__icontains=query)),
            )
            for pk, number, status in orders.order_by("-created_at", "pk").values_list("pk", "order_number", "status")[:5]:
                results.append({"kind": "order", "id": pk, "label": number or "Transport order", "detail": str(status).replace("_", " ").title()})

        if (
            not request.membership.branch_scope_enabled
            and entitlements["products"]["kriyocrm"]["enabled"]
            and request.membership.role in {"OWNER", "FINANCE", "FLEET", "AUDITOR", "SALES_REP", "SALES_MANAGER"}
        ):
            sources = (
                ("crm-lead", "lead_management", Lead, Q(archived=False) & (Q(first_name__icontains=query) | Q(last_name__icontains=query) | Q(email__icontains=query)), ("first_name", "last_name")),
                ("crm-contact", "contact_management", Contact, Q(first_name__icontains=query) | Q(last_name__icontains=query) | Q(email__icontains=query), ("first_name", "last_name")),
                ("crm-company", "contact_management", Company, Q(archived=False, name__icontains=query), ("name",)),
                ("crm-opportunity", "opportunity_management", Opportunity, Q(name__icontains=query), ("name",)),
                ("crm-task", "campaign_automation", Task, Q(title__icontains=query), ("title",)),
                ("crm-activity", "email_tracking", Activity, Q(subject__icontains=query), ("subject",)),
            )
            for kind, feature, model, predicate, fields in sources:
                if not enabled(feature):
                    continue
                rows = model.objects.filter(tenant=request.tenant).filter(predicate)
                for pk, *parts in rows.order_by("-created_at", "pk").values_list("pk", *fields)[:5]:
                    results.append({"kind": kind, "id": str(pk), "label": " ".join(filter(None, parts)), "detail": ""})

        return Response({"results": results})
