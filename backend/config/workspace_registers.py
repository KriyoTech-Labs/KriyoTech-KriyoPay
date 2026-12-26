from decimal import Decimal
from uuid import UUID

from django.db.models import Case, DecimalField, F, OuterRef, Q, Subquery, Sum, Value, When
from django.db.models.functions import Coalesce, Greatest
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework.exceptions import ValidationError
from rest_framework.generics import GenericAPIView
from rest_framework.pagination import PageNumberPagination

from accounts.permissions import HasTenantMembership
from config.branch_scope import get_user_assigned_branches, scope_to_selected_branch
from inventory.models import StockBalance, StockItem, StockLocation, WarehouseLot
from ledger.models import Account, JournalEntry
from procurement.models import GRN, PurchaseOrder


class WorkspaceRegisterPagination(PageNumberPagination):
    page_size = 25
    page_size_query_param = "page_size"
    max_page_size = 50


class WorkspaceRegister(GenericAPIView):
    permission_classes = [HasTenantMembership]
    pagination_class = WorkspaceRegisterPagination
    columns = ()
    search_fields = ()
    filter_field = ""
    filter_values = {}
    date_field = ""

    def get(self, request):
        rows = scope_to_selected_branch(self.get_queryset().filter(tenant=request.tenant), request)
        search = request.query_params.get("search", "").strip()[:200]
        if search:
            rows = rows.filter(Q(*[(f"{field}__icontains", search) for field in self.search_fields], _connector=Q.OR))
        record = request.query_params.get("record")
        if record:
            try:
                rows = rows.filter(pk=UUID(record))
            except ValueError:
                raise ValidationError({"record": "Choose a valid record."}) from None
        filter_key = request.query_params.get("filter", "")
        if filter_key:
            if filter_key not in self.filter_values:
                raise ValidationError("Choose an available register filter.")
            rows = rows.filter(**{self.filter_field: self.filter_values[filter_key]})
        dates = {}
        for parameter, lookup in (("from_date", "gte"), ("to_date", "lte")):
            raw_date = request.query_params.get(parameter, "")
            if not raw_date:
                continue
            try:
                date = parse_date(raw_date) if len(raw_date) == 10 else None
            except ValueError:
                date = None
            if not self.date_field or date is None:
                raise ValidationError("Choose a valid date for this register.")
            dates[lookup] = date
        if "gte" in dates and "lte" in dates and dates["gte"] > dates["lte"]:
            raise ValidationError("The start date must be on or before the end date.")
        if dates:
            rows = rows.filter(**{f"{self.date_field}__{lookup}": value for lookup, value in dates.items()})
        ordering = request.query_params.get("ordering", "")
        if ordering:
            if ordering.removeprefix("-") not in self.columns:
                raise ValidationError("Choose an available sort column.")
            rows = rows.order_by(ordering, "id")
        page = self.paginate_queryset(rows.values("id", *self.columns))
        return self.get_paginated_response([
            {field: str(value) if isinstance(value, Decimal) else value for field, value in row.items()}
            for row in page
        ])


class ActiveRegister(WorkspaceRegister):
    filter_field = "is_active"
    filter_values = {"active": True, "inactive": False}


class WarehouseItems(ActiveRegister):
    queryset = StockItem.objects.order_by("code", "id")
    columns = ("code", "name", "category", "reorder_level", "is_active")
    search_fields = ("code", "name")


class WarehouseLocations(ActiveRegister):
    queryset = StockLocation.objects.order_by("code", "id")
    columns = ("code", "name", "location_type", "is_active")
    search_fields = ("code", "name")


class WarehouseBalances(WorkspaceRegister):
    queryset = StockBalance.objects.order_by("stock_item__code", "location__code", "id")
    columns = ("stock_item__code", "stock_item__name", "location__name", "client__name", "stock_owner",
               "quantity_on_hand", "quantity_allocated", "quantity_available", "pickable")
    search_fields = ("stock_item__code", "stock_item__name", "location__name", "stock_owner")

    def get_queryset(self):
        tenant = self.request.tenant
        quantity = DecimalField(max_digits=18, decimal_places=6)
        zero = Value(Decimal("0"), output_field=quantity)
        expired = WarehouseLot.objects.filter(balance_id=OuterRef("pk"), expiry__lte=timezone.localdate()).values(
            "balance_id").annotate(total=Sum("quantity")).values("total")
        return super().get_queryset().filter(stock_item__tenant=tenant).filter(
            Q(location__isnull=True) | Q(location__tenant=tenant),
            Q(client__isnull=True) | Q(client__tenant=tenant),
        ).annotate(
            stock_owner=Coalesce("client__name", Value("Company stock")),
            pickable=Case(
                When(location__location_type__in=["RECEIVING", "PACKING", "STAGING", "QUARANTINE"], then=zero),
                default=Greatest(F("quantity_available") - Coalesce(Subquery(expired), zero), zero),
                output_field=quantity,
            ),
        )


class AccountingAccounts(ActiveRegister):
    queryset = Account.objects.order_by("code", "id")
    columns = ("code", "name", "account_type", "normal_balance", "is_active")
    search_fields = ("code", "name")


class AccountingJournal(WorkspaceRegister):
    queryset = JournalEntry.objects.order_by("-date", "-entry_number", "id")
    columns = ("entry_number", "date", "description", "status", "total_debit", "total_credit")
    search_fields = ("entry_number", "description", "reference")
    filter_field = "status"
    filter_values = {value: value for value in JournalEntry.Status.values}
    date_field = "date"


class JournalRegisterDetail(GenericAPIView):
    permission_classes = [HasTenantMembership]
    pagination_class = WorkspaceRegisterPagination

    def get(self, request, entry_id):
        entries = scope_to_selected_branch(JournalEntry.objects.filter(tenant=request.tenant), request)
        entry = get_object_or_404(entries, pk=entry_id)
        lines = entry.lines.filter(tenant=request.tenant, account__tenant=request.tenant).select_related("account").order_by("line_number")
        assigned = get_user_assigned_branches(request)
        visible_branches = set(assigned) if assigned is not None else None
        records = []
        for line in self.paginate_queryset(lines):
            account = line.account
            show_account = not account.branch_id or visible_branches is None or account.branch_id in visible_branches
            records.append({
                "id": str(line.pk), "number": line.line_number, "description": line.description,
                "account_code": account.code if show_account else None,
                "account_name": account.name if show_account else None,
                "debit": str(line.debit), "credit": str(line.credit),
            })
        response = self.get_paginated_response(records)
        response.data["entry"] = {
            "number": entry.entry_number, "date": entry.date, "description": entry.description,
            "reference": entry.reference, "status": entry.status, "posted_at": entry.posted_at,
            "total_debit": str(entry.total_debit), "total_credit": str(entry.total_credit),
        }
        return response


class PurchaseOrderRegister(WorkspaceRegister):
    queryset = PurchaseOrder.objects.order_by("-order_date", "number", "id")
    columns = ("number", "vendor__name", "order_date", "status", "revision")
    search_fields = ("number", "vendor__name")
    filter_field = "status"
    filter_values = {value: value for value in PurchaseOrder.Status.values}
    date_field = "order_date"

    def get_queryset(self):
        return super().get_queryset().filter(vendor__tenant=self.request.tenant)


class GoodsReceiptRegister(WorkspaceRegister):
    queryset = GRN.objects.order_by("-received_at", "number", "id")
    columns = ("number", "vendor__name", "received_at", "quality_status", "service_accepted")
    search_fields = ("number", "vendor__name")
    filter_field = "quality_status"
    filter_values = {value: value for value in GRN.QualityStatus.values}
    date_field = "received_at"

    def get_queryset(self):
        return super().get_queryset().filter(vendor__tenant=self.request.tenant)
