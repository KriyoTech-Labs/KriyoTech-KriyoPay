from collections import defaultdict

from django.db import IntegrityError, transaction
from django.db.models import F, Q, Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.generics import GenericAPIView
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response

from accounts.models import Membership
from accounts.permissions import HasTenantMembership
from audit.models import AuditLog
from config.branch_scope import get_selected_branch, get_user_assigned_branches, scope_to_selected_branch, validate_branch_access
from fleet.models import FleetCustomer
from tenants.models import Branch

from .models import StockBalance, StockItem, StockLocation, StockMovement, WarehouseLine, WarehouseLot, WarehouseWork
from .warehouse import Kind, Location, Status, ZERO, actions_for, advance, location_load, site_locations, suggest_bins, validate_tracking


class Quantity(serializers.DecimalField):
    def __init__(self, **kwargs):
        super().__init__(max_digits=18, decimal_places=6, min_value=ZERO, **kwargs)


class WorkLineInput(serializers.Serializer):
    item = serializers.UUIDField(required=False)
    bin = serializers.UUIDField(required=False)
    destination_bin = serializers.UUIDField(required=False)
    origin_line = serializers.UUIDField(required=False)
    quantity = Quantity()
    unit_cost = serializers.DecimalField(max_digits=18, decimal_places=2, min_value=ZERO, default=ZERO)
    batch = serializers.CharField(max_length=100, allow_blank=True, default="")
    expiry = serializers.DateField(required=False, allow_null=True)
    serials = serializers.ListField(child=serializers.CharField(max_length=100), max_length=250, default=list)


class WorkInput(serializers.Serializer):
    site = serializers.UUIDField()
    client = serializers.UUIDField(required=False)
    kind = serializers.ChoiceField(choices=Kind.choices)
    reference = serializers.CharField(max_length=80)
    planned_date = serializers.DateField(required=False)
    notes = serializers.CharField(max_length=2000, allow_blank=True, default="")
    receiving = serializers.UUIDField(required=False)
    packing = serializers.UUIDField(required=False)
    staging = serializers.UUIDField(required=False)
    lines = WorkLineInput(many=True, allow_empty=False, max_length=100)


class StepLineInput(serializers.Serializer):
    id = serializers.UUIDField()
    quantity = Quantity(required=False)
    bin = serializers.UUIDField(required=False)
    serials = serializers.ListField(child=serializers.CharField(max_length=100), max_length=250, required=False)
    disposition = serializers.ChoiceField(choices=WarehouseLine.Disposition.choices, required=False)
    note = serializers.CharField(max_length=300, allow_blank=True, default="")


class StepInput(serializers.Serializer):
    action = serializers.ChoiceField(choices=["receive", "putaway", "pick", "pack", "stage", "dispatch", "inspect", "count", "approve", "cancel", "transfer"])
    package_count = serializers.IntegerField(min_value=1, max_value=1000000, required=False)
    dispatch_reference = serializers.CharField(max_length=100, required=False)
    lines = StepLineInput(many=True, max_length=100, required=False)


class SetupInput(serializers.Serializer):
    branch = serializers.UUIDField()
    code = serializers.CharField(max_length=30)
    name = serializers.CharField(max_length=100)
    location_type = serializers.ChoiceField(choices=[
        (value, Location(value).label) for value in (Location.WAREHOUSE, Location.ZONE, Location.BIN,
            Location.RECEIVING, Location.PACKING, Location.STAGING, Location.QUARANTINE)
    ], required=False)
    parent = serializers.UUIDField(required=False)
    max_capacity = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=ZERO, required=False)
    base_unit = serializers.ChoiceField(choices=StockItem.Unit.choices, default=StockItem.Unit.PCS)
    track_serial_numbers = serializers.BooleanField(default=False)
    track_batch_numbers = serializers.BooleanField(default=False)
    expiry_tracking = serializers.BooleanField(default=False)


class LocationUpdate(serializers.Serializer):
    location = serializers.UUIDField()
    name = serializers.CharField(max_length=100)
    max_capacity = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=ZERO, allow_null=True)


def read(serializer, request):
    validator = serializer(data=request.data)
    validator.is_valid(raise_exception=True)
    return validator.validated_data


def write_access(request):
    if request.membership.role not in {Membership.Role.OWNER, Membership.Role.FINANCE, Membership.Role.STORE}:
        raise PermissionDenied("Warehouse actions require an owner, finance, or store role.")


def lookup(queryset, pk, field):
    value = queryset.filter(pk=pk).first()
    if not value:
        raise ValidationError({field: "Choose an available record in this warehouse branch."})
    return value


def work_rows(request):
    return scope_to_selected_branch(WarehouseWork.objects.filter(tenant=request.tenant, branch__active=True), request)


def reference_data(queryset, fields):
    return list(queryset.values("id", *fields))


def line_dict(line, suggested_bin):
    return {
        "id": str(line.pk), "item": str(line.item_id), "sku": line.item.code, "name": line.item.name,
        "bin": str(line.bin_id) if line.bin_id else None, "bin_code": line.bin.code if line.bin_id else "",
        "destination_code": line.destination_bin.code if line.destination_bin_id else "",
        "suggested_bin": str(suggested_bin.pk) if suggested_bin else None,
        "suggested_bin_code": suggested_bin.code if suggested_bin else "",
        "quantity": str(line.quantity), "actual": str(line.actual) if line.actual is not None else None,
        "batch": line.batch, "expiry": line.expiry, "serials": line.serials,
        "disposition": line.disposition, "inspection_note": line.inspection_note,
    }


def work_dict(work, detail=False):
    result = {
        "id": str(work.pk), "site": str(work.site_id), "site_name": work.site.name,
        "reference": work.reference, "client": work.client.name if work.client_id else "Company stock",
        "kind": work.kind, "status": work.status, "planned_date": work.planned_date, "updated_at": work.updated_at,
        "actions": actions_for(work),
    }
    if detail:
        lines = list(work.lines.select_related("item", "bin", "destination_bin"))
        suggestions = suggest_bins(work, lines)
        result.update(
            lines=[line_dict(line, suggestions.get(line.pk)) for line in lines],
            history=list(AuditLog.objects.filter(
                tenant_id=work.tenant_id, branch_id=work.branch_id, object_type="WarehouseWork", object_id=str(work.pk)
            ).order_by("created_at").values("action", "created_at", "actor__username")),
            placements=reference_data(site_locations(work, Location.BIN).order_by("code"), ("code", "name")),
            package_count=work.package_count, dispatch_reference=work.dispatch_reference, notes=work.notes,
        )
    return result


def validate_branch(request, branch_id):
    branch = validate_branch_access(request, branch_id, request.tenant)
    selected = get_selected_branch(request)
    if selected and selected.pk != branch.pk:
        raise PermissionDenied("Choose a record in the selected branch.")
    return branch


def unique_create(queryset, message, **values):
    try:
        with transaction.atomic():
            return queryset.create(**values)
    except IntegrityError as exc:
        raise ValidationError(message) from exc


class WarehouseSetup(GenericAPIView):
    permission_classes = [HasTenantMembership]

    def get(self, request):
        branch = get_selected_branch(request)
        branches = Branch.objects.filter(tenant=request.tenant, active=True)
        assigned = get_user_assigned_branches(request)
        if assigned is not None:
            branches = branches.filter(pk__in=assigned)
        if branch:
            branches = branches.filter(pk=branch.pk)
        locations = scope_to_selected_branch(StockLocation.objects.filter(
            tenant=request.tenant, branch__active=True, is_active=True), request)
        clients = scope_to_selected_branch(FleetCustomer.objects.filter(
            tenant=request.tenant, branch__active=True, status=FleetCustomer.Status.ACTIVE), request)
        site_id = serializers.UUIDField().run_validation(request.query_params["site"]) if "site" in request.query_params else None
        sites = locations.filter(location_type=Location.WAREHOUSE)
        if site_id:
            site = lookup(sites, site_id, "site")
            branch = site.branch
            zones = locations.filter(parent=site, location_type=Location.ZONE)
            locations = locations.filter(Q(parent=site) | Q(parent__in=zones))
            clients = clients.filter(branch=branch)
        items = StockItem.objects.filter(tenant=request.tenant, is_active=True, is_stocked=True)
        if branch:
            items = items.filter(Q(branch=branch) | Q(branch__isnull=True))
        else:
            items = scope_to_selected_branch(items, request)
        search = request.query_params.get("search", "").strip()[:100]
        if search:
            items = items.filter(Q(code__icontains=search) | Q(name__icontains=search))
        return Response({
            "branches": reference_data(branches.order_by("name"), ("name", "code")),
            "sites": reference_data(sites.order_by("code"), ("branch_id", "code", "name")),
            "locations": reference_data(locations.order_by("code")[:1000], ("branch_id", "parent_id", "code", "name", "location_type", "max_capacity")),
            "items": reference_data(items.order_by("code")[:150], ("branch_id", "code", "name", "base_unit", "track_serial_numbers", "track_batch_numbers", "expiry_tracking")),
            "clients": reference_data(clients.order_by("name"), ("branch_id", "name")),
            "writable": request.membership.role in {Membership.Role.OWNER, Membership.Role.FINANCE, Membership.Role.STORE},
        })

    @transaction.atomic
    def post(self, request):
        write_access(request)
        data = read(SetupInput, request)
        branch = validate_branch(request, data["branch"])
        key = {"tenant": request.tenant, "branch": branch, "code": data["code"], "name": data["name"]}
        if "location_type" in data:
            kind = data["location_type"]
            parent = None
            if kind != Location.WAREHOUSE:
                parent_types = [Location.WAREHOUSE] if kind == Location.ZONE else [Location.WAREHOUSE, Location.ZONE]
                parent = lookup(StockLocation.objects.filter(
                    tenant=request.tenant, branch=branch, location_type__in=parent_types, is_active=True
                ), data.get("parent"), "parent")
            record = unique_create(StockLocation.objects, "This location code is already used in the branch.", **key,
                                   location_type=kind, parent=parent, max_capacity=data.get("max_capacity"))
        else:
            record = unique_create(StockItem.objects, "This item code is already used in the branch.", **key,
                                   base_unit=data["base_unit"], track_serial_numbers=data["track_serial_numbers"],
                                   track_batch_numbers=data["track_batch_numbers"], expiry_tracking=data["expiry_tracking"],
                                   created_by=request.user)
        AuditLog.objects.create(tenant=request.tenant, branch=branch, actor=request.user, action="WAREHOUSE_SETUP",
                                object_type=type(record).__name__, object_id=str(record.pk), metadata={"code": record.code})
        return Response({"id": str(record.pk)}, status=201)

    @transaction.atomic
    def patch(self, request):
        write_access(request)
        data = read(LocationUpdate, request)
        location = lookup(scope_to_selected_branch(StockLocation.objects.filter(
            tenant=request.tenant, branch__active=True, is_active=True,
        ), request), data["location"], "location")
        Branch.objects.select_for_update().get(pk=location.branch_id)
        capacity = data["max_capacity"]
        if capacity is not None and capacity < location_load(location):
            raise ValidationError("Capacity must cover the stock already in this location.")
        before = {"name": location.name, "max_capacity": str(location.max_capacity) if location.max_capacity is not None else None}
        location.name, location.max_capacity = data["name"], capacity
        location.save(update_fields=["name", "max_capacity", "updated_at"])
        AuditLog.objects.create(
            tenant=request.tenant, branch_id=location.branch_id, actor=request.user, action="WAREHOUSE_LOCATION_UPDATE",
            object_type="StockLocation", object_id=str(location.pk),
            metadata={"before": before, "after": {"name": location.name, "max_capacity": str(capacity) if capacity is not None else None}},
        )
        return Response({"id": str(location.pk)})


class WarehousePagination(PageNumberPagination):
    page_size = 25


def create_work(request, data):
    site = lookup(scope_to_selected_branch(StockLocation.objects.filter(
        tenant=request.tenant, branch__active=True, is_active=True, location_type=Location.WAREHOUSE
    ), request), data["site"], "site")
    Branch.objects.select_for_update().get(pk=site.branch_id)
    customer = None
    if data.get("client"):
        customer = lookup(FleetCustomer.objects.filter(
            tenant=request.tenant, branch_id=site.branch_id, status=FleetCustomer.Status.ACTIVE
        ), data["client"], "client")
    work = WarehouseWork(tenant=request.tenant, branch=site.branch, site=site, client=customer,
                         kind=data["kind"], reference=data["reference"], planned_date=data.get("planned_date"),
                         notes=data["notes"], created_by=request.user)
    location_types = {
        Kind.INBOUND: {"receiving": Location.RECEIVING},
        Kind.OUTBOUND: {"packing": Location.PACKING, "staging": Location.STAGING},
        Kind.RETURN: {"receiving": Location.QUARANTINE},
        Kind.COUNT: {},
        Kind.TRANSFER: {},
    }[work.kind]
    for field, location_type in location_types.items():
        setattr(work, field, lookup(site_locations(work, location_type), data.get(field), field))
    try:
        with transaction.atomic():
            work.save(force_insert=True)
    except IntegrityError as exc:
        raise ValidationError("This reference already exists for this type in the branch.") from exc
    items = StockItem.objects.filter(tenant=request.tenant, is_active=True, is_stocked=True).filter(
        Q(branch_id=work.branch_id) | Q(branch__isnull=True))
    bins = site_locations(work, Location.BIN)
    reserved_returns = defaultdict(lambda: ZERO)
    count_keys = set()
    serial_keys = set()
    for row in data["lines"]:
        origin = None
        if work.kind == Kind.RETURN:
            origin = lookup(WarehouseLine.objects.filter(
                work__tenant=request.tenant, work__branch_id=work.branch_id, work__client=work.client,
                work__kind=Kind.OUTBOUND, work__status=Status.CLOSED,
            ).select_related("item"), row.get("origin_line"), "origin_line")
            prior = origin.return_lines.exclude(work=work).exclude(work__status=Status.CANCELLED).aggregate(
                received=Sum("actual"),
                open=Sum("quantity", filter=Q(actual__isnull=True)),
            )
            reserved_returns[origin.pk] += row["quantity"]
            if reserved_returns[origin.pk] + (prior["received"] or ZERO) + (prior["open"] or ZERO) > origin.quantity:
                raise ValidationError("The requested return exceeds the remaining dispatched quantity.")
            if not set(row["serials"]).issubset(origin.serials):
                raise ValidationError("Return serials must match the dispatched line.")
        item = origin.item if origin else lookup(items, row.get("item"), "item")
        storage = lookup(bins, row["bin"], "bin") if row.get("bin") else None
        if work.kind in {Kind.COUNT, Kind.OUTBOUND, Kind.TRANSFER} and not storage:
            raise ValidationError("Choose a storage bin for each line.")
        destination = None
        if work.kind == Kind.TRANSFER:
            destination = lookup(bins, row.get("destination_bin"), "destination_bin")
            if storage.pk == destination.pk:
                raise ValidationError("Choose a different destination bin.")
        if work.kind != Kind.COUNT and row["quantity"] <= 0:
            raise ValidationError("Enter a positive quantity for each line.")
        line = WarehouseLine(work=work, item=item, bin=storage, destination_bin=destination, origin_line=origin, quantity=row["quantity"],
                             unit_cost=origin.unit_cost if origin else row["unit_cost"], batch=origin.batch if origin else row["batch"],
                             expiry=origin.expiry if origin else row.get("expiry"), serials=row["serials"])
        if work.kind != Kind.INBOUND or line.serials:
            tracking_quantity = len(line.serials) if work.kind == Kind.COUNT else line.quantity
            validate_tracking(line, tracking_quantity)
        elif (item.track_batch_numbers and not line.batch) or (item.expiry_tracking and not line.expiry):
            raise ValidationError(f"Enter required batch and expiry details for {item.code}.")
        keys = {(item.pk, serial) for serial in line.serials}
        if serial_keys.intersection(keys):
            raise ValidationError("A serial already appears on this work order.")
        serial_keys.update(keys)
        if work.kind == Kind.COUNT and not line.serials:
            key = (item.pk, storage.pk, line.batch, line.expiry)
            if key in count_keys:
                raise ValidationError("Use one count line per item, bin, and lot.")
            count_keys.add(key)
        line.save()
    AuditLog.objects.create(tenant=request.tenant, branch=work.branch, actor=request.user, action="WAREHOUSE_CREATE",
                            object_type="WarehouseWork", object_id=str(work.pk), metadata={"reference": work.reference})
    return work


class WarehouseWorkList(GenericAPIView):
    permission_classes = [HasTenantMembership]
    pagination_class = WarehousePagination

    def get(self, request):
        rows = work_rows(request).select_related("site", "client").order_by("-updated_at", "pk")
        if kind := request.query_params.get("kind"):
            rows = rows.filter(kind=serializers.ChoiceField(choices=Kind.choices).run_validation(kind))
        if state := request.query_params.get("status"):
            rows = rows.filter(status=serializers.ChoiceField(choices=Status.choices).run_validation(state))
        if site := request.query_params.get("site"):
            rows = rows.filter(site_id=serializers.UUIDField().run_validation(site))
        if "client" in request.query_params:
            client = request.query_params["client"]
            rows = rows.filter(client_id=serializers.UUIDField().run_validation(client) if client else None)
        if search := request.query_params.get("search", "").strip()[:100]:
            rows = rows.filter(Q(reference__icontains=search) | Q(client__name__icontains=search))
        return self.get_paginated_response([work_dict(work) for work in self.paginate_queryset(rows)])

    @transaction.atomic
    def post(self, request):
        write_access(request)
        return Response(work_dict(create_work(request, read(WorkInput, request)), detail=True), status=201)


class WarehouseWorkDetail(GenericAPIView):
    permission_classes = [HasTenantMembership]

    def get(self, request, work_id):
        return Response(work_dict(get_object_or_404(work_rows(request), pk=work_id), detail=True))

    def post(self, request, work_id):
        write_access(request)
        data = read(StepInput, request)
        work = get_object_or_404(work_rows(request), pk=work_id)
        return Response(work_dict(advance(work, data["action"], data, request.user), detail=True))


class WarehouseAvailability(GenericAPIView):
    permission_classes = [HasTenantMembership]

    def get(self, request):
        params = request.query_params
        site_id = serializers.UUIDField().run_validation(params.get("site"))
        item_id = serializers.UUIDField().run_validation(params.get("item"))
        client_id = serializers.UUIDField().run_validation(params["client"]) if params.get("client") else None
        site = lookup(scope_to_selected_branch(StockLocation.objects.filter(
            tenant=request.tenant, branch__active=True, is_active=True, location_type=Location.WAREHOUSE,
        ), request), site_id, "site")
        work = WarehouseWork(tenant=request.tenant, branch=site.branch, site=site)
        bins = site_locations(work, Location.BIN)
        balances = StockBalance.objects.filter(
            tenant=request.tenant, branch=site.branch, stock_item_id=item_id, stock_item__tenant=request.tenant,
            location__in=bins, client_id=client_id, quantity_available__gt=0,
        ).filter(Q(client__isnull=True) | Q(client__tenant=request.tenant, client__branch=site.branch))
        result = []
        today = timezone.localdate()
        for balance in balances.select_related("location").prefetch_related("warehouse_lots").order_by("location__code"):
            lots = [lot for lot in balance.warehouse_lots.all() if lot.quantity > 0]
            remainder = balance.quantity_on_hand - sum((lot.quantity for lot in lots), ZERO)
            for lot in lots:
                if lot.expiry is None or lot.expiry > today:
                    result.append({"id": f"lot-{lot.pk}", "bin": str(balance.location_id), "code": balance.location.code,
                                   "quantity": str(min(balance.quantity_available, lot.quantity)),
                                   "batch": lot.batch, "expiry": lot.expiry, "serial": lot.serial})
            if remainder > 0:
                result.append({"id": f"bin-{balance.pk}", "bin": str(balance.location_id), "code": balance.location.code,
                               "quantity": str(min(balance.quantity_available, remainder)), "batch": "", "expiry": None, "serial": ""})
        result.sort(key=lambda row: (row["expiry"] is None, row["expiry"], row["code"], row["id"]))
        return Response({"stock": result[:100], "truncated": len(result) > 100})


class WarehouseTrace(GenericAPIView):
    permission_classes = [HasTenantMembership]
    pagination_class = WarehousePagination

    def get(self, request, register):
        is_lot = register == "lots"
        if is_lot:
            rows = scope_to_selected_branch(WarehouseLot.objects.filter(
                balance__tenant=request.tenant, balance__stock_item__tenant=request.tenant,
                balance__location__tenant=request.tenant, balance__location__branch_id=F("balance__branch_id"),
                quantity__gt=0,
            ).filter(
                Q(balance__client__isnull=True) |
                Q(balance__client__tenant=request.tenant, balance__client__branch_id=F("balance__branch_id")),
            ), request, branch_field="balance__branch")
            rows = rows.select_related("balance__stock_item", "balance__client", "balance__location").order_by("expiry", "pk")
            search_fields = ("balance__stock_item__code", "balance__location__code", "batch", "serial")
            client_field = "balance__client"
        else:
            rows = scope_to_selected_branch(StockMovement.objects.filter(
                tenant=request.tenant, stock_item__tenant=request.tenant, status=StockMovement.Status.POSTED,
            ).filter(
                Q(client__isnull=True) | Q(client__tenant=request.tenant, client__branch_id=F("branch_id")),
                Q(from_location__isnull=True) | Q(from_location__tenant=request.tenant),
                Q(to_location__isnull=True) | Q(to_location__tenant=request.tenant),
            ), request)
            rows = rows.select_related("stock_item", "client", "from_location", "to_location").order_by("-posted_at", "pk")
            search_fields = ("stock_item__code", "reference_number", "batch_number", "movement_number")
            client_field = "client"
        if client := request.query_params.get("client"):
            rows = rows.filter(**{f"{client_field}_id": serializers.UUIDField().run_validation(client)})
        if search := request.query_params.get("search", "").strip()[:100]:
            rows = rows.filter(Q(*[Q(**{f"{field}__icontains": search}) for field in search_fields], _connector=Q.OR))
        result = []
        assigned = get_user_assigned_branches(request)
        visible_branches = set(assigned) if assigned is not None else None

        def visible_location(location):
            if location and (visible_branches is None or location.branch_id in visible_branches):
                return location.code
            return ""

        for row in self.paginate_queryset(rows):
            if is_lot:
                balance = row.balance
                result.append({"id": row.pk, "sku": balance.stock_item.code, "client": balance.client.name if balance.client_id else "Company stock",
                               "location": balance.location.code if balance.location_id else "", "quantity": str(row.quantity),
                               "batch": row.batch, "serial": row.serial, "expiry": row.expiry})
            else:
                result.append({"id": str(row.pk), "sku": row.stock_item.code, "client": row.client.name if row.client_id else "Company stock",
                               "reference": row.reference_number, "type": row.get_movement_type_display(),
                               "quantity": str(row.quantity), "batch": row.batch_number, "serials": ", ".join(row.serial_numbers), "date": row.date,
                               "from": visible_location(row.from_location), "to": visible_location(row.to_location)})
        return self.get_paginated_response(result)
