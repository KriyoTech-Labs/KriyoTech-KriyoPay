from decimal import Decimal

from django.db.models import Case, Count, DecimalField, F, OuterRef, Q, Subquery, Sum, Value, When
from django.db.models.functions import Abs, Coalesce, Greatest
from django.utils import timezone

from admin_console.services import entitlements_for
from commercial.models import Lead, Quotation
from config.branch_scope import get_selected_branch, get_user_assigned_branches
from fleet_billing.models import TransportCollection, TransportCreditNote, TransportInvoice, TransportOrder, TripExpenseLine
from fleet_drivers.models import FleetDriver
from fleet_trips.models import FleetTrip
from inventory.models import StockBalance, StockItem, StockMovement
from invoices.models import Invoice
from ledger.models import AccountType, FiscalPeriod, JournalEntry, JournalEntryLine
from payments.models import Payment
from payments.services import with_invoice_balances
from procurement.models import GRN, PurchaseOrder
from tenants.models import Branch

from .dimensions import BusinessDimension
from .intelligence import forecast_closed_ledger, forecast_weekly_deliveries
from .periods import DAY, ReportingWindow


FINANCE = {"OWNER", "FINANCE", "AUDITOR"}
INVOICE_READERS = FINANCE | {"APPROVER", "PURCHASE", "STORE"}
CURRENCY = "INR"
AGING_BUCKETS = ("Not due", "1–7 days", "8–30 days", "31–60 days", "61+ days", "No due date")


def with_transport_balances(invoices):
    field = DecimalField(max_digits=18, decimal_places=2)
    zero = Value(Decimal(0), output_field=field)

    def amount_from(rows):
        amounts = rows.filter(tenant_id=OuterRef("tenant_id"), invoice_id=OuterRef("pk"))
        subtotal = amounts.order_by().values("invoice_id").annotate(total=Sum("amount")).values("total")
        return Coalesce(Subquery(subtotal, output_field=field), zero)

    return invoices.annotate(outstanding_balance=Greatest(
        F("amount") - amount_from(TransportCollection.objects.all())
        - amount_from(TransportCreditNote.objects.filter(status=TransportCreditNote.Status.ISSUED)),
        zero,
    ))


def encode_amount(value, unit):
    if value is None:
        return None
    return f"{value:.2f}" if unit == "money" else value


class WorkspaceAnalytics:
    def __init__(self, request, window, *, dimension="", value="", lookup=""):
        self.tenant = request.tenant
        self.role = request.membership.role
        self.branch = get_selected_branch(request)
        self.assigned = get_user_assigned_branches(request)
        self.window = window
        self.now = timezone.now()
        self.today = timezone.localdate(self.now)
        self.features = entitlements_for(self.tenant)["features"]
        self.has_subscription = request.subscription is not None
        self.sections = []
        self.alerts = []
        self.insights = []
        self.forecast = None
        self.financial_forecasts = []
        self.aging = {}
        self.recent = []
        self.comparisons = {}
        self.calendar = None
        self.finance_access = self.role in FINANCE
        self.invoice_access = self.role in INVOICE_READERS and (self.enabled("invoice_upload") or not self.has_subscription)
        self.procurement_access = self.role in FINANCE | {"PURCHASE"} and (self.enabled("po_grn_matching") or not self.has_subscription)
        self.inventory_access = self.role in FINANCE | {"PURCHASE", "STORE"}
        self.logistics_access = self.role in FINANCE | {"FLEET", "PURCHASE", "APPROVER", "STORE"} and self.enabled("fleet_management")
        self.customer_access = self.logistics_access and self.enabled("fleet_orders") and self.role in FINANCE | {"FLEET"}
        self.workforce_access = self.logistics_access and self.role in FINANCE | {"FLEET"} and self.enabled("fleet_assets") and self.enabled("fleet_trips")
        self.customer_billing = self.finance_access and self.enabled("fleet_management") and self.enabled("fleet_customer_billing")
        self.supplier_payments = self.finance_access and self.enabled("payment_tracking")
        self.dimensions = BusinessDimension(self, {
            name for name, allowed in {
                "finance": self.finance_access, "invoices": self.invoice_access,
                "procurement": self.procurement_access, "inventory": self.inventory_access,
                "logistics": self.logistics_access and self.enabled("fleet_trips"),
                "customers": self.customer_access, "workforce": self.workforce_access,
            }.items() if allowed
        }, dimension, value, lookup, supplier_payments=self.supplier_payments, customer_billing=self.customer_billing)

    def enabled(self, key):
        return self.features.get(key, {}).get("enabled", False)

    def scoped(self, model, field="branch"):
        rows = model.objects.filter(tenant=self.tenant)
        if self.branch:
            return rows.filter(**{field: self.branch})
        if self.assigned is not None:
            return rows.filter(**{f"{field}_id__in": self.assigned})
        return rows.filter(Q(**{f"{field}__isnull": True}) | Q(**{f"{field}__tenant": self.tenant}))

    def metric(self, key, label, definition, rows, field, href, *, value=None, direction="neutral"):
        unit = "money" if value is not None else "count"
        aggregate = Sum(value) if value is not None else Count("pk")
        series = self.window.filter(rows, field).order_by().annotate(bucket=self.window.grouping(field)).values(
            "bucket"
        ).annotate(total=aggregate, records=Count("pk"))
        buckets = {self.window.bucket(row["bucket"]): row for row in series}
        total = sum(row["total"] or 0 for row in buckets.values())
        records = sum(row["records"] for row in buckets.values())
        previous = None
        if self.window.compare:
            prior = self.window.filter(rows, field, previous=True).aggregate(total=aggregate)
            previous = prior["total"] if unit == "money" else prior["total"] or 0
        change = round((Decimal(total) - Decimal(previous)) * 100 / abs(Decimal(previous)), 1) if previous else None
        return {
            "id": key, "label": label, "definition": definition, "href": href, "unit": unit,
            "value": encode_amount(total if records or unit == "count" else None, unit),
            "previous": encode_amount(previous, unit),
            "change": float(change) if change is not None and (records or unit == "count") else None,
            "records": records, "direction": direction,
            "points": [{"date": day.isoformat(), "value": encode_amount(buckets.get(day, {}).get("total") or 0, unit)}
                       for day in self.window.days()],
        }

    def snapshot(self, key, label, definition, value, href, *, unit="count", current=True):
        return {
            "id": key, "label": label, "definition": definition, "href": href, "unit": unit, "snapshot": current,
            "value": encode_amount(value, unit), "previous": None, "change": None,
            "records": 0, "direction": "neutral", "points": [],
        }

    def section(self, key, label, metrics, breakdown=None):
        self.sections.append({"id": key, "label": label, "metrics": metrics, "breakdown": breakdown})

    def activity_calendar(self, group, title, rows, field):
        daily = ReportingWindow(self.window.start, self.window.end, "day", False)
        grouped = daily.filter(rows, field).order_by().annotate(day=daily.grouping(field)).values("day").annotate(count=Count("pk"))
        counts = {row["day"]: row["count"] for row in grouped}
        self.calendar = {
            "section": group, "title": title,
            "days": [{"date": day.isoformat(), "count": counts.get(day, 0)} for day in daily.days()],
        }

    def distribution(self, title, rows, field, labels):
        counts = rows.order_by().values(field).annotate(count=Count("pk")).order_by("-count", field)
        return {"title": title, "items": [{"label": labels.get(row[field], row[field]), "value": row["count"]} for row in counts]}

    def alert_queue(self, rows, *, title, severity, priority, number_field, date_field, href, action, order_field=None):
        count = rows.count()
        if not count:
            return
        self.insights.append({
            "title": title, "count": count, "severity": severity, "priority": priority,
            "impact": action, "method": "Record-status rule",
            "href": href.split("?")[0],
        })
        row_fields = ["pk", number_field]
        if date_field:
            row_fields.append(date_field)
        ordering = order_field or (F(date_field).asc(nulls_last=True) if date_field else number_field)
        for row in rows.order_by(ordering, "pk").values(*row_fields)[:5]:
            self.alerts.append({
                "id": str(row["pk"]), "title": row[number_field] or str(row["pk"]),
                "reason": title, "severity": severity, "priority": priority, "date": row.get(date_field),
                "href": href.format(id=row["pk"]),
            })

    def receivable_aging(self, key, rows):
        bucket = Case(
            When(due_date__isnull=True, then=Value(5)),
            When(due_date__gte=self.today, then=Value(0)),
            When(due_date__gte=self.today - 7 * DAY, then=Value(1)),
            When(due_date__gte=self.today - 30 * DAY, then=Value(2)),
            When(due_date__gte=self.today - 60 * DAY, then=Value(3)),
            default=Value(4),
        )
        totals = {row["bucket"]: row["amount"] for row in rows.order_by().annotate(bucket=bucket).values("bucket")
                  .annotate(amount=Sum("outstanding_balance"))}
        self.aging[key] = [encode_amount(totals.get(index, 0), "money") for index in range(len(AGING_BUCKETS))]
        return sum((value for index, value in totals.items() if 1 <= index <= 4), Decimal(0))

    def ledger_lines(self):
        return self.scoped(JournalEntryLine, "journal_entry__branch").filter(
            journal_entry__tenant=self.tenant, account__tenant=self.tenant,
            journal_entry__status__in=[JournalEntry.Status.POSTED, JournalEntry.Status.REVERSED],
        )

    def finance(self):
        selected = self.dimensions.key if self.dimensions.value else ""
        journal = self.ledger_lines()
        for key in ("department", "project"):
            journal = self.dimensions.filter(journal, key, key)
        revenue = journal.filter(account__account_type=AccountType.REVENUE)
        cost = journal.filter(account__account_type__in=[AccountType.EXPENSE, AccountType.COGS])
        direct_cost = journal.filter(account__account_type=AccountType.COGS)
        journal_href = "/accounting?register=journal"
        metrics = [] if selected in {"supplier", "customer"} else [
            self.metric("ledger_revenue", "Ledger revenue", "Credits less debits on posted revenue accounts, including reversals by journal date.",
                        revenue, "journal_entry__date", journal_href, value=F("credit") - F("debit"), direction="up"),
            self.metric("ledger_expenses", "Ledger expenses", "Debits less credits on posted expense and cost-of-goods-sold accounts.",
                        cost, "journal_entry__date", journal_href, value=F("debit") - F("credit")),
            self.metric("ledger_result", "Ledger net result", "Revenue less expenses from posted journals. Coverage depends on the entries recorded in the ledger.",
                        revenue | cost, "journal_entry__date", journal_href, value=F("credit") - F("debit"), direction="up"),
        ]
        if metrics:
            if self.branch or self.assigned is None:
                periods = self.scoped(FiscalPeriod).filter(branch=self.branch)
                self.financial_forecasts = forecast_closed_ledger(journal, periods, min(self.today - DAY, self.window.end))
            if metrics[0]["value"] is not None and metrics[1]["value"] is not None:
                self.comparisons["waterfall"] = {
                    "title": "How revenue becomes the net result", "unit": "money", "kind": "waterfall",
                    "rows": [
                        {"label": "Revenue", "values": {"Amount": metrics[0]["value"]}},
                        {"label": "Expenses", "values": {"Amount": encode_amount(-Decimal(metrics[1]["value"]), "money")}},
                        {"label": "Net result", "values": {"Amount": metrics[2]["value"]}},
                    ],
                }
            cogs = self.metric("ledger_cogs", "Recorded cost of goods sold", "Debits less credits on posted cost-of-goods-sold accounts.",
                               direct_cost, "journal_entry__date", journal_href, value=F("debit") - F("credit"))
            gross = self.metric("ledger_gross", "Ledger gross result", "Revenue less posted cost of goods sold.",
                                revenue | direct_cost, "journal_entry__date", journal_href, value=F("credit") - F("debit"))
            metrics.extend((cogs, gross))
            ledger_revenue = Decimal(metrics[0]["value"] or 0)
            if ledger_revenue > 0 and cogs["records"] > 0:
                metrics.append(self.snapshot("gross_margin", "Ledger gross margin", "Ledger gross result divided by recorded revenue. Requires posted cost-of-goods-sold lines.",
                                             float(round(Decimal(gross["value"]) * 100 / ledger_revenue, 1)),
                                             journal_href, unit="percent", current=False))
            current = self.window.filter(revenue | cost, "journal_entry__date").order_by()
            period_by_branch = current.values("journal_entry__branch_id", "journal_entry__branch__name", "journal_entry__branch__code").annotate(
                revenue=Sum(F("credit") - F("debit"), filter=Q(account__account_type=AccountType.REVENUE)),
                expenses=Sum(F("debit") - F("credit"), filter=Q(account__account_type__in=[AccountType.COGS, AccountType.EXPENSE])),
                net=Sum(F("credit") - F("debit")),
            ).order_by("-net", "journal_entry__branch__code")[:8]
            self.comparisons["finance"] = {
                "title": "Ledger performance by branch", "unit": "money",
                "rows": [{"key": str(row["journal_entry__branch_id"]) if row["journal_entry__branch_id"] else None,
                          "label": f'{row["journal_entry__branch__name"]} ({row["journal_entry__branch__code"]})'
                                   if row["journal_entry__branch__code"] else "Unassigned",
                          "values": {"Revenue": encode_amount(row["revenue"] or 0, "money"),
                                     "Expenses": encode_amount(row["expenses"] or 0, "money"),
                                     "Net result": encode_amount(row["net"], "money")}} for row in period_by_branch],
            }
            departments = current.filter(
                account__account_type__in=[AccountType.COGS, AccountType.EXPENSE],
            ).exclude(department="").values("department").annotate(
                expense=Sum(F("debit") - F("credit")),
            ).order_by("-expense", "department")[:8]
            self.comparisons["departments"] = {
                "title": "Ledger expenses by department", "unit": "money",
                "rows": [{"key": row["department"], "label": row["department"], "values": {"Expenses": encode_amount(row["expense"], "money")}}
                         for row in departments],
            }
            if self.window.compare:
                before_start, before_end = self.window.previous
                current_dates = Q(journal_entry__date__range=(self.window.start, self.window.end))
                previous_dates = Q(journal_entry__date__range=(before_start, before_end))
                movement = revenue.filter(current_dates | previous_dates).order_by().values(
                    "account__code", "account__name",
                ).annotate(
                    current=Sum(F("credit") - F("debit"), filter=current_dates, default=Decimal(0)),
                    previous=Sum(F("credit") - F("debit"), filter=previous_dates, default=Decimal(0)),
                ).annotate(change=F("current") - F("previous")).exclude(change=0).order_by(
                    Abs("change").desc(), "account__code", "account__name",
                )[:8]
                self.comparisons["revenue_changes"] = {
                    "title": "Revenue changes by account", "unit": "money",
                    "rows": [{"label": f'{row["account__code"]} {row["account__name"]}',
                              "values": {"Current": encode_amount(row["current"], "money"),
                                         "Prior": encode_amount(row["previous"], "money"),
                                         "Change": encode_amount(row["change"], "money")}} for row in movement],
                }
            entries = self.window.filter(journal, "journal_entry__date").order_by().values(
                "journal_entry_id", "journal_entry__entry_number", "journal_entry__date", "journal_entry__status",
            ).annotate(amount=Sum("debit")).order_by("-journal_entry__date", "-journal_entry_id")[:6]
            self.recent.extend({
                "id": str(row["journal_entry_id"]), "label": row["journal_entry__entry_number"],
                "date": row["journal_entry__date"], "status": row["journal_entry__status"],
                "amount": encode_amount(row["amount"], "money"),
                "href": f'/accounting?register=journal&record={row["journal_entry_id"]}',
            } for row in entries)
        if self.supplier_payments and selected in {"", "supplier"}:
            supplier = self.dimensions.filter(self.scoped(Payment), "supplier", "vendor_id").filter(
                cancelled_at__isnull=True, currency=CURRENCY)
            metrics.append(self.metric("supplier_paid", "Supplier payments", "Non-cancelled supplier payments explicitly recorded in INR, by payment date.",
                                       supplier, "paid_at", "/payments", value="amount"))
            if self.enabled("invoice_upload") or not self.has_subscription:
                payable = with_invoice_balances(self.dimensions.filter(self.scoped(Invoice), "supplier", "vendor_id").filter(
                    status__in=[Invoice.Status.APPROVED, Invoice.Status.PAYMENT_READY, Invoice.Status.EXPORTED],
                ).exclude(payment_status="CANCELLED")).filter(outstanding_balance__gt=0)
                overdue = payable.filter(due_date__lt=self.today)
                overdue_total = self.receivable_aging("Supplier payables", payable)
                metrics.append(self.snapshot("supplier_overdue", "Overdue supplier balance",
                                             "Current approved supplier balances past due, after approved notes and non-cancelled allocations.",
                                             overdue_total,
                                             "/invoices", unit="money"))
                self.alert_queue(overdue, title="Supplier payment overdue", severity="high", priority=1,
                                 number_field="invoice_number", date_field="due_date", href="/invoices?invoice={id}",
                                 action="Review the unpaid balance and confirm a payment date.")
        if self.invoice_access and selected in {"", "supplier"}:
            approved = self.dimensions.filter(self.scoped(Invoice), "supplier", "vendor_id").filter(
                status__in=[Invoice.Status.APPROVED, Invoice.Status.PAYMENT_READY, Invoice.Status.EXPORTED],
            ).exclude(payment_status="CANCELLED")
            metrics.extend([
                self.metric("supplier_gst", "GST recorded on supplier invoices",
                            "Recorded GST on approved supplier invoices by invoice date.",
                            approved, "invoice_date", "/compliance", value="gst_total"),
                self.metric("supplier_tds", "TDS recorded on supplier invoices",
                            "Recorded TDS on approved supplier invoices by invoice date.",
                            approved, "invoice_date", "/compliance", value="tds_total"),
            ])
        if self.customer_billing and selected in {"", "customer"}:
            transport = self.dimensions.filter(
                self.scoped(TransportInvoice, "order__branch"), "customer", "customer_id",
            ).filter(order__tenant=self.tenant).exclude(
                status__in=[TransportInvoice.Status.DRAFT, TransportInvoice.Status.CANCELLED],
            )
            collections = self.scoped(TransportCollection, "invoice__order__branch").filter(
                invoice__in=transport, currency=CURRENCY,
            )
            metrics.extend([
                self.metric("transport_billed", "Transport invoiced", "Face value of issued transport invoices by invoice date, before credit notes.",
                            transport, "invoice_date", "/fleet/customer-invoices", value="amount", direction="up"),
                self.metric("transport_collected", "Transport collections", "Customer collections explicitly recorded in INR on issued transport invoices, by receipt date.",
                            collections, "received_date", "/fleet/customer-invoices", value="amount", direction="up"),
                self.metric("transport_gst", "GST recorded on transport invoices",
                            "CGST, SGST, and IGST fields on issued transport invoices by invoice date, before credit notes.",
                            transport, "invoice_date", "/fleet/customer-invoices", value=F("cgst_amount") + F("sgst_amount") + F("igst_amount")),
            ])
            open_receivables = with_transport_balances(transport).filter(outstanding_balance__gt=0)
            overdue_total = self.receivable_aging("Customer receivables", open_receivables)
            metrics.append(self.snapshot("customer_overdue", "Overdue customer balance",
                                         "Issued customer invoices past due, less recorded collections and issued credit notes.",
                                         overdue_total, "/fleet/customer-invoices", unit="money"))
            self.alert_queue(open_receivables.filter(due_date__lt=self.today),
                             title="Customer invoice overdue", severity="high", priority=1,
                             number_field="invoice_number", date_field="due_date", href="/fleet/customer-invoices?invoice={id}",
                             action="Confirm the customer’s next collection action.")
        if metrics:
            self.section("finance", "Financial analytics", metrics)

    def invoices(self):
        rows = self.dimensions.filter(self.scoped(Invoice), "supplier", "vendor_id")
        rows = self.dimensions.filter(rows, "status", "status")
        self.activity_calendar("invoices", "Daily supplier invoice intake", rows, "created_at")
        metrics = [self.metric("invoice_uploads", "Supplier invoices received", "Supplier invoices created in the selected period, grouped by upload date.",
                               rows, "created_at", "/invoices")]
        if self.enabled("approval_workflow"):
            pending = rows.filter(status=Invoice.Status.APPROVAL_PENDING)
            metrics.append(self.snapshot("invoice_approvals", "Pending invoice approvals",
                                         "Supplier invoices currently awaiting an approval decision.", pending.count(), "/invoices"))
            self.alert_queue(pending, title="Invoice approval pending", severity="medium", priority=2,
                             number_field="invoice_number", date_field="created_at", href="/invoices?invoice={id}",
                             action="Review the invoice and its approval history.")
        self.section("invoices", "Invoice operations", metrics,
                     self.distribution("Supplier invoice workflow status", self.window.filter(rows, "created_at"),
                                       "status", dict(Invoice.Status.choices)))

    def logistics(self):
        metrics = []
        distribution = None
        selected_dimension = self.dimensions.key if self.dimensions.value else ""
        if self.enabled("fleet_orders") and selected_dimension != "driver":
            orders = self.dimensions.filter(self.scoped(TransportOrder), "customer", "customer_id")
            active = orders.exclude(status__in=[TransportOrder.Status.DELIVERED, TransportOrder.Status.CANCELLED])
            booked = orders.exclude(status=TransportOrder.Status.CANCELLED)
            metrics.extend([
                self.metric("transport_bookings", "Transport bookings", "Non-cancelled transport orders by creation date.",
                            booked, "created_at", "/fleet/orders"),
                self.snapshot("active_orders", "Active transport orders", "Orders currently neither delivered nor cancelled.",
                              active.count(), "/fleet/orders"),
            ])
            distribution = self.distribution("Booking status", self.window.filter(orders, "created_at"),
                                             "status", dict(TransportOrder.Status.choices))
            self.alert_queue(active.filter(delivery_due_at__lt=self.now), title="Delivery deadline passed", severity="critical", priority=0,
                             number_field="order_number", date_field="delivery_due_at", href="/fleet/orders?order={id}",
                             action="Check dispatch status and update the customer’s delivery commitment.")
            selected = self.window.filter(booked, "created_at").filter(customer__tenant=self.tenant)
            if self.branch:
                selected = selected.filter(customer__branch=self.branch)
            elif self.assigned is not None:
                selected = selected.filter(customer__branch_id__in=self.assigned)
            if self.customer_access:
                customers = selected.order_by().values("customer_id", "customer__name").annotate(
                    count=Count("pk")).order_by("-count", "customer__name", "customer_id")[:8]
                self.section("customers", "Customer analytics", [
                    self.snapshot("booking_customers", "Customers with bookings",
                                  "Distinct customers with a non-cancelled booking created during the selected period.",
                                  selected.aggregate(total=Count("customer_id", distinct=True))["total"],
                                  "/fleet/customers", current=False)
                ], {"title": "Top customers by bookings", "items": [
                    {"label": row["customer__name"], "value": row["count"]} for row in customers
                ]})
        if self.enabled("fleet_trips") and selected_dimension != "customer":
            delivered = self.dimensions.filter(self.scoped(FleetTrip), "driver", "driver_id").exclude(status=FleetTrip.Status.CANCELLED)
            if self.calendar is None:
                self.activity_calendar("logistics", "Daily trip deliveries", delivered, "delivery_at")
            metrics.append(self.metric("delivered_trips", "Trips delivered", "Non-cancelled trips by recorded delivery milestone.",
                                       delivered, "delivery_at", "/fleet/trips"))
            self.forecast = forecast_weekly_deliveries(delivered, min(self.window.end, self.today - DAY))
        if metrics:
            self.section("logistics", "Logistics analytics", metrics, distribution)

    def workforce(self):
        drivers = self.dimensions.filter(self.scoped(FleetDriver), "driver", "pk")
        trips = self.scoped(FleetTrip).filter(driver__in=drivers, delivery_at__isnull=False).exclude(
            status=FleetTrip.Status.CANCELLED,
        )
        active = drivers.filter(status=FleetDriver.Status.ACTIVE)
        assigned = self.window.filter(trips, "delivery_at").aggregate(total=Count("driver_id", distinct=True))["total"]
        self.section("workforce", "Driver workforce", [
            self.snapshot("active_drivers", "Active drivers", "Drivers with active status in the scoped driver directory.",
                          active.count(), "/fleet/drivers"),
            self.snapshot("delivering_drivers", "Drivers who completed deliveries",
                          "Distinct scoped drivers with at least one recorded delivery in the period.",
                          assigned, "/fleet/drivers", current=False),
        ])

    def operations(self):
        trips = self.dimensions.filter(self.scoped(FleetTrip), "driver", "driver_id").exclude(status=FleetTrip.Status.CANCELLED)
        committed = trips.filter(transport_order__tenant=self.tenant, transport_order__delivery_due_at__isnull=False,
                                 delivery_at__isnull=False)
        on_time = committed.filter(delivery_at__lte=F("transport_order__delivery_due_at"))
        groups = self.window.filter(committed, "delivery_at").aggregate(
            total=Count("pk"), on_time=Count("pk", filter=Q(delivery_at__lte=F("transport_order__delivery_due_at"))),
        )
        rate = round(Decimal(groups["on_time"]) * 100 / groups["total"], 1) if groups["total"] else None
        metrics = [
            self.snapshot("on_time_rate", "On-time delivery rate", "Delivered trips with a primary order deadline met, divided by delivered trips with a primary order deadline.",
                          float(rate) if rate is not None else None, "/fleet/trips", unit="percent", current=False),
            self.metric("on_time_trips", "On-time deliveries", "Trips delivered on or before their primary order deadline.",
                        on_time, "delivery_at", "/fleet/trips"),
            self.metric("late_trips", "Late deliveries", "Trips delivered after their primary order deadline.",
                        committed.exclude(delivery_at__lte=F("transport_order__delivery_due_at")), "delivery_at", "/fleet/trips"),
        ]
        if self.role in FINANCE and self.enabled("fleet_reports"):
            covered = self.scoped(TripExpenseLine, "trip__branch").filter(
                trip__in=trips, status=TripExpenseLine.ReviewStatus.APPROVED, is_estimated=False, budgeted_amount__isnull=False,
            )
            signed = Case(When(is_refund=True, then=-F("amount")), default=F("amount"))
            metrics.extend([
                self.metric("trip_cost_budget", "Approved trip expense budget", "Sum of recorded budgets for dated, approved, non-estimated trip expense lines.",
                            covered, "incurred_at", "/fleet/operational-reports", value="budgeted_amount"),
                self.metric("trip_cost_actual", "Actual on budgeted lines", "Net expense on the same approved lines, after recorded refunds.",
                            covered, "incurred_at", "/fleet/operational-reports", value=signed),
            ])
            expense_groups = self.window.filter(covered, "incurred_at").order_by().values("category").annotate(
                budget=Sum("budgeted_amount"), actual=Sum(signed),
            ).order_by("-actual", "category")[:8]
            labels = dict(TripExpenseLine.Category.choices)
            self.comparisons["operations"] = {
                "title": "Trip expense budget versus actual", "unit": "money",
                "rows": [{"label": labels.get(row["category"], row["category"]),
                          "values": {"Budget": encode_amount(row["budget"], "money"),
                                     "Actual": encode_amount(row["actual"], "money")}} for row in expense_groups],
            }
            trip_budgets = self.window.filter(covered, "incurred_at").filter(trip_id=OuterRef("pk")).order_by().values(
                "trip_id",
            ).annotate(variance=Sum(signed - F("budgeted_amount"))).values("variance")
            overruns = trips.annotate(variance=Subquery(trip_budgets)).filter(variance__gt=0)
            self.alert_queue(overruns, title="Trip expense budget exceeded", severity="medium", priority=3,
                             number_field="trip_number", date_field=None, order_field="-variance", href="/fleet/trips?q={id}",
                             action="Review approved expense lines and the trip budget for the reporting period.")
        self.section("operations", "Operations analytics", metrics)

    def procurement(self):
        orders = self.dimensions.filter(self.scoped(PurchaseOrder), "supplier", "vendor_id").exclude(status=PurchaseOrder.Status.CANCELLED)
        receipts = self.dimensions.filter(self.scoped(GRN), "supplier", "vendor_id")
        pending = orders.filter(status=PurchaseOrder.Status.PENDING_APPROVAL)
        self.alert_queue(pending, title="Purchase order approval pending", severity="medium", priority=2,
                         number_field="number", date_field="order_date", href="/purchase-orders?order={id}",
                         action="Review the purchase order quantities, pricing, and approval status.")
        self.section("procurement", "Procurement analytics", [
            self.metric("purchase_orders", "Purchase orders", "Non-cancelled purchase orders by order date.",
                        orders, "order_date", "/purchase-orders"),
            self.metric("goods_receipts", "Goods receipts", "Goods receipt notes by recorded receipt date.",
                        receipts, "received_at", "/grns"),
            self.snapshot("purchase_approvals", "Pending purchase approvals", "Purchase orders currently awaiting approval.",
                          pending.count(), "/purchase-orders"),
        ], self.distribution("Goods receipt quality", self.window.filter(receipts, "received_at"),
                             "quality_status", dict(GRN.QualityStatus.choices)))

    def inventory(self):
        items = self.dimensions.filter(self.scoped(StockItem), "product", "pk")
        items = self.dimensions.filter(items, "category", "category")
        movements = self.scoped(StockMovement).filter(stock_item__in=items, status=StockMovement.Status.POSTED)
        balances = self.scoped(StockBalance).filter(stock_item__in=items).filter(
            Q(location__isnull=True) | Q(location__tenant=self.tenant))
        result = balances.aggregate(items=Count("stock_item", distinct=True, filter=Q(quantity_on_hand__gt=0)),
                                    locations=Count("location", distinct=True, filter=Q(quantity_on_hand__gt=0)))
        available = balances.filter(stock_item_id=OuterRef("pk")).order_by().values("stock_item_id").annotate(
            quantity=Sum("quantity_available")).values("quantity")
        low_stock = items.filter(is_active=True, reorder_level__gt=0).annotate(
            available_stock=Subquery(available),
        ).filter(available_stock__lte=F("reorder_level")).annotate(shortage=F("reorder_level") - F("available_stock"))
        self.alert_queue(low_stock, title="Stock at or below reorder level", severity="medium", priority=3,
                         number_field="code", date_field=None, order_field="-shortage",
                         href="/warehouse?register=items&record={id}", action="Review available quantities and planned replenishment.")
        self.section("inventory", "Inventory analytics", [
            self.metric("stock_movements", "Posted stock movements", "Currently posted inventory movements by movement date.",
                        movements, "date", "/warehouse"),
            self.snapshot("items_in_stock", "Stocked items", "Distinct stock items with a positive balance at any scoped location.",
                          result["items"], "/warehouse"),
            self.snapshot("stocked_locations", "Stocked locations", "Distinct warehouse locations with a positive on-hand balance.",
                          result["locations"], "/warehouse"),
            self.snapshot("low_stock_items", "Items at reorder level", "Active stock items whose tracked available quantity is at or below their configured reorder point.",
                          low_stock.count(), "/warehouse?register=items"),
        ], self.distribution("Stock movement types", self.window.filter(movements, "date"),
                             "movement_type", dict(StockMovement.MovementType.choices)))

    def sales(self):
        leads = self.scoped(Lead)
        quotations = Quotation.objects.filter(lead__in=leads)
        cohort = self.window.filter(quotations, "created_at")
        milestones = cohort.aggregate(created=Count("pk"), sent=Count("pk", filter=Q(sent_at__isnull=False)),
                                      accepted=Count("pk", filter=Q(sent_at__isnull=False, status=Quotation.Status.ACCEPTED)))
        self.comparisons["sales"] = {
            "title": "Quotation conversion", "unit": "count", "kind": "funnel",
            "rows": [{"label": label, "values": {"Quotations": milestones[key]}} for key, label in
                     (("created", "Created"), ("sent", "Sent"), ("accepted", "Accepted"))],
        }
        self.section("sales", "Sales analytics", [
            self.metric("new_leads", "New leads", "CRM leads created in the selected period.", leads, "created_at", "/crm"),
            self.metric("new_quotations", "Quotations created", "Quotations created in the selected period for authorized CRM leads.",
                        quotations, "created_at", "/quotations"),
            self.snapshot("quotation_conversion", "Quote acceptance rate",
                          "Currently accepted quotations divided by quotations sent from the selected creation cohort.",
                          round(milestones["accepted"] * 100 / milestones["sent"], 1) if milestones["sent"] else None,
                          "/quotations", unit="percent", current=False),
        ], self.distribution("Current stage of new leads", self.window.filter(leads, "created_at"), "stage", dict(Lead.Stage.choices)))

    def build(self):
        if self.finance_access and self.dimensions.includes("finance"):
            self.finance()
        if self.invoice_access and self.dimensions.includes("invoices"):
            self.invoices()
        if self.logistics_access and self.dimensions.includes("logistics"):
            self.logistics()
        if self.workforce_access and self.dimensions.includes("workforce"):
            self.workforce()
        if self.logistics_access and self.enabled("fleet_trips") and self.enabled("fleet_orders") and self.dimensions.includes("operations"):
            self.operations()
        if self.procurement_access and self.dimensions.includes("procurement"):
            self.procurement()
        if self.inventory_access and self.dimensions.includes("inventory"):
            self.inventory()
        if self.customer_access and self.dimensions.includes("sales"):
            self.sales()

        branches = Branch.objects.filter(tenant=self.tenant, active=True)
        if self.assigned is not None:
            branches = branches.filter(pk__in=self.assigned)
        previous_start, previous_end = self.window.previous
        return {
            "organization": self.tenant.name, "workspace": self.tenant.workspace_key, "role": self.role,
            "branch": {"id": str(self.branch.pk), "name": self.branch.name} if self.branch else None,
            "branches": [{"id": str(row["id"]), "name": row["name"]} for row in branches.order_by("name", "id").values("id", "name")],
            "currency": CURRENCY, "timezone": timezone.get_current_timezone_name(),
            "as_of": self.now.isoformat(), "start": self.window.start.isoformat(), "end": self.window.end.isoformat(),
            "previous": {"start": previous_start.isoformat(), "end": previous_end.isoformat()} if self.window.compare else None,
            "granularity": self.window.granularity, "sections": self.sections,
            "dimension": self.dimensions.metadata(),
            "alerts": sorted(self.alerts, key=lambda row: (row["priority"], row["date"].isoformat() if row["date"] else "~", row["id"]))[:15],
            "insights": sorted(self.insights, key=lambda row: (row["priority"], -row["count"])),
            "forecast": self.forecast,
            "financial_forecasts": self.financial_forecasts,
            "aging": {"labels": AGING_BUCKETS, "series": self.aging} if self.aging else None,
            "recent": self.recent,
            "comparisons": self.comparisons,
            "calendar": self.calendar,
            "export_allowed": self.role in FINANCE and self.enabled("advanced_reports"),
        }
