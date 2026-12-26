import uuid

from django.conf import settings
from django.db import models


class ServiceEvent(models.Model):
    class Kind(models.TextChoices):
        CONSULTATION = "CONSULTATION"
        TREATMENT = "TREATMENT"
        PROCEDURE = "PROCEDURE"
        LAB = "LAB"
        PHARMACY = "PHARMACY"
        CONSUMABLE = "CONSUMABLE"
        ROOM = "ROOM"
        EQUIPMENT = "EQUIPMENT"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    branch = models.ForeignKey("tenants.Branch", on_delete=models.PROTECT)
    source = models.SlugField(max_length=64)
    source_id = models.CharField(max_length=100)
    department = models.SlugField(max_length=64)
    service_date = models.DateField()
    kind = models.CharField(max_length=16, choices=Kind.choices)
    invoice_reference = models.CharField(max_length=100, blank=True)
    expected = models.DecimalField(max_digits=16, decimal_places=2)
    billed = models.DecimalField(max_digits=16, decimal_places=2)
    collected = models.DecimalField(max_digits=16, decimal_places=2)
    discount = models.DecimalField(max_digits=16, decimal_places=2, default=0)
    discount_authorized = models.BooleanField(default=False)
    evidence = models.JSONField(default=dict, blank=True)
    charge_group = models.SlugField(max_length=100, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["branch", "source", "source_id"], name="health_unique_service_source"),
            models.CheckConstraint(
                condition=models.Q(expected__gte=0, billed__gte=0, collected__gte=0, discount__gte=0),
                name="health_service_amounts_nonnegative",
            ),
        ]
        indexes = [
            models.Index(fields=["branch", "service_date", "department"]),
            models.Index(fields=["branch", "source", "department", "charge_group"]),
        ]


class RevenueRule(models.Model):
    class Code(models.TextChoices):
        UNBILLED = "UNBILLED", "Unbilled service"
        UNAUTHORIZED_DISCOUNT = "UNAUTHORIZED_DISCOUNT", "Unauthorized discount"
        UNDERBILLED = "UNDERBILLED", "Underbilling"
        OVERBILLED = "OVERBILLED", "Overbilling"
        PAYMENT_MISMATCH = "PAYMENT_MISMATCH", "Collection exceeds billed amount"
        TARIFF_VARIANCE = "TARIFF_VARIANCE", "Contracted tariff variance"
        DUPLICATE_CHARGE = "DUPLICATE_CHARGE", "Duplicate posted charge"
        CLAIM_UNDERPAYMENT = "CLAIM_UNDERPAYMENT", "Final insurer underpayment"
        REFUND_VARIANCE = "REFUND_VARIANCE", "Refund exceeds authorized amount"
        RECEIPT_VARIANCE = "RECEIPT_VARIANCE", "Receipt reconciliation variance"

    tenant = models.ForeignKey("tenants.Tenant", on_delete=models.CASCADE)
    code = models.CharField(max_length=24, choices=Code.choices)
    kind = models.CharField(max_length=16, choices=ServiceEvent.Kind.choices, blank=True)
    source = models.SlugField(max_length=64, blank=True)
    effective_date = models.DateField()
    tolerance = models.DecimalField(max_digits=16, decimal_places=2, default=0)
    severity = models.CharField(max_length=8, choices=[("HIGH", "High"), ("MEDIUM", "Medium"), ("LOW", "Low")])
    enabled = models.BooleanField(default=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["tenant", "code", "kind", "source", "effective_date"], name="health_rule_revision_unique",
            ),
            models.CheckConstraint(condition=models.Q(tolerance__gte=0), name="health_rule_tolerance_nonneg"),
        ]


class RevenueException(models.Model):
    class Status(models.TextChoices):
        DETECTED = "DETECTED"
        UNDER_REVIEW = "UNDER_REVIEW"
        CONFIRMED = "CONFIRMED"
        FALSE_POSITIVE = "FALSE_POSITIVE"
        CORRECTION_APPROVED = "CORRECTION_APPROVED"
        RECOVERY_PENDING = "RECOVERY_PENDING"
        RECOVERED = "RECOVERED"
        CLOSED = "CLOSED"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    event = models.ForeignKey(ServiceEvent, on_delete=models.PROTECT)
    rule = models.ForeignKey(RevenueRule, null=True, on_delete=models.PROTECT)
    code = models.CharField(max_length=24, choices=RevenueRule.Code.choices)
    severity = models.CharField(max_length=8)
    expected = models.DecimalField(max_digits=16, decimal_places=2)
    actual = models.DecimalField(max_digits=16, decimal_places=2)
    difference = models.DecimalField(max_digits=16, decimal_places=2)
    reviewer = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.PROTECT)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.DETECTED)
    version = models.PositiveIntegerField(default=1)
    recovered_amount = models.DecimalField(max_digits=16, decimal_places=2, default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["event", "code"], name="health_unique_exception_code")]


class RevenueDecision(models.Model):
    exception = models.ForeignKey(RevenueException, on_delete=models.PROTECT, related_name="decisions")
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    previous = models.CharField(max_length=20, choices=RevenueException.Status.choices)
    status = models.CharField(max_length=20, choices=RevenueException.Status.choices)
    evidence_reference = models.CharField(max_length=100)
    created_at = models.DateTimeField(auto_now_add=True)


class HealthcareInvoice(models.Model):
    invoice = models.OneToOneField("invoices.Invoice", on_delete=models.PROTECT, related_name="healthcare_tag")
    department = models.SlugField(max_length=64)
    created_at = models.DateTimeField(auto_now_add=True)


class DepartmentScope(models.Model):
    """An absent scope preserves ERP access. An existing empty scope grants no departments."""

    membership = models.OneToOneField("accounts.Membership", on_delete=models.CASCADE)


class DepartmentGrant(models.Model):
    scope = models.ForeignKey(DepartmentScope, on_delete=models.CASCADE, related_name="grants")
    branch = models.ForeignKey("tenants.Branch", on_delete=models.CASCADE)
    department = models.SlugField(max_length=64)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["scope", "branch", "department"], name="health_department_grant_unique"),
        ]


class ReportSchedule(models.Model):
    membership = models.ForeignKey("accounts.Membership", on_delete=models.CASCADE)
    report = models.CharField(max_length=16)
    interval_days = models.PositiveSmallIntegerField()
    next_run = models.DateTimeField(db_index=True)
    last_run = models.DateTimeField(null=True)
    snapshot = models.JSONField(default=dict, blank=True)


from .claim_models import ClaimActivity, ClaimSettlement, InsuranceClaim, InsurancePolicy, InsuranceProvider  # noqa: E402, F401

