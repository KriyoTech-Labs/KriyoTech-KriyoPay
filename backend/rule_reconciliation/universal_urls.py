"""URLs for the universal rule-based reconciliation engine (/api/v1/reconciliation/)."""

from django.urls import path

from rule_reconciliation.universal_views import (
    UniversalAuditLogCollection,
    UniversalDashboard,
    UniversalDocumentTypes,
    UniversalExceptionCollection,
    UniversalExceptionResolve,
    UniversalReconciliationCollection,
    UniversalReconciliationDetail,
    UniversalReconciliationExceptions,
    UniversalReconciliationResults,
    UniversalReconciliationRerun,
    UniversalRuleCollection,
    UniversalRuleConfigurationHistory,
    UniversalRuleConfigurationView,
)

urlpatterns = [
    path('', UniversalReconciliationCollection.as_view(), name='universal-reconciliation-list'),
    path('execute/', UniversalReconciliationCollection.as_view(), name='universal-reconciliation-execute'),
    path('<uuid:pk>/', UniversalReconciliationDetail.as_view(), name='universal-reconciliation-detail'),
    path('<uuid:pk>/results/', UniversalReconciliationResults.as_view(), name='universal-reconciliation-results'),
    path('<uuid:pk>/exceptions/', UniversalReconciliationExceptions.as_view(), name='universal-reconciliation-exceptions'),
    path('<uuid:pk>/rerun/', UniversalReconciliationRerun.as_view(), name='universal-reconciliation-rerun'),
    path('dashboard/', UniversalDashboard.as_view(), name='universal-reconciliation-dashboard'),
    path('exceptions/', UniversalExceptionCollection.as_view(), name='universal-exception-list'),
    path('exceptions/<uuid:pk>/resolve/', UniversalExceptionResolve.as_view(), name='universal-exception-resolve'),
    path('rules/', UniversalRuleCollection.as_view(), name='universal-rule-list'),
    path('rules/<str:document_type>/', UniversalRuleConfigurationView.as_view(), name='universal-rule-config'),
    path('rules/<str:document_type>/history/', UniversalRuleConfigurationHistory.as_view(), name='universal-rule-config-history'),
    path('audit-logs/', UniversalAuditLogCollection.as_view(), name='universal-reconciliation-audit-logs'),
    path('document-types/', UniversalDocumentTypes.as_view(), name='universal-document-types'),
]
