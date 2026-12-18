from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.workspace_access import latest_subscription
from tenants.models import Tenant

from .models import AdminStaff, KriyoProduct, Plan
from .permissions import IsAdminStaff
from .product_access import company_product_access, resolve_product_access
from .views import audit


class ProductAccessChange(serializers.Serializer):
    product = serializers.ChoiceField(choices=KriyoProduct.values)
    enabled = serializers.JSONField(allow_null=True)

    def validate_enabled(self, value):
        if value is not None and type(value) is not bool:
            raise serializers.ValidationError("Use true, false, or null to follow the company plan.")
        return value


class ProductAccessView(APIView):
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN]

    def _data(self, scope):
        if isinstance(scope, Tenant):
            subscription = latest_subscription(scope)
            products = company_product_access(scope.pk, subscription.plan_id if subscription else None)
            from .kriyohr_products import subscription_access, workspace_hr_subscription

            products["kriyohr"] = {
                "enabled": subscription_access(workspace_hr_subscription(scope)),
                "source": "product_subscription",
            }
            return products
        saved = dict(scope.product_access.values_list("product", "enabled"))
        return resolve_product_access(saved)

    def _scope(self, plan_id, tenant_id, *, lock=False):
        queryset = Plan.objects.all() if plan_id else Tenant.objects.filter(is_deleted=False)
        if lock:
            queryset = queryset.select_for_update()
        return get_object_or_404(queryset, pk=plan_id or tenant_id)

    def get(self, request, plan_id=None, tenant_id=None):
        return Response(self._data(self._scope(plan_id, tenant_id)))

    @transaction.atomic
    def patch(self, request, plan_id=None, tenant_id=None):
        change = ProductAccessChange(data=request.data)
        change.is_valid(raise_exception=True)
        product = change.validated_data["product"]
        enabled = change.validated_data["enabled"]
        if plan_id and enabled is None:
            raise serializers.ValidationError({"enabled": "Choose enabled or disabled for a subscription plan."})

        scope = self._scope(plan_id, tenant_id, lock=True)
        before = self._data(scope)[product]
        if enabled is None:
            scope.product_access.filter(product=product).delete()
        else:
            scope.product_access.update_or_create(product=product, defaults={"enabled": enabled})
        after = self._data(scope)
        if before != after[product]:
            audit(request, "PLAN_PRODUCT_ACCESS_CHANGED" if plan_id else "COMPANY_PRODUCT_ACCESS_CHANGED",
                  tenant=scope if tenant_id else None, obj=scope,
                  metadata={"product": product, "before": before, "after": after[product]})
        return Response(after)
