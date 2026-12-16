"""URL configuration for the reconciliation engine API."""

from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    ApprovalEscalationCheckView,
    BankTransactionEnrichmentViewSet,
    BankTransactionEnrichView,
    CreateDefaultWorkflowsView,
    DuplicateClusterMemberViewSet,
    DuplicateClusterViewSet,
    DocumentFingerprintViewSet,
    DuplicateDetectionView,
    EngineStatusView,
    ExceptionAgingView,
    ExtractionCorrectionViewSet,
    InvoiceOptionsView,
    KPISnapshotGenerateView,
    MLModelVersionViewSet,
    MatchingCandidateViewSet,
    OverviewView,
    PaymentReconcileView,
    PaymentReconciliationViewSet,
    PolicyView,
    QualityInspectionViewSet,
    ReconciliationApprovalInstanceViewSet,
    ReconciliationApprovalStepViewSet,
    ReconciliationApprovalWorkflowViewSet,
    ReconciliationEfficiencyView,
    ReconciliationKPISnapshotViewSet,
    ReconciliationMatchViewSet,
    ReconciliationSessionViewSet,
    ReconciliationTrendsView,
    ReportView,
    SpendLeakageViewSet,
    TrainModelView,
    VendorPerformanceGenerateView,
    VendorReconciliationPerformanceViewSet,
    VendorStatementEntryMatchViewSet,
    VendorStatementReconcileView,
    VendorStatementReconciliationViewSet,
)

router = DefaultRouter()
router.register('sessions', ReconciliationSessionViewSet, basename='reconciliation-session')
router.register('matches', ReconciliationMatchViewSet, basename='reconciliation-match')
router.register('candidates', MatchingCandidateViewSet, basename='reconciliation-candidate')
router.register('extraction-corrections', ExtractionCorrectionViewSet, basename='reconciliation-extraction-correction')
router.register('quality-inspections', QualityInspectionViewSet, basename='reconciliation-quality-inspection')
router.register('leakage', SpendLeakageViewSet, basename='reconciliation-leakage')
router.register('model-versions', MLModelVersionViewSet, basename='reconciliation-model-version')
router.register('vendor-statements', VendorStatementReconciliationViewSet, basename='reconciliation-vendor-statement')
router.register('vendor-statement-entries', VendorStatementEntryMatchViewSet, basename='reconciliation-vendor-statement-entry')
router.register('payment-reconciliations', PaymentReconciliationViewSet, basename='reconciliation-payment')
router.register('bank-transaction-enrichments', BankTransactionEnrichmentViewSet, basename='reconciliation-bank-enrichment')
router.register('duplicate-clusters', DuplicateClusterViewSet, basename='reconciliation-duplicate-cluster')
router.register('duplicate-cluster-members', DuplicateClusterMemberViewSet, basename='reconciliation-duplicate-member')
router.register('document-fingerprints', DocumentFingerprintViewSet, basename='reconciliation-document-fingerprint')
router.register('approval-workflows', ReconciliationApprovalWorkflowViewSet, basename='reconciliation-approval-workflow')
router.register('approval-steps', ReconciliationApprovalStepViewSet, basename='reconciliation-approval-step')
router.register('approval-instances', ReconciliationApprovalInstanceViewSet, basename='reconciliation-approval-instance')
router.register('kpi-snapshots', ReconciliationKPISnapshotViewSet, basename='reconciliation-kpi-snapshot')
router.register('vendor-performance', VendorReconciliationPerformanceViewSet, basename='reconciliation-vendor-performance')

urlpatterns = [
    path('overview', OverviewView.as_view(), name='reconciliation-overview'),
    path('reports', ReportView.as_view(), name='reconciliation-reports'),
    path('policy', PolicyView.as_view(), name='reconciliation-policy'),
    path('models/train', TrainModelView.as_view(), name='reconciliation-model-train'),
    path('engine-status', EngineStatusView.as_view(), name='reconciliation-engine-status'),
    path('invoice-options', InvoiceOptionsView.as_view(), name='reconciliation-invoice-options'),
    path('vendor-statements/reconcile', VendorStatementReconcileView.as_view(), name='reconciliation-vendor-statement-reconcile'),
    path('payments/reconcile', PaymentReconcileView.as_view(), name='reconciliation-payment-reconcile'),
    path('duplicate-detection', DuplicateDetectionView.as_view(), name='reconciliation-duplicate-detection'),
    path('kpi-snapshots/generate', KPISnapshotGenerateView.as_view(), name='reconciliation-kpi-snapshot-generate'),
    path('vendor-performance/generate', VendorPerformanceGenerateView.as_view(), name='reconciliation-vendor-performance-generate'),
    path('trends', ReconciliationTrendsView.as_view(), name='reconciliation-trends'),
    path('exception-aging', ExceptionAgingView.as_view(), name='reconciliation-exception-aging'),
    path('efficiency', ReconciliationEfficiencyView.as_view(), name='reconciliation-efficiency'),
    path('approval-escalations/check', ApprovalEscalationCheckView.as_view(), name='reconciliation-approval-escalations-check'),
    path('workflows/create-defaults', CreateDefaultWorkflowsView.as_view(), name='reconciliation-workflows-create-defaults'),
    path('bank-transactions/enrich', BankTransactionEnrichView.as_view(), name='reconciliation-bank-transaction-enrich'),
    path('', include(router.urls)),
]