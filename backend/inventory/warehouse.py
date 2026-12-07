from decimal import Decimal
from uuid import uuid4

from django.db import transaction
from django.db.models import Q, Sum
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from audit.models import AuditLog
from tenants.models import Branch

from .models import StockBalance, StockItem, StockLocation, StockMovement, WarehouseLine, WarehouseLot, WarehouseWork
from .services import post_stock_movement

Kind = WarehouseWork.Kind
Status = WarehouseWork.Status
Location = StockLocation.LocationType
Movement = StockMovement.MovementType
Disposition = WarehouseLine.Disposition
ZERO = Decimal("0")
NEXT = {
    Kind.INBOUND: {Status.OPEN: ("receive", Status.RECEIVED), Status.RECEIVED: ("putaway", Status.CLOSED)},
    Kind.OUTBOUND: {
        Status.OPEN: ("pick", Status.PICKED), Status.PICKED: ("pack", Status.PACKED),
        Status.PACKED: ("stage", Status.STAGED), Status.STAGED: ("dispatch", Status.CLOSED),
    },
    Kind.RETURN: {Status.OPEN: ("receive", Status.RECEIVED), Status.RECEIVED: ("inspect", Status.CLOSED)},
    Kind.COUNT: {Status.OPEN: ("count", Status.COUNTED), Status.COUNTED: ("approve", Status.CLOSED)},
    Kind.TRANSFER: {Status.OPEN: ("transfer", Status.CLOSED)},
}


def actions_for(work):
    step = NEXT[work.kind].get(work.status)
    if not step:
        return []
    actions = [step[0]]
    if work.status == Status.OPEN or work.kind == Kind.COUNT or (
        work.kind == Kind.OUTBOUND and work.status in {Status.PICKED, Status.PACKED, Status.STAGED}
    ):
        actions.append("cancel")
    return actions


def tracked(line):
    return bool(line.batch or line.expiry or line.serials)


def validate_tracking(line, quantity):
    if line.item.track_batch_numbers and not line.batch:
        raise ValidationError(f"{line.item.code} requires a batch.")
    if line.item.expiry_tracking and not line.expiry:
        raise ValidationError(f"{line.item.code} requires an expiry date.")
    if line.item.track_serial_numbers or line.serials:
        if len(set(line.serials)) != len(line.serials) or Decimal(len(line.serials)) != quantity:
            raise ValidationError(f"{line.item.code} requires one distinct serial per unit.")


def balance_for(line, location):
    work = line.work
    return StockBalance.objects.select_for_update().filter(
        tenant_id=work.tenant_id, branch_id=work.branch_id, client_id=work.client_id,
        stock_item_id=line.item_id, location=location,
    ).first()


def lot_rows(balance, line):
    return WarehouseLot.objects.filter(balance=balance, batch=line.batch, expiry=line.expiry)


def stock_quantity(line, balance):
    if not balance:
        return ZERO
    if line.serials:
        return lot_rows(balance, line).filter(serial__in=line.serials).aggregate(total=Sum("quantity"))["total"] or ZERO
    if tracked(line):
        return lot_rows(balance, line).filter(serial="").aggregate(total=Sum("quantity"))["total"] or ZERO
    traced = balance.warehouse_lots.aggregate(total=Sum("quantity"))["total"] or ZERO
    return balance.quantity_on_hand - traced


def location_load(location):
    return StockBalance.objects.filter(
        tenant_id=location.tenant_id, branch_id=location.branch_id, location=location,
    ).aggregate(total=Sum("quantity_on_hand"))["total"] or ZERO


def fits(location, quantity):
    return location.max_capacity is None or location_load(location) + quantity <= location.max_capacity


def site_locations(work, kind):
    locations = StockLocation.objects.filter(
        tenant_id=work.tenant_id, branch_id=work.branch_id, is_active=True,
    )
    zones = locations.filter(parent_id=work.site_id, location_type=Location.ZONE)
    return locations.filter(location_type=kind).filter(Q(parent_id=work.site_id) | Q(parent__in=zones))


def storage_bin(line, quantity):
    if line.bin_id:
        return line.bin
    for candidate in site_locations(line.work, Location.BIN).order_by("code"):
        if fits(candidate, quantity):
            line.bin = candidate
            return candidate
    raise ValidationError(f"No storage bin has room for {line.item.code}.")


def suggest_bins(work, lines):
    if work.status != Status.RECEIVED or work.kind not in {Kind.INBOUND, Kind.RETURN}:
        return {}
    bins = list(site_locations(work, Location.BIN).order_by("code"))
    loads = dict(StockBalance.objects.filter(
        tenant_id=work.tenant_id, branch_id=work.branch_id, location__in=bins,
    ).values("location_id").annotate(total=Sum("quantity_on_hand")).values_list("location_id", "total"))
    suggestions = {}
    today = timezone.localdate()
    for line in lines:
        if not line.actual or line.disposition in {Disposition.RESTOCK, Disposition.SCRAP} or (line.expiry and line.expiry <= today):
            continue
        candidates = [line.bin] if line.bin_id else bins
        for candidate in candidates:
            planned = loads.get(candidate.pk, ZERO) + line.actual
            if candidate.is_active and (candidate.max_capacity is None or planned <= candidate.max_capacity):
                loads[candidate.pk] = planned
                if not line.bin_id:
                    suggestions[line.pk] = candidate
                break
    return suggestions


def post(line, user, quantity, kind, *, source=None, destination=None, cost=None):
    if not quantity:
        return
    work = line.work
    location = source or destination
    if destination and (not destination.is_active or not fits(destination, quantity)):
        raise ValidationError(f"{destination.code} is inactive or has insufficient capacity.")
    balance = balance_for(line, location)
    if source and (not balance or balance.quantity_available < quantity or stock_quantity(line, balance) < quantity):
        raise ValidationError(f"Insufficient matching stock for {line.item.code} in {source.code}.")
    if cost is None:
        cost = balance.average_cost if source else line.unit_cost
    if source and tracked(line):
        adjust_lots(balance, line, -quantity)
    if destination and line.serials:
        duplicate = WarehouseLot.objects.filter(
            balance__tenant_id=work.tenant_id, balance__client_id=work.client_id, balance__stock_item_id=line.item_id,
            serial__in=line.serials, quantity__gt=0,
        ).exists()
        if duplicate:
            raise ValidationError(f"A serial for {line.item.code} is already in stock.")
    movement = StockMovement.objects.create(
        tenant_id=work.tenant_id, branch_id=work.branch_id, client_id=work.client_id,
        stock_item=line.item, date=timezone.localdate(), movement_number=f"WH-{uuid4().hex}",
        movement_type=kind, quantity=quantity, unit=line.item.base_unit, unit_cost=cost,
        total_cost=(quantity * cost).quantize(Decimal("0.01")), from_location=source, to_location=destination,
        from_branch_id=work.branch_id if source else None, to_branch_id=work.branch_id if destination else None,
        reference_type="WAREHOUSE", reference_id=work.pk, reference_number=work.reference,
        batch_number=line.batch, serial_numbers=line.serials, expiry_date=line.expiry, created_by=user,
    )
    post_stock_movement(movement, user)
    if destination and tracked(line):
        adjust_lots(balance_for(line, destination), line, quantity)
    return cost


def adjust_lots(balance, line, delta):
    if line.serials:
        for serial in line.serials:
            lot, _ = WarehouseLot.objects.get_or_create(balance=balance, batch=line.batch, expiry=line.expiry, serial=serial)
            if delta < 0 and lot.quantity != 1:
                raise ValidationError(f"Serial {serial} is unavailable in this bin.")
            lot.quantity += 1 if delta > 0 else -1
            lot.save(update_fields=["quantity"])
        return
    lot, _ = WarehouseLot.objects.get_or_create(balance=balance, batch=line.batch, expiry=line.expiry, serial="")
    lot.quantity += delta
    lot.save(update_fields=["quantity"])


def move(line, user, quantity, source, destination):
    cost = post(line, user, quantity, Movement.TRANSFER_OUT, source=source)
    post(line, user, quantity, Movement.TRANSFER_IN, destination=destination, cost=cost)


def ensure_saleable(line):
    if line.expiry and line.expiry <= timezone.localdate():
        raise ValidationError(f"{line.item.code} is expired and must stay out of available storage.")


def receive(work, lines, data, user):
    for line in lines:
        details = data.get(line.pk, {})
        quantity = details.get("quantity", line.quantity)
        if quantity > line.quantity:
            raise ValidationError("Received quantity exceeds the announced quantity.")
        if "serials" in details:
            if line.serials and not set(details["serials"]).issubset(line.serials):
                raise ValidationError("Received serials must match the announced or dispatched serials.")
            line.serials = details["serials"]
        if quantity:
            validate_tracking(line, quantity)
        else:
            line.serials = []
        if work.kind == Kind.RETURN and line.origin_line.serials:
            prior = line.origin_line.return_lines.exclude(work=work).exclude(work__status=Status.CANCELLED)
            returned = {serial for serials in prior.values_list("serials", flat=True) for serial in serials}
            if returned.intersection(line.serials):
                raise ValidationError("One of these serials is already on another return.")
        line.actual = quantity
        line.inspection_note = details.get("note", "")
        kind = Movement.RETURN_IN if work.kind == Kind.RETURN else Movement.GRN_RECEIPT
        post(line, user, quantity, kind, destination=work.receiving)
        line.save(update_fields=["actual", "serials", "inspection_note"])


def putaway(work, lines, data, user):
    for line in lines:
        if not line.actual or line.disposition in {Disposition.RESTOCK, Disposition.SCRAP}:
            continue
        details = data.get(line.pk, {})
        disposition = details.get("disposition", Disposition.RESTOCK)
        if disposition != Disposition.RESTOCK and not details.get("note"):
            raise ValidationError("Record a reason for holding or writing off stock.")
        source = work.receiving
        if line.disposition == Disposition.QUARANTINE:
            source = line.held_at
        if disposition == Disposition.QUARANTINE and source == work.receiving:
            quarantine = site_locations(work, Location.QUARANTINE).order_by("code").first()
            if not quarantine:
                raise ValidationError("Set up a quarantine area at this site first.")
            move(line, user, line.actual, source, quarantine)
            line.held_at = quarantine
        if disposition == Disposition.RESTOCK:
            ensure_saleable(line)
            move(line, user, line.actual, source, storage_bin(line, line.actual))
        if disposition == Disposition.SCRAP:
            post(line, user, line.actual, Movement.WRITE_OFF, source=source)
        line.disposition = disposition
        if details.get("note"):
            line.inspection_note = details["note"]
        line.save(update_fields=["bin", "disposition", "inspection_note", "held_at"])


def pick(work, lines, data, user):
    for line in lines:
        ensure_saleable(line)
        balance = balance_for(line, line.bin)
        line.unit_cost = balance.average_cost if balance else ZERO
        move(line, user, line.quantity, line.bin, work.packing)
        line.save(update_fields=["unit_cost"])


def stage(work, lines, data, user):
    for line in lines:
        move(line, user, line.quantity, work.packing, work.staging)


def dispatch(work, lines, data, user):
    for line in lines:
        ensure_saleable(line)
        post(line, user, line.quantity, Movement.ISSUE, source=work.staging, cost=line.unit_cost)


def inspect(work, lines, data, user):
    for line in lines:
        if not line.actual or line.disposition in {Disposition.RESTOCK, Disposition.SCRAP}:
            continue
        details = data.get(line.pk, {})
        disposition = details.get("disposition")
        note = details.get("note", "")
        if not disposition or not note:
            raise ValidationError("Record a disposition and inspection note for each received line.")
        if disposition == Disposition.RESTOCK:
            ensure_saleable(line)
            move(line, user, line.actual, work.receiving, storage_bin(line, line.actual))
        if disposition == Disposition.SCRAP:
            post(line, user, line.actual, Movement.WRITE_OFF, source=work.receiving)
        line.disposition, line.inspection_note = disposition, note
        line.save(update_fields=["bin", "disposition", "inspection_note"])


def count(work, lines, data, user):
    for line in lines:
        details = data.get(line.pk, {})
        if "quantity" not in details:
            raise ValidationError("Enter a physical count for each line.")
        balance = balance_for(line, line.bin)
        line.quantity = stock_quantity(line, balance)
        line.actual = details["quantity"]
        line.count_snapshot = balance.updated_at if balance else None
        line.inspection_note = details.get("note", "")
        if line.serials and line.actual not in {ZERO, Decimal(len(line.serials))}:
            raise ValidationError("Count serialized items on separate lines, or enter the full serial group quantity.")
        line.save(update_fields=["quantity", "actual", "inspection_note", "count_snapshot"])


def approve(work, lines, data, user):
    # Validate every snapshot before this count updates any of the shared balances.
    for line in lines:
        balance = balance_for(line, line.bin)
        if (balance.updated_at if balance else None) != line.count_snapshot:
            raise ValidationError("Stock changed after the count. Create a new cycle count.")
    for line in lines:
        delta = line.actual - line.quantity
        if delta > 0:
            validate_tracking(line, delta)
            post(line, user, delta, Movement.ADJUSTMENT_IN, destination=line.bin)
        elif delta < 0:
            post(line, user, -delta, Movement.ADJUSTMENT_OUT, source=line.bin)


def cancel(work, lines, data, user):
    if work.kind == Kind.OUTBOUND and work.status != Status.OPEN:
        source = work.staging if work.status == Status.STAGED else work.packing
        for line in lines:
            move(line, user, line.quantity, source, line.bin)


def transfer(work, lines, data, user):
    for line in lines:
        ensure_saleable(line)
        move(line, user, line.quantity, line.bin, line.destination_bin)


STEPS = {
    "receive": receive, "putaway": putaway, "pick": pick, "stage": stage, "dispatch": dispatch,
    "inspect": inspect, "count": count, "approve": approve, "cancel": cancel, "transfer": transfer,
}


@transaction.atomic
def advance(work, action, data, user):
    if not Branch.objects.select_for_update().filter(pk=work.branch_id, active=True).first():
        raise ValidationError("This warehouse branch is inactive.")
    work = WarehouseWork.objects.select_for_update().get(pk=work.pk)
    previous = work.status
    if action not in actions_for(work):
        raise ValidationError("This step is unavailable for the current status. Refresh the work order.")
    lines = list(work.lines.select_related("item", "bin", "destination_bin", "origin_line"))
    list(StockItem.objects.select_for_update().filter(pk__in={line.item_id for line in lines}).order_by("pk").values_list("pk", flat=True))
    updates = {row["id"]: row for row in data.get("lines", [])}
    if len(updates) != len(data.get("lines", [])) or set(updates) - {line.pk for line in lines}:
        raise ValidationError("Choose distinct lines from this work order.")
    if action in {"putaway", "inspect"}:
        bins = {location.pk: location for location in site_locations(work, Location.BIN)}
        for line in lines:
            placement = updates.get(line.pk, {}).get("bin")
            if placement:
                if placement not in bins:
                    raise ValidationError("Choose an active storage bin at this site.")
                line.bin = bins[placement]
    if action in STEPS:
        STEPS[action](work, lines, updates, user)
    if action == "pack":
        if not data.get("package_count"):
            raise ValidationError("Record the number of packed parcels.")
        work.package_count = data["package_count"]
    if action == "dispatch":
        if not data.get("dispatch_reference"):
            raise ValidationError("Enter a shipment, carrier, or waybill reference.")
        work.dispatch_reference = data["dispatch_reference"]
    work.status = Status.CANCELLED if action == "cancel" else NEXT[work.kind][previous][1]
    if action in {"putaway", "inspect"} and any(line.disposition == Disposition.QUARANTINE for line in lines):
        work.status = Status.RECEIVED
    work.save(update_fields=["status", "package_count", "dispatch_reference", "updated_at"])
    AuditLog.objects.create(
        tenant_id=work.tenant_id, branch_id=work.branch_id, actor=user,
        action=f"WAREHOUSE_{action.upper()}", object_type="WarehouseWork", object_id=str(work.pk),
        metadata={
            "reference": work.reference, "previous": previous, "status": work.status,
            "lines": [
                {"sku": line.item.code, "disposition": line.disposition, "note": updates[line.pk].get("note", ""),
                 "actual": str(line.actual) if line.actual is not None else None}
                for line in lines if line.pk in updates
            ],
        },
    )
    return work
