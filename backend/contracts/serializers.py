from rest_framework import serializers

from .models import (
    Contract,
    ContractType,
    ContractDocument,
    ContractVersion,
    ContractParty,
    ContractClause,
    ContractClauseCategory,
    ContractRisk,
    ContractObligation,
    ContractSLA,
    ContractRenewal,
)


# ── Contract Serializers ────────────────────────────────────────────────

class ContractTypeSerializer(serializers.ModelSerializer):
    class Meta:
        model = ContractType
        fields = ["id", "name", "code", "description", "supported_formats", "enable_ai_analysis", "enable_risk_detection", "enable_obligation_extraction"]


class ContractSerializer(serializers.ModelSerializer):
    class Meta:
        model = Contract
        fields = [
            "id", "contract_number", "title", "contract_type", "counterparty",
            "owner", "department", "effective_date", "expiry_date", "renewal_date",
            "currency", "contract_value", "payment_terms", "status", "approval_status",
            "risk_rating", "tags", "metadata", "vendor", "created_at", "updated_at"
        ]
        read_only_fields = ["created_at", "updated_at"]


class ContractListSerializer(serializers.ModelSerializer):
    class Meta:
        model = Contract
        fields = [
            "id", "contract_number", "title", "contract_type", "counterparty",
            "status", "risk_rating", "owner", "created_at"
        ]


# ── Document Serializers ────────────────────────────────────────────────

class ContractDocumentSerializer(serializers.ModelSerializer):
    class Meta:
        model = ContractDocument
        fields = [
            "id", "version", "is_current", "extraction_status", "ai_analysis_status",
            "uploaded_at", "uploaded_by"
        ]
        read_only_fields = ["uploaded_at", "uploaded_by", "version", "is_current"]


# ── Version Serializer ─────────────────────────────────────────────────

class ContractVersionSerializer(serializers.ModelSerializer):
    class Meta:
        model = ContractVersion
        fields = ["id", "version", "change_notes", "created_at", "created_by"]
        read_only_fields = ["created_at", "created_by"]


# ── Party Serializer ───────────────────────────────────────────────────

class ContractPartySerializer(serializers.ModelSerializer):
    class Meta:
        model = ContractParty
        fields = ["id", "name", "role", "party_order", "is_primary", "vendor", "email", "phone"]


# ── Clause Serializer ──────────────────────────────────────────────────

class ContractClauseSerializer(serializers.ModelSerializer):
    class Meta:
        model = ContractClause
        fields = [
            "id", "title", "category", "clause_order", "is_primary", "page_number",
            "risk_classification", "ai_confidence", "ai_explanation", "extracted_at"
        ]
        read_only_fields = ["extracted_at"]


# ── Clause Category Serializer ─────────────────────────────────────────

class ContractClauseCategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = ContractClauseCategory
        fields = ["id", "name", "description", "ai_hint"]


# ── Risk Serializer ────────────────────────────────────────────────────

class ContractRiskSerializer(serializers.ModelSerializer):
    class Meta:
        model = ContractRisk
        fields = [
            "id", "risk_id", "title", "severity", "risk_category", "description",
            "explanation", "suggested_action", "review_status", "identified_at",
            "reviewed_at"
        ]
        read_only_fields = ["identified_at"]


# ── Obligation Serializer ─────────────────────────────────────────────

class ContractObligationSerializer(serializers.ModelSerializer):
    class Meta:
        model = ContractObligation
        fields = [
            "id", "description", "responsible_party", "internal_owner",
            "start_date", "due_date", "frequency", "completion_status",
            "reminder_configured", "reminder_interval_days",
            "escalation_configured", "escalation_interval_days", "created_at"
        ]
        read_only_fields = ["created_at"]


# ── SLA Serializer ─────────────────────────────────────────────────────

class ContractSLASerializer(serializers.ModelSerializer):
    class Meta:
        model = ContractSLA
        fields = ["id", "metric", "target_value", "current_value", "measurement_period",
                  "penalty_description", "is_primary", "created_at"]
        read_only_fields = ["created_at"]


# ── Renewal Serializer ─────────────────────────────────────────────────

class ContractRenewalSerializer(serializers.ModelSerializer):
    class Meta:
        model = ContractRenewal
        fields = [
            "id", "due_date", "notice_period_days", "auto_renewal", "renewal_cost",
            "status", "decision_notes", "decided_at", "decided_by"
        ]
        read_only_fields = ["decided_at", "decided_by"]


# ── Document Processing Serializers ───────────────────────────────────────

class ContractDocumentUploadSerializer(serializers.ModelSerializer):
    """Serializer for contract document upload."""
    class Meta:
        model = ContractDocument
        fields = [
            "id", "version", "is_current", "extraction_status", "ai_analysis_status",
            "uploaded_at"
        ]
        read_only_fields = ["uploaded_at", "version", "is_current"]


class ClauseExtractionRequestSerializer(serializers.Serializer):
    """Serializer for clause extraction request."""
    include_risks = serializers.BooleanField(default=True, help_text="Whether to identify risks from clauses")
    min_confidence = serializers.DecimalField(
        max_digits=3, decimal_places=2, default=0.5,
        help_text="Minimum AI confidence threshold for clause inclusion"
    )


class RiskIdentificationRequestSerializer(serializers.Serializer):
    """Serializer for risk identification request."""
    severity_threshold = serializers.ChoiceField(
        choices=[("CRITICAL", "CRITICAL"), ("HIGH", "HIGH"), ("MEDIUM", "MEDIUM")],
        default="MEDIUM", help_text="Minimum severity to flag"
    )
    auto_mitigate = serializers.BooleanField(default=False, help_text="Whether to auto-mitigate identified risks")