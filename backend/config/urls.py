from django.contrib import admin
from django.conf import settings
from django.http import JsonResponse, HttpResponseRedirect, HttpResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_POST
from urllib.parse import urlencode

from django.conf import settings
from django.contrib import admin
from django.http import HttpResponseRedirect, JsonResponse
from django.urls import include, path
from django.views.decorators.http import require_GET
from rest_framework.throttling import ScopedRateThrottle
from rest_framework_simplejwt.views import TokenBlacklistView, TokenObtainPairView, TokenRefreshView

from accounts.auth import UnifiedLoginSerializer
from accounts.password_reset import PasswordResetConfirm, PasswordResetRequest
from accounts.views import VerifyEmailView
from config.health import health_check, liveness_check, readiness_check
from config.onboarding import (
    CompleteOnboardingView,
    ConfigureBranchView,
    CreateWorkspaceView,
    OnboardingStatusView,
    SelectPlanView,
)
from config.whitelabel_views import TenantThemeView
from hr.kriyoconnect_integration import KriyoConnectIntegrationViewSet
from invoices.views import Me, MyWorkspaces
from phase3.views import GoogleSignInCallback, GoogleSignInStart
import logging
import json


@csrf_exempt
@require_POST
def ct_report(request):
    """Receive Expect-CT violation reports."""
    logger = logging.getLogger("security.ct")
    try:
        report = json.loads(request.body.decode("utf-8"))
        logger.warning("Expect-CT violation: %s", report)
    except Exception as e:
        logger.error("Failed to parse CT report: %s", e)
    return JsonResponse({"status": "received"}, status=200)


@require_GET
def security_txt(request):
    """RFC 9116 security.txt for vulnerability disclosure."""
    content = """Contact: mailto:security@kriyotechlabs.com
Expires: 2027-12-31T23:59:59.000Z
Preferred-Languages: en
Canonical: https://kriyopay.com/.well-known/security.txt
Policy: https://kriyopay.com/security-policy
Acknowledgments: https://kriyopay.com/hall-of-fame
"""
    return HttpResponse(content, content_type="text/plain; charset=utf-8")


class UnifiedLoginView(TokenObtainPairView):
    serializer_class = UnifiedLoginSerializer
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'admin_login'


def service_identity(request):
    return JsonResponse({'service': 'kriyopay', 'api_version': 'v1', 'status': 'ok'})


@require_GET
def legacy_invitation_page(request):
    """Forward previously emailed backend links to the frontend acceptance page."""
    query = urlencode({'token': request.GET.get('token', '')})
    response = HttpResponseRedirect(f'{settings.FRONTEND_BASE_URL}/invite/accept?{query}')
    response['Cache-Control'] = 'no-store'
    response['Referrer-Policy'] = 'no-referrer'
    return response


urlpatterns = [
    path("invite/accept", legacy_invitation_page, name="legacy_invitation_page"),
    path("invite/accept/", legacy_invitation_page),
    # Security endpoints
    path("api/v1/security/ct-report", ct_report, name="ct_report"),
    path(".well-known/security.txt", security_txt, name="security_txt"),
    path("api/v1/health", service_identity, name="service_identity"),
    path("api/v1/health/live", liveness_check, name="liveness_check"),
    path("api/v1/health/ready", readiness_check, name="readiness_check"),
    path("api/v1/health/full", health_check, name="health_check"),
    # Prometheus metrics
    # OpenAPI Schema & Docs - Removed
    # White Label
    path('api/v1/whitelabel/theme', TenantThemeView.as_view(), name='whitelabel_theme'),
    # Self-serve onboarding
    path('api/v1/onboarding/workspace', CreateWorkspaceView.as_view(), name='onboarding_create_workspace'),
    path('api/v1/onboarding/plan', SelectPlanView.as_view(), name='onboarding_select_plan'),
    path('api/v1/onboarding/branch', ConfigureBranchView.as_view(), name='onboarding_configure_branch'),
    path('api/v1/onboarding/complete', CompleteOnboardingView.as_view(), name='onboarding_complete'),
    path('api/v1/onboarding/status', OnboardingStatusView.as_view(), name='onboarding_status'),
    path('admin/', admin.site.urls),
    path('api/v1/auth/login', UnifiedLoginView.as_view(), name='token_obtain_pair'),
    path('api/v1/auth/password-reset/request', PasswordResetRequest.as_view(), name='password_reset_request'),
    path('api/v1/auth/password-reset/confirm', PasswordResetConfirm.as_view(), name='password_reset_confirm'),
    path('api/v1/auth/email/verify/<str:uidb64>/<str:token>', VerifyEmailView.as_view(), name='verify_email'),
    path('api/v1/auth/refresh', TokenRefreshView.as_view(), name='token_refresh'),
    path('api/v1/auth/logout', TokenBlacklistView.as_view(), name='token_blacklist'),
    path('api/v1/auth/me', Me.as_view(), name='auth_me'),
    path('api/v1/auth/workspaces', MyWorkspaces.as_view(), name='auth_workspaces'),
    path('api/v1/auth/oauth/google/start', GoogleSignInStart.as_view(), name='google_signin_start'),
    path('api/v1/auth/oauth/google/callback/', GoogleSignInCallback.as_view(), name='google_signin_callback'),
    path('api/v1/admin/', include('admin_console.urls')),
    path('api/v1/admin/settlements/', include(platform_patterns)),
    path('api/v1/settlements/', include('settlements.urls')),
    # Specific app prefixes MUST come before the catch-all invoices prefix
    path('api/v1/contracts/', include('contracts.urls')),
    path('api/v1/fleet/', include('fleet.urls')),
    path('api/v1/sales/', include('sales_crm.urls')),
    path('api/v1/fleet/trips/', include('fleet_trips.urls')),
    path('api/v1/fleet/vehicles/', include('fleet_vehicles.urls')),
    path('api/v1/hr/', include('hr.urls')),
    path('api/v1/invoices/', include('invoices.urls')),  # Changed from api/v1/ to api/v1/invoices/
    # Deterministic rule-based invoice reconciliation (no AI/ML)
    path('api/v1/rule-reconciliation/', include('rule_reconciliation.urls')),
    # Universal rule-based reconciliation engine (all document categories)
    path('api/v1/reconciliation/', include('rule_reconciliation.universal_urls')),
    # KriyoConnect Integration API
    path('api/v1/kriyoconnect/integrations', KriyoConnectIntegrationViewSet.as_view({'get': 'list', 'post': 'create'}), name='kriyoconnect-integrations'),
    path('api/v1/kriyoconnect/integrations/<uuid:integration_id>', KriyoConnectIntegrationViewSet.as_view({
        'get': 'retrieve', 
        'put': 'update', 
        'patch': 'partial_update',
        'delete': 'destroy'
    }), name='kriyoconnect-integration-detail'),
    path('api/v1/kriyoconnect/integrations/<uuid:integration_id>/test-connection', KriyoConnectIntegrationViewSet.as_view({'post': 'test_connection'}), name='kriyoconnect-test-connection'),
    path('api/v1/kriyoconnect/integrations/<uuid:integration_id>/disconnect', KriyoConnectIntegrationViewSet.as_view({'post': 'disconnect'}), name='kriyoconnect-disconnect'),
    path('api/v1/kriyoconnect/integrations/<uuid:integration_id>/sync-employees', KriyoConnectIntegrationViewSet.as_view({'post': 'sync_employees'}), name='kriyoconnect-sync-employees'),
    path('api/v1/kriyoconnect/integrations/<uuid:integration_id>/sync-departments', KriyoConnectIntegrationViewSet.as_view({'post': 'sync_departments'}), name='kriyoconnect-sync-departments'),
    path('api/v1/kriyoconnect/integrations/<uuid:integration_id>/sync-designations', KriyoConnectIntegrationViewSet.as_view({'post': 'sync-designations'}), name='kriyoconnect-sync-designations'),
    # Keep legacy top-level API paths used by the web client after the more
    # specific domain routes above.
    path('api/v1/', include('invoices.urls')),
]
