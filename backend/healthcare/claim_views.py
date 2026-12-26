from django.db import IntegrityError, transaction
from django.db.models import Exists, OuterRef, Q, Sum
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from audit.models import AuditLog
from ledger.models import Account, AccountType, JournalEntry
from tenants.models import Branch

from .claim_models import ClaimSettlement, InsuranceClaim, InsurancePolicy, InsuranceProvider
from .claims import ZERO, Status, activity, cancel_settlement, confirm_settlement, move, propose_settlement, validation_checks
from .scope import lock_department_scope, require_departments, scope_to_departments, scope_to_selected_branch
from .views import FINANCE, HealthcareAPI, inputs, money, page


class ClaimAPI(HealthcareAPI):
    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        if not self.access["features"].get("healthcare_claims", {}).get("enabled"):
            raise PermissionDenied("Insurance Claims Intelligence is disabled for this workspace.")


def reference(**kwargs):
    return serializers.RegexField(r"\A[A-Za-z0-9][A-Za-z0-9._:/-]*\Z", max_length=100, **kwargs)


def amount(**kwargs):
    return serializers.DecimalField(max_digits=16, decimal_places=2, min_value=ZERO, **kwargs)


def policies_for(request):
    return scope_to_departments(scope_to_selected_branch(InsurancePolicy.objects.using("default").filter(
        branch__tenant=request.tenant, branch__active=True, insurer__tenant=request.tenant,
    ).filter(Q(tpa__isnull=True) | Q(tpa__tenant=request.tenant)), request), request)


def claims_for(request):
    return InsuranceClaim.objects.using("default").filter(policy__in=policies_for(request))


def claim_lock(request, pk):
    lock_department_scope(request)
    return get_object_or_404(claims_for(request).select_related("policy__branch", "policy__insurer", "policy__tpa")
                             .select_for_update(of=("self",)), pk=pk)


def with_receipts(query):
    posted = Q(settlements__confirmed_at__isnull=False, settlements__journal__status=JournalEntry.Status.POSTED)
    final = ClaimSettlement.objects.filter(claim_id=OuterRef("pk"), confirmed_at__isnull=False, final=True,
                                          journal__status=JournalEntry.Status.POSTED)
    return query.annotate(received=Coalesce(Sum("settlements__amount", filter=posted), ZERO),
                          final_remittance=Exists(final))


class ProviderInput(serializers.ModelSerializer):
    class Meta:
        model = InsuranceProvider
        fields = ("id", "code", "name", "kind", "active")


class Providers(ClaimAPI):
    def get(self, request):
        rows = InsuranceProvider.objects.using("default").filter(tenant=request.tenant).order_by("code")
        return page(request, rows, lambda row: ProviderInput(row).data)

    def post(self, request):
        self.department_admin()
        data = inputs(ProviderInput, request.data)
        row, created = InsuranceProvider.objects.using("default").get_or_create(
            tenant=request.tenant, code=data["code"], defaults=data,
        )
        if not created:
            raise ValidationError("This provider code already exists.")
        AuditLog.objects.create(tenant=request.tenant, actor=request.user, action="healthcare.provider.created",
                                object_type="insurance_provider", object_id=str(row.pk))
        return Response(ProviderInput(row).data, status=201)


class PolicyInput(serializers.Serializer):
    department = serializers.SlugField(max_length=64)
    insurer = serializers.UUIDField()
    tpa = serializers.UUIDField(required=False, allow_null=True)
    member_reference = reference()
    policy_reference = reference()
    valid_from = serializers.DateField()
    valid_until = serializers.DateField()
    verification_reference = reference(default="", allow_blank=True)
    preauthorization_required = serializers.BooleanField(default=False)

    def validate(self, data):
        if data["valid_until"] < data["valid_from"]:
            raise ValidationError("Coverage end must not precede its start.")
        return data


def policy_row(policy):
    return {"id": policy.pk, "branch": policy.branch_id, "department": policy.department, "insurer": policy.insurer_id,
            "insurer_name": policy.insurer.name, "tpa": policy.tpa_id, "member_reference": policy.member_reference,
            "policy_reference": policy.policy_reference, "valid_from": policy.valid_from, "valid_until": policy.valid_until,
            "verified": bool(policy.verification_reference), "preauthorization_required": policy.preauthorization_required}


class Policies(ClaimAPI):
    def get(self, request):
        rows = policies_for(request).select_related("insurer").order_by("policy_reference", "pk")
        if search := request.query_params.get("search", "").strip()[:100]:
            rows = rows.filter(policy_reference__icontains=search)
        return page(request, rows, policy_row)

    @transaction.atomic
    def post(self, request):
        self.require(FINANCE)
        branch = self.branch(request)
        data = inputs(PolicyInput, request.data)
        lock_department_scope(request)
        require_departments(request, branch, {data["department"]})
        providers = InsuranceProvider.objects.using("default").filter(tenant=request.tenant, active=True)
        insurer = get_object_or_404(providers, pk=data.pop("insurer"), kind=InsuranceProvider.Kind.INSURER)
        tpa_id = data.pop("tpa", None)
        tpa = get_object_or_404(providers, pk=tpa_id, kind=InsuranceProvider.Kind.TPA) if tpa_id else None
        policy, created = InsurancePolicy.objects.using("default").get_or_create(
            branch=branch, insurer=insurer, department=data["department"], member_reference=data["member_reference"],
            policy_reference=data["policy_reference"], defaults={**data, "tpa": tpa},
        )
        if not created:
            raise ValidationError("This member and policy reference already exist in the department.")
        AuditLog.objects.create(tenant=request.tenant, branch=branch, actor=request.user, action="healthcare.policy.created",
                                object_type="insurance_policy", object_id=str(policy.pk))
        return Response(policy_row(policy), status=201)


class VerifyPolicyInput(serializers.Serializer):
    verification_reference = reference()


class VerifyPolicy(ClaimAPI):
    @transaction.atomic
    def post(self, request, pk):
        self.require(FINANCE)
        lock_department_scope(request)
        policy = get_object_or_404(policies_for(request).select_for_update(of=("self",)), pk=pk)
        policy.verification_reference = inputs(VerifyPolicyInput, request.data)["verification_reference"]
        policy.save(update_fields=["verification_reference"])
        AuditLog.objects.create(tenant=request.tenant, branch_id=policy.branch_id, actor=request.user,
                                action="healthcare.policy.verified", object_type="insurance_policy", object_id=str(pk))
        return Response(policy_row(policy))


class ClaimEvidence(serializers.Serializer):
    invoice = reference(required=False)
    service = reference(required=False)
    referral = reference(required=False)


class ClaimInput(serializers.Serializer):
    source_reference = reference()
    service_date = serializers.DateField()
    billed_amount = amount()
    contractual_deduction = amount(default=ZERO)
    claimed_amount = amount()
    preauthorization_reference = reference(default="", allow_blank=True)
    preauthorized_amount = amount(default=None, allow_null=True)
    evidence = ClaimEvidence(default=dict)

    def validate(self, data):
        if not (ZERO < data["claimed_amount"] and data["contractual_deduction"] < data["billed_amount"]):
            raise ValidationError("Use positive billed and claimed amounts with a deduction below billed value.")
        if bool(data["preauthorization_reference"]) != (data["preauthorized_amount"] is not None):
            raise ValidationError("Provide both the preauthorization reference and its amount.")
        if data["service_date"] > timezone.localdate():
            raise ValidationError("The service date cannot be in the future.")
        return data


class ClaimCreate(ClaimInput):
    policy = serializers.UUIDField()


class ClaimEdit(ClaimInput):
    version = serializers.IntegerField(min_value=1)


class ClaimAction(serializers.Serializer):
    version = serializers.IntegerField(min_value=1)
    action = serializers.ChoiceField(choices=["VALIDATE", "SUBMIT", "REJECT"])
    reference = reference(default="", allow_blank=True)
    submitted_on = serializers.DateField(required=False)
    reason = serializers.ChoiceField(choices=["DOCUMENTS", "COVERAGE", "AUTHORIZATION", "CODING", "AMOUNT", "OTHER"],
                                     default="", allow_blank=True)


def claim_row(claim):
    balance = max(ZERO, claim.expected_amount - claim.received)
    state = claim.status
    if state == Status.SUBMITTED:
        if balance == 0:
            state = "SETTLED"
        elif claim.final_remittance:
            state = "SHORT_PAID"
        elif claim.received:
            state = "PARTIAL"
    return {"id": claim.pk, "policy": claim.policy_id, "payer": claim.policy.insurer.name,
            "branch": claim.policy.branch_id, "department": claim.policy.department,
            "source_reference": claim.source_reference, "service_date": claim.service_date, "status": state,
            "workflow_status": claim.status, "expected": money(claim.expected_amount), "claimed_amount": money(claim.claimed_amount),
            "received": money(claim.received), "outstanding": money(balance), "first_submitted_on": claim.first_submitted_on,
            "version": claim.version}


class Claims(ClaimAPI):
    def get(self, request):
        rows = claims_for(request)
        if department := request.query_params.get("department"):
            department = serializers.SlugField(max_length=64).run_validation(department)
            rows = rows.filter(policy__department=department)
        return page(request, with_receipts(rows).select_related("policy__insurer").order_by("-created_at", "pk"), claim_row)

    @transaction.atomic
    def post(self, request):
        self.require(FINANCE)
        lock_department_scope(request)
        data = inputs(ClaimCreate, request.data)
        policy = get_object_or_404(policies_for(request).select_related("branch"), pk=data.pop("policy"))
        Branch.objects.select_for_update().get(pk=policy.branch_id)
        if InsuranceClaim.objects.using("default").filter(
            policy__branch_id=policy.branch_id, policy__department=policy.department,
            policy__insurer_id=policy.insurer_id, source_reference=data["source_reference"],
        ).exists():
            raise ValidationError("This payer already has a claim for the source reference in this department.")
        claim, created = InsuranceClaim.objects.using("default").get_or_create(
            policy=policy, source_reference=data.pop("source_reference"), defaults=data,
        )
        if not created:
            raise ValidationError("A claim already exists for this source reference and policy.")
        activity(claim, request.user, "CREATED")
        return Response({"id": claim.pk, "version": claim.version}, status=201)


def settlement_row(row):
    if row.cancelled_at:
        status = "CANCELLED"
    elif row.confirmed_at:
        status = "RECONCILED" if row.journal.status == JournalEntry.Status.POSTED else "REVERSED"
    else:
        status = "PENDING"
    return {"id": row.pk, "reference": row.reference, "amount": money(row.amount),
            "received_on": row.received_on, "final": row.final, "reported_deduction": money(row.reported_deduction),
            "journal": row.journal_id, "journal_number": row.journal.entry_number, "status": status,
            "journal_status": row.journal.status,
            "cash_account": {"code": row.cash_account.code, "name": row.cash_account.name},
            "receivable_account": {"code": row.receivable_account.code, "name": row.receivable_account.name},
            "creator": row.created_by_id}


class ClaimDetail(ClaimAPI):
    def get(self, request, pk):
        claim = get_object_or_404(with_receipts(claims_for(request)).select_related(
            "policy__insurer", "policy__tpa", "policy__branch"), pk=pk)
        return Response({**claim_row(claim), "billed_amount": money(claim.billed_amount),
                         "contractual_deduction": money(claim.contractual_deduction),
                         "preauthorization_reference": claim.preauthorization_reference,
                         "preauthorized_amount": money(claim.preauthorized_amount) if claim.preauthorized_amount is not None else None,
                         "evidence": claim.evidence, "checks": validation_checks(claim),
                         "history": list(claim.activity.using("default").order_by("-created_at", "-pk").values(
                             "action", "reference", "detail", "created_at")[:100]),
                         "settlements": [settlement_row(row) for row in claim.settlements.using("default").select_related(
                             "journal", "cash_account", "receivable_account").order_by("created_at", "pk")]})

    @transaction.atomic
    def put(self, request, pk):
        self.require(FINANCE)
        claim = claim_lock(request, pk)
        data = inputs(ClaimEdit, request.data)
        if claim.status not in {Status.DRAFT, Status.READY, Status.REJECTED} or claim.version != data.pop("version"):
            raise ValidationError("Refresh an editable claim before making changes.")
        if data.pop("source_reference") != claim.source_reference:
            raise ValidationError("Keep the original source reference when editing a claim.")
        for field, value in data.items():
            setattr(claim, field, value)
        if claim.status == Status.READY:
            claim.status = Status.DRAFT
        claim.version += 1
        claim.save(update_fields=[*data, "status", "version"])
        activity(claim, request.user, "UPDATED")
        return Response({"id": claim.pk, "version": claim.version})

    @transaction.atomic
    def post(self, request, pk):
        self.require(FINANCE)
        claim = claim_lock(request, pk)
        checks = move(claim, request.user, **inputs(ClaimAction, request.data))
        return Response({"id": claim.pk, "version": claim.version, "status": claim.status, "checks": checks})


class SettlementInput(serializers.Serializer):
    version = serializers.IntegerField(min_value=1)
    reference = reference()
    received_on = serializers.DateField()
    reported_deduction = amount(default=ZERO)
    amount = amount()
    final = serializers.BooleanField(default=False)
    cash_account_id = serializers.UUIDField()
    receivable_account_id = serializers.UUIDField()
    journal_id = serializers.UUIDField(required=False, allow_null=True)

    def validate_amount(self, value):
        if value <= ZERO:
            raise ValidationError("Receipt amount must be positive.")
        return value


class SettlementAction(serializers.Serializer):
    version = serializers.IntegerField(min_value=1)
    action = serializers.ChoiceField(choices=["RECONCILE", "CANCEL"], default="RECONCILE")
    reference = reference(default="", allow_blank=True)


class ClaimAccounts(ClaimAPI):
    def get(self, request, pk):
        self.require(FINANCE)
        claim = get_object_or_404(claims_for(request).select_related("policy__branch"), pk=pk)
        rows = Account.objects.using("default").filter(tenant=request.tenant, is_active=True, account_type=AccountType.ASSET)
        rows = rows.filter(Q(branch_id=claim.policy.branch_id) | Q(branch__isnull=True))
        return page(request, rows.order_by("code", "pk"), lambda row: {"id": row.pk, "code": row.code, "name": row.name})


class ClaimSettlements(ClaimAPI):
    @transaction.atomic
    def post(self, request, pk):
        self.require(FINANCE)
        claim = claim_lock(request, pk)
        data = inputs(SettlementInput, request.data)
        try:
            with transaction.atomic():
                settlement = propose_settlement(claim, request.user, **data)
        except IntegrityError as exc:
            raise ValidationError("The receipt or ERP journal is already linked, or the ledger changed. Refresh and retry.") from exc
        return Response({**settlement_row(settlement), "version": claim.version}, status=201)


class ClaimSettlementDetail(ClaimAPI):
    @transaction.atomic
    def post(self, request, pk, settlement_id):
        self.require(FINANCE)
        claim = claim_lock(request, pk)
        settlement = get_object_or_404(claim.settlements.using("default"), pk=settlement_id)
        data = inputs(SettlementAction, request.data)
        if data["action"] == "CANCEL":
            if not data["reference"]:
                raise ValidationError("Provide a cancellation evidence reference.")
            cancel_settlement(claim, settlement, request.user, data["version"], data["reference"])
            checks = []
        else:
            checks = confirm_settlement(claim, settlement, request.user, data["version"])
            settlement.refresh_from_db(using="default")
        return Response({**settlement_row(settlement), "version": claim.version, "checks": checks})


class ClaimsAging(ClaimAPI):
    def get(self, request):
        today = timezone.localdate()
        buckets = [{"label": name, "count": 0, "outstanding": ZERO}
                   for name in ["0–30", "31–60", "61–90", "91–180", "181+"]]
        rows = claims_for(request)
        if department := request.query_params.get("department"):
            rows = rows.filter(policy__department=serializers.SlugField(max_length=64).run_validation(department))
        submitted = with_receipts(rows.filter(status=Status.SUBMITTED, first_submitted_on__isnull=False))
        for row in submitted.values("billed_amount", "contractual_deduction", "first_submitted_on", "received").iterator():
            balance = row["billed_amount"] - row["contractual_deduction"] - row["received"]
            if balance <= ZERO:
                continue
            days = (today - row["first_submitted_on"]).days
            index = sum(days > cutoff for cutoff in (30, 60, 90, 180))
            buckets[index]["count"] += 1
            buckets[index]["outstanding"] += balance
        attempted = rows.filter(first_submitted_on__isnull=False).count()
        rejected = rows.filter(status=Status.REJECTED).count()
        return Response({"as_of": today, "attempted": attempted, "rejected": rejected, "buckets": [
            {**bucket, "outstanding": money(bucket["outstanding"])} for bucket in buckets
        ]})

