from django.contrib import admin

# Register your models here.
from .models import (
    Contract,
    ContractType,
    ContractStatus,
    ContractDocument,
    ContractVersion,
    ContractParty,
    ContractClause,
    ContractClauseCategory,
    ContractRisk,
    ContractRisk,
    ContractObligation,
    ContractSLA,
    ContractRenewal,
)
from .models import ContractRiskSeverity  # noqa (if referenced)

# Admin setups can be expanded per phase


@admin.register(ContractType)
class ContractTypeAdmin(admin.ModelAdmin):
    list_display = ["name", "code", "enable_ai_analysis", "enable_risk_detection"]
    search_fields = ["name", "code"]
    list_filter = ["enable_ai_analysis", "enable_risk_detection"]


@admin.register(Contract)
class ContractAdmin(admin.ModelAdmin):
    list_display = [
        "title",
        "contract_number",
        "counterparty",
        "contract_type",
        "status",
        "approval_status",
        "risk_rating",
        "owner",
        "created_at",
    ]
    list_filter = ["status", "contract_type", "risk_rating", "created_at"]
    search_fields = ["title", "contract_number", "counterparty", "department"]
    readonly_fields = ["created_at", "updated_at"]
    filter_horizontal = ["tags"]


@admin.register(ContractDocument)
class ContractDocumentAdmin(admin.ModelAdmin):
    list_display = ["__str__", "contract", "version", "is_current", "extraction_status", "ai_analysis_status", "uploaded_at"]
    list_filter = ["extraction_status", "ai_analysis_status", "is_current", "uploaded_at"]
    search_fields = ["contract__title", "contract__contract_number"]
    raw_id_fields = ["contract"]


@admin.register(ContractVersion)
class ContractVersionAdmin(admin.ModelAdmin):
    list_display = ["__str__", "contract", "version", "change_notes", "created_at"]
    list_filter = ["created_at"]
    search_fields = ["contract__title", "change_notes"]
    raw_id_fields = ["contract"]


@admin.register(ContractParty)
class ContractPartyAdmin(admin.ModelAdmin):
    list_display = ["__str__", "contract", "party_order", "role", "is_primary"]
    list_filter = ["role", "is_primary"]
    search_fields = ["name", "contract__title"]


@admin.register(ContractClauseCategory)
class ContractClauseCategoryAdmin(admin.ModelAdmin):
    list_display = ["name", "ai_hint", "description"]
    search_fields = ["name", "ai_hint"]


@admin.register(ContractClause)
class ContractClauseAdmin(admin.ModelAdmin):
    list_display = ["__str__", "contract", "category", "is_primary", "ai_confidence", "risk_classification"]
    list_filter = ["category", "is_primary", "risk_classification"]
    search_fields = ["title", "clause_text", "contract__title"]
    raw_id_fields = ["contract"]


@admin.register(ContractRisk)
class ContractRiskAdmin(admin.ModelAdmin):
    list_display = ["__str__", "contract", "severity", "review_status", "identified_at"]
    list_filter = ["severity", "review_status", "identified_at"]
    search_fields = ["title", "description", "contract__title"]
    raw_id_fields = ["contract", "related_clause"]
    list_editable = ["review_status"]


@admin.register(ContractObligation)
class ContractObligationAdmin(admin.ModelAdmin):
    list_display = ["__str__", "contract", "responsible_party", "frequency", "due_date", "completion_status"]
    list_filter = ["frequency", "completion_status", "due_date"]
    search_fields = ["description", "responsible_party", "contract__title"]
    raw_id_fields = ["contract"]


@admin.register(ContractSLA)
class ContractSLAAdmin(admin.ModelAdmin):
    list_display = ["__str__", "contract", "metric", "target_value", "is_primary"]
    list_filter = ["is_primary", "metric"]
    search_fields = ["metric", "contract__title"]


@admin.register(ContractRenewal)
class ContractRenewalAdmin(admin.ModelAdmin):
    list_display = ["__str__", "contract", "status", "due_date", "notice_period_days", "auto_renewal"]
    list_filter = ["status", "auto_renewal", "due_date"]
    search_fields = ["contract__title", "decision_notes"]
    raw_id_fields = ["contract"]