from uuid import UUID

from rest_framework.exceptions import PermissionDenied, ValidationError

from fleet.models import FleetCustomer
from fleet_drivers.models import FleetDriver
from inventory.models import StockItem
from invoices.models import Invoice
from vendors.models import Vendor


# Model-backed dimensions use UUIDs; classifications use the stored business code.
DIMENSIONS = {
    "department": ("Department", ("finance",)),
    "project": ("Ledger project", ("finance",)),
    "supplier": ("Supplier", ("finance", "invoices", "procurement")),
    "customer": ("Customer", ("finance", "logistics", "customers")),
    "product": ("Stock item", ("inventory",)),
    "category": ("Stock category", ("inventory",)),
    "driver": ("Driver", ("logistics", "operations", "workforce")),
    "status": ("Supplier invoice status", ("invoices",)),
}

DIRECTORIES = {
    "supplier": (Vendor, "name"),
    "customer": (FleetCustomer, "name"),
    "product": (StockItem, "name"),
    "driver": (FleetDriver, "name"),
}


class BusinessDimension:
    def __init__(self, analytics, available, key, value, query, *, supplier_payments, customer_billing):
        self.key = key
        self.value = value
        self.label = ""
        self.options = []
        self.available = [
            {"id": dimension, "label": label}
            for dimension, (label, sections) in DIMENSIONS.items() if set(sections).intersection(available)
            and (dimension != "supplier" or supplier_payments or {"invoices", "procurement"}.intersection(available))
            and (dimension != "customer" or customer_billing or "customers" in available)
        ]
        if not key:
            return
        if key not in {dimension["id"] for dimension in self.available}:
            raise PermissionDenied("This reporting dimension is unavailable in your workspace scope.")
        if key in DIRECTORIES:
            model, label_field = DIRECTORIES[key]
            rows = analytics.scoped(model)
            if value:
                try:
                    selected = rows.filter(pk=UUID(value)).values(label_field).first()
                except ValueError:
                    raise ValidationError({"value": "Choose a valid record."}) from None
                if not selected:
                    raise PermissionDenied("The selected reporting record is outside your authorized scope.")
                self.label = selected[label_field]
            if query:
                rows = rows.filter(**{f"{label_field}__icontains": query})
            self.options = [
                {"value": str(pk), "label": label}
                for pk, label in rows.order_by(label_field, "pk").values_list("pk", label_field)[:50]
            ]
        else:
            if key in {"department", "project"}:
                rows = analytics.ledger_lines().exclude(**{key: ""})
                if value and not rows.filter(**{key: value}).exists():
                    raise PermissionDenied("The selected ledger dimension is outside your authorized scope.")
                if query:
                    rows = rows.filter(**{f"{key}__icontains": query})
                choices = [(label, label) for label in rows.values_list(key, flat=True).order_by(key).distinct()[:50]]
                self.label = value
            else:
                choices = StockItem.Category.choices if key == "category" else Invoice.Status.choices
                labels = dict(choices)
                if value and value not in labels:
                    raise ValidationError({"value": "Choose a valid reporting classification."})
                self.label = labels.get(value, "")
            self.options = [{"value": option, "label": label} for option, label in choices]
        if value and not any(option["value"] == value for option in self.options):
            self.options.insert(0, {"value": value, "label": self.label})

    def includes(self, section):
        return not self.value or section in DIMENSIONS[self.key][1]

    def filter(self, rows, dimension, field):
        return rows.filter(**{field: self.value}) if self.key == dimension and self.value else rows

    def metadata(self):
        return {
            "available": self.available, "id": self.key, "value": self.value,
            "label": self.label, "options": self.options,
        }
