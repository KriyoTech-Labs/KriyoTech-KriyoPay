from decimal import Decimal

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Q, Sum
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from audit.models import AuditLog
from ledger.models import Account, AccountType, FiscalPeriod, JournalEntry
from ledger.services import create_journal_entry
from rule_reconciliation.services.universal_engine import ToleranceManager
from rule_reconciliation.strategies.base import RuleCheck
from tenants.models import Branch

from .claim_models import ClaimActivity, ClaimSettlement, InsuranceClaim, InsuranceProvider

ZERO = Decimal("0")
Status = InsuranceClaim.Status


def rule(code, passed, message, expected="", actual="", blocking=True):
    return RuleCheck(code, "PASS" if passed else "FAIL" if blocking else "WARN",
                     message=message, expected=expected, actual=actual, is_blocking=blocking).to_dict()


def equal_amount(expected, actual):
    return ToleranceManager.amount_within_tolerance(expected, actual, ZERO, ZERO)


def validation_checks(claim):
    policy = claim.policy
    authorized = (bool(claim.preauthorization_reference) and claim.preauthorized_amount is not None
                  and claim.preauthorized_amount >= claim.claimed_amount)
    return [
        rule("COVERAGE_DATES", policy.valid_from <= claim.service_date <= policy.valid_until,
             "The service date must fall within the policy period."),
        rule("COVERAGE_VERIFIED", bool(policy.verification_reference), "Record the source coverage verification."),
        rule("PAYER_ACTIVE", policy.insurer.active and (not policy.tpa_id or policy.tpa.active),
             "The insurer and any assigned administrator must be active."),
        rule("REQUIRED_EVIDENCE", all(claim.evidence.get(kind) for kind in ("invoice", "service")),
             "An invoice and a service evidence reference are required."),
        rule("PREAUTHORIZATION", not policy.preauthorization_required or authorized,
             "A required preauthorization must cover the claimed amount."),
        rule("CONTRACTUAL_NET", equal_amount(claim.expected_amount, claim.claimed_amount),
             "Claimed amount must equal gross less the contractual deduction.", claim.expected_amount, claim.claimed_amount),
    ]


def activity(claim, actor, action, reference="", detail=None):
    ClaimActivity.objects.create(claim=claim, actor=actor, action=action, reference=reference, detail=detail or {})
    AuditLog.objects.create(tenant_id=claim.policy.branch.tenant_id, branch_id=claim.policy.branch_id, actor=actor,
                            action=f"healthcare.claim.{action.lower()}", object_type="insurance_claim", object_id=str(claim.pk))


def move(claim, actor, version, action, reference="", reason="", submitted_on=None):
    if claim.version != version:
        raise ValidationError("This claim changed. Refresh it before submitting.")
    status = claim.status
    checks = []
    submission_date = None
    if action == "VALIDATE" and status in {Status.DRAFT, Status.READY, Status.REJECTED}:
        checks = validation_checks(claim)
        if all(check["status"] == "PASS" for check in checks):
            claim.status = Status.READY
        elif status == Status.READY:
            claim.status = Status.DRAFT
    elif action == "SUBMIT" and status == Status.READY and reference:
        if any(check["status"] == "FAIL" for check in validation_checks(claim)):
            raise ValidationError("Resolve the claim validation findings before recording submission.")
        InsuranceProvider.objects.select_for_update().get(pk=claim.policy.insurer_id)
        if ClaimActivity.objects.using("default").filter(action="SUBMIT", reference=reference,
                                                         claim__policy__insurer=claim.policy.insurer).exists():
            raise ValidationError("This payer submission reference is already recorded.")
        submission_date = submitted_on or timezone.localdate()
        last_submission = claim.activity.using("default").filter(action="SUBMIT").order_by("-pk").first()
        previous_date = last_submission.detail.get("submitted_on", "") if last_submission else ""
        earliest = max(claim.service_date.isoformat(), previous_date)
        if not earliest <= submission_date.isoformat() <= timezone.localdate().isoformat():
            raise ValidationError("Submission date must be on or after service or prior submission and no later than today.")
        claim.status = Status.SUBMITTED
        claim.first_submitted_on = claim.first_submitted_on or submission_date
    elif (action == "REJECT" and status == Status.SUBMITTED and reference and reason
          and not claim.settlements.using("default").filter(cancelled_at__isnull=True).exists()):
        claim.status = Status.REJECTED
    else:
        raise ValidationError("This action is unavailable for the current claim and evidence.")
    claim.version += 1
    claim.save(update_fields=["status", "version", "first_submitted_on"])
    detail = {}
    if checks:
        detail["checks"] = checks
    if submission_date:
        detail["submitted_on"] = submission_date.isoformat()
        detail["submitted_evidence"] = {
            "service_date": claim.service_date.isoformat(),
            "billed_amount": str(claim.billed_amount),
            "contractual_deduction": str(claim.contractual_deduction),
            "claimed_amount": str(claim.claimed_amount),
            "verification_reference": claim.policy.verification_reference,
            "preauthorization_reference": claim.preauthorization_reference,
            "references": claim.evidence,
        }
    if reason:
        detail["reason"] = reason
    activity(claim, actor, action, reference, detail)
    return checks


def confirmed_settlements(claim):
    return claim.settlements.using("default").filter(confirmed_at__isnull=False, journal__status=JournalEntry.Status.POSTED)


def received_amount(claim):
    return confirmed_settlements(claim).aggregate(total=Sum("amount"))["total"] or ZERO


def validate_settlement_date(claim, received_on):
    if not claim.first_submitted_on <= received_on <= timezone.localdate():
        raise ValidationError("Receipt date must be on or after submission and no later than today.")


def settlement_terms(claim, settlement, already_received):
    total = already_received + settlement.amount
    if total > claim.expected_amount:
        raise ValidationError("The receipt exceeds the outstanding contracted amount.")
    if confirmed_settlements(claim).filter(final=True).exists() and not settlement.final:
        raise ValidationError("Record a supplement after final adjudication as an updated final remittance.")
    return [
        rule("CONTRACTUAL_DEDUCTION", equal_amount(claim.contractual_deduction, settlement.reported_deduction),
             "The final reported deduction differs from the contractual deduction.", claim.contractual_deduction,
             settlement.reported_deduction, blocking=False),
        rule("FINAL_REMITTANCE", equal_amount(claim.expected_amount, total),
             "The final receipt leaves an unpaid insurer balance.", claim.expected_amount, total, blocking=False),
    ] if settlement.final else []


def account_pair(claim, ids):
    branch = claim.policy.branch
    accounts = Account.objects.using("default").filter(
        tenant_id=branch.tenant_id, is_active=True, account_type=AccountType.ASSET, pk__in=ids,
    ).filter(Q(branch=branch) | Q(branch__isnull=True)).in_bulk()
    if len(accounts) != 2:
        raise ValidationError("Choose two distinct active ERP asset accounts in this workspace and branch.")
    return [accounts[pk] for pk in ids]


def journal_checks(claim, settlement, journal):
    branch = claim.policy.branch
    entries = list(journal.lines.using("default").values_list(
        "tenant_id", "account_id", "debit", "credit", "department",
    ))
    wanted = [
        (branch.tenant_id, settlement.cash_account_id, settlement.amount, ZERO, claim.policy.department),
        (branch.tenant_id, settlement.receivable_account_id, ZERO, settlement.amount, claim.policy.department),
    ]
    return [
        rule("RECEIPT_REFERENCE", journal.reference == settlement.reference and journal.date == settlement.received_on,
             "Journal date and receipt reference must match the recorded remittance."),
        rule("RECEIPT_ALLOCATION", len(entries) == 2 and all(line in entries for line in wanted),
             "The ERP journal must debit the receipt account and credit the insurer receivable for the same department."),
        rule("RECEIPT_VALUE", equal_amount(settlement.amount, journal.total_debit)
             and equal_amount(settlement.amount, journal.total_credit),
             "The journal debit and credit totals must match the receipt amount.", settlement.amount, journal.total_debit),
    ]


def propose_settlement(claim, actor, version, journal_id=None, **data):
    if claim.version != version or claim.status != Status.SUBMITTED:
        raise ValidationError("Refresh the submitted claim before recording a receipt.")
    validate_settlement_date(claim, data["received_on"])
    if not data["final"] and data["reported_deduction"]:
        raise ValidationError("Record the total payer deduction on the final remittance.")
    branch = claim.policy.branch
    Branch.objects.select_for_update().get(pk=branch.pk)
    if ClaimSettlement.objects.using("default").filter(
        claim__policy__branch=branch, reference=data["reference"], cancelled_at__isnull=True,
    ).exists():
        raise ValidationError("This branch has already recorded the receipt reference.")
    settlement = ClaimSettlement(claim=claim, created_by=actor, **data)
    settlement_terms(claim, settlement, received_amount(claim))
    cash, receivable = account_pair(claim, [settlement.cash_account_id, settlement.receivable_account_id])
    settlement.cash_account = cash
    settlement.receivable_account = receivable
    if journal_id:
        journal = JournalEntry.objects.using("default").filter(
            pk=journal_id, tenant_id=branch.tenant_id, branch=branch, status=JournalEntry.Status.POSTED,
        ).first()
        if journal is None:
            raise ValidationError("Choose an existing posted ERP receipt journal in the same branch.")
        checks = journal_checks(claim, settlement, journal)
        if any(check["status"] == "FAIL" for check in checks):
            raise ValidationError({"checks": checks})
    else:
        if not cash.allow_manual_entry or not receivable.allow_manual_entry:
            raise ValidationError("Choose ERP accounts that allow manual journal entries.")
        department = claim.policy.department
        journal = create_journal_entry(
            tenant=branch.tenant, branch=branch, date=settlement.received_on, description="Insurer receipt",
            reference=settlement.reference, source=JournalEntry.Source.BANK_RECONCILIATION, created_by=actor,
            lines=[{"account": cash, "debit": settlement.amount, "department": department},
                   {"account": receivable, "credit": settlement.amount, "department": department}],
        )
        journal.source_object_type = "InsuranceClaim"
        journal.source_object_id = claim.pk
        journal.save(update_fields=["source_object_type", "source_object_id"])
    settlement.journal = journal
    settlement.save()
    claim.version += 1
    claim.save(update_fields=["version"])
    activity(claim, actor, "SETTLEMENT_RECORDED", settlement.reference)
    return settlement


def confirm_settlement(claim, settlement, actor, version):
    if claim.version != version or claim.status != Status.SUBMITTED or settlement.confirmed_at or settlement.cancelled_at:
        raise ValidationError("Refresh the submitted claim before reconciling the receipt.")
    if settlement.created_by_id == actor.pk:
        raise PermissionDenied("Another finance user must reconcile this receipt.")
    journal = JournalEntry.objects.select_for_update().get(pk=settlement.journal_id,
                tenant_id=claim.policy.branch.tenant_id, branch_id=claim.policy.branch_id)
    if journal.status not in {JournalEntry.Status.DRAFT, JournalEntry.Status.POSTED}:
        raise ValidationError("This ERP journal was voided or reversed.")
    checks = journal_checks(claim, settlement, journal)
    if any(check["status"] == "FAIL" for check in checks):
        raise ValidationError({"checks": checks})
    checks += settlement_terms(claim, settlement, received_amount(claim))
    if journal.status == JournalEntry.Status.DRAFT:
        periods = FiscalPeriod.objects.select_for_update().filter(
            tenant_id=journal.tenant_id, period_start__lte=journal.date, period_end__gte=journal.date,
        ).filter(Q(branch=journal.branch) | Q(branch__isnull=True))
        if any(status != FiscalPeriod.Status.OPEN for status in periods.values_list("status", flat=True)):
            raise ValidationError("The ERP fiscal period is closed or locked.")
        accounts = account_pair(claim, [settlement.cash_account_id, settlement.receivable_account_id])
        if not all(account.allow_manual_entry for account in accounts):
            raise ValidationError("The ERP accounts no longer allow manual journal entries.")
        try:
            journal.post(actor)
        except DjangoValidationError as exc:
            raise ValidationError(exc.messages) from exc
    settlement.confirmed_by = actor
    settlement.confirmed_at = timezone.now()
    settlement.save(update_fields=["confirmed_by", "confirmed_at"])
    claim.version += 1
    claim.save(update_fields=["version"])
    activity(claim, actor, "SETTLEMENT_RECONCILED", settlement.reference, {"checks": checks})
    return checks


def cancel_settlement(claim, settlement, actor, version, reference):
    if claim.version != version or settlement.confirmed_at or settlement.cancelled_at:
        raise ValidationError("Only a current, pending receipt can be cancelled.")
    journal = JournalEntry.objects.select_for_update().get(pk=settlement.journal_id)
    if journal.status == JournalEntry.Status.DRAFT and journal.source_object_type == "InsuranceClaim":
        journal.status = JournalEntry.Status.VOIDED
        journal.save(update_fields=["status", "updated_at"])
    settlement.cancelled_at = timezone.now()
    settlement.save(update_fields=["cancelled_at"])
    claim.version += 1
    claim.save(update_fields=["version"])
    activity(claim, actor, "SETTLEMENT_CANCELLED", reference)

