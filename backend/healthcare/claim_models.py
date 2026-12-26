import uuid

from django.conf import settings
from django.db import models


class InsuranceProvider(models.Model):
    class Kind(models.TextChoices):
        INSURER = "INSURER", "Insurer"
        TPA = "TPA", "Third-party administrator"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey("tenants.Tenant", on_delete=models.CASCADE)
    code = models.SlugField(max_length=64)
    name = models.CharField(max_length=120)
    kind = models.CharField(max_length=8, choices=Kind.choices)
    active = models.BooleanField(default=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["tenant", "code"], name="health_provider_code_unique")]


class InsurancePolicy(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    branch = models.ForeignKey("tenants.Branch", on_delete=models.PROTECT)
    department = models.SlugField(max_length=64)
    insurer = models.ForeignKey(InsuranceProvider, on_delete=models.PROTECT, related_name="+")
    tpa = models.ForeignKey(InsuranceProvider, null=True, blank=True, on_delete=models.PROTECT, related_name="+")
    member_reference = models.CharField(max_length=100)
    policy_reference = models.CharField(max_length=100)
    valid_from = models.DateField()
    valid_until = models.DateField()
    verification_reference = models.CharField(max_length=100, blank=True)
    preauthorization_required = models.BooleanField(default=False)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["branch", "department", "insurer", "member_reference", "policy_reference"],
                                    name="health_policy_reference_unique"),
            models.CheckConstraint(condition=models.Q(valid_until__gte=models.F("valid_from")),
                                   name="health_policy_dates_valid"),
        ]


class InsuranceClaim(models.Model):
    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Draft"
        READY = "READY", "Ready"
        SUBMITTED = "SUBMITTED", "Submitted"
        REJECTED = "REJECTED", "Rejected"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    policy = models.ForeignKey(InsurancePolicy, on_delete=models.PROTECT, related_name="claims")
    source_reference = models.CharField(max_length=100)
    service_date = models.DateField()
    billed_amount = models.DecimalField(max_digits=16, decimal_places=2)
    contractual_deduction = models.DecimalField(max_digits=16, decimal_places=2)
    claimed_amount = models.DecimalField(max_digits=16, decimal_places=2)
    preauthorization_reference = models.CharField(max_length=100, blank=True)
    preauthorized_amount = models.DecimalField(max_digits=16, decimal_places=2, null=True, blank=True)
    evidence = models.JSONField(default=dict, blank=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.DRAFT)
    first_submitted_on = models.DateField(null=True)
    version = models.PositiveIntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)

    @property
    def expected_amount(self):
        return self.billed_amount - self.contractual_deduction

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["policy", "source_reference"], name="health_claim_source_unique"),
            models.CheckConstraint(condition=models.Q(billed_amount__gt=0, claimed_amount__gt=0,
                contractual_deduction__gte=0, contractual_deduction__lt=models.F("billed_amount")),
                name="health_claim_amounts_valid"),
        ]
        indexes = [models.Index(fields=["status", "first_submitted_on"])]


class ClaimActivity(models.Model):
    claim = models.ForeignKey(InsuranceClaim, on_delete=models.PROTECT, related_name="activity")
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    action = models.CharField(max_length=30)
    reference = models.CharField(max_length=100, blank=True)
    detail = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class ClaimSettlement(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    claim = models.ForeignKey(InsuranceClaim, on_delete=models.PROTECT, related_name="settlements")
    journal = models.OneToOneField("ledger.JournalEntry", on_delete=models.PROTECT, related_name="insurance_settlement")
    reference = models.CharField(max_length=100)
    received_on = models.DateField()
    amount = models.DecimalField(max_digits=16, decimal_places=2)
    reported_deduction = models.DecimalField(max_digits=16, decimal_places=2)
    final = models.BooleanField(default=False)
    cash_account = models.ForeignKey("ledger.Account", on_delete=models.PROTECT, related_name="+")
    receivable_account = models.ForeignKey("ledger.Account", on_delete=models.PROTECT, related_name="+")
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    confirmed_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.PROTECT, related_name="+")
    confirmed_at = models.DateTimeField(null=True)
    cancelled_at = models.DateTimeField(null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["claim", "reference"], condition=models.Q(cancelled_at__isnull=True),
                                    name="health_claim_settlement_reference"),
            models.CheckConstraint(condition=models.Q(amount__gt=0, reported_deduction__gte=0),
                                   name="health_claim_settlement_amounts"),
        ]

