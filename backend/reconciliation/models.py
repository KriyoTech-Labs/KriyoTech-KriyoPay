import uuid
from decimal import Decimal, InvalidOperation

from django.db import models

from accounts.models import User
from invoices.models import Invoice
from matching.models import MatchResult
from payments.models import Payment
from procurement.models import GRN, PurchaseOrder
from tenants.models import Branch, Tenant, default_branch_for
from vendors.models import Vendor


class TenantReconciliationPolicy(models.Model):
    """Tenant-owned confidence bands and reconciliation automation controls."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.OneToOneField(Tenant, on_delete=models.CASCADE, related_name='reconciliation_policy')
    high_confidence_min = models.DecimalField(max_digits=5, decimal_places=4, default='0.9500')
    medium_confidence_min = models.DecimalField(max_digits=5, decimal_places=4, default='0.8000')
    allow_ml_suggestions = models.BooleanField(default=True)
    require_quality_acceptance = models.BooleanField(default=False)
    require_human_review_for_low_confidence = models.BooleanField(default=True)
    max_candidates = models.PositiveIntegerField(default=10)
    version = models.PositiveIntegerField(default=1)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f'Reconciliation policy ({self.tenant_id})'

    def band(self, score):
        if score is None:
            return 'UNAVAILABLE'
        try:
            value = Decimal(str(score))
            high = Decimal(str(self.high_confidence_min))
            medium = Decimal(str(self.medium_confidence_min))
        except (InvalidOperation, TypeError, ValueError):
            return 'UNAVAILABLE'
        if value >= high:
            return 'HIGH'
        if value >= medium:
            return 'MEDIUM'
        return 'LOW'


class ReconciliationSession(models.Model):
    class Status(models.TextChoices):
        CREATED = 'CREATED'
        RUNNING = 'RUNNING'
        COMPLETED = 'COMPLETED'
        PARTIAL = 'PARTIAL'
        FAILED = 'FAILED'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='reconciliation_sessions')
    branch = models.ForeignKey(Branch, null=True, blank=True, on_delete=models.PROTECT, related_name='reconciliation_sessions')
    name = models.CharField(max_length=200, blank=True)
    scope = models.JSONField(default=dict)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.CREATED, db_index=True)
    rules_version = models.CharField(max_length=40, default='hybrid-1')
    ml_model_version = models.ForeignKey(
        'MLModelVersion', null=True, blank=True, on_delete=models.SET_NULL, related_name='sessions'
    )
    idempotency_key = models.CharField(max_length=120, blank=True)
    summary = models.JSONField(default=dict)
    error = models.TextField(blank=True)
    created_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name='reconciliation_sessions')
    started_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=['tenant', 'idempotency_key'],
                name='uniq_reconciliation_session_idempotency',
                condition=~models.Q(idempotency_key=''),
            )
        ]
        indexes = [
            models.Index(fields=['tenant', 'branch', 'status']),
            models.Index(fields=['tenant', 'created_at']),
        ]

    def save(self, *args, **kwargs):
        if self.branch_id and self.tenant_id:
            if Branch.objects.filter(pk=self.branch_id).values_list('tenant_id', flat=True).first() != self.tenant_id:
                raise ValueError('Branch must belong to the same tenant as the reconciliation session.')
        elif not self.branch_id and self.tenant_id:
            self.branch = default_branch_for(self.tenant_id)
            if kwargs.get('update_fields') is not None:
                kwargs['update_fields'] = set(kwargs['update_fields']) | {'branch'}
        super().save(*args, **kwargs)


class ReconciliationMatch(models.Model):
    class Outcome(models.TextChoices):
        MATCHED = 'MATCHED'
        EXCEPTION = 'EXCEPTION'
        REVIEW_REQUIRED = 'REVIEW_REQUIRED'
        REJECTED = 'REJECTED'

    class Method(models.TextChoices):
        EXACT = 'EXACT'
        RULE = 'RULE'
        FUZZY = 'FUZZY'
        ML = 'ML'
        HYBRID = 'HYBRID'

    class Decision(models.TextChoices):
        PENDING = 'PENDING'
        SENT_FOR_REVIEW = 'SENT_FOR_REVIEW'
        APPROVED = 'APPROVED'
        REJECTED = 'REJECTED'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='reconciliation_matches')
    branch = models.ForeignKey(Branch, null=True, blank=True, on_delete=models.PROTECT, related_name='reconciliation_matches')
    session = models.ForeignKey(ReconciliationSession, on_delete=models.CASCADE, related_name='matches')
    invoice = models.ForeignKey(Invoice, on_delete=models.CASCADE, related_name='reconciliation_matches')
    purchase_order = models.ForeignKey(PurchaseOrder, null=True, blank=True, on_delete=models.SET_NULL, related_name='reconciliation_matches')
    grn = models.ForeignKey(GRN, null=True, blank=True, on_delete=models.SET_NULL, related_name='reconciliation_matches')
    quality_inspection = models.ForeignKey('QualityInspection', null=True, blank=True, on_delete=models.SET_NULL, related_name='reconciliation_matches')
    payment = models.ForeignKey(Payment, null=True, blank=True, on_delete=models.SET_NULL, related_name='reconciliation_matches')
    rule_result = models.ForeignKey(MatchResult, null=True, blank=True, on_delete=models.SET_NULL, related_name='reconciliation_matches')
    outcome = models.CharField(max_length=20, choices=Outcome.choices, db_index=True)
    method = models.CharField(max_length=20, choices=Method.choices, default=Method.HYBRID)
    confidence = models.DecimalField(max_digits=5, decimal_places=4, null=True, blank=True)
    confidence_source = models.CharField(max_length=24, default='DETERMINISTIC')
    confidence_band = models.CharField(max_length=12, default='UNAVAILABLE')
    explanation = models.JSONField(default=dict)
    decision = models.CharField(max_length=20, choices=Decision.choices, default=Decision.PENDING, db_index=True)
    decision_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name='reconciliation_decisions')
    decision_at = models.DateTimeField(null=True, blank=True)
    decision_note = models.TextField(blank=True)
    invoice_version = models.PositiveIntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['session', 'invoice'], name='uniq_reconciliation_session_invoice')]
        indexes = [
            models.Index(fields=['tenant', 'branch', 'outcome']),
            models.Index(fields=['tenant', 'invoice', 'created_at']),
        ]

    def save(self, *args, **kwargs):
        if self.branch_id and self.tenant_id:
            if Branch.objects.filter(pk=self.branch_id).values_list('tenant_id', flat=True).first() != self.tenant_id:
                raise ValueError('Branch must belong to the same tenant as the reconciliation match.')
        elif not self.branch_id and self.tenant_id:
            self.branch = default_branch_for(self.tenant_id)
            if kwargs.get('update_fields') is not None:
                kwargs['update_fields'] = set(kwargs['update_fields']) | {'branch'}
        super().save(*args, **kwargs)


class ReconciliationMatchItem(models.Model):
    class Status(models.TextChoices):
        PASS = 'PASS'
        FAIL = 'FAIL'
        WARN = 'WARN'
        MISSING = 'MISSING'
        INFO = 'INFO'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='reconciliation_match_items')
    match = models.ForeignKey(ReconciliationMatch, on_delete=models.CASCADE, related_name='items')
    field_name = models.CharField(max_length=100)
    expected = models.TextField(blank=True)
    actual = models.TextField(blank=True)
    difference = models.TextField(blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.INFO)
    source = models.CharField(max_length=40, blank=True)
    explanation = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [models.Index(fields=['tenant', 'match', 'status'])]


class ExtractionCorrection(models.Model):
    """Immutable human correction history for AI/extracted invoice fields."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='extraction_corrections')
    branch = models.ForeignKey(Branch, null=True, blank=True, on_delete=models.PROTECT, related_name='extraction_corrections')
    invoice = models.ForeignKey(Invoice, on_delete=models.CASCADE, related_name='extraction_corrections')
    document_id = models.UUIDField(null=True, blank=True)
    field = models.CharField(max_length=100)
    original_value = models.JSONField(default=dict, null=True, blank=True)
    corrected_value = models.JSONField(default=dict)
    confidence = models.DecimalField(max_digits=5, decimal_places=4, null=True, blank=True)
    corrected_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name='extraction_corrections')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [
            models.Index(fields=['tenant', 'invoice', 'created_at']),
            models.Index(fields=['tenant', 'field', 'created_at']),
        ]

    def save(self, *args, **kwargs):
        if not self.branch_id and self.tenant_id:
            self.branch = default_branch_for(self.tenant_id)
            if kwargs.get('update_fields') is not None:
                kwargs['update_fields'] = set(kwargs['update_fields']) | {'branch'}
        super().save(*args, **kwargs)


class QualityInspection(models.Model):
    class Result(models.TextChoices):
        ACCEPTED = 'ACCEPTED'
        PARTIAL = 'PARTIAL'
        REJECTED = 'REJECTED'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='quality_inspections')
    branch = models.ForeignKey(Branch, null=True, blank=True, on_delete=models.PROTECT, related_name='quality_inspections')
    vendor = models.ForeignKey(Vendor, on_delete=models.PROTECT, related_name='quality_inspections')
    grn = models.ForeignKey(GRN, on_delete=models.CASCADE, related_name='quality_inspections')
    number = models.CharField(max_length=100)
    inspected_date = models.DateField(null=True, blank=True)
    result = models.CharField(max_length=12, choices=Result.choices, default=Result.ACCEPTED)
    accepted_quantity = models.DecimalField(max_digits=18, decimal_places=6, default=0)
    rejected_quantity = models.DecimalField(max_digits=18, decimal_places=6, default=0)
    reference = models.CharField(max_length=255, blank=True)
    note = models.TextField(blank=True)
    created_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['tenant', 'number'], name='uniq_tenant_quality_inspection_number')]
        indexes = [models.Index(fields=['tenant', 'grn']), models.Index(fields=['tenant', 'result'])]

    def save(self, *args, **kwargs):
        if not self.branch_id and self.tenant_id:
            self.branch = default_branch_for(self.tenant_id)
            if kwargs.get('update_fields') is not None:
                kwargs['update_fields'] = set(kwargs['update_fields']) | {'branch'}
        super().save(*args, **kwargs)


class MatchingCandidate(models.Model):
    class CandidateType(models.TextChoices):
        INVOICE = 'INVOICE'
        PO = 'PO'
        GRN = 'GRN'
        VENDOR = 'VENDOR'

    class Status(models.TextChoices):
        PENDING = 'PENDING'
        ACCEPTED = 'ACCEPTED'
        REJECTED = 'REJECTED'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='matching_candidates')
    session = models.ForeignKey(ReconciliationSession, null=True, blank=True, on_delete=models.CASCADE, related_name='candidates')
    invoice = models.ForeignKey(Invoice, on_delete=models.CASCADE, related_name='matching_candidates')
    candidate_type = models.CharField(max_length=20, choices=CandidateType.choices)
    candidate_id = models.UUIDField()
    score = models.DecimalField(max_digits=5, decimal_places=4, null=True, blank=True)
    score_source = models.CharField(max_length=24, default='RULE_FALLBACK')
    probability = models.BooleanField(default=False)
    rank = models.PositiveIntegerField(default=0)
    explanation = models.JSONField(default=dict)
    features = models.JSONField(default=dict)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING)
    reviewed_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name='reviewed_candidates')
    reviewed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [
            models.Index(fields=['tenant', 'invoice', 'candidate_type']),
            models.Index(fields=['tenant', 'status', 'created_at']),
        ]


class MLModelVersion(models.Model):
    class Status(models.TextChoices):
        TRAINING = 'TRAINING'
        ACTIVE = 'ACTIVE'
        ARCHIVED = 'ARCHIVED'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='ml_model_versions')
    version_label = models.CharField(max_length=80)
    algorithm = models.CharField(max_length=80, default='LogisticRegression')
    features = models.JSONField(default=list)
    metrics = models.JSONField(default=dict)
    artifact_path = models.CharField(max_length=500, blank=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.TRAINING)
    training_samples = models.PositiveIntegerField(default=0)
    trained_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL)
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['tenant', 'version_label'], name='uniq_tenant_ml_model_version')]
        indexes = [models.Index(fields=['tenant', 'status', 'created_at'])]


class MLMatchFeedback(models.Model):
    class Label(models.TextChoices):
        APPROVED = 'APPROVED'
        REJECTED = 'REJECTED'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='ml_match_feedback')
    invoice = models.ForeignKey(Invoice, on_delete=models.CASCADE, related_name='ml_match_feedback')
    candidate = models.ForeignKey(MatchingCandidate, null=True, blank=True, on_delete=models.SET_NULL, related_name='feedback')
    model_version = models.ForeignKey(MLModelVersion, null=True, blank=True, on_delete=models.SET_NULL, related_name='feedback')
    label = models.CharField(max_length=12, choices=Label.choices)
    rationale = models.TextField(blank=True)
    created_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [models.Index(fields=['tenant', 'label', 'created_at'])]


class SpendLeakageSignal(models.Model):
    class Classification(models.TextChoices):
        CONFIRMED = 'CONFIRMED'
        POTENTIAL = 'POTENTIAL'

    class Status(models.TextChoices):
        OPEN = 'OPEN'
        ACCEPTED = 'ACCEPTED'
        DISMISSED = 'DISMISSED'
        RESOLVED = 'RESOLVED'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='spend_leakage_signals')
    invoice = models.ForeignKey(Invoice, on_delete=models.CASCADE, related_name='spend_leakage_signals')
    code = models.CharField(max_length=60)
    classification = models.CharField(max_length=12, choices=Classification.choices)
    amount = models.DecimalField(max_digits=18, decimal_places=2, default=0)
    evidence = models.JSONField(default=dict)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.OPEN)
    decision_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL)
    decision_at = models.DateTimeField(null=True, blank=True)
    note = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['tenant', 'invoice', 'code'], name='uniq_tenant_invoice_leakage_code')
        ]
        indexes = [
            models.Index(fields=['tenant', 'classification', 'status']),
            models.Index(fields=['tenant', 'code']),
        ]


# ============================================================
# VENDOR STATEMENT RECONCILIATION (extends phase3 SupplierStatement)
# ============================================================

class VendorStatementReconciliation(models.Model):
    """Reconciliation result linking phase3 SupplierStatement to reconciliation engine."""

    class Outcome(models.TextChoices):
        BALANCED = 'BALANCED'
        DISCREPANCY = 'DISCREPANCY'
        PARTIAL = 'PARTIAL'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='vendor_statement_reconciliations')
    branch = models.ForeignKey(Branch, null=True, blank=True, on_delete=models.PROTECT, related_name='vendor_statement_reconciliations')
    supplier_statement = models.OneToOneField('phase3.SupplierStatement', on_delete=models.CASCADE, related_name='reconciliation')
    outcome = models.CharField(max_length=20, choices=Outcome.choices, db_index=True)
    opening_balance_match = models.BooleanField(default=False)
    closing_balance_match = models.BooleanField(default=False)
    total_invoices_matched = models.PositiveIntegerField(default=0)
    total_invoices_unmatched = models.PositiveIntegerField(default=0)
    total_credits_matched = models.PositiveIntegerField(default=0)
    total_credits_unmatched = models.PositiveIntegerField(default=0)
    total_payments_matched = models.PositiveIntegerField(default=0)
    total_payments_unmatched = models.PositiveIntegerField(default=0)
    discrepancy_amount = models.DecimalField(max_digits=18, decimal_places=2, default=0)
    discrepancy_details = models.JSONField(default=dict, blank=True)
    created_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [models.Index(fields=['tenant', 'branch', 'outcome'])]

    def save(self, *args, **kwargs):
        if not self.branch_id and self.tenant_id:
            self.branch = default_branch_for(self.tenant_id)
            if kwargs.get('update_fields') is not None:
                kwargs['update_fields'] = set(kwargs['update_fields']) | {'branch'}
        super().save(*args, **kwargs)


class VendorStatementEntryMatch(models.Model):
    """Match between a SupplierStatementLine and reconciliation records."""

    class Status(models.TextChoices):
        MATCHED = 'MATCHED'
        UNMATCHED = 'UNMATCHED'
        PARTIAL = 'PARTIAL'
        DISCREPANCY = 'DISCREPANCY'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='vendor_statement_entry_matches')
    statement_line = models.OneToOneField('phase3.SupplierStatementLine', on_delete=models.CASCADE, related_name='reconciliation_match')
    matched_invoice = models.ForeignKey(Invoice, null=True, blank=True, on_delete=models.SET_NULL, related_name='statement_entry_matches')
    matched_payment = models.ForeignKey(Payment, null=True, blank=True, on_delete=models.SET_NULL, related_name='statement_entry_matches')
    matched_credit_note = models.ForeignKey('payments.CreditDebitNote', null=True, blank=True, on_delete=models.SET_NULL, related_name='statement_entry_matches')
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.UNMATCHED, db_index=True)
    discrepancy_amount = models.DecimalField(max_digits=18, decimal_places=2, default=0)
    discrepancy_details = models.JSONField(default=dict, blank=True)
    match_confidence = models.DecimalField(max_digits=5, decimal_places=4, null=True, blank=True)
    match_method = models.CharField(max_length=40, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [
            models.Index(fields=['tenant', 'matched_invoice']),
            models.Index(fields=['tenant', 'matched_payment']),
            models.Index(fields=['tenant', 'status']),
        ]


# ============================================================
# PAYMENT/BANK RECONCILIATION (extends phase3 BankTransaction)
# ============================================================

class PaymentReconciliation(models.Model):
    """Reconciliation result linking phase3 BankTransaction to invoices/payments."""

    class Outcome(models.TextChoices):
        FULLY_MATCHED = 'FULLY_MATCHED'
        PARTIAL = 'PARTIAL'
        UNMATCHED = 'UNMATCHED'
        OVERPAYMENT = 'OVERPAYMENT'
        UNDERPAYMENT = 'UNDERPAYMENT'
        DUPLICATE_PAYMENT = 'DUPLICATE_PAYMENT'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='payment_reconciliations')
    branch = models.ForeignKey(Branch, null=True, blank=True, on_delete=models.PROTECT, related_name='payment_reconciliations')
    invoice = models.ForeignKey(Invoice, on_delete=models.CASCADE, related_name='payment_reconciliations')
    payment = models.ForeignKey(Payment, null=True, blank=True, on_delete=models.SET_NULL, related_name='payment_reconciliations')
    bank_transaction = models.ForeignKey('phase3.BankTransaction', null=True, blank=True, on_delete=models.SET_NULL, related_name='payment_reconciliations')
    outcome = models.CharField(max_length=20, choices=Outcome.choices, db_index=True)
    invoice_amount = models.DecimalField(max_digits=18, decimal_places=2)
    payment_amount = models.DecimalField(max_digits=18, decimal_places=2, default=0)
    bank_amount = models.DecimalField(max_digits=18, decimal_places=2, default=0)
    matched_amount = models.DecimalField(max_digits=18, decimal_places=2, default=0)
    discrepancy_amount = models.DecimalField(max_digits=18, decimal_places=2, default=0)
    discrepancy_details = models.JSONField(default=dict, blank=True)
    match_confidence = models.DecimalField(max_digits=5, decimal_places=4, null=True, blank=True)
    match_method = models.CharField(max_length=40, blank=True)
    created_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [
            models.Index(fields=['tenant', 'branch', 'invoice']),
            models.Index(fields=['tenant', 'branch', 'payment']),
            models.Index(fields=['tenant', 'branch', 'outcome']),
        ]

    def save(self, *args, **kwargs):
        if not self.branch_id and self.tenant_id:
            self.branch = default_branch_for(self.tenant_id)
            if kwargs.get('update_fields') is not None:
                kwargs['update_fields'] = set(kwargs['update_fields']) | {'branch'}
        super().save(*args, **kwargs)


class BankTransactionEnrichment(models.Model):
    """Additional reconciliation metadata for phase3 BankTransaction."""

    class Status(models.TextChoices):
        ENRICHED = 'ENRICHED'
        PENDING = 'PENDING'
        FAILED = 'FAILED'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='bank_transaction_enrichments')
    bank_transaction = models.OneToOneField('phase3.BankTransaction', on_delete=models.CASCADE, related_name='enrichment')
    counterparty_name = models.CharField(max_length=255, blank=True)
    counterparty_gstin = models.CharField(max_length=15, blank=True)
    extracted_reference = models.CharField(max_length=255, blank=True)
    narration = models.TextField(blank=True)
    enrichment_status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    enrichment_data = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [models.Index(fields=['tenant', 'enrichment_status'])]


# ============================================================
# NEW MODELS: Enhanced Duplicate Detection
# ============================================================

class DocumentFingerprint(models.Model):
    """Document fingerprint for duplicate detection across uploads."""

    class Algorithm(models.TextChoices):
        SHA256 = 'SHA256'
        PERCEPTUAL_HASH = 'PERCEPTUAL_HASH'
        CONTENT_HASH = 'CONTENT_HASH'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='document_fingerprints')
    document = models.OneToOneField('documents.Document', on_delete=models.CASCADE, related_name='fingerprint')
    algorithm = models.CharField(max_length=20, choices=Algorithm.choices)
    fingerprint = models.CharField(max_length=128, db_index=True)
    content_hash = models.CharField(max_length=64, db_index=True)
    perceptual_hash = models.CharField(max_length=64, blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['tenant', 'algorithm', 'fingerprint'], name='uniq_tenant_fingerprint')
        ]
        indexes = [
            models.Index(fields=['tenant', 'content_hash']),
            models.Index(fields=['tenant', 'perceptual_hash']),
        ]


class DuplicateCluster(models.Model):
    """Cluster of potentially duplicate invoices/documents."""

    class Status(models.TextChoices):
        PENDING_REVIEW = 'PENDING_REVIEW'
        CONFIRMED_DUPLICATE = 'CONFIRMED_DUPLICATE'
        FALSE_POSITIVE = 'FALSE_POSITIVE'
        REVIEWED = 'REVIEWED'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='duplicate_clusters')
    primary_invoice = models.ForeignKey(Invoice, on_delete=models.CASCADE, related_name='primary_duplicate_clusters')
    detection_method = models.CharField(max_length=40)
    cluster_score = models.DecimalField(max_digits=5, decimal_places=4)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING_REVIEW, db_index=True)
    reviewed_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL)
    reviewed_at = models.DateTimeField(null=True, blank=True)
    review_note = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [
            models.Index(fields=['tenant', 'status']),
            models.Index(fields=['tenant', 'primary_invoice']),
        ]


class DuplicateClusterMember(models.Model):
    """Member invoice in a duplicate cluster."""

    class MatchType(models.TextChoices):
        EXACT = 'EXACT'
        NEAR = 'NEAR'
        REUPLOAD = 'REUPLOAD'
        MODIFIED = 'MODIFIED'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='duplicate_cluster_members')
    cluster = models.ForeignKey(DuplicateCluster, on_delete=models.CASCADE, related_name='members')
    invoice = models.ForeignKey(Invoice, on_delete=models.CASCADE, related_name='duplicate_cluster_memberships')
    match_type = models.CharField(max_length=20, choices=MatchType.choices)
    similarity_score = models.DecimalField(max_digits=5, decimal_places=4)
    matching_fields = models.JSONField(default=list)
    evidence = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [models.Index(fields=['tenant', 'cluster']), models.Index(fields=['tenant', 'invoice'])]


# ============================================================
# NEW MODELS: Reconciliation Approval Workflow
# ============================================================

class ReconciliationApprovalWorkflow(models.Model):
    """Configurable approval workflow for reconciliation exceptions."""

    class Trigger(models.TextChoices):
        LOW_CONFIDENCE = 'LOW_CONFIDENCE'
        BLOCKING_EXCEPTION = 'BLOCKING_EXCEPTION'
        DUPLICATE_DETECTED = 'DUPLICATE_DETECTED'
        SPEND_LEAKAGE = 'SPEND_LEAKAGE'
        VENDOR_STATEMENT_DISCREPANCY = 'VENDOR_STATEMENT_DISCREPANCY'
        PAYMENT_DISCREPANCY = 'PAYMENT_DISCREPANCY'
        MANUAL = 'MANUAL'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='reconciliation_approval_workflows')
    branch = models.ForeignKey(Branch, null=True, blank=True, on_delete=models.PROTECT, related_name='reconciliation_approval_workflows')
    name = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    trigger = models.CharField(max_length=40, choices=Trigger.choices)
    trigger_conditions = models.JSONField(default=dict)
    is_active = models.BooleanField(default=True)
    version = models.PositiveIntegerField(default=1)
    created_by = models.ForeignKey(User, null=True, on_delete=models.SET_NULL, related_name='created_reconciliation_workflows')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [models.Index(fields=['tenant', 'branch', 'is_active', 'trigger'])]

    def save(self, *args, **kwargs):
        if self.branch_id and self.tenant_id:
            if Branch.objects.filter(pk=self.branch_id).values_list('tenant_id', flat=True).first() != self.tenant_id:
                raise ValueError('Branch must belong to the same tenant as the workflow.')
        elif not self.branch_id and self.tenant_id:
            self.branch = default_branch_for(self.tenant_id)
            if kwargs.get('update_fields') is not None:
                kwargs['update_fields'] = set(kwargs['update_fields']) | {'branch'}
        super().save(*args, **kwargs)


class ReconciliationApprovalStep(models.Model):
    """Individual step in a reconciliation approval workflow."""

    class Role(models.TextChoices):
        FINANCE_EXECUTIVE = 'FINANCE_EXECUTIVE'
        ACCOUNTS_MANAGER = 'ACCOUNTS_MANAGER'
        FINANCE_CONTROLLER = 'FINANCE_CONTROLLER'
        CFO = 'CFO'
        ADMIN = 'ADMIN'
        VENDOR_MANAGER = 'VENDOR_MANAGER'

    class Decision(models.TextChoices):
        APPROVE = 'APPROVE'
        REJECT = 'REJECT'
        REQUEST_INFO = 'REQUEST_INFO'
        ESCALATE = 'ESCALATE'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workflow = models.ForeignKey(ReconciliationApprovalWorkflow, on_delete=models.CASCADE, related_name='steps')
    sequence = models.PositiveSmallIntegerField()
    role = models.CharField(max_length=30, choices=Role.choices)
    assignee = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name='assigned_reconciliation_steps')
    approval_threshold = models.DecimalField(max_digits=18, decimal_places=2, null=True, blank=True)
    auto_approve_below_threshold = models.BooleanField(default=False)
    required_approvals = models.PositiveSmallIntegerField(default=1)
    sla_hours = models.PositiveIntegerField(default=48)
    can_delegate = models.BooleanField(default=True)
    escalation_step = models.ForeignKey('self', null=True, blank=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['workflow', 'sequence'], name='uniq_workflow_step_sequence')
        ]
        indexes = [models.Index(fields=['workflow', 'sequence'])]


class ReconciliationApprovalInstance(models.Model):
    """Active approval instance for a specific reconciliation exception."""

    class Status(models.TextChoices):
        PENDING = 'PENDING'
        IN_PROGRESS = 'IN_PROGRESS'
        APPROVED = 'APPROVED'
        REJECTED = 'REJECTED'
        ESCALATED = 'ESCALATED'
        EXPIRED = 'EXPIRED'
        CANCELLED = 'CANCELLED'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='reconciliation_approval_instances')
    workflow = models.ForeignKey(ReconciliationApprovalWorkflow, on_delete=models.PROTECT, related_name='instances')
    exception = models.ForeignKey('exceptions_app.InvoiceException', null=True, blank=True, on_delete=models.CASCADE, related_name='approval_instances')
    reconciliation_match = models.ForeignKey(ReconciliationMatch, null=True, blank=True, on_delete=models.CASCADE, related_name='approval_instances')
    vendor_statement_reconciliation = models.ForeignKey(VendorStatementReconciliation, null=True, blank=True, on_delete=models.CASCADE, related_name='approval_instances')
    payment_reconciliation = models.ForeignKey(PaymentReconciliation, null=True, blank=True, on_delete=models.CASCADE, related_name='approval_instances')
    duplicate_cluster = models.ForeignKey(DuplicateCluster, null=True, blank=True, on_delete=models.CASCADE, related_name='approval_instances')
    spend_leakage = models.ForeignKey(SpendLeakageSignal, null=True, blank=True, on_delete=models.CASCADE, related_name='approval_instances')
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING, db_index=True)
    current_step = models.ForeignKey(ReconciliationApprovalStep, null=True, blank=True, on_delete=models.SET_NULL, related_name='current_instances')
    amount = models.DecimalField(max_digits=18, decimal_places=2, default=0)
    priority = models.CharField(max_length=12, default='HIGH')
    due_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(User, null=True, on_delete=models.SET_NULL, related_name='created_reconciliation_approvals')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [
            models.Index(fields=['tenant', 'status']),
            models.Index(fields=['tenant', 'exception']),
            models.Index(fields=['tenant', 'reconciliation_match']),
            models.Index(fields=['tenant', 'due_at']),
        ]


class ReconciliationApprovalDecision(models.Model):
    """Decision made at a step in the approval workflow."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='reconciliation_approval_decisions')
    instance = models.ForeignKey(ReconciliationApprovalInstance, on_delete=models.CASCADE, related_name='decisions')
    step = models.ForeignKey(ReconciliationApprovalStep, on_delete=models.PROTECT, related_name='decisions')
    decision = models.CharField(max_length=20, choices=ReconciliationApprovalStep.Decision.choices)
    comments = models.TextField(blank=True)
    decided_by = models.ForeignKey(User, on_delete=models.PROTECT, related_name='reconciliation_approval_decisions')
    decided_at = models.DateTimeField(auto_now_add=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)

    class Meta:
        indexes = [models.Index(fields=['tenant', 'instance', 'step'])]


# ============================================================
# NEW MODELS: Reconciliation Analytics Snapshots
# ============================================================

class ReconciliationKPISnapshot(models.Model):
    """Periodic snapshot of reconciliation KPIs for trend analysis."""

    class Period(models.TextChoices):
        DAILY = 'DAILY'
        WEEKLY = 'WEEKLY'
        MONTHLY = 'MONTHLY'
        QUARTERLY = 'QUARTERLY'
        YEARLY = 'YEARLY'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='reconciliation_kpi_snapshots')
    branch = models.ForeignKey(Branch, null=True, blank=True, on_delete=models.PROTECT, related_name='reconciliation_kpi_snapshots')
    period = models.CharField(max_length=12, choices=Period.choices)
    period_start = models.DateField()
    period_end = models.DateField()
    total_invoices_processed = models.PositiveIntegerField(default=0)
    total_reconciled = models.PositiveIntegerField(default=0)
    auto_reconciliation_rate = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    pending_reconciliation = models.PositiveIntegerField(default=0)
    total_exceptions = models.PositiveIntegerField(default=0)
    blocking_exceptions = models.PositiveIntegerField(default=0)
    potential_duplicate_amount = models.DecimalField(max_digits=18, decimal_places=2, default=0)
    total_discrepancy_value = models.DecimalField(max_digits=18, decimal_places=2, default=0)
    outstanding_payables = models.DecimalField(max_digits=18, decimal_places=2, default=0)
    vendor_count = models.PositiveIntegerField(default=0)
    avg_reconciliation_time_hours = models.DecimalField(max_digits=8, decimal_places=2, default=0)
    ml_model_accuracy = models.DecimalField(max_digits=5, decimal_places=4, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['tenant', 'branch', 'period', 'period_start'], name='uniq_kpi_snapshot')
        ]
        indexes = [models.Index(fields=['tenant', 'branch', 'period', 'period_start'])]


class VendorReconciliationPerformance(models.Model):
    """Vendor-level reconciliation performance metrics."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='vendor_reconciliation_performance')
    vendor = models.ForeignKey(Vendor, on_delete=models.CASCADE, related_name='reconciliation_performance')
    branch = models.ForeignKey(Branch, null=True, blank=True, on_delete=models.PROTECT, related_name='vendor_reconciliation_performance')
    period_start = models.DateField()
    period_end = models.DateField()
    total_invoices = models.PositiveIntegerField(default=0)
    total_amount = models.DecimalField(max_digits=18, decimal_places=2, default=0)
    auto_reconciled = models.PositiveIntegerField(default=0)
    manual_reconciled = models.PositiveIntegerField(default=0)
    exceptions_count = models.PositiveIntegerField(default=0)
    duplicate_detected = models.PositiveIntegerField(default=0)
    price_variance_amount = models.DecimalField(max_digits=18, decimal_places=2, default=0)
    quantity_variance_amount = models.DecimalField(max_digits=18, decimal_places=2, default=0)
    tax_discrepancy_amount = models.DecimalField(max_digits=18, decimal_places=2, default=0)
    avg_reconciliation_time_hours = models.DecimalField(max_digits=8, decimal_places=2, default=0)
    on_time_payment_rate = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['tenant', 'vendor', 'period_start', 'period_end'], name='uniq_vendor_perf_period')
        ]
        indexes = [models.Index(fields=['tenant', 'vendor', 'period_start'])]


# ============================================================
# AUDIT LOG (if not already in audit app)
# ============================================================

class ReconciliationAuditLog(models.Model):
    """Detailed audit trail for reconciliation actions."""

    class Action(models.TextChoices):
        SESSION_CREATED = 'SESSION_CREATED'
        SESSION_STARTED = 'SESSION_STARTED'
        SESSION_COMPLETED = 'SESSION_COMPLETED'
        INVOICE_RECONCILED = 'INVOICE_RECONCILED'
        MATCH_DECIDED = 'MATCH_DECIDED'
        CANDIDATE_DECIDED = 'CANDIDATE_DECIDED'
        EXCEPTION_CREATED = 'EXCEPTION_CREATED'
        EXCEPTION_ASSIGNED = 'EXCEPTION_ASSIGNED'
        EXCEPTION_RESOLVED = 'EXCEPTION_RESOLVED'
        EXCEPTION_ESCALATED = 'EXCEPTION_ESCALATED'
        EXTRACTION_CORRECTED = 'EXTRACTION_CORRECTED'
        QUALITY_RECORDED = 'QUALITY_RECORDED'
        VENDOR_STATEMENT_UPLOADED = 'VENDOR_STATEMENT_UPLOADED'
        VENDOR_STATEMENT_RECONCILED = 'VENDOR_STATEMENT_RECONCILED'
        BANK_STATEMENT_UPLOADED = 'BANK_STATEMENT_UPLOADED'
        PAYMENT_RECONCILED = 'PAYMENT_RECONCILED'
        DUPLICATE_DETECTED = 'DUPLICATE_DETECTED'
        DUPLICATE_CONFIRMED = 'DUPLICATE_CONFIRMED'
        DUPLICATE_DISMISSED = 'DUPLICATE_DISMISSED'
        LEAKAGE_DETECTED = 'LEAKAGE_DETECTED'
        LEAKAGE_DECIDED = 'LEAKAGE_DECIDED'
        APPROVAL_STARTED = 'APPROVAL_STARTED'
        APPROVAL_DECIDED = 'APPROVAL_DECIDED'
        APPROVAL_ESCALATED = 'APPROVAL_ESCALATED'
        POLICY_UPDATED = 'POLICY_UPDATED'
        MODEL_TRAINED = 'MODEL_TRAINED'
        MODEL_ACTIVATED = 'MODEL_ACTIVATED'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='reconciliation_audit_logs')
    branch = models.ForeignKey(Branch, null=True, blank=True, on_delete=models.PROTECT, related_name='reconciliation_audit_logs')
    actor = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name='reconciliation_audit_actions')
    action = models.CharField(max_length=40, choices=Action.choices, db_index=True)
    object_type = models.CharField(max_length=60)
    object_id = models.CharField(max_length=64)
    metadata = models.JSONField(default=dict)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        indexes = [
            models.Index(fields=['tenant', 'branch', 'created_at']),
            models.Index(fields=['tenant', 'actor', 'created_at']),
            models.Index(fields=['tenant', 'action', 'created_at']),
            models.Index(fields=['tenant', 'object_type', 'object_id']),
        ]