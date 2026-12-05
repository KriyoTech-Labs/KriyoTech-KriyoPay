from django.utils.cache import add_never_cache_headers
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView

from accounts.permissions import HasTenantMembership
from audit.models import AuditLog

from .exports import export_response
from .periods import AnalyticsFilters
from .service import FINANCE, WorkspaceAnalytics


class AnalyticsExportThrottle(UserRateThrottle):
    scope = "analytics_export"
    rate = "12/minute"


class AnalyticsOverview(APIView):
    permission_classes = [HasTenantMembership]

    def get_throttles(self):
        throttles = super().get_throttles()
        if self.request.query_params.get("export"):
            throttles.append(AnalyticsExportThrottle())
        return throttles

    def finalize_response(self, request, response, *args, **kwargs):
        add_never_cache_headers(response)
        return super().finalize_response(request, response, *args, **kwargs)

    @extend_schema(
        summary="Read or export scoped enterprise analytics",
        parameters=[
            AnalyticsFilters,
            OpenApiParameter("branch", type=OpenApiTypes.UUID, description="Authorized active branch. Overrides X-Branch."),
        ],
        responses={
            (200, "application/json"): OpenApiTypes.OBJECT,
            (200, "text/csv"): OpenApiTypes.BINARY,
            (200, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"): OpenApiTypes.BINARY,
            (200, "application/pdf"): OpenApiTypes.BINARY,
            400: OpenApiTypes.OBJECT,
            403: OpenApiTypes.OBJECT,
            429: OpenApiTypes.OBJECT,
        },
    )
    def get(self, request):
        filters = AnalyticsFilters(data=request.query_params)
        filters.is_valid(raise_exception=True)
        options = filters.validated_data
        analytics = WorkspaceAnalytics(request, options["window"], dimension=options["dimension"],
                                       value=options["value"], lookup=options["lookup"])
        kind = options.get("export")
        if kind and (analytics.role not in FINANCE or not analytics.enabled("advanced_reports")):
            raise PermissionDenied("Your workspace role or plan does not allow analytics exports.")
        data = analytics.build()
        if kind:
            response = export_response(data, kind)
            AuditLog.objects.create(
                tenant=request.tenant, branch=analytics.branch, actor=request.user, action="ANALYTICS_EXPORTED",
                object_id=str(request.tenant.pk), object_type="WorkspaceAnalytics",
                metadata={"format": kind, "start": data["start"], "end": data["end"], "branch": data["branch"],
                          "branch_restricted": analytics.assigned is not None, "granularity": data["granularity"],
                          "dimension": options["dimension"], "value": options["value"]},
            )
        else:
            response = Response(data)
        return response
