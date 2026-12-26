from decimal import Decimal

from django.db import transaction
from django.db.models import Exists, F, OuterRef, Q, Sum
from django.db.models.functions import TruncMonth
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import Membership
from accounts.permissions import HasTenantMembership
from admin_console.services import entitlements_for
from audit.models import AuditLog
from invoices.models import Invoice
from inventory.models import StockItem, StockLocation
from rule_reconciliation.models import RuleReconciliation
from rule_reconciliation.services.universal_engine import ReconciliationEngine
from tenants.models import Branch

from .inventory import pick_fefo, stock_snapshot
from .models import DepartmentGrant, DepartmentScope, HealthcareInvoice, RevenueDecision, RevenueException, RevenueRule, ServiceEvent
from .revenue import EXTENDED_FIELDS, LEAKAGE, ZERO, Status, decide, import_events, parsed_file, permitted_transitions
from .scope import department_scope, lock_department_scope, require_departments, require_shared_access, scope_to_departments, scope_to_selected_branch, selected_branch, visible_branches

FINANCE = {"OWNER", "FINANCE"}
REVENUE_READ = FINANCE | {"APPROVER", "AUDITOR"}
INVENTORY_WRITE = FINANCE | {"STORE"}
INVENTORY_READ = INVENTORY_WRITE | {"PURCHASE", "AUDITOR"}
PROCUREMENT_READ = FINANCE | {"PURCHASE", "STORE", "APPROVER", "AUDITOR"}


class HealthcareAPI(APIView):
    permission_classes = [HasTenantMembership]
    readers = REVENUE_READ

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        self.role = request.membership.role
        self.access = entitlements_for(request.tenant, include_products=True)
        if not self.access["features"].get("healthcare", {}).get("enabled") or self.role not in self.readers:
            raise PermissionDenied("Healthcare is unavailable for this workspace or role.")

    def require(self, roles):
        if self.role not in roles:
            raise PermissionDenied("Your Healthcare role does not allow this action.")

    def branch(self, request):
        branch = selected_branch(request)
        if branch is None:
            raise ValidationError({"branch": "Choose a branch for this action."})
        return branch

    def procurement_enabled(self):
        return (self.access["products"]["kriyoverify"]["enabled"]
                and self.access["features"].get("po_grn_matching", {}).get("enabled", False))

    def department_admin(self):
        self.require({"OWNER"})
        require_shared_access(self.request)
        if self.request.membership.branch_scope_enabled:
            raise PermissionDenied("Department access is managed by organization-wide owners.")


class Filters(serializers.Serializer):
    department = serializers.SlugField(max_length=64, required=False)
    start = serializers.DateField(required=False)
    end = serializers.DateField(required=False)

    def validate(self, data):
        if data.get("start") and data.get("end") and data["start"] > data["end"]:
            raise ValidationError("Start date must be on or before end date.")
        return data


def inputs(serializer_class, data):
    serializer = serializer_class(data=data)
    serializer.is_valid(raise_exception=True)
    return serializer.validated_data


def filters_for(query, filters, date_field):
    for key, field in [("department", "department"), ("start", f"{date_field}__gte"), ("end", f"{date_field}__lte")]:
        if key in filters:
            query = query.filter(**{field: filters[key]})
    return query


def events_for(request):
    events = scope_to_selected_branch(ServiceEvent.objects.using("default").filter(
        branch__tenant=request.tenant, branch__active=True,
    ), request)
    return filters_for(scope_to_departments(events, request), inputs(Filters, request.query_params), "service_date")


def invoices_for(request):
    return scope_to_selected_branch(Invoice.objects.using("default").filter(
        tenant=request.tenant, branch__tenant=request.tenant, branch__active=True,
    ), request)


def tagged_invoices(request):
    query = scope_to_departments(invoices_for(request).filter(healthcare_tag__isnull=False),
                                 request, department_field="healthcare_tag__department")
    filters = inputs(Filters, request.query_params)
    if department := filters.pop("department", None):
        query = query.filter(healthcare_tag__department=department)
    return filters_for(query, filters, "invoice_date")


def money(value):
    return format(value or ZERO, ".2f")


class Options(HealthcareAPI):
    readers = REVENUE_READ | INVENTORY_READ | PROCUREMENT_READ

    def get(self, request):
        branches = visible_branches(request)
        scope = department_scope(request)
        grants = scope.grants.filter(branch__in=branches) if scope is not None else DepartmentGrant.objects.none()
        return Response({
            "branches": list(branches.order_by("name").values("id", "name")),
            "currency": request.tenant.settings.get("healthcare_currency", "INR"),
            "procurement": self.procurement_enabled() and self.role in PROCUREMENT_READ,
            "department_scoped": scope is not None,
            "membership_id": request.membership.pk,
            "departments": list(grants.order_by("branch_id", "department").values("branch_id", "department")),
            "department_admin": scope is None and self.role == "OWNER" and not request.membership.branch_scope_enabled,
            "rule_write": scope is None and self.role == "OWNER" and not request.membership.branch_scope_enabled,
            "revenue_write": self.role in FINANCE,
            "inventory_write": scope is None and self.role in INVENTORY_WRITE,
            "procurement_write": scope is None and self.role in FINANCE and not request.membership.branch_scope_enabled,
        })


class Dashboard(HealthcareAPI):
    readers = REVENUE_READ | INVENTORY_READ | PROCUREMENT_READ

    def get(self, request):
        result = {}
        if self.role in REVENUE_READ:
            events = events_for(request)
            findings = RevenueException.objects.using("default").filter(event__in=events)
            exceptions = findings.filter(code__in=LEAKAGE)
            totals = events.aggregate(billed_total=Sum("billed"), collected_total=Sum("collected"),
                                      receivables=Sum(F("billed") - F("collected"), filter=Q(billed__gt=F("collected"))))
            confirmed = RevenueDecision.objects.filter(exception=OuterRef("pk"), status=Status.CONFIRMED)
            losses = exceptions.annotate(was_confirmed=Exists(confirmed)).aggregate(
                potential=Sum("difference", filter=Q(status__in=[Status.DETECTED, Status.UNDER_REVIEW])),
                confirmed=Sum("difference", filter=Q(was_confirmed=True)),
                recovered=Sum("recovered_amount"),
            )
            result["revenue"] = {
                "billed": money(totals["billed_total"]), "collected": money(totals["collected_total"]),
                "receivables": money(totals["receivables"]), **{key: money(value) for key, value in losses.items()},
            }
            claim = findings.filter(code=RevenueRule.Code.CLAIM_UNDERPAYMENT).annotate(
                was_confirmed=Exists(confirmed),
            ).aggregate(
                claim_potential=Sum("difference", filter=Q(status__in=[Status.DETECTED, Status.UNDER_REVIEW])),
                claim_confirmed=Sum("difference", filter=Q(was_confirmed=True)), claim_recovered=Sum("recovered_amount"),
            )
            if any(claim.values()):
                result["revenue"].update({key: money(value) for key, value in claim.items()})
            months = events.annotate(month=TruncMonth("service_date")).values("month").annotate(
                monthly_billed=Sum("billed"),
            ).order_by("-month")[:24]
            result["trend"] = [{"month": row["month"], "billed": money(row["monthly_billed"])} for row in reversed(months)]
            alerts = findings.filter(status__in=[Status.DETECTED, Status.UNDER_REVIEW]).select_related("event")
            result["alerts"] = [exception_data(row, request) for row in alerts.order_by("-created_at", "pk")[:8]]
            result["activity"] = list(RevenueDecision.objects.using("default").filter(exception__in=findings)
                .order_by("-created_at", "-pk").values("exception_id", "status", "created_at")[:8])
        if self.procurement_enabled() and self.role in PROCUREMENT_READ:
            invoices = tagged_invoices(request).exclude(payment_status="CANCELLED").exclude(status=Invoice.Status.REJECTED)
            result["procurement"] = {"invoiced": money(invoices.aggregate(total=Sum("invoice_total"))["total"])}
            if "trend" in result:
                months = invoices.exclude(invoice_date=None).annotate(month=TruncMonth("invoice_date")).values("month").annotate(
                    total=Sum("invoice_total"),
                ).order_by("-month")[:24]
                result["procurement_trend"] = [{"month": row["month"], "invoiced": money(row["total"])} for row in reversed(months)]
        if self.role in INVENTORY_READ and department_scope(request) is None:
            snapshot = stock_snapshot(request, 30)
            result["inventory"] = {key: snapshot[key] for key in ("valuation", "expiring_count", "expired_count", "low_count")}
        return Response(result)


class Import(HealthcareAPI):
    def get(self, request):
        return HttpResponse(",".join(EXTENDED_FIELDS) + "\r\n", content_type="text/csv",
                            headers={"Content-Disposition": 'attachment; filename="healthcare-services.csv"'})

    @transaction.atomic
    def post(self, request):
        self.require(FINANCE)
        branch = self.branch(request)
        if "file" not in request.FILES:
            raise ValidationError({"file": "Choose a CSV or XLSX file."})
        rows = parsed_file(request.FILES["file"])
        lock_department_scope(request)
        require_departments(request, branch, {row["department"] for row in rows})
        return Response(import_events(branch, request.user, rows), status=201)


class RuleInput(serializers.ModelSerializer):
    tolerance = serializers.DecimalField(max_digits=16, decimal_places=2, min_value=ZERO)

    class Meta:
        model = RevenueRule
        fields = ["id", "code", "kind", "source", "effective_date", "tolerance", "severity", "enabled"]
        validators = []


class Rules(HealthcareAPI):
    def get(self, request):
        rules = RevenueRule.objects.filter(tenant=request.tenant).order_by("-effective_date", "-pk")
        return page(request, rules, lambda rule: RuleInput(rule).data)

    @transaction.atomic
    def post(self, request):
        self.require({"OWNER"})
        require_shared_access(request)
        if request.membership.branch_scope_enabled:
            raise PermissionDenied("Tenant-wide rules require an organization-wide owner.")
        data = inputs(RuleInput, request.data)
        rule, created = RevenueRule.objects.using("default").get_or_create(
            tenant=request.tenant, code=data["code"], kind=data.get("kind", ""), source=data.get("source", ""),
            effective_date=data["effective_date"], defaults=data,
        )
        if not created:
            raise ValidationError("This rule revision already exists. Use a new effective date.")
        AuditLog.objects.create(tenant=request.tenant, actor=request.user, action="healthcare.rule.created",
                                object_type="revenue_rule", object_id=str(rule.pk))
        return Response(RuleInput(rule).data, status=201)


class Pages(PageNumberPagination):
    page_size = 25


def page(request, rows, render):
    paginator = Pages()
    return paginator.get_paginated_response([render(row) for row in paginator.paginate_queryset(rows, request)])


def exception_data(row, request):
    event = row.event
    return {
        "id": row.pk, "version": row.version, "status": row.status, "code": row.code,
        "label": row.get_code_display(), "severity": row.severity,
        "source": event.source, "source_id": event.source_id, "invoice_reference": event.invoice_reference,
        "department": event.department, "service_date": event.service_date, "kind": event.kind,
        "expected": money(row.expected), "actual": money(row.actual), "difference": money(row.difference),
        "recovered_amount": money(row.recovered_amount), "rule": row.rule_id, "reviewer": row.reviewer_id,
        "actions": permitted_transitions(row, request.user, request.membership.role),
    }


def exception_rows(request):
    return RevenueException.objects.using("default").filter(event__in=events_for(request)).select_related("event")


class Exceptions(HealthcareAPI):
    def get(self, request):
        rows = exception_rows(request)
        if state := request.query_params.get("status"):
            rows = rows.filter(status=serializers.ChoiceField(choices=Status.choices).run_validation(state))
        return page(request, rows.order_by("-created_at", "pk"), lambda row: exception_data(row, request))


class DecisionInput(serializers.Serializer):
    status = serializers.ChoiceField(choices=Status.choices)
    version = serializers.IntegerField(min_value=1)
    evidence_reference = serializers.RegexField(r"\A[A-Za-z0-9._:/-]+\Z", max_length=100)
    recovered_amount = serializers.DecimalField(max_digits=16, decimal_places=2, min_value=ZERO, default=ZERO)


class ExceptionDetail(HealthcareAPI):
    def record(self, request, pk):
        return get_object_or_404(exception_rows(request), pk=pk)

    def get(self, request, pk):
        record = self.record(request, pk)
        return Response({
            **exception_data(record, request),
            "evidence": record.event.evidence,
            "charge_group": record.event.charge_group,
            "history": list(record.decisions.using("default").order_by("created_at", "pk").values(
                "actor_id", "previous", "status", "evidence_reference", "created_at",
            )),
        })

    @transaction.atomic
    def post(self, request, pk):
        lock_department_scope(request)
        row = decide(self.record(request, pk), request.user, self.role, **inputs(DecisionInput, request.data))
        return Response(exception_data(row, request))


class ProcurementInput(serializers.Serializer):
    department = serializers.SlugField(max_length=64)


class Procurement(HealthcareAPI):
    readers = PROCUREMENT_READ

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        if not self.procurement_enabled():
            raise PermissionDenied("Enable purchase order and GRN matching and KriyoVerify for this workspace.")

    def get(self, request):
        if request.query_params.get("candidates") == "1":
            self.require(FINANCE)
            require_shared_access(request)
            if request.membership.branch_scope_enabled:
                raise PermissionDenied("Supplier matching uses an organization-wide duplicate check.")
            candidates = invoices_for(request).filter(healthcare_tag__isnull=True)
            if search := request.query_params.get("search", "").strip()[:100]:
                candidates = candidates.filter(Q(invoice_number__icontains=search) | Q(supplier_name__icontains=search))
            return Response(list(candidates.order_by("-created_at", "pk").values("id", "invoice_number", "supplier_name")[:50]))

        def row(invoice):
            reconciliation = RuleReconciliation.objects.filter(tenant=request.tenant, branch=invoice.branch_id,
                invoice=invoice, document_type=RuleReconciliation.DocumentType.SUPPLIER_INVOICE).first()
            return {"id": invoice.pk, "number": invoice.invoice_number, "date": invoice.invoice_date,
                    "department": invoice.healthcare_tag.department, "purchase_order": invoice.po_number,
                    "amount": money(invoice.invoice_total), "reconciliation": reconciliation.status if reconciliation else None,
                    "reconciliation_id": reconciliation.pk if reconciliation else None}
        return page(request, tagged_invoices(request).select_related("healthcare_tag").order_by("-invoice_date", "pk"), row)

    @transaction.atomic
    def post(self, request, pk):
        self.require(FINANCE)
        lock_department_scope(request)
        require_shared_access(request)
        if request.membership.branch_scope_enabled:
            raise PermissionDenied("Supplier matching uses an organization-wide duplicate check.")
        invoice = get_object_or_404(invoices_for(request).select_for_update(), pk=pk)
        data = inputs(ProcurementInput, request.data)
        tag, _ = HealthcareInvoice.objects.using("default").get_or_create(invoice=invoice, defaults=data)
        if tag.department != data["department"]:
            raise ValidationError("This invoice is already assigned to another department.")
        record, run, _ = ReconciliationEngine.execute(
            document_type=RuleReconciliation.DocumentType.SUPPLIER_INVOICE,
            document_id=invoice.pk, tenant=request.tenant, branch=invoice.branch, user=request.user,
        )
        return Response({"id": record.pk, "status": run.status}, status=201)


class PickInput(serializers.Serializer):
    site = serializers.UUIDField()
    item = serializers.UUIDField()
    packing = serializers.UUIDField()
    staging = serializers.UUIDField()
    quantity = serializers.DecimalField(max_digits=18, decimal_places=6, min_value=Decimal("0.000001"))
    reference = serializers.SlugField(max_length=100)


class Inventory(HealthcareAPI):
    readers = INVENTORY_READ

    def get(self, request):
        require_shared_access(request)
        days = serializers.ChoiceField(choices=[30, 60, 90, 180]).run_validation(request.query_params.get("days", "30"))
        return Response(stock_snapshot(request, days))

    @transaction.atomic
    def post(self, request):
        self.require(INVENTORY_WRITE)
        lock_department_scope(request)
        require_shared_access(request)
        work = pick_fefo(request, inputs(PickInput, request.data))
        return Response({"id": work.pk, "status": work.status}, status=201)


class InventoryOptions(HealthcareAPI):
    readers = INVENTORY_READ

    def get(self, request):
        require_shared_access(request)
        branch = self.branch(request)
        locations = StockLocation.objects.filter(tenant=request.tenant, branch=branch, is_active=True)
        items = StockItem.objects.filter(tenant=request.tenant, is_active=True, is_stocked=True, expiry_tracking=True)
        return Response({
            "locations": list(locations.filter(location_type__in=["WAREHOUSE", "PACKING", "STAGING"]).order_by("code").values(
                "id", "name", "location_type", "parent_id", "parent__parent_id",
            )),
            "items": list(items.filter(Q(branch=branch) | Q(branch__isnull=True)).order_by("code").values("id", "name", "code")),
        })


class DepartmentGrantInput(serializers.Serializer):
    branch = serializers.UUIDField()
    department = serializers.SlugField(max_length=64)


class DepartmentAccessInput(serializers.Serializer):
    restricted = serializers.BooleanField()
    grants = DepartmentGrantInput(many=True, max_length=100)


class DepartmentAccess(HealthcareAPI):
    http_method_names = ["get", "head", "options"]
    def get(self, request):
        self.department_admin()
        memberships = Membership.objects.using("default").filter(tenant=request.tenant, is_active=True).select_related(
            "user", "departmentscope",
        ).prefetch_related("departmentscope__grants").order_by("user__email")

        def entry(member):
            scope = getattr(member, "departmentscope", None)
            return {"id": member.pk, "email": member.user.email, "role": member.role, "restricted": scope is not None,
                    "grants": [{"branch": row.branch_id, "department": row.department}
                               for row in scope.grants.all()] if scope else []}

        return page(request, memberships, entry)


class DepartmentAccessDetail(HealthcareAPI):
    http_method_names = ["put", "options"]

    @transaction.atomic
    def put(self, request, pk):
        self.department_admin()
        data = inputs(DepartmentAccessInput, request.data)
        member = get_object_or_404(Membership.objects.select_for_update(), pk=pk, tenant=request.tenant, is_active=True)
        if member.pk == request.membership.pk:
            raise PermissionDenied("Another organization-wide owner must change your department access.")
        pairs = {(row["branch"], row["department"]) for row in data["grants"]}
        branches = {branch for branch, _ in pairs}
        if len(pairs) != len(data["grants"]) or (pairs and not data["restricted"]):
            raise ValidationError("Use distinct grants with restricted access.")
        if Branch.objects.filter(tenant=request.tenant, active=True, pk__in=branches).count() != len(branches):
            raise ValidationError("Grant departments only in active workspace branches.")
        if data["restricted"]:
            scope, _ = DepartmentScope.objects.get_or_create(membership=member)
            scope.grants.all().delete()
            DepartmentGrant.objects.bulk_create(
                DepartmentGrant(scope=scope, branch_id=branch, department=department) for branch, department in pairs
            )
        else:
            DepartmentScope.objects.filter(membership=member).delete()
        AuditLog.objects.create(tenant=request.tenant, actor=request.user, action="healthcare.departments.updated",
                                object_type="membership", object_id=str(member.pk),
                                metadata={"restricted": data["restricted"], "grant_count": len(pairs)})
        return Response(status=204)

