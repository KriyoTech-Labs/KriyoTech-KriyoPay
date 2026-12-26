import csv
from decimal import Decimal
from io import BytesIO, StringIO
from zipfile import BadZipFile, ZipFile

from django.db import transaction
from openpyxl import load_workbook
from openpyxl.utils.exceptions import InvalidFileException
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, ValidationError

from audit.models import AuditLog
from tenants.models import Branch

from .models import RevenueDecision, RevenueException, RevenueRule, ServiceEvent

Status = RevenueException.Status
Code = RevenueRule.Code
ZERO = Decimal("0")
LEAKAGE = (Code.UNBILLED, Code.UNAUTHORIZED_DISCOUNT, Code.UNDERBILLED)
RECOVERABLE = (*LEAKAGE, Code.CLAIM_UNDERPAYMENT)
TRANSITIONS = {
    Status.DETECTED: [Status.UNDER_REVIEW],
    Status.UNDER_REVIEW: [Status.CONFIRMED, Status.FALSE_POSITIVE],
    Status.CONFIRMED: [Status.CORRECTION_APPROVED],
    Status.CORRECTION_APPROVED: [Status.RECOVERY_PENDING],
    Status.RECOVERY_PENDING: [Status.RECOVERED],
    Status.RECOVERED: [Status.CLOSED],
    Status.FALSE_POSITIVE: [Status.CLOSED],
}
IMPORT_FIELDS = (
    "source", "source_id", "department", "service_date", "kind", "invoice_reference",
    "expected", "billed", "collected", "discount", "discount_authorized",
)
EVIDENCE_MONEY = ("tariff_total", "claim_expected", "claim_paid", "refund_authorized", "refund_paid", "receipt_total")
EVIDENCE_REFS = ("tariff_reference", "billing_line_id", "claim_reference", "refund_reference", "receipt_reference")
EXTENDED_FIELDS = (*IMPORT_FIELDS, "charge_group", *EVIDENCE_REFS, *EVIDENCE_MONEY, "claim_final")


class EventRow(serializers.ModelSerializer):
    source_id = serializers.RegexField(r"\A[A-Za-z0-9._:/-]+\Z", max_length=100)
    invoice_reference = serializers.RegexField(r"\A[A-Za-z0-9._:/-]+\Z", max_length=100, allow_blank=True)
    service_date = serializers.DateField()

    class Meta:
        model = ServiceEvent
        fields = IMPORT_FIELDS
        validators = []

    def validate(self, data):
        if min(data[key] for key in ("expected", "billed", "collected", "discount")) < 0:
            raise ValidationError("Financial amounts must be nonnegative.")
        if data["discount"] > data["expected"]:
            raise ValidationError("Discount cannot exceed the expected amount.")
        if (data["billed"] or data["collected"]) and not data["invoice_reference"]:
            raise ValidationError("Billed and collected amounts require an invoice reference.")
        return data


class ExtendedRow(EventRow):
    charge_group = serializers.SlugField(max_length=100, allow_blank=True, default="")
    claim_final = serializers.BooleanField(default=False)

    for field_name in EVIDENCE_MONEY:
        locals()[field_name] = serializers.DecimalField(max_digits=16, decimal_places=2, min_value=ZERO,
                                                        allow_null=True, default=None)
    for field_name in EVIDENCE_REFS:
        locals()[field_name] = serializers.RegexField(r"\A[A-Za-z0-9._:/-]+\Z", max_length=100,
                                                      allow_blank=True, default="")
    del field_name

    class Meta(EventRow.Meta):
        fields = EXTENDED_FIELDS

    def validate(self, data):
        data = super().validate(data)
        for reference, amounts in (
            ("tariff_reference", ("tariff_total",)),
            ("claim_reference", ("claim_expected", "claim_paid")),
            ("refund_reference", ("refund_authorized", "refund_paid")),
            ("receipt_reference", ("receipt_total",)),
        ):
            supplied = [data[key] is not None for key in amounts]
            if any(supplied) != bool(data[reference]) or (any(supplied) and not all(supplied)):
                raise ValidationError({reference: "Provide the evidence reference and every associated amount."})
        if data["claim_final"] and not data["claim_reference"]:
            raise ValidationError({"claim_final": "A final settlement requires claim evidence."})
        if bool(data["charge_group"]) != bool(data["billing_line_id"]) or (data["charge_group"] and not data["billed"]):
            raise ValidationError({"charge_group": "Provide a charge group and billing line ID for a posted charge."})
        if data["tariff_total"] is not None and data["discount_authorized"] and data["discount"] > data["tariff_total"]:
            raise ValidationError({"discount": "Approved discount cannot exceed the contracted tariff."})
        evidence = {key: data.pop(key) for key in (*EVIDENCE_REFS, *EVIDENCE_MONEY, "claim_final")}
        data["evidence"] = {key: str(value) if isinstance(value, Decimal) else value
                            for key, value in evidence.items() if value is not None and value != "" and value is not False}
        return data


def parsed_file(upload):
    if upload.size > 2 * 1024 * 1024:
        raise ValidationError("Use a file of 2 MB or less.")
    content = upload.read()
    try:
        if upload.name.lower().endswith(".csv"):
            return validate_rows(csv.reader(StringIO(content.decode("utf-8-sig"), newline=""), strict=True))
        if upload.name.lower().endswith(".xlsx"):
            with ZipFile(BytesIO(content)) as archive:
                if sum(entry.file_size for entry in archive.infolist()) > 12 * 1024 * 1024:
                    raise ValidationError("Expanded workbook exceeds 12 MB.")
            book = load_workbook(BytesIO(content), read_only=True, data_only=False, keep_links=False)
            try:
                if len(book.worksheets) != 1:
                    raise ValidationError("Use a workbook with one worksheet.")
                sheet = book.worksheets[0]
                if sheet.max_column and sheet.max_column > len(EXTENDED_FIELDS) + 1:
                    raise ValidationError("Unexpected worksheet columns.")
                return validate_rows(sheet.iter_rows(max_col=sheet.max_column or len(EXTENDED_FIELDS) + 1, values_only=True))
            finally:
                book.close()
    except (UnicodeError, csv.Error, BadZipFile, InvalidFileException, ValueError, OSError, SyntaxError, KeyError):
        raise ValidationError("The upload could not be read.") from None
    raise ValidationError("Upload a CSV or XLSX file.")


def validate_rows(rows):
    header = list(next(iter(rows), ()))
    while header and header[-1] is None:
        header.pop()
    header = tuple(header)
    if header not in (IMPORT_FIELDS, EXTENDED_FIELDS):
        raise ValidationError("The columns must match the download template.")
    row_serializer = ExtendedRow if header == EXTENDED_FIELDS else EventRow
    validated = []
    for line, row in enumerate(rows, 2):
        if line > 1001:
            raise ValidationError("Import at most 1,000 rows per file.")
        if not any(value not in (None, "") for value in row):
            continue
        if len(row) < len(header) or any(value is not None for value in row[len(header):]):
            raise ValidationError({"row": line, "detail": "Unexpected column count."})
        data = dict(zip(header, row))
        if hasattr(data["service_date"], "date"):
            data["service_date"] = data["service_date"].date()
        data["invoice_reference"] = data["invoice_reference"] or ""
        if row_serializer is ExtendedRow:
            for key in ("charge_group", *EVIDENCE_REFS):
                data[key] = data[key] if data[key] is not None else ""
            for key in EVIDENCE_MONEY:
                if data[key] == "":
                    data[key] = None
            if data["claim_final"] in ("", None):
                data["claim_final"] = False
        serializer = row_serializer(data=data)
        if not serializer.is_valid():
            raise ValidationError({"row": line, "fields": list(serializer.errors), "detail": serializer.errors})
        validated.append(serializer.validated_data)
    if not validated:
        raise ValidationError("The file contains no service records.")
    return validated


def candidates(event):
    evidence = event.evidence
    tariff = Decimal(evidence["tariff_total"]) if "tariff_total" in evidence else event.expected
    approved_discount = event.discount if event.discount_authorized else ZERO
    expected = tariff - approved_discount
    yield from (
        (Code.UNBILLED, expected, event.billed, not event.billed),
        (Code.UNAUTHORIZED_DISCOUNT, expected, event.billed, event.discount > 0 and not event.discount_authorized and event.billed > 0 and event.billed < expected),
        (Code.UNDERBILLED, expected, event.billed, 0 < event.billed < expected),
        (Code.OVERBILLED, expected, event.billed, event.billed > expected),
        (Code.PAYMENT_MISMATCH, event.billed, event.collected, event.collected > event.billed),
    )
    if "tariff_total" in evidence:
        yield Code.TARIFF_VARIANCE, Decimal(evidence["tariff_total"]), event.expected, True
    if evidence.get("claim_final"):
        target, actual = Decimal(evidence["claim_expected"]), Decimal(evidence["claim_paid"])
        yield Code.CLAIM_UNDERPAYMENT, target, actual, actual < target
    if "refund_paid" in evidence:
        target, actual = Decimal(evidence["refund_authorized"]), Decimal(evidence["refund_paid"])
        yield Code.REFUND_VARIANCE, target, actual, actual > target
    if "receipt_total" in evidence:
        yield Code.RECEIPT_VARIANCE, Decimal(evidence["receipt_total"]), event.collected, True
    if event.charge_group:
        other_charge = ServiceEvent.objects.using("default").filter(
            branch=event.branch, department=event.department, source=event.source, charge_group=event.charge_group,
        ).exclude(pk=event.pk).exclude(evidence__billing_line_id=evidence["billing_line_id"])
        yield Code.DUPLICATE_CHARGE, ZERO, event.billed, other_charge.exists()


def detections(event, rules):
    billing_leakage = False
    for code, target, actual, matches in candidates(event):
        if not matches:
            continue
        if code in LEAKAGE and billing_leakage:
            continue
        rule = next((row for row in rules if row.code == code and row.effective_date <= event.service_date
                     and row.kind in ("", event.kind) and row.source in ("", event.source)), None)
        difference = target - actual
        if rule and (not rule.enabled or abs(difference) <= rule.tolerance):
            continue
        if difference:
            yield RevenueException(event=event, rule=rule, code=code, severity=rule.severity if rule else "HIGH",
                                   expected=target, actual=actual, difference=difference)
            billing_leakage |= code in LEAKAGE


@transaction.atomic
def import_events(branch, actor, rows):
    Branch.objects.select_for_update().get(pk=branch.pk)
    rules = sorted(RevenueRule.objects.using("default").filter(tenant_id=branch.tenant_id),
                   key=lambda rule: (bool(rule.kind) + bool(rule.source), rule.effective_date, rule.pk), reverse=True)
    created = exceptions = 0
    for row in rows:
        row = {"evidence": {}, "charge_group": "", **row}
        lookup = {key: row[key] for key in ("source", "source_id")}
        event, new = ServiceEvent.objects.using("default").get_or_create(branch=branch, **lookup, defaults=row)
        if not new:
            if any(getattr(event, field) != value for field, value in row.items()):
                raise ValidationError("A source record already exists with different evidence.")
            continue
        if event.charge_group and ServiceEvent.objects.using("default").filter(
            branch=branch, source=event.source, department=event.department, charge_group=event.charge_group,
            evidence__billing_line_id=event.evidence["billing_line_id"],
        ).exclude(pk=event.pk).exists():
            raise ValidationError("A posted billing line already exists in this charge group.")
        exceptions += len(RevenueException.objects.bulk_create(detections(event, rules)))
        created += 1
    AuditLog.objects.create(tenant_id=branch.tenant_id, branch=branch, actor=actor,
                            action="healthcare.import", object_type="branch", object_id=str(branch.pk),
                            metadata={"created": created, "exceptions": exceptions})
    return {"created": created, "replayed": len(rows) - created, "exceptions": exceptions}


def permitted_transitions(exception, user, role):
    if role not in {"OWNER", "FINANCE", "APPROVER"}:
        return []
    actions = TRANSITIONS.get(exception.status, [])
    if exception.status == Status.CORRECTION_APPROVED and exception.code not in RECOVERABLE:
        actions = [Status.CLOSED]
    if role == "APPROVER":
        actions = [action for action in actions if action == Status.CORRECTION_APPROVED]
    if exception.reviewer_id == user.pk:
        actions = [action for action in actions if action != Status.CORRECTION_APPROVED]
    elif exception.reviewer_id:
        actions = [action for action in actions if action not in {Status.CONFIRMED, Status.FALSE_POSITIVE}]
    return actions


@transaction.atomic
def decide(exception, actor, role, status, version, evidence_reference, recovered_amount=ZERO):
    exception = RevenueException.objects.select_for_update().get(pk=exception.pk)
    if version != exception.version:
        raise ValidationError("This exception changed. Refresh it before submitting.")
    if status not in permitted_transitions(exception, actor, role):
        raise PermissionDenied("Your role or review assignment does not allow this transition.")
    if status == Status.UNDER_REVIEW:
        exception.reviewer = actor
    if status == Status.RECOVERED:
        if exception.code not in RECOVERABLE or not ZERO < recovered_amount <= exception.difference:
            raise ValidationError("Recovery must be positive and cannot exceed the confirmed leakage.")
        exception.recovered_amount = recovered_amount
    elif recovered_amount:
        raise ValidationError("Enter a recovery amount only when recording recovery.")
    RevenueDecision.objects.create(exception=exception, actor=actor, previous=exception.status,
                                   status=status, evidence_reference=evidence_reference)
    exception.status = status
    exception.version += 1
    exception.save(update_fields=["reviewer", "status", "version", "recovered_amount"])
    event = exception.event
    AuditLog.objects.create(tenant_id=event.branch.tenant_id, branch_id=event.branch_id, actor=actor,
                            action="healthcare.revenue.decision", object_type="revenue_exception",
                            object_id=str(exception.pk), metadata={"status": status, "version": exception.version})
    return exception

