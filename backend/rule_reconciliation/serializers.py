"""Serialization helpers for the deterministic reconciliation API."""

from rest_framework import serializers

from rule_reconciliation.models import (
    InvoiceIdentity,
    LineComparison,
    RuleConfig,
    RuleReconciliation,
    RuleResult,
    RuleRun,
)


class RuleConfigSerializer(serializers.ModelSerializer):
    effective = serializers.SerializerMethodField()

    class Meta:
        model = RuleConfig
        fields = [
            'reuse_matching_setting',
            'amount_tolerance_amount',
            'amount_tolerance_percent',
            'rate_tolerance_amount',
            'rate_tolerance_percent',
            'quantity_tolerance_amount',
            'quantity_tolerance_percent',
            'tax_tolerance_amount',
            'tax_tolerance_percent',
            'allow_partial_delivery',
            'allow_partial_invoicing',
            'require_grn',
            'require_approved_vendor',
            'version',
            'updated_at',
            'effective',
        ]
        read_only_fields = ['version', 'updated_at', 'effective']

    def get_effective(self, obj):
        return {key: str(value) for key, value in obj.effective().items()}


class RuleResultSerializer(serializers.ModelSerializer):
    class Meta:
        model = RuleResult
        fields = ['rule_code', 'status', 'severity', 'expected', 'actual', 'difference', 'tolerance', 'message', 'evidence']


class LineComparisonSerializer(serializers.ModelSerializer):
    class Meta:
        model = LineComparison
        fields = ['invoice_line_id', 'purchase_order_line_id', 'grn_line_ids', 'status', 'values', 'exceptions']


class RuleRunSerializer(serializers.ModelSerializer):
    rule_results = RuleResultSerializer(many=True, read_only=True)
    line_comparisons = LineComparisonSerializer(many=True, read_only=True)

    class Meta:
        model = RuleRun
        fields = [
            'id', 'run_number', 'status', 'rules_version', 'totals', 'comparison_rows',
            'summary', 'config_snapshot', 'started_at', 'completed_at', 'rule_results', 'line_comparisons',
        ]


class ReconciliationSummarySerializer(serializers.ModelSerializer):
    invoice_number = serializers.CharField(source='invoice.invoice_number', read_only=True)
    invoice_date = serializers.DateField(source='invoice.invoice_date', read_only=True)
    due_date = serializers.DateField(source='invoice.due_date', read_only=True)
    po_number = serializers.CharField(source='invoice.po_number', read_only=True)
    supplier_name = serializers.CharField(source='invoice.supplier_name', read_only=True)
    supplier_gstin = serializers.CharField(source='invoice.supplier_gstin', read_only=True)
    vendor_name = serializers.CharField(source='invoice.vendor.name', read_only=True, default=None)
    invoice_total = serializers.DecimalField(source='invoice.invoice_total', max_digits=18, decimal_places=2, read_only=True)
    taxable_total = serializers.DecimalField(source='invoice.taxable_total', max_digits=18, decimal_places=2, read_only=True)
    gst_total = serializers.DecimalField(source='invoice.gst_total', max_digits=18, decimal_places=2, read_only=True)
    invoice_status = serializers.CharField(source='invoice.status', read_only=True)
    open_exceptions = serializers.SerializerMethodField()
    last_run_status = serializers.CharField(source='last_run.status', read_only=True, default=None)

    class Meta:
        model = RuleReconciliation
        fields = [
            'id', 'invoice_id', 'invoice_number', 'invoice_date', 'due_date', 'po_number',
            'supplier_name', 'supplier_gstin', 'vendor_name', 'invoice_total', 'taxable_total', 'gst_total',
            'invoice_status', 'status', 'approval_status', 'rules_version', 'run_number', 'last_run_status',
            'duplicate_of_id', 'summary', 'open_exceptions', 'approved_by_id', 'approved_at',
            'rejected_at', 'rejection_reason', 'created_at', 'updated_at',
        ]

    def get_open_exceptions(self, obj):
        return obj.invoice.exceptions.filter(status__in=['OPEN', 'ASSIGNED']).count()


class ReconciliationDetailSerializer(ReconciliationSummarySerializer):
    last_run = RuleRunSerializer(read_only=True)
    runs = serializers.SerializerMethodField()
    exceptions = serializers.SerializerMethodField()
    identity = serializers.SerializerMethodField()
    lines = serializers.SerializerMethodField()

    class Meta(ReconciliationSummarySerializer.Meta):
        fields = ReconciliationSummarySerializer.Meta.fields + ['last_run', 'runs', 'exceptions', 'identity', 'lines']

    def get_runs(self, obj):
        runs = obj.runs.all().order_by('-run_number')[:20]
        return RuleRunSerializer(runs, many=True).data

    def get_exceptions(self, obj):
        return [
            {
                'id': str(e.pk),
                'code': e.code,
                'description': e.description,
                'expected_value': e.expected_value,
                'actual_value': e.actual_value,
                'severity': e.severity,
                'priority': e.priority,
                'blocking': e.blocking,
                'status': e.status,
                'assigned_to_id': str(e.assigned_to_id) if e.assigned_to_id else None,
                'resolution_action': e.resolution_action,
                'resolution_note': e.resolution_note,
                'override_reason': e.override_reason,
                'details': e.details,
                'created_at': e.created_at,
                'resolved_at': e.resolved_at,
            }
            for e in obj.invoice.exceptions.all().order_by('-created_at')
        ]

    def get_identity(self, obj):
        identity = InvoiceIdentity.objects.filter(invoice=obj.invoice).first()
        if not identity:
            return None
        return {
            'supplier_gstin_normalized': identity.supplier_gstin_normalized,
            'invoice_number_normalized': identity.invoice_number_normalized,
            'invoice_date': identity.invoice_date,
            'invoice_total': str(identity.invoice_total),
            'document_checksum': identity.document_checksum,
        }

    def get_lines(self, obj):
        return [
            {
                'id': str(line.pk),
                'line_no': line.line_no,
                'item_code': line.item_code,
                'description': line.description,
                'hsn_sac': line.hsn_sac,
                'quantity': str(line.quantity),
                'uom': line.uom,
                'rate': str(line.rate),
                'taxable_value': str(line.taxable_value),
                'gst_rate': str(line.gst_rate),
                'gst_amount': str(line.gst_amount),
                'cgst_rate': str(line.cgst_rate),
                'cgst_amount': str(line.cgst_amount),
                'sgst_rate': str(line.sgst_rate),
                'sgst_amount': str(line.sgst_amount),
                'igst_rate': str(line.igst_rate),
                'igst_amount': str(line.igst_amount),
                'tds_amount': str(line.tds_amount),
            }
            for line in obj.invoice.lines.all().order_by('line_no')
        ]
