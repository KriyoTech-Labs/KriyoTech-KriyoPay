"""
Root URL configuration for KriyoConnect project.
"""

from django.contrib import admin
from django.conf import settings
from django.http import JsonResponse, HttpResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_POST
from django.urls import include, path
from drf_spectacular.views import (
    SpectacularAPIView,
    SpectacularRedocView,
    SpectacularSwaggerView,
)
from inventory.warehouse_api import WarehouseAvailability, WarehouseSetup, WarehouseTrace, WarehouseWorkDetail, WarehouseWorkList
from config.workspace_registers import (
    AccountingAccounts, AccountingJournal, GoodsReceiptRegister, JournalRegisterDetail,
    PurchaseOrderRegister, WarehouseBalances, WarehouseItems, WarehouseLocations,
)
from urllib.parse import urlencode
import logging
import json

from config.views import bad_request, permission_denied, page_not_found, server_error
from accounts.auth import UnifiedLoginView
from invoices.views import Me, MyWorkspaces
from accounts.password_reset import PasswordResetConfirm, PasswordResetRequest
from accounts.browser_sessions import SessionLogoutView, SessionRefreshView
from accounts.workspace_mfa_views import WorkspaceSecurity, WorkspaceVerification
from config.health import health_check, readiness_check, liveness_check
from config.onboarding import (
    CompleteOnboardingView,
    ConfigureBranchView,
    CreateWorkspaceView,
    OnboardingStatusView,
    SelectPlanView,
)
from config.urls.legacy import legacy_invitation_page
from config.whitelabel_views import TenantThemeView
from phase3.sandbox_api import SandboxTransportOrderDetail, SandboxTransportOrders
from phase3.views import GoogleSignInCallback, GoogleSignInStart
from config.workspace_registers import (
    AccountingAccounts,
    AccountingJournal,
    WarehouseBalances,
    WarehouseItems,
    WarehouseLocations,
)
from settlements.urls import platform_patterns
from hr.kriyoconnect_integration import KriyoConnectIntegrationViewSet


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


@require_GET
def service_identity(request):
    return JsonResponse(
        {
            'service': 'kriyopay',
            'api_version': 'v1',
            'status': 'ok',
            'environment': getattr(settings, 'KRIYOCONNECT_ENVIRONMENT', 'live'),
        }
    )


urlpatterns = [
    # Legacy
    path("invite/accept", legacy_invitation_page, name="legacy_invitation_page"),
    path("invite/accept/", legacy_invitation_page),
    
    # Security endpoints
    path("api/v1/security/ct-report", ct_report, name="ct_report"),
    path(".well-known/security.txt", security_txt, name="security_txt"),
    
    # Health checks
    path('api/v1/health', service_identity, name='service_identity'),
    path('api/v1/health/live', liveness_check, name='liveness_check'),
    path('api/v1/health/ready', readiness_check, name='readiness_check'),
    path('api/v1/health/full', health_check, name='health_check'),
    # Prometheus metrics
    path('metrics/', include('django_prometheus.urls')),
    # OpenAPI Schema & Docs
    path('api/v1/schema/', SpectacularAPIView.as_view(), name='schema'),
    path('api/v1/docs/', SpectacularSwaggerView.as_view(url_name='schema'), name='swagger-ui'),
    path('api/v1/redoc/', SpectacularRedocView.as_view(url_name='schema'), name='redoc'),
    path('api/v1/external/transport-orders', SandboxTransportOrders.as_view(), name='sandbox-transport-orders'),
    path(
        'api/v1/external/transport-orders/<uuid:order_id>',
        SandboxTransportOrderDetail.as_view(),
        name='sandbox-transport-order-detail',
    ),
    # White Label
    path('api/v1/whitelabel/theme', TenantThemeView.as_view(), name='whitelabel_theme'),
    # Self-serve onboarding
    path('api/v1/onboarding/workspace', CreateWorkspaceView.as_view(), name='onboarding_create_workspace'),
    path('api/v1/onboarding/plan', SelectPlanView.as_view(), name='onboarding_select_plan'),
    path('api/v1/onboarding/branch', ConfigureBranchView.as_view(), name='onboarding_configure_branch'),
    path('api/v1/onboarding/complete', CompleteOnboardingView.as_view(), name='onboarding_complete'),
    path('api/v1/onboarding/status', OnboardingStatusView.as_view(), name='onboarding_status'),
    # Admin
    path('admin/', admin.site.urls),
    # Auth
    path("api/v1/auth/login", UnifiedLoginView.as_view(), name="token_obtain_pair"),
    path("api/v1/auth/workspaces", MyWorkspaces.as_view(), name="auth_workspaces"),
    path("api/v1/auth/me", Me.as_view(), name="auth_me"),
    path("api/v1/auth/oauth/google/start", GoogleSignInStart.as_view(), name="google_signin_start"),
    path("api/v1/auth/oauth/google/callback/", GoogleSignInCallback.as_view(), name="google_signin_callback"),
    path("api/v1/auth/password-reset/request", PasswordResetRequest.as_view(), name="password_reset_request"),
    path("api/v1/auth/password-reset/confirm", PasswordResetConfirm.as_view(), name="password_reset_confirm"),
    path("api/v1/auth/refresh", SessionRefreshView.as_view(), name="token_refresh"),
    path("api/v1/auth/logout", SessionLogoutView.as_view(), name="token_blacklist"),
    path("api/v1/auth/mfa/<path:operation>", WorkspaceVerification.as_view(), name="workspace_mfa_verify"),
    path("api/v1/auth/security", WorkspaceSecurity.as_view(), name="workspace_security"),
    path("api/v1/auth/security/<path:operation>", WorkspaceSecurity.as_view(), name="workspace_security_action"),
    
    # API v1 - Domain routes (new structure - uncomment as apps are migrated)
    # path("api/v1/admin/", include("apps.admin_console.urls")),
    # path("api/v1/admin/settlements/", include("apps.settlements.urls.platform_patterns")),
    # path("api/v1/settlements/", include("apps.settlements.urls")),
    # path("api/v1/invoices/", include("apps.invoices.urls")),
    # Fleet domain (new structure - uncomment as apps are migrated)
    # path("api/v1/fleet/trips/", include("apps.fleet.trips.urls")),
    # path("api/v1/fleet/vehicles/", include("apps.fleet.vehicles.urls")),
    # path("api/v1/fleet/drivers/", include("apps.fleet.drivers.urls")),
    # path("api/v1/fleet/tracking/", include("apps.fleet.tracking.urls")),
    # path("api/v1/fleet/compliance/", include("apps.fleet.compliance.urls")),
    # path("api/v1/fleet/billing/", include("apps.fleet.billing.urls")),
    # path("api/v1/fleet/fuel/", include("apps.fleet.fuel.urls")),
    # path("api/v1/fleet/marketplace/", include("apps.fleet.marketplace.urls")),
    # path("api/v1/fleet/ev/", include("apps.fleet.ev.urls")),
    # path("api/v1/fleet/cold-chain/", include("apps.fleet.cold_chain.urls")),
    # path("api/v1/fleet/insurance/", include("apps.fleet.insurance.urls")),
    # path("api/v1/fleet/predictive/", include("apps.fleet.predictive.urls")),
    # path("api/v1/fleet/carbon/", include("apps.fleet.carbon.urls")),
    # path("api/v1/fleet/market-truck/", include("apps.fleet.market_truck.urls")),
    # Finance domain (new structure)
    # path("api/v1/finance/invoices/", include("apps.finance.invoices.urls")),
    # path("api/v1/finance/payments/", include("apps.finance.payments.urls")),
    # path("api/v1/finance/ledger/", include("apps.finance.ledger.urls")),
    # path("api/v1/finance/settlements/", include("apps.finance.settlements.urls")),
    # path("api/v1/finance/tax/", include("apps.finance.tax.urls")),
    # path("api/v1/finance/budgets/", include("apps.finance.budgets.urls")),
    # Operations domain (new structure)
    # path("api/v1/operations/dispatch/", include("apps.operations.dispatch.urls")),
    # path("api/v1/operations/scheduling/", include("apps.operations.scheduling.urls")),
    # path("api/v1/operations/routing/", include("apps.operations.routing.urls")),
    # path("api/v1/operations/docks/", include("apps.operations.docks.urls")),
    # path("api/v1/operations/customer-portal/", include("apps.operations.customer_portal.urls")),
    # Compliance domain (new structure)
    # path("api/v1/compliance/documents/", include("apps.compliance.documents.urls")),
    # path("api/v1/compliance/eway-bills/", include("apps.compliance.eway_bills.urls")),
    # path("api/v1/compliance/einvoice/", include("apps.compliance.einvoice.urls")),
    # path("api/v1/compliance/gstr/", include("apps.compliance.gstr.urls")),
    # path("api/v1/compliance/vehicle-docs/", include("apps.compliance.vehicle_docs.urls")),
    # path("api/v1/compliance/driver-docs/", include("apps.compliance.driver_docs.urls")),
    # Integrations domain (new structure)
    # path("api/v1/integrations/erp/", include("apps.integrations.erp.urls")),
    # path("api/v1/integrations/whatsapp/", include("apps.integrations.whatsapp.urls")),
    # path("api/v1/integrations/email/", include("apps.integrations.email.urls")),
    # path("api/v1/integrations/sms/", include("apps.integrations.sms.urls")),
    # path("api/v1/integrations/gps/", include("apps.integrations.gps_providers.urls")),
    # path("api/v1/integrations/fastag/", include("apps.integrations.fastag.urls")),
    # path("api/v1/integrations/fuel-cards/", include("apps.integrations.fuel_cards.urls")),
    # path("api/v1/integrations/banking/", include("apps.integrations.banking.urls")),
    # Legacy fleet URLs (current)
    path('api/v1/hr/', include('hr.urls')),
    path('api/v1/kriyoconnect/integrations', KriyoConnectIntegrationViewSet.as_view({'get': 'list', 'post': 'create'}), name='kriyoconnect-integrations'),
    path('api/v1/kriyoconnect/integrations/<uuid:integration_id>', KriyoConnectIntegrationViewSet.as_view({
        'get': 'retrieve', 'patch': 'partial_update', 'put': 'update', 'delete': 'destroy',
    }), name='kriyoconnect-integration-detail'),
    path('api/v1/kriyoconnect/integrations/<uuid:integration_id>/test-connection', KriyoConnectIntegrationViewSet.as_view({'post': 'test_connection'})),
    path('api/v1/kriyoconnect/integrations/<uuid:integration_id>/disconnect', KriyoConnectIntegrationViewSet.as_view({'post': 'disconnect'})),
    path('api/v1/kriyoconnect/integrations/<uuid:integration_id>/sync-employees', KriyoConnectIntegrationViewSet.as_view({'post': 'sync_employees'})),
    path('api/v1/kriyoconnect/integrations/<uuid:integration_id>/sync-departments', KriyoConnectIntegrationViewSet.as_view({'post': 'sync_departments'})),
    path('api/v1/kriyoconnect/integrations/<uuid:integration_id>/sync-designations', KriyoConnectIntegrationViewSet.as_view({'post': 'sync_designations'})),
    path("api/v1/sales/", include("sales_crm.urls")),
    path("api/v1/healthcare/", include("healthcare.urls")),
    path("api/v1/fleet/", include("fleet.urls")),
    path("api/v1/warehouse/items", WarehouseItems.as_view()),
    path("api/v1/commercial/", include("commercial.urls")),
    path("api/v1/warehouse/locations", WarehouseLocations.as_view()),
    path("api/v1/warehouse/balances", WarehouseBalances.as_view()),
    path("api/v1/warehouse/setup", WarehouseSetup.as_view()),
    path("api/v1/warehouse/availability", WarehouseAvailability.as_view()),
    path("api/v1/warehouse/work", WarehouseWorkList.as_view()),
    path("api/v1/warehouse/work/<uuid:work_id>", WarehouseWorkDetail.as_view()),
    path("api/v1/warehouse/lots", WarehouseTrace.as_view(), {"register": "lots"}),
    path("api/v1/warehouse/movements", WarehouseTrace.as_view(), {"register": "movements"}),
    path("api/v1/accounting/accounts", AccountingAccounts.as_view()),
    path("api/v1/accounting/journal", AccountingJournal.as_view()),
    path("api/v1/accounting/journal/<uuid:entry_id>", JournalRegisterDetail.as_view()),
    path("api/v1/purchase-orders/register", PurchaseOrderRegister.as_view()),
    path("api/v1/grns/register", GoodsReceiptRegister.as_view()),
    path("api/v1/fleet/trips/", include("fleet_trips.urls")),
    path("api/v1/fleet/vehicles/", include("fleet_vehicles.urls")),
    path("api/v1/fleet/drivers/", include("fleet_drivers.urls")),
    path("api/v1/fleet/tracking/", include("fleet_tracking.urls")),
    path("api/v1/fleet/compliance/", include("fleet_compliance.urls")),
    path("api/v1/fleet/billing/", include("fleet_billing.urls")),
    path("api/v1/fleet/fuel/", include("fleet_fuel.urls")),
    path("api/v1/fleet/marketplace/", include("fleet_marketplace.urls")),
    path("api/v1/fleet/ev/", include("fleet_ev.urls")),
    path("api/v1/fleet/cold-chain/", include("fleet_cold_chain.urls")),
    path("api/v1/fleet/insurance/", include("fleet_insurance.urls")),
    path("api/v1/fleet/predictive/", include("fleet_predictive.urls")),
    path("api/v1/fleet/market-truck/", include("fleet_market_truck.urls")),
    
    # Intelligent reconciliation engine (additive, tenant scoped)
    path('api/v1/reconciliation/', include('reconciliation.urls')),
    # Deterministic rule-based invoice reconciliation (no AI/ML)
    path('api/v1/rule-reconciliation/', include('rule_reconciliation.urls')),
    # Legacy API v1
    path('api/v1/admin/', include('admin_console.urls')),
    path('api/v1/admin/settlements/', include(platform_patterns)),
    path('api/v1/settlements/', include('settlements.urls')),
    path('api/v1/invoices/', include('invoices.urls')),
    # Keep legacy top-level API paths used by the web client (branches,
    # analytics, approvals, notifications, and invoice operations). This
    # fallback stays after the domain routes so they retain precedence.
    path('api/v1/', include('invoices.urls')),
]

# Debug toolbar
if settings.DEBUG:
    try:
        import debug_toolbar

        urlpatterns = [path('__debug__/', include(debug_toolbar.urls))] + urlpatterns
    except ImportError:
        pass

# Custom error handlers
handler400 = "config.views.bad_request"
handler403 = "config.views.permission_denied"
handler404 = "config.views.page_not_found"
handler500 = "config.views.server_error"
