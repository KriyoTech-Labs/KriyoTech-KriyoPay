"""URLs for deterministic rule-based invoice reconciliation (/api/v1/rule-reconciliation/)."""

from django.urls import path

from rule_reconciliation.views import (
    RuleAuditLogCollection,
    RuleConfigView,
    RuleDashboard,
    RuleDecisions,
    RuleExceptionAssign,
    RuleExceptionCollection,
    RuleExceptionResolve,
    RuleInvoiceCollection,
    RuleInvoiceDetail,
    RuleInvoiceRun,
    RuleInvoiceUpload,
)

urlpatterns = [
    path('dashboard', RuleDashboard.as_view(), name='rule-dashboard'),
    path('config', RuleConfigView.as_view(), name='rule-config'),
    path('audit-logs', RuleAuditLogCollection.as_view(), name='rule-audit-logs'),
    path('invoices', RuleInvoiceCollection.as_view(), name='rule-invoices'),
    path('invoices/upload', RuleInvoiceUpload.as_view(), name='rule-invoice-upload'),
    path('invoices/<uuid:pk>', RuleInvoiceDetail.as_view(), name='rule-invoice-detail'),
    path('invoices/<uuid:pk>/run', RuleInvoiceRun.as_view(), name='rule-invoice-run'),
    path('invoices/<uuid:pk>/submit-for-approval', RuleDecisions.as_view(), name='rule-invoice-submit'),
    path('invoices/<uuid:pk>/approve', RuleDecisions.as_view(), name='rule-invoice-approve'),
    path('invoices/<uuid:pk>/reject', RuleDecisions.as_view(), name='rule-invoice-reject'),
    path('exceptions', RuleExceptionCollection.as_view(), name='rule-exceptions'),
    path('exceptions/<uuid:pk>/assign', RuleExceptionAssign.as_view(), name='rule-exception-assign'),
    path('exceptions/<uuid:pk>/resolve', RuleExceptionResolve.as_view(), name='rule-exception-resolve'),
]
