from django.urls import path

from . import views
from .reporting import Reports, ScheduleCollection, ScheduleDetail
from .claim_views import (ClaimAccounts, ClaimDetail, Claims, ClaimsAging, ClaimSettlementDetail,
                          ClaimSettlements, Policies, Providers, VerifyPolicy)

urlpatterns = [
    path("options", views.Options.as_view()),
    path("overview", views.Dashboard.as_view()),
    path("import", views.Import.as_view()),
    path("rules", views.Rules.as_view()),
    path("exceptions", views.Exceptions.as_view()),
    path("exceptions/<uuid:pk>", views.ExceptionDetail.as_view()),
    path("procurement", views.Procurement.as_view()),
    path("procurement/<uuid:pk>", views.Procurement.as_view()),
    path("inventory", views.Inventory.as_view()),
    path("inventory/options", views.InventoryOptions.as_view()),
    path("department-access", views.DepartmentAccess.as_view()),
    path("department-access/<uuid:pk>", views.DepartmentAccessDetail.as_view()),
    path("reports", Reports.as_view()),
    path("report-schedules", ScheduleCollection.as_view()),
    path("report-schedules/<int:pk>", ScheduleDetail.as_view()),
    path("insurance/providers", Providers.as_view()),
    path("insurance/policies", Policies.as_view()),
    path("insurance/policies/<uuid:pk>/verify", VerifyPolicy.as_view()),
    path("insurance/claims", Claims.as_view()),
    path("insurance/claims/<uuid:pk>", ClaimDetail.as_view()),
    path("insurance/claims/<uuid:pk>/accounts", ClaimAccounts.as_view()),
    path("insurance/claims/<uuid:pk>/settlements", ClaimSettlements.as_view()),
    path("insurance/claims/<uuid:pk>/settlements/<uuid:settlement_id>", ClaimSettlementDetail.as_view()),
    path("insurance/aging", ClaimsAging.as_view()),
]

