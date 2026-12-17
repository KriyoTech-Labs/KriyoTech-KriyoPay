from django.urls import path
from . import views

app_name = "contracts"

urlpatterns = [
    # Contract repository
    path("", views.contract_list, name="contract_list"),
    path("create/", views.contract_create, name="contract_create"),
    path("<uuid:contract_id>/", views.contract_detail, name="contract_detail"),
    path("<uuid:contract_id>/edit/", views.contract_edit, name="contract_edit"),
    # Document upload
    path("<uuid:contract_id>/upload/", views.contract_document_upload, name="contract_document_upload"),
    path("<uuid:contract_id>/documents/", views.contract_document_list, name="contract_document_list"),
    # AI analysis
    path("<uuid:contract_id>/analyze/", views.contract_analyze, name="contract_analyze"),
    path("<uuid:contract_id>/analysis/", views.contract_analysis_detail, name="contract_analysis_detail"),
    # Clauses
    path("<uuid:contract_id>/clauses/", views.contract_clause_list, name="contract_clause_list"),
    # Risks
    path("<uuid:contract_id>/risks/", views.contract_risk_list, name="contract_risk_list"),
    # Obligations
    path("<uuid:contract_id>/obligations/", views.contract_obligation_list, name="contract_obligation_list"),
    # SLA
    path("<uuid:contract_id>/slas/", views.contract_sla_list, name="contract_sla_list"),
    # Renewals
    path("<uuid:contract_id>/renewals/", views.contract_renewal_list, name="contract_renewal_list"),
    # Approvals
    path("<uuid:contract_id>/approvals/", views.contract_approval_list, name="contract_approval_list"),
    # Assistant query
    path("assistant/query/", views.contract_assistant_query, name="contract_assistant_query"),
    # Comparison
    path("<uuid:contract_id>/compare/<uuid:other_contract_id>/", views.contract_compare, name="contract_compare"),
]