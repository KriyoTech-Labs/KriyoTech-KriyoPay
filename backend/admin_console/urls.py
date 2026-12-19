from django.urls import path
from rest_framework_simplejwt.views import TokenBlacklistView
from .auth import AdminLoginView, AdminMFAVerifyView, AdminMFASetupView, AdminMFAEnableView
from .health import ExtractionHealth
from .system_health import SystemHealth, SystemHealthHistory
from .system_health_alerts import ReadSystemHealthAlert, SystemHealthAlerts
from .views import FeaturesHealth
from .company_checkout import CompanyCheckout, CompanyCheckoutVerify
from .views import FeaturePricing
from .product_access_views import ProductAccessView
from .kriyohr_products import KriyoHRPricingAdmin, KriyoHRTrialGrant
from .staff_views import AdminStaffList, RevokeAdminSessions, AdminStaffUpdate
from .company_operations import CompanyMemberAccess, CompanyOwnershipTransfer, CompanyMemberRecovery
from .attention import AdminAttention
from .views import AdminDashboard, AdminMe, AdminPasswordChange, AuditLogs, BillingInvoices, CompanyBulkLifecycleChange, CompanyDashboard, CompanyDetail, CompanyEntitlements, CompanyImpersonate, CompanyInvitationResend, CompanyLifecycle, CompanyLifecycleChange, CompanyListCreate, CompanySavedViews, SavedCompanyViewDetail, CompanyNotes, CompanyNoteComplete, APIKeyAuditLog, APIKeyDetail, APIKeyListCreate, APIKeyRotate, AnnouncementDetail, AnnouncementListCreate, AnnouncementReadLog, AnnouncementSend, CouponAuditLog, CouponDetail, CouponListCreate, CouponValidate, FailedLoginList, FailedLoginStats, AdminSessionList, AdminSessionRevoke, GDPRRequestListCreate, GDPRRequestDetail, SecurityAlertListCreate, SecurityAlertDetail, FeatureFlagAuditLog, FeatureFlagDetail, FeatureFlagListCreate, Features, OfflinePaymentRecord, PaymentRefundCreate, Payments, PlanDetail, PlanFeatures, Plans, RazorpayEvents, Refunds, SecurityDashboard, Subscriptions, SuperAdminCreate, Usage, WebhookDeliveryList, WebhookEndpointAuditLog, WebhookEndpointDetail, WebhookEndpointListCreate, WebhookTestSend
from .views_billing_operations import DunningLogsList, DunningPaymentsList, DunningProcessView, DunningRetryPayment, DunningScheduleDetail, DunningScheduleList, DunningScheduleListCreate, DunningStats, DunningSuspendTenant
from .views_analytics import RevenueOverview, MRRTrend, ChurnAnalysis, ExpansionRevenue, PlanDistribution, TopCompanies, PaymentHealth, KriyoHRDashboard, KriyoHRPayments
from .views_configuration import (
    ConfigurationView, PlanFeaturesView, TenantConfigurationView, ConfigurationHistoryView,
    ConfigurationCacheView
)
from .views_billing_operations import (
    BillingInvoicePDFView,
    ChangePlanView,
    DunningProcessView,
    ProrationPreviewView,
    TallyExportView,
    UsageMetricsView,
)
from .views_configuration import (
    ConfigurationCacheView,
    ConfigurationHistoryView,
    ConfigurationView,
    PlanFeaturesView,
    TenantConfigurationView,
)
from .views_partner import (
    PartnerDetailView,
    PartnerListCreateView,
    PartnerProvisionView,
    PartnerStatusView,
)
from .views_whitelabel import (
    DomainVerificationView,
    WhiteLabelCompanyListView,
    WhiteLabelConfigView,
    WhiteLabelDomainConfigView,
)

urlpatterns = [
    path('products/kriyohr/pricing', KriyoHRPricingAdmin.as_view()),
    path('companies/<uuid:tenant_id>/products/kriyohr/trial', KriyoHRTrialGrant.as_view()),
    path("operations/system-health", SystemHealth.as_view()),
    path("operations/system-health/incidents", SystemHealthHistory.as_view()),
    path("operations/features-health", FeaturesHealth.as_view()),
    path("operations/system-health/alerts", SystemHealthAlerts.as_view()),
    path("operations/system-health/alerts/<int:alert_id>/read", ReadSystemHealthAlert.as_view()),
    path("operations/extraction-health", ExtractionHealth.as_view()),
    path("auth/login", AdminLoginView.as_view()),
    path("auth/mfa/verify", AdminMFAVerifyView.as_view()),
    path("auth/mfa/setup", AdminMFASetupView.as_view()),
    path("auth/mfa/enable", AdminMFAEnableView.as_view()),
    path("auth/logout", TokenBlacklistView.as_view()),
    path("auth/me", AdminMe.as_view()),
    path("auth/change-password", AdminPasswordChange.as_view()),
    path("staff/super-admins", SuperAdminCreate.as_view()),
    path("staff", AdminStaffList.as_view()),
    path("staff/<int:staff_id>/sessions/revoke", RevokeAdminSessions.as_view()),
    path("staff/<int:staff_id>", AdminStaffUpdate.as_view()),
    path("dashboard/summary", AdminDashboard.as_view()),
    path("dashboard/attention", AdminAttention.as_view()),
    path("dashboard/companies", CompanyDashboard.as_view()),
    # Revenue Analytics
    path("analytics/revenue/overview", RevenueOverview.as_view()),
    path("analytics/revenue/mrr-trend", MRRTrend.as_view()),
    path("analytics/revenue/churn", ChurnAnalysis.as_view()),
    path("analytics/revenue/expansion", ExpansionRevenue.as_view()),
    path("analytics/revenue/plan-distribution", PlanDistribution.as_view()),
    path("analytics/revenue/top-companies", TopCompanies.as_view()),
    path("analytics/revenue/payment-health", PaymentHealth.as_view()),
    # KriyoHR Dashboard
    path("analytics/kriyohr/dashboard", KriyoHRDashboard.as_view()),
    path("analytics/kriyohr/subscriptions/<uuid:subscription_id>/payments", KriyoHRPayments.as_view()),
    path("companies", CompanyListCreate.as_view()),
    path("companies/saved-views", CompanySavedViews.as_view()),
    path("companies/saved-views/<uuid:view_id>", SavedCompanyViewDetail.as_view()),
    path("companies/bulk-lifecycle", CompanyBulkLifecycleChange.as_view()),
    path("companies/<uuid:tenant_id>", CompanyDetail.as_view()),
    path("companies/<uuid:tenant_id>/members/<uuid:membership_id>", CompanyMemberAccess.as_view()),
    path("companies/<uuid:tenant_id>/members/<uuid:membership_id>/recover", CompanyMemberRecovery.as_view()),
    path("companies/<uuid:tenant_id>/ownership/transfer", CompanyOwnershipTransfer.as_view()),
    path("companies/<uuid:tenant_id>/notes", CompanyNotes.as_view()),
    path("companies/<uuid:tenant_id>/notes/<uuid:note_id>/complete", CompanyNoteComplete.as_view()),
    path("companies/<uuid:tenant_id>/invitations/<uuid:invitation_id>/resend", CompanyInvitationResend.as_view()),
    path("companies/<uuid:tenant_id>/checkout", CompanyCheckout.as_view()),
    path("companies/<uuid:tenant_id>/checkout/verify", CompanyCheckoutVerify.as_view()),
    path("companies/<uuid:tenant_id>/entitlements", CompanyEntitlements.as_view()),
    path("companies/<uuid:tenant_id>/products", ProductAccessView.as_view()),
    path("companies/<uuid:tenant_id>/lifecycle", CompanyLifecycle.as_view()),
    path("companies/<uuid:tenant_id>/lifecycle/change", CompanyLifecycleChange.as_view()),
    path("companies/<uuid:tenant_id>/impersonate", CompanyImpersonate.as_view()),
    # White Label
    path('whitelabel/companies', WhiteLabelCompanyListView.as_view()),
    path('whitelabel/<uuid:tenant_id>', WhiteLabelConfigView.as_view()),
    path('whitelabel/<uuid:tenant_id>/domain', DomainVerificationView.as_view()),
    path('whitelabel/domain-config', WhiteLabelDomainConfigView.as_view()),
    # Partners
    path("partners", PartnerListCreateView.as_view()),
    path("partners/<uuid:partner_id>", PartnerDetailView.as_view()),
    path("partners/<uuid:partner_id>/provision", PartnerProvisionView.as_view()),
    path("partners/<uuid:partner_id>/status", PartnerStatusView.as_view()),
    path("plans", Plans.as_view()), path("plans/<uuid:plan_id>", PlanDetail.as_view()), path("plans/<uuid:plan_id>/features", PlanFeatures.as_view()),
    path("plans/<uuid:plan_id>/products", ProductAccessView.as_view()),
    path("features", Features.as_view()), path("features/<slug:feature_key>/pricing", FeaturePricing.as_view()),
    path("feature-flags", FeatureFlagListCreate.as_view()), path("feature-flags/<uuid:flag_id>", FeatureFlagDetail.as_view()), path("feature-flags/<uuid:flag_id>/audit", FeatureFlagAuditLog.as_view()),
    path("webhooks", WebhookEndpointListCreate.as_view()), path("webhooks/<uuid:webhook_id>", WebhookEndpointDetail.as_view()), path("webhooks/<uuid:webhook_id>/deliveries", WebhookDeliveryList.as_view()), path("webhooks/<uuid:webhook_id>/audit", WebhookEndpointAuditLog.as_view()), path("webhooks/<uuid:webhook_id>/test", WebhookTestSend.as_view()),
    path("api-keys", APIKeyListCreate.as_view()), path("api-keys/<uuid:key_id>", APIKeyDetail.as_view()), path("api-keys/<uuid:key_id>/rotate", APIKeyRotate.as_view()), path("api-keys/<uuid:key_id>/audit", APIKeyAuditLog.as_view()),
    path("coupons", CouponListCreate.as_view()), path("coupons/<uuid:coupon_id>", CouponDetail.as_view()), path("coupons/<uuid:coupon_id>/audit", CouponAuditLog.as_view()), path("coupons/validate", CouponValidate.as_view()),
    path("announcements", AnnouncementListCreate.as_view()), path("announcements/<uuid:announcement_id>", AnnouncementDetail.as_view()), path("announcements/<uuid:announcement_id>/send", AnnouncementSend.as_view()), path("announcements/<uuid:announcement_id>/reads", AnnouncementReadLog.as_view()),
    # Security Dashboard
    path("security/dashboard", SecurityDashboard.as_view()),
    path("security/failed-logins", FailedLoginList.as_view()),
    path("security/failed-logins/stats", FailedLoginStats.as_view()),
    path("security/sessions", AdminSessionList.as_view()),
    path("security/sessions/<uuid:session_id>/revoke", AdminSessionRevoke.as_view()),
    path("security/gdpr-requests", GDPRRequestListCreate.as_view()),
    path("security/gdpr-requests/<uuid:request_id>", GDPRRequestDetail.as_view()),
    path("security/alerts", SecurityAlertListCreate.as_view()),
    path("security/alerts/<uuid:alert_id>", SecurityAlertDetail.as_view()),
    path("security/alerts/<uuid:alert_id>/acknowledge", SecurityAlertDetail.as_view()),
    path("security/alerts/<uuid:alert_id>/resolve", SecurityAlertDetail.as_view()),
    path("subscriptions", Subscriptions.as_view()),
    path("usage", Usage.as_view()), path("payments", Payments.as_view()), path("payments/offline", OfflinePaymentRecord.as_view()), path("payments/<uuid:payment_id>/refund", PaymentRefundCreate.as_view()), path("refunds", Refunds.as_view()), path("razorpay/events", RazorpayEvents.as_view()),
    path("billing-invoices", BillingInvoices.as_view()), path("audit-logs", AuditLogs.as_view()),
    # Billing Operations
    path("billing/proration/preview", ProrationPreviewView.as_view()),
    path("billing/plan/change", ChangePlanView.as_view()),
    path("billing/invoices/<uuid:invoice_id>/pdf", BillingInvoicePDFView.as_view()),
    path("billing/export/tally", TallyExportView.as_view()),
    path("billing/dunning/process", DunningProcessView.as_view()),
    path("billing/dunning/payments", DunningPaymentsList.as_view()),
    path("billing/dunning/stats", DunningStats.as_view()),
    path("billing/dunning/logs", DunningLogsList.as_view()),
    path("billing/dunning/schedule", DunningScheduleListCreate.as_view()),
    path("billing/dunning/schedule/<int:day>", DunningScheduleDetail.as_view()),
    path("billing/dunning/payments/<uuid:payment_id>/retry", DunningRetryPayment.as_view()),
    path("billing/dunning/tenants/<uuid:tenant_id>/suspend", DunningSuspendTenant.as_view()),
    path("billing/dunning/schedule/list", DunningScheduleList.as_view()),
    path("billing/usage", UsageMetricsView.as_view()),
    path("configuration/features", ConfigurationView.as_view()),
    path("configuration/plan/<uuid:plan_id>", PlanFeaturesView.as_view()),
    path("configuration/tenant/<uuid:tenant_id>", TenantConfigurationView.as_view()),
    path("configuration/tenant/<uuid:tenant_id>/feature", TenantConfigurationView.as_view()),
    path("configuration/history/<uuid:tenant_id>", ConfigurationHistoryView.as_view()),
    path("configuration/cache/clear", ConfigurationCacheView.as_view()),
]
