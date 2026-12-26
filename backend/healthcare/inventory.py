from collections import defaultdict
from datetime import timedelta
from decimal import Decimal

from django.db import transaction
from django.db.models import F, Q, Sum
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from inventory.models import StockItem, StockLocation, WarehouseLot, WarehouseWork
from inventory.warehouse import advance
from inventory.warehouse_api import create_work
from tenants.models import Branch

from .scope import scope_to_selected_branch, visible_branches

ZERO = Decimal("0")


def lots_for(request):
    return scope_to_selected_branch(WarehouseLot.objects.filter(
        balance__tenant=request.tenant, balance__branch__tenant=request.tenant,
        balance__branch__active=True, balance__client__isnull=True,
        balance__stock_item__tenant=request.tenant, balance__stock_item__expiry_tracking=True,
        balance__stock_item__is_active=True, balance__location__is_active=True,
        balance__location__tenant=request.tenant, balance__location__branch=F("balance__branch"),
        quantity__gt=0,
    ).filter(Q(balance__stock_item__branch__isnull=True) | Q(balance__stock_item__branch=F("balance__branch"))),
        request, "balance__branch")


def saleable(lots):
    return lots.filter(expiry__gt=timezone.localdate(), balance__location__location_type=StockLocation.LocationType.BIN)


def stock_snapshot(request, days, *, limit=50):
    today = timezone.localdate()
    lots = lots_for(request)
    available = saleable(lots).values("balance__stock_item_id", "balance_id", "balance__quantity_available").annotate(
        tracked=Sum("quantity"),
    )
    totals = defaultdict(lambda: ZERO)
    for balance in available:
        totals[balance["balance__stock_item_id"]] += min(
            balance["tracked"], max(ZERO, balance["balance__quantity_available"]),
        )
    items = StockItem.objects.filter(tenant=request.tenant, is_active=True, expiry_tracking=True)
    selected = visible_branches(request)
    items = items.filter(Q(branch__in=selected) | Q(branch__isnull=True)) if selected.exists() else items.none()
    low = []
    low_count = 0
    for item in items.filter(reorder_level__gt=0).order_by("code", "pk").iterator():
        on_hand = totals[item.pk]
        if on_hand < item.reorder_level:
            low_count += 1
            if len(low) < limit:
                low.append({"id": str(item.pk), "code": item.code, "name": item.name, "available": str(on_hand),
                            "reorder_level": str(item.reorder_level), "suggested": str(max(item.reorder_quantity, item.reorder_level - on_hand))})
    expiry = lots.filter(expiry__lte=today + timedelta(days=days))
    inventory_value = lots.aggregate(value=Sum(F("quantity") * F("balance__average_cost")))["value"] or ZERO
    return {
        "valuation": format(inventory_value, ".2f"), "expiring_count": expiry.filter(expiry__gt=today).count(),
        "expired_count": expiry.filter(expiry__lte=today).count(), "low_count": low_count, "low_stock": low,
        "lots": [{**row, "quantity": str(row["quantity"])} for row in expiry.order_by("expiry", "pk").values(
            "id", "batch", "expiry", "quantity", "balance__stock_item__code", "balance__location__code",
        )[:50]],
    }


@transaction.atomic
def pick_fefo(request, data):
    site = scope_to_selected_branch(StockLocation.objects.filter(
        tenant=request.tenant, branch__tenant=request.tenant, branch__active=True, is_active=True,
        location_type=StockLocation.LocationType.WAREHOUSE,
    ), request).filter(pk=data["site"]).first()
    if site is None:
        raise ValidationError("The warehouse is unavailable.")
    Branch.objects.select_for_update().get(pk=site.branch_id)
    bin_scope = Q(balance__location__parent=site) | Q(
        balance__location__parent__parent=site,
        balance__location__parent__location_type=StockLocation.LocationType.ZONE,
    )
    candidates = saleable(lots_for(request).using("default")).filter(
        bin_scope, balance__branch_id=site.branch_id, balance__stock_item_id=data["item"],
        balance__stock_item__is_stocked=True,
    ).select_related("balance").order_by("expiry", "pk")
    remaining = data["quantity"]
    reserved = defaultdict(lambda: ZERO)
    lines = []
    for lot in candidates:
        if not lot.batch:
            continue
        limit = lot.balance.quantity_available - reserved[lot.balance_id]
        quantity = min(remaining, max(ZERO, limit), lot.quantity)
        if quantity <= 0 or (lot.serial and quantity != 1):
            continue
        lines.append({"item": data["item"], "bin": lot.balance.location_id, "quantity": quantity,
                      "batch": lot.batch, "expiry": lot.expiry, "unit_cost": ZERO,
                      "serials": [lot.serial] if lot.serial else []})
        reserved[lot.balance_id] += quantity
        remaining -= quantity
        if not remaining:
            break
    if remaining:
        raise ValidationError("Insufficient saleable stock with a recorded batch and expiry.")
    work = create_work(request, {**data, "kind": WarehouseWork.Kind.OUTBOUND, "notes": "", "lines": lines})
    return advance(work, "pick", {}, request.user)

