import uuid

from django.conf import settings
from django.db import models


class WarehouseWork(models.Model):
    class Kind(models.TextChoices):
        INBOUND = "INBOUND", "Inbound ASN"
        OUTBOUND = "OUTBOUND", "Outbound order"
        RETURN = "RETURN", "Return authorization"
        COUNT = "COUNT", "Cycle count"
        TRANSFER = "TRANSFER", "Bin transfer"

    class Status(models.TextChoices):
        OPEN = "OPEN", "Open"
        RECEIVED = "RECEIVED", "Received"
        PICKED = "PICKED", "Picked"
        PACKED = "PACKED", "Packed"
        STAGED = "STAGED", "Staged"
        COUNTED = "COUNTED", "Counted"
        CLOSED = "CLOSED", "Complete"
        CANCELLED = "CANCELLED", "Cancelled"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey("tenants.Tenant", on_delete=models.CASCADE)
    branch = models.ForeignKey("tenants.Branch", on_delete=models.PROTECT)
    site = models.ForeignKey("inventory.StockLocation", on_delete=models.PROTECT)
    client = models.ForeignKey("fleet.FleetCustomer", null=True, blank=True, on_delete=models.PROTECT)
    kind = models.CharField(max_length=12, choices=Kind.choices)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.OPEN)
    reference = models.CharField(max_length=80)
    planned_date = models.DateField(null=True, blank=True)
    notes = models.TextField(blank=True)
    receiving = models.ForeignKey("inventory.StockLocation", null=True, on_delete=models.PROTECT, related_name="+")
    packing = models.ForeignKey("inventory.StockLocation", null=True, on_delete=models.PROTECT, related_name="+")
    staging = models.ForeignKey("inventory.StockLocation", null=True, on_delete=models.PROTECT, related_name="+")
    package_count = models.PositiveIntegerField(null=True)
    dispatch_reference = models.CharField(max_length=100, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["tenant", "branch", "kind", "reference"], name="uniq_warehouse_work_reference"),
        ]
        indexes = [models.Index(fields=["tenant", "branch", "kind", "status"])]


class WarehouseLine(models.Model):
    class Disposition(models.TextChoices):
        RESTOCK = "RESTOCK", "Restock"
        QUARANTINE = "QUARANTINE", "Hold in quarantine"
        SCRAP = "SCRAP", "Write off"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    work = models.ForeignKey(WarehouseWork, on_delete=models.CASCADE, related_name="lines")
    item = models.ForeignKey("inventory.StockItem", on_delete=models.PROTECT)
    bin = models.ForeignKey("inventory.StockLocation", null=True, on_delete=models.PROTECT, related_name="+")
    destination_bin = models.ForeignKey("inventory.StockLocation", null=True, on_delete=models.PROTECT, related_name="+")
    held_at = models.ForeignKey("inventory.StockLocation", null=True, on_delete=models.PROTECT, related_name="+")
    origin_line = models.ForeignKey("self", null=True, on_delete=models.PROTECT, related_name="return_lines")
    quantity = models.DecimalField(max_digits=18, decimal_places=6)
    actual = models.DecimalField(max_digits=18, decimal_places=6, null=True)
    count_snapshot = models.DateTimeField(null=True)
    unit_cost = models.DecimalField(max_digits=18, decimal_places=2, default=0)
    batch = models.CharField(max_length=100, blank=True)
    expiry = models.DateField(null=True)
    serials = models.JSONField(default=list)
    disposition = models.CharField(max_length=12, choices=Disposition.choices, blank=True)
    inspection_note = models.CharField(max_length=300, blank=True)

    class Meta:
        ordering = ["pk"]


class WarehouseLot(models.Model):
    balance = models.ForeignKey("inventory.StockBalance", on_delete=models.CASCADE, related_name="warehouse_lots")
    batch = models.CharField(max_length=100, blank=True)
    expiry = models.DateField(null=True)
    serial = models.CharField(max_length=100, blank=True)
    quantity = models.DecimalField(max_digits=18, decimal_places=6, default=0)

    class Meta:
        indexes = [models.Index(fields=["balance", "batch", "serial"])]
        constraints = [models.CheckConstraint(condition=models.Q(quantity__gte=0), name="warehouse_lot_nonnegative")]
