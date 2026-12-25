"""Serializers for the universal reconciliation API (all document categories)."""

from rest_framework import serializers

from exceptions_app.models import InvoiceException
from rule_reconciliation.models import (
    ReconciliationExecution,
    ReconciliationRecord,
    ReconciliationResult,
    RuleConfig,
    RuleResult,
    RuleRun,
)
from rule_reconciliation.services.config import RuleConfigurationService


class ReconciliationRuleSerializer(serializers.Serializer):
    rule_code = serializers.CharField()
    document_type = serializers.CharField()
    name = serializers.CharField()
    description = serializers.CharField(required=False, default='')
    category = serializers.CharField(required=False, default='')
    severity = serializers.CharField(required=False, default='HIGH')
    is_enabled = serializers.BooleanField(required=False, default=True)
    is_blocking = serializers.BooleanField(required=False, default=True)
    execution_priority = serializers.IntegerField(required=False, default=100)
    tolerance_amount = serializers.CharField(required=False, default='0.00')
    tolerance_percent = serializers.CharField(required=False, default='0.000')


class UniversalReconciliationSummarySerializer(serializers.ModelSerializer):
    document_label = serializers.SerializerMethodField()
    last_run_status = serializers.CharField(source='last_run.status', read_only=True, default=None)
    open_exceptions = serializers.SerializerMethodField()

    class Meta:
        model = ReconciliationRecord
        fields = [
            'id', 'document_type', 'document_id', 'document_label', 'status',
            'approval_status', 'rules_version', 'run_number',
            'matched_amount', 'expected_amount', 'difference_amount',
            'summary', 'approved_by_id', 'approved_at',
            'rejected_at', 'rejection_reason', 'created_at', 'updated_at',
            'open_exceptions', 'last_run_status',
        ]

    def get_document_label(self, obj):
        return obj.document_label or str(obj.document_id or obj.invoice_id)

    def get_open_exceptions(self, obj):
        return obj.invoice.exceptions.filter(status__in=['OPEN', 'ASSIGNED']).count() if obj.invoice_id else 0


class UniversalReconciliationDetailSerializer(UniversalReconciliationSummarySerializer):
    last_run = serializers.SerializerMethodField()
    runs = serializers.SerializerMethodField()
    exceptions = serializers.SerializerMethodField()

    class Meta(UniversalReconciliationSummarySerializer.Meta):
        fields = UniversalReconciliationSummarySerializer.Meta.fields + [
            'last_run', 'runs', 'exceptions',
        ]

    def get_last_run(self, obj):
        if obj.last_run:
            return UniversalReconciliationExecutionSerializer(obj.last_run).data
        return None

    def get_runs(self, obj):
        runs = obj.runs.order_by('-run_number')[:20]
        return UniversalReconciliationExecutionSerializer(runs, many=True).data

    def get_exceptions(self, obj):
        qs = obj.invoice.exceptions.all().order_by('-created_at') if obj.invoice_id else InvoiceException.objects.none()
        return ReconciliationExceptionSerializer(qs, many=True).data


class UniversalReconciliationExecutionSerializer(serializers.ModelSerializer):
    rule_results = serializers.SerializerMethodField()

    class Meta:
        model = RuleRun
        fields = [
            'id', 'run_number', 'status', 'rules_version', 'totals', 'summary',
            'comparison_rows', 'config_snapshot', 'triggered_by', 'started_at',
            'completed_at', 'rule_results',
        ]

    def get_rule_results(self, obj):
        qs = RuleResult.objects.filter(run=obj).order_by('id')
        return ReconciliationResultSerializer(qs, many=True).data


class ReconciliationResultSerializer(serializers.ModelSerializer):
    class Meta:
        model = RuleResult
        fields = [
            'id', 'rule_code', 'status', 'severity', 'expected', 'actual',
            'difference', 'tolerance', 'message', 'evidence', 'created_at',
        ]


class ReconciliationExceptionSerializer(serializers.ModelSerializer):
    class Meta:
        model = InvoiceException
        fields = [
            'id', 'code', 'description', 'expected_value', 'actual_value',
            'severity', 'priority', 'blocking', 'status', 'assigned_to_id',
            'resolution_action', 'resolution_note', 'override_reason',
            'details', 'created_at', 'resolved_at',
        ]


class ExceptionResolveSerializer(serializers.Serializer):
    action = serializers.CharField()
    note = serializers.CharField(required=False, default='')
    assign_to = serializers.UUIDField(required=False, allow_null=True, default=None)


class RuleConfigSerializer(serializers.ModelSerializer):
    effective = serializers.SerializerMethodField()

    class Meta:
        model = RuleConfig
        fields = [
            'reuse_matching_setting', 'amount_tolerance_amount',
            'amount_tolerance_percent', 'rate_tolerance_amount',
            'rate_tolerance_percent', 'quantity_tolerance_amount',
            'quantity_tolerance_percent', 'tax_tolerance_amount',
            'tax_tolerance_percent', 'allow_partial_delivery',
            'allow_partial_invoicing', 'require_grn',
            'require_approved_vendor', 'version', 'updated_at', 'effective',
        ]
        read_only_fields = ['version', 'updated_at', 'effective']

    def get_effective(self, obj):
        return {key: str(value) for key, value in obj.effective().items()}
