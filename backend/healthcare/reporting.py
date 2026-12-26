import csv
from datetime import timedelta
from io import BytesIO
from types import SimpleNamespace
from xml.sax.saxutils import escape

from django.db import transaction
from django.db.models import Count, Exists, F, OuterRef, Q, Sum
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from accounts.models import Membership
from accounts.workspace_access import workspace_features_available
from admin_console.services import entitlements_for
from audit.models import AuditLog
from invoices.models import Invoice
from inventory.models import StockMovement
from rule_reconciliation.models import RuleReconciliation

from .inventory import stock_snapshot
from .models import ReportSchedule
from .scope import department_scope, scope_to_selected_branch, visible_branches
from .views import (
    INVENTORY_READ, PROCUREMENT_READ, REVENUE_READ, HealthcareAPI, events_for, exception_rows, inputs, money, tagged_invoices,
)

REPORTS = {
    "revenue": ("Department revenue", REVENUE_READ),
    "exceptions": ("Revenue exceptions", REVENUE_READ),
    "procurement": ("Purchasing by department", PROCUREMENT_READ),
    "suppliers": ("Supplier reconciliation and spend", PROCUREMENT_READ),
    "inventory": ("Inventory planning", INVENTORY_READ),
}
REPORT_LIMIT = 2000
SCHEDULE_WRITERS = {"OWNER", "FINANCE", "PURCHASE", "STORE"}


def can_report(request, access, report):
    role = request.membership.role
    if role not in REPORTS[report][1]:
        return False
    if report == "inventory":
        return department_scope(request) is None
    if report in {"procurement", "suppliers"}:
        return (access["products"]["kriyoverify"]["enabled"]
                and access["features"].get("po_grn_matching", {}).get("enabled", False))
    return True


def raw_report(request, report, limit):
    if report == "revenue":
        rows = events_for(request).values("branch__code", "department").annotate(
            n=Count("pk"), billed_total=Sum("billed"), received=Sum("collected"),
            receivable=Sum(F("billed") - F("collected"), filter=Q(billed__gt=F("collected"))),
        ).order_by("branch__code", "department")[:limit]
        return ["Branch", "Department", "Services", "Billed", "Collected", "Receivables"], [
            [r["branch__code"], r["department"], r["n"], money(r["billed_total"]), money(r["received"]), money(r["receivable"])]
            for r in rows
        ]
    if report == "exceptions":
        rows = exception_rows(request).select_related("event__branch").order_by("-event__service_date", "pk")[:limit]
        return ["Branch", "Department", "Service date", "Finding", "Status", "Difference", "Recovered"], [
            [r.event.branch.code, r.event.department, r.event.service_date.isoformat(), r.get_code_display(),
             r.get_status_display(), money(r.difference), money(r.recovered_amount)] for r in rows
        ]
    if report in {"procurement", "suppliers"}:
        invoices = tagged_invoices(request).exclude(payment_status="CANCELLED").exclude(status=Invoice.Status.REJECTED)
        reconciliation = RuleReconciliation.objects.filter(
            tenant=request.tenant, branch_id=OuterRef("branch_id"), invoice_id=OuterRef("pk"),
            document_type=RuleReconciliation.DocumentType.SUPPLIER_INVOICE,
        )
        group = "supplier_name" if report == "suppliers" else "healthcare_tag__department"
        rows = invoices.annotate(
            checked=Exists(reconciliation),
            matched=Exists(reconciliation.filter(status=RuleReconciliation.Status.MATCHED)),
        ).values("branch__code", group).annotate(
            n=Count("pk"), total=Sum("invoice_total"),
            paid=Sum("invoice_total", filter=Q(payment_status="PAID")),
            unpaid=Sum("invoice_total", filter=Q(payment_status="UNPAID")),
            partial=Count("pk", filter=Q(payment_status="PARTIALLY_PAID")),
            needs_review=Count("pk", filter=Q(checked=True, matched=False)),
            unreconciled=Count("pk", filter=Q(checked=False)),
        ).order_by("branch__code", group)[:limit]
        return ["Branch", "Supplier" if report == "suppliers" else "Department", "Invoices", "Invoiced",
                "Paid invoice value", "Unpaid invoice value", "Partial invoices", "Review", "Unreconciled"], [
            [r["branch__code"], r[group], r["n"], money(r["total"]),
             money(r["paid"]), money(r["unpaid"]), r["partial"], r["needs_review"], r["unreconciled"]] for r in rows
        ]
    cutoff = timezone.localdate() - timedelta(days=29)
    demand = scope_to_selected_branch(StockMovement.objects.using("default").filter(
        tenant=request.tenant, branch__in=visible_branches(request), client__isnull=True,
        stock_item__tenant=request.tenant, date__gte=cutoff, date__lte=timezone.localdate(),
        status=StockMovement.Status.POSTED, movement_type=StockMovement.MovementType.ISSUE,
    ), request).values("stock_item_id").annotate(total=Sum("quantity"))
    issued = {str(row["stock_item_id"]): row["total"] for row in demand}
    stock = stock_snapshot(request, 30, limit=limit)
    return ["Item", "Available", "Reorder level", "Suggested order", "Issued in 30 days"], [
        [row["code"], row["available"], row["reorder_level"], row["suggested"], str(issued.get(row["id"], 0))]
        for row in stock["low_stock"]
    ]


def report_data(request, report):
    headers, rows = raw_report(request, report, REPORT_LIMIT + 1)
    currency = request.tenant.settings.get("healthcare_currency", "INR")
    monetary = {"Billed", "Collected", "Receivables", "Difference", "Recovered", "Invoiced",
                "Paid invoice value", "Unpaid invoice value"}
    headers = [f"{column} ({currency})" if column in monetary else column for column in headers]
    return {"title": REPORTS[report][0], "columns": headers, "rows": rows[:REPORT_LIMIT],
            "truncated": len(rows) > REPORT_LIMIT}


def export_report(data, report, output):
    if data["truncated"]:
        raise ValidationError("Narrow the report filters before exporting more than 2,000 rows.")
    filename = f"healthcare-{report}.{output}"
    response = HttpResponse(content_type="text/csv; charset=utf-8" if output == "csv" else "application/pdf",
                            headers={"Content-Disposition": f'attachment; filename="{filename}"', "Cache-Control": "private, no-store"})
    if output == "csv":
        writer = csv.writer(response)
        writer.writerow(data["columns"])
        for row in data["rows"]:
            writer.writerow([f"'{value}" if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@"))
                             and not (value.startswith("-") and value[1:].replace(".", "", 1).isdigit()) else value for value in row])
    else:
        stream = BytesIO()
        styles = getSampleStyleSheet()
        def wrap(text):
            return Paragraph(escape(str(text)), styles["BodyText"])

        document = SimpleDocTemplate(stream, pagesize=landscape(A4), title=data["title"])
        content = [Paragraph(data["title"], styles["Title"]), Spacer(1, 12)]
        if data["rows"]:
            table = Table([[wrap(col) for col in data["columns"]], *[[wrap(value) for value in row] for row in data["rows"]]],
                          colWidths=[document.width / len(data["columns"])] * len(data["columns"]), repeatRows=1)
            table.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#dbeeea")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f4f7f7")]),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ]))
            content.append(table)
        else:
            content.append(Paragraph("No records match the report filters.", styles["BodyText"]))
        document.build(content)
        response.write(stream.getvalue())
    return response


class Reports(HealthcareAPI):
    readers = REVENUE_READ | PROCUREMENT_READ | INVENTORY_READ

    def get(self, request):
        if "report" not in request.query_params:
            return Response([{"id": key, "title": value[0]} for key, value in REPORTS.items() if can_report(request, self.access, key)])
        report = report_key(request.query_params["report"])
        if not can_report(request, self.access, report):
            raise PermissionDenied("This report is outside your Healthcare access.")
        output = request.query_params.get("export")
        if output and output not in {"csv", "pdf"}:
            raise ValidationError("Choose CSV or PDF.")
        data = report_data(request, report)
        if output:
            response = export_report(data, report, output)
            AuditLog.objects.create(tenant=request.tenant, actor=request.user, action="healthcare.report.export",
                                    object_type="report", object_id=report, metadata={"format": output, "rows": len(data["rows"])})
            return response
        return Response(data, headers={"Cache-Control": "private, no-store"})


def report_key(value):
    return serializers.ChoiceField(choices=list(REPORTS)).run_validation(value)


def schedule_context(membership):
    today = timezone.localdate()
    return SimpleNamespace(membership=membership, tenant=membership.tenant,
                           query_params={"branch": "all", "start": (today - timedelta(days=29)).isoformat(), "end": today.isoformat()})


def scope_stamp(request):
    branches = visible_branches(request)
    scope = department_scope(request)
    pairs = [[str(branch), code] for branch, code in scope.grants.filter(branch__in=branches).order_by(
        "branch_id", "department",
    ).values_list("branch_id", "department")] if scope else None
    return [request.membership.role, sorted(str(branch) for branch in branches.values_list("pk", flat=True)), pairs]


class ScheduleInput(serializers.Serializer):
    report = serializers.ChoiceField(choices=list(REPORTS))
    interval_days = serializers.ChoiceField(choices=[1, 7, 30])


class Schedules(Reports):
    def get(self, request, pk=None):
        rows = ReportSchedule.objects.using("default").filter(membership=request.membership)
        scope = scope_stamp(schedule_context(request.membership))
        if pk is not None:
            row = get_object_or_404(rows, pk=pk)
            if not can_report(request, self.access, row.report) or row.snapshot.get("scope") != scope:
                raise PermissionDenied("This snapshot is unavailable for your current access. Wait for the next run.")
            if output := request.query_params.get("export"):
                if output not in {"csv", "pdf"}:
                    raise ValidationError("Choose CSV or PDF.")
                response = export_report(row.snapshot["data"], row.report, output)
                AuditLog.objects.create(tenant=request.tenant, actor=request.user, action="healthcare.report.export",
                                        object_type="schedule", object_id=str(row.pk), metadata={"format": output})
                return response
            return Response(row.snapshot["data"], headers={"Cache-Control": "private, no-store"})
        return Response([{"id": row.pk, "report": row.report, "interval_days": row.interval_days, "next_run": row.next_run,
                          "last_run": row.last_run, "ready": row.snapshot.get("scope") == scope and can_report(request, self.access, row.report)}
                         for row in rows.order_by("pk")])

    @transaction.atomic
    def post(self, request):
        self.require(SCHEDULE_WRITERS)
        data = inputs(ScheduleInput, request.data)
        if not can_report(request, self.access, data["report"]):
            raise PermissionDenied("This report is outside your Healthcare access.")
        Membership.objects.select_for_update().get(pk=request.membership.pk)
        if ReportSchedule.objects.using("default").filter(membership=request.membership).count() >= 10:
            raise ValidationError("You can have up to 10 report schedules.")
        row = ReportSchedule.objects.create(membership=request.membership, next_run=timezone.now(), **data)
        AuditLog.objects.create(tenant=request.tenant, actor=request.user, action="healthcare.report.schedule_created",
                                object_type="schedule", object_id=str(row.pk), metadata=data)
        return Response({"id": row.pk}, status=201)

    @transaction.atomic
    def delete(self, request, pk):
        get_object_or_404(ReportSchedule.objects.using("default"), membership=request.membership, pk=pk).delete()
        AuditLog.objects.create(tenant=request.tenant, actor=request.user, action="healthcare.report.schedule_removed",
                                object_type="schedule", object_id=str(pk))
        return Response(status=204)


class ScheduleCollection(Schedules):
    http_method_names = ["get", "post", "head", "options"]


class ScheduleDetail(Schedules):
    http_method_names = ["get", "delete", "head", "options"]


@transaction.atomic
def run_schedule(pk, now):
    row = ReportSchedule.objects.select_for_update(of=("self",)).select_related("membership__tenant", "membership__user").filter(
        pk=pk, next_run__lte=now,
    ).first()
    if not row:
        return
    member = Membership.objects.select_for_update(of=("self",)).select_related("tenant", "user").get(pk=row.membership_id)
    request = schedule_context(member)
    access = entitlements_for(member.tenant, include_products=True)
    if (member.is_active and member.user.is_active and member.role in SCHEDULE_WRITERS
            and workspace_features_available(member.tenant)
            and access["features"].get("healthcare", {}).get("enabled") and can_report(request, access, row.report)):
        scope = scope_stamp(request)
        data = report_data(request, row.report)
        if scope == scope_stamp(schedule_context(member)):
            row.snapshot = {"scope": scope, "data": data}
            row.last_run = now
    else:
        row.snapshot = {}
    row.next_run = now + timedelta(days=row.interval_days)
    row.save(update_fields=["snapshot", "last_run", "next_run"])

