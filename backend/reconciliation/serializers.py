"""DRF serializers for reconciliation APIs."""

from rest_framework import serializers

from invoices.models import Invoice

from .models import (
    BankTransactionEnrichment,
    DocumentFingerprint,
    DuplicateCluster,
    DuplicateClusterMember,
    ExtractionCorrection,
    MatchingCandidate,
    MLModelVersion,
    PaymentReconciliation,
    QualityInspection,
    ReconciliationApprovalDecision,
    ReconciliationApprovalInstance,
    ReconciliationApprovalStep,
    ReconciliationApprovalWorkflow,
    ReconciliationKPISnapshot,
    ReconciliationMatch,
    ReconciliationMatchItem,
    ReconciliationSession,
    SpendLeakageSignal,
    TenantReconciliationPolicy,
    VendorReconciliationPerformance,
    VendorStatementEntryMatch,
    VendorStatementReconciliation,
)


class ReconciliationSessionSerializer(serializers.ModelSerializer):
    class Meta:
        model = ReconciliationSession
        fields = [
            'id', 'name', 'status', 'scope', 'rules_version', 'summary', 'error',
            'started_at', 'completed_at', 'created_at', 'updated_at',
        ]
        read_only_fields = ['status', 'summary', 'error', 'started_at', 'completed_at', 'created_at', 'updated_at']


class SessionCreateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=200)
    invoice_ids = serializers.ListField(child=serializers.UUIDField(), required=False, allow_empty=True)
    branch_ids = serializers.ListField(child=serializers.UUIDField(), required=False, allow_empty=True)
    policy = serializers.JSONField(required=False, default=dict)
    idempotency_key = serializers.CharField(max_length=120, required=False, allow_blank=True, default='')

    def validate_policy(self, value):
        if not isinstance(value, dict):
            raise serializers.ValidationError('Policy must be an object.')
        return value


class SessionRunSerializer(serializers.Serializer):
    synchronous = serializers.BooleanField(default=False)


class ReconciliationMatchItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = ReconciliationMatchItem
        fields = ['id', 'field_name', 'expected', 'actual', 'difference', 'status', 'source', 'explanation']


class ReconciliationMatchSerializer(serializers.ModelSerializer):
    invoice_number = serializers.CharField(source='invoice.invoice_number', read_only=True)
    vendor_name = serializers.CharField(source='invoice.vendor.name', read_only=True, default='')
    items = ReconciliationMatchItemSerializer(many=True, read_only=True)

    class Meta:
        model = ReconciliationMatch
        fields = [
            'id', 'invoice', 'invoice_number', 'vendor_name', 'session', 'outcome', 'method',
            'confidence', 'confidence_source', 'confidence_band', 'explanation', 'decision',
            'decision_by', 'decision_at', 'decision_note', 'invoice_version', 'purchase_order',
            'grn', 'quality_inspection', 'payment', 'rule_result', 'items', 'created_at', 'updated_at',
        ]
        read_only_fields = fields


class MatchDecisionSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=['APPROVED', 'REJECTED', 'SENT_FOR_REVIEW'])
    note = serializers.CharField(required=False, allow_blank=True, max_length=2000)

    def validate(self, attrs):
        if attrs['decision'] == 'REJECTED' and not attrs.get('note', '').strip():
            raise serializers.ValidationError({'note': 'A note is required when rejecting a match.'})
        return attrs


class MatchingCandidateSerializer(serializers.ModelSerializer):
    candidate_label = serializers.SerializerMethodField()

    class Meta:
        model = MatchingCandidate
        fields = [
            'id', 'invoice', 'candidate_type', 'candidate_id', 'candidate_label', 'score',
            'score_source', 'probability', 'rank', 'explanation', 'features', 'status',
            'reviewed_by', 'reviewed_at', 'created_at',
        ]
        read_only_fields = fields

    def get_candidate_label(self, obj):
        if obj.candidate_type == MatchingCandidate.CandidateType.PO:
            from procurement.models import PurchaseOrder

            row = PurchaseOrder.objects.filter(id=obj.candidate_id).values('number').first()
            return row['number'] if row else str(obj.candidate_id)
        if obj.candidate_type == MatchingCandidate.CandidateType.GRN:
            from procurement.models import GRN

            row = GRN.objects.filter(id=obj.candidate_id).values('number').first()
            return row['number'] if row else str(obj.candidate_id)
        if obj.candidate_type == MatchingCandidate.CandidateType.INVOICE:
            row = Invoice.objects.filter(id=obj.candidate_id).values('invoice_number').first()
            return row['invoice_number'] if row else str(obj.candidate_id)
        return str(obj.candidate_id)


class CandidateDecisionSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=['ACCEPTED', 'REJECTED'])
    rationale = serializers.CharField(required=False, allow_blank=True, max_length=2000)


class ExtractionCorrectionSerializer(serializers.ModelSerializer):
    class Meta:
        model = ExtractionCorrection
        fields = [
            'id', 'invoice', 'document_id', 'field', 'original_value', 'corrected_value',
            'confidence', 'corrected_by', 'created_at',
        ]
        read_only_fields = fields


class ExtractionCorrectionCreateSerializer(serializers.Serializer):
    field = serializers.CharField(max_length=100)
    original_value = serializers.JSONField(required=False, allow_null=True)
    corrected_value = serializers.JSONField()
    confidence = serializers.FloatField(required=False, allow_null=True, min_value=0, max_value=1)
    document_id = serializers.UUIDField(required=False, allow_null=True)
    apply_to_invoice = serializers.BooleanField(default=False)

    def validate_field(self, value):
        allowed = {
            'invoice_number', 'invoice_date', 'supplier_name', 'invoice_total', 'taxable_amount',
            'gst_total', 'po_number', 'currency', 'line_items',
        }
        if value not in allowed and not value.startswith('line_items.'):
            raise serializers.ValidationError('Unsupported extraction field.')
        return value


class QualityInspectionSerializer(serializers.ModelSerializer):
    grn_number = serializers.CharField(source='grn.number', read_only=True)
    vendor_name = serializers.CharField(source='vendor.name', read_only=True)

    class Meta:
        model = QualityInspection
        fields = [
            'id', 'number', 'tenant', 'branch', 'vendor', 'vendor_name', 'grn', 'grn_number',
            'inspected_date', 'result', 'accepted_quantity', 'rejected_quantity',
            'reference', 'note', 'created_by', 'created_at',
        ]
        read_only_fields = fields


class QualityInspectionCreateSerializer(serializers.Serializer):
    grn = serializers.UUIDField()
    number = serializers.CharField(max_length=100)
    inspected_date = serializers.DateField(required=False, allow_null=True)
    result = serializers.ChoiceField(choices=['ACCEPTED', 'PARTIAL', 'REJECTED'], default='ACCEPTED')
    accepted_quantity = serializers.DecimalField(max_digits=18, decimal_places=6)
    rejected_quantity = serializers.DecimalField(max_digits=18, decimal_places=6, required=False, default=0)
    reference = serializers.CharField(max_length=255, required=False, allow_blank=True, default='')
    note = serializers.CharField(required=False, allow_blank=True, default='')


class SpendLeakageSerializer(serializers.ModelSerializer):
    invoice_number = serializers.CharField(source='invoice.invoice_number', read_only=True)

    class Meta:
        model = SpendLeakageSignal
        fields = [
            'id', 'invoice', 'invoice_number', 'code', 'classification', 'amount', 'evidence',
            'status', 'note', 'decision_by', 'decision_at', 'created_at', 'updated_at',
        ]
        read_only_fields = fields


class LeakageDecisionSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=['ACCEPTED', 'DISMISSED', 'RESOLVED', 'OPEN'])
    note = serializers.CharField(required=False, allow_blank=True, max_length=2000)


class MLModelVersionSerializer(serializers.ModelSerializer):
    class Meta:
        model = MLModelVersion
        fields = [
            'id', 'version_label', 'algorithm', 'features', 'metrics', 'artifact_path',
            'status', 'training_samples', 'trained_at', 'created_by', 'notes', 'created_at',
        ]
        read_only_fields = fields


class TrainModelSerializer(serializers.Serializer):
    notes = serializers.CharField(required=False, allow_blank=True, default='')
    limit = serializers.IntegerField(required=False, min_value=50, max_value=100000, default=20000)


class PolicySerializer(serializers.ModelSerializer):
    auto_approve = serializers.BooleanField(source='allow_ml_suggestions', required=False)

    class Meta:
        model = TenantReconciliationPolicy
        fields = [
            'high_confidence_min', 'medium_confidence_min', 'auto_approve',
            'require_quality_acceptance', 'require_human_review_for_low_confidence',
            'max_candidates', 'version', 'updated_at',
        ]

    def validate(self, attrs):
        high = attrs.get('high_confidence_min')
        medium = attrs.get('medium_confidence_min')
        instance = self.instance
        high = high if high is not None else (instance.high_confidence_min if instance else None)
        medium = medium if medium is not None else (instance.medium_confidence_min if instance else None)
        if high is not None and medium is not None and high <= medium:
            raise serializers.ValidationError('High confidence minimum must be greater than medium confidence minimum.')
        return attrs


class PolicyUpdateSerializer(serializers.Serializer):
    high_confidence_min = serializers.DecimalField(max_digits=5, decimal_places=4, required=False)
    medium_confidence_min = serializers.DecimalField(max_digits=5, decimal_places=4, required=False)
    allow_ml_suggestions = serializers.BooleanField(required=False)
    require_quality_acceptance = serializers.BooleanField(required=False)
    require_human_review_for_low_confidence = serializers.BooleanField(required=False)
    max_candidates = serializers.IntegerField(required=False, min_value=1, max_value=100)

    def validate(self, attrs):
        high = attrs.get('high_confidence_min')
        medium = attrs.get('medium_confidence_min')
        if high is not None and medium is not None and high <= medium:
            raise serializers.ValidationError('High confidence minimum must be greater than medium confidence minimum.')
        return attrs


class ReportRequestSerializer(serializers.Serializer):
    name = serializers.ChoiceField(choices=[
        ('vendor-spend', 'vendor-spend'), ('price-variance', 'price-variance'),
        ('quantity-variance', 'quantity-variance'), ('duplicate-invoice', 'duplicate-invoice'),
        ('gst-discrepancy', 'gst-discrepancy'), ('unmatched-transactions', 'unmatched-transactions'),
        ('pending-approval', 'pending-approval'), ('reconciliation-summary', 'reconciliation-summary'),
    ])
    from_date = serializers.DateField(required=False, allow_null=True)
    to_date = serializers.DateField(required=False, allow_null=True)
    vendor_id = serializers.UUIDField(required=False, allow_null=True)
    status = serializers.CharField(required=False, allow_blank=True, default='')
    branch_id = serializers.UUIDField(required=False, allow_null=True)
    format = serializers.ChoiceField(choices=['json', 'csv', 'xlsx', 'pdf'], default='json')


class InvoiceOptionSerializer(serializers.ModelSerializer):
    label = serializers.SerializerMethodField()

    class Meta:
        model = Invoice
        fields = ['id', 'label', 'invoice_number', 'status', 'invoice_date', 'invoice_total']
        read_only_fields = fields

    def get_label(self, obj):
        return f'{obj.invoice_number} — {getattr(obj.vendor, "name", None) or obj.supplier_name}'


# ============================================================
# NEW SERIALIZERS: Vendor Statement Reconciliation
# ============================================================

class VendorStatementReconciliationSerializer(serializers.ModelSerializer):
    supplier_statement_id = serializers.UUIDField(source='supplier_statement.id', read_only=True)
    vendor_name = serializers.CharField(source='supplier_statement.vendor.name', read_only=True)

    class Meta:
        model = VendorStatementReconciliation
        fields = [
            'id', 'supplier_statement', 'supplier_statement_id', 'vendor_name',
            'outcome', 'opening_balance_match', 'closing_balance_match',
            'total_invoices_matched', 'total_invoices_unmatched',
            'total_credits_matched', 'total_credits_unmatched',
            'total_payments_matched', 'total_payments_unmatched',
            'discrepancy_amount', 'discrepancy_details',
            'created_by', 'created_at', 'updated_at',
        ]
        read_only_fields = fields


class VendorStatementEntryMatchSerializer(serializers.ModelSerializer):
    statement_line_id = serializers.UUIDField(source='statement_line.id', read_only=True)
    reference = serializers.CharField(source='statement_line.reference', read_only=True)
    entry_date = serializers.DateField(source='statement_line.transaction_date', read_only=True)
    amount = serializers.DecimalField(source='statement_line.amount', max_digits=18, decimal_places=2, read_only=True)
    invoice_number = serializers.CharField(source='matched_invoice.invoice_number', read_only=True)
    payment_reference = serializers.CharField(source='matched_payment.reference_number', read_only=True)

    class Meta:
        model = VendorStatementEntryMatch
        fields = [
            'id', 'statement_line', 'statement_line_id', 'reference', 'entry_date', 'amount',
            'matched_invoice', 'invoice_number', 'matched_payment', 'payment_reference',
            'matched_credit_note', 'status', 'discrepancy_amount', 'discrepancy_details',
            'match_confidence', 'match_method', 'created_at', 'updated_at',
        ]
        read_only_fields = fields


# ============================================================
# NEW SERIALIZERS: Payment Reconciliation
# ============================================================

class PaymentReconciliationSerializer(serializers.ModelSerializer):
    invoice_number = serializers.CharField(source='invoice.invoice_number', read_only=True)
    vendor_name = serializers.CharField(source='invoice.vendor.name', read_only=True, default='')
    payment_reference = serializers.CharField(source='payment.reference_number', read_only=True)
    bank_txn_reference = serializers.CharField(source='bank_transaction.reference', read_only=True)

    class Meta:
        model = PaymentReconciliation
        fields = [
            'id', 'invoice', 'invoice_number', 'vendor_name', 'payment', 'payment_reference',
            'bank_transaction', 'bank_txn_reference', 'outcome', 'invoice_amount',
            'payment_amount', 'bank_amount', 'matched_amount', 'discrepancy_amount',
            'discrepancy_details', 'match_confidence', 'match_method',
            'created_by', 'created_at', 'updated_at',
        ]
        read_only_fields = fields


class BankTransactionEnrichmentSerializer(serializers.ModelSerializer):
    bank_txn_id = serializers.UUIDField(source='bank_transaction.id', read_only=True)
    bank_txn_reference = serializers.CharField(source='bank_transaction.reference', read_only=True)
    bank_txn_date = serializers.DateField(source='bank_transaction.transaction_date', read_only=True)
    bank_txn_amount = serializers.DecimalField(source='bank_transaction.amount', max_digits=18, decimal_places=2, read_only=True)

    class Meta:
        model = BankTransactionEnrichment
        fields = [
            'id', 'bank_transaction', 'bank_txn_id', 'bank_txn_reference', 'bank_txn_date', 'bank_txn_amount',
            'counterparty_name', 'counterparty_gstin', 'extracted_reference', 'narration',
            'enrichment_status', 'enrichment_data', 'created_at', 'updated_at',
        ]
        read_only_fields = fields


# ============================================================
# NEW SERIALIZERS: Duplicate Detection
# ============================================================

class DocumentFingerprintSerializer(serializers.ModelSerializer):
    document_filename = serializers.CharField(source='document.filename', read_only=True)

    class Meta:
        model = DocumentFingerprint
        fields = [
            'id', 'document', 'document_filename', 'algorithm', 'fingerprint',
            'content_hash', 'perceptual_hash', 'metadata', 'created_at',
        ]
        read_only_fields = fields


class DuplicateClusterMemberSerializer(serializers.ModelSerializer):
    invoice_number = serializers.CharField(source='invoice.invoice_number', read_only=True)
    vendor_name = serializers.CharField(source='invoice.vendor.name', read_only=True, default='')

    class Meta:
        model = DuplicateClusterMember
        fields = [
            'id', 'cluster', 'invoice', 'invoice_number', 'vendor_name',
            'match_type', 'similarity_score', 'matching_fields', 'evidence', 'created_at',
        ]
        read_only_fields = fields


class DuplicateClusterSerializer(serializers.ModelSerializer):
    primary_invoice_number = serializers.CharField(source='primary_invoice.invoice_number', read_only=True)
    primary_vendor_name = serializers.CharField(source='primary_invoice.vendor.name', read_only=True, default='')
    members = DuplicateClusterMemberSerializer(many=True, read_only=True)

    class Meta:
        model = DuplicateCluster
        fields = [
            'id', 'primary_invoice', 'primary_invoice_number', 'primary_vendor_name',
            'detection_method', 'cluster_score', 'status', 'members',
            'reviewed_by', 'reviewed_at', 'review_note', 'created_at', 'updated_at',
        ]
        read_only_fields = fields


class DuplicateClusterDecisionSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=['CONFIRMED', 'DISMISSED'])
    note = serializers.CharField(required=False, allow_blank=True, max_length=2000)


# ============================================================
# NEW SERIALIZERS: Approval Workflows
# ============================================================

class ReconciliationApprovalStepSerializer(serializers.ModelSerializer):
    class Meta:
        model = ReconciliationApprovalStep
        fields = [
            'id', 'workflow', 'sequence', 'role', 'assignee', 'approval_threshold',
            'auto_approve_below_threshold', 'required_approvals', 'sla_hours',
            'can_delegate', 'escalation_step', 'created_at', 'updated_at',
        ]
        read_only_fields = ['created_at', 'updated_at']


class ReconciliationApprovalWorkflowSerializer(serializers.ModelSerializer):
    steps = ReconciliationApprovalStepSerializer(many=True, read_only=True)

    class Meta:
        model = ReconciliationApprovalWorkflow
        fields = [
            'id', 'name', 'description', 'trigger', 'trigger_conditions',
            'is_active', 'version', 'steps', 'created_by', 'created_at', 'updated_at',
        ]
        read_only_fields = ['version', 'created_at', 'updated_at']


class ReconciliationApprovalWorkflowCreateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=200)
    description = serializers.CharField(required=False, allow_blank=True)
    trigger = serializers.ChoiceField(choices=ReconciliationApprovalWorkflow.Trigger.choices)
    trigger_conditions = serializers.JSONField(required=False, default=dict)
    branch = serializers.UUIDField(required=False, allow_null=True)
    steps = serializers.ListField(
        child=serializers.DictField(child=serializers.CharField()),
        required=False, default=list
    )


class ReconciliationApprovalDecisionSerializer(serializers.ModelSerializer):
    decided_by_name = serializers.CharField(source='decided_by.get_full_name', read_only=True)

    class Meta:
        model = ReconciliationApprovalDecision
        fields = [
            'id', 'instance', 'step', 'decision', 'comments', 'decided_by',
            'decided_by_name', 'decided_at',
        ]
        read_only_fields = fields


class ReconciliationApprovalInstanceSerializer(serializers.ModelSerializer):
    workflow_name = serializers.CharField(source='workflow.name', read_only=True)
    current_step_role = serializers.CharField(source='current_step.role', read_only=True)
    exception_code = serializers.CharField(source='exception.code', read_only=True)
    invoice_number = serializers.CharField(source='reconciliation_match.invoice.invoice_number', read_only=True)
    decisions = ReconciliationApprovalDecisionSerializer(many=True, read_only=True)

    class Meta:
        model = ReconciliationApprovalInstance
        fields = [
            'id', 'workflow', 'workflow_name', 'exception', 'reconciliation_match',
            'vendor_statement_reconciliation', 'payment_reconciliation',
            'duplicate_cluster', 'spend_leakage', 'status', 'current_step',
            'current_step_role', 'exception_code', 'invoice_number',
            'amount', 'priority', 'due_at', 'completed_at', 'decisions',
            'created_by', 'created_at', 'updated_at',
        ]
        read_only_fields = fields


class ApprovalDecisionSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=[
        'APPROVE', 'REJECT', 'REQUEST_INFO', 'ESCALATE'
    ])
    comments = serializers.CharField(required=False, allow_blank=True, max_length=2000)


# ============================================================
# NEW SERIALIZERS: Analytics Snapshots
# ============================================================

class ReconciliationKPISnapshotSerializer(serializers.ModelSerializer):
    class Meta:
        model = ReconciliationKPISnapshot
        fields = [
            'id', 'period', 'period_start', 'period_end',
            'total_invoices_processed', 'total_reconciled', 'auto_reconciliation_rate',
            'pending_reconciliation', 'total_exceptions', 'blocking_exceptions',
            'potential_duplicate_amount', 'total_discrepancy_value',
            'outstanding_payables', 'vendor_count', 'avg_reconciliation_time_hours',
            'ml_model_accuracy', 'created_at',
        ]
        read_only_fields = fields


class VendorReconciliationPerformanceSerializer(serializers.ModelSerializer):
    vendor_name = serializers.CharField(source='vendor.name', read_only=True)

    class Meta:
        model = VendorReconciliationPerformance
        fields = [
            'id', 'vendor', 'vendor_name', 'branch',
            'period_start', 'period_end',
            'total_invoices', 'total_amount', 'auto_reconciled', 'manual_reconciled',
            'exceptions_count', 'duplicate_detected',
            'price_variance_amount', 'quantity_variance_amount', 'tax_discrepancy_amount',
            'avg_reconciliation_time_hours', 'on_time_payment_rate',
            'created_at', 'updated_at',
        ]
        read_only_fields = fields


# ============================================================
# REQUEST SERIALIZERS
# ============================================================

class VendorStatementReconcileRequestSerializer(serializers.Serializer):
    vendor_id = serializers.UUIDField(required=False, allow_null=True)
    since_date = serializers.DateTimeField(required=False, allow_null=True)


class PaymentReconcileRequestSerializer(serializers.Serializer):
    since_date = serializers.DateTimeField(required=False, allow_null=True)
    branch_id = serializers.UUIDField(required=False, allow_null=True)


class DuplicateDetectionRequestSerializer(serializers.Serializer):
    invoice_id = serializers.UUIDField(required=False, allow_null=True)
    build_clusters = serializers.BooleanField(default=True)
    min_score = serializers.DecimalField(max_digits=5, decimal_places=4, required=False)


class KPISnapshotRequestSerializer(serializers.Serializer):
    period = serializers.ChoiceField(choices=ReconciliationKPISnapshot.Period.choices, default='MONTHLY')
    branch_id = serializers.UUIDField(required=False, allow_null=True)
    period_start = serializers.DateField(required=False, allow_null=True)
    period_end = serializers.DateField(required=False, allow_null=True)


class VendorPerformanceRequestSerializer(serializers.Serializer):
    branch_id = serializers.UUIDField(required=False, allow_null=True)
    period_start = serializers.DateField(required=False, allow_null=True)
    period_end = serializers.DateField(required=False, allow_null=True)


class ApprovalEscalationCheckSerializer(serializers.Serializer):
    pass  # No parameters needed


class CreateDefaultWorkflowsSerializer(serializers.Serializer):
    pass  # No parameters needed


class VendorPerformanceGenerateSerializer(serializers.Serializer):
    pass  # No parameters needed
