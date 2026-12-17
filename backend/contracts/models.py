import uuid
from django.db import models
from django.utils import timezone
from django.contrib.contenttypes.models import ContentType
from django.contrib.contenttypes.fields import GenericForeignKey

from accounts.models import User
from tenants.models import Tenant
from vendors.models import Vendor


# ── Contract Type ────────────────────────────────────────────────────────────

class ContractType(models.Model):
    """Types of contracts supported in the system."""

    class Meta:
        verbose_name = "Contract Type"
        verbose_name_plural = "Contract Types"

    def __str__(self):
        return self.name

    name = models.CharField(max_length=100, unique=True)
    code = models.SlugField(max_length=50, unique=True)
    description = models.TextField(blank=True)
    # Associated document formats supported
    supported_formats = models.JSONField(
        default=lambda: ["pdf", "docx", "doc", "txt", "jpg", "png"],
        help_text="Supported document upload formats",
    )
    # AI analysis configuration
    enable_ai_analysis = models.BooleanField(default=True, help_text="Enable AI-powered clause extraction and risk analysis")
    enable_risk_detection = models.BooleanField(default=True, help_text="Enable automated risk detection")
    enable_obligation_extraction = models.BooleanField(default=True, help_text="Enable obligation extraction")


# ── Contract Status ─────────────────────────────────────────────────────────

class ContractStatus(models.TextChoices):
    DRAFT = "DRAFT"
    UPLOADED = "UPLOADED"
    EXTRACTING = "EXTRACTING"
    EXTRACTION_FAILED = "EXTRACTION_FAILED"
    ANALYZING = "ANALYZING"
    ANALYSIS_COMPLETE = "ANALYSIS_COMPLETE"
    REVIEW_REQUIRED = "REVIEW_REQUIRED"
    APPROVAL_PENDING = "APPROVAL_PENDING"
    APPROVED = "APPROVED"
    EXECUTED = "EXECUTED"
    EXPIRED = "EXPIRED"
    TERMINATED = "TERMINATED"
    RENEWED = "RENEWED"


# ── Contract ────────────────────────────────────────────────────────────────

class Contract(models.Model):
    """Centralized contract repository entry."""

    class Meta:
        verbose_name = "Contract"
        verbose_name_plural = "Contracts"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["tenant", "status"]),
            models.Index(fields=["tenant", "expiry_date"]),
            models.Index(fields=["tenant", "renewal_date"]),
            models.Index(fields=["tenant", "contract_type"]),
            models.Index(fields=["tenant", "counterparty"]),
        ]

    def __str__(self):
        return f"{self.contract_number} – {self.title}"

    # ── Identification ─────────────────────────────────────────────────
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name="contracts")
    # Optional branch for multi-entity deployments
    branch = models.ForeignKey(
        "tenants.Branch",
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="contracts",
    )
    # Identification
    contract_number = models.CharField(max_length=100, unique=False, blank=True)
    title = models.CharField(max_length=255)
    # Optional external reference
    external_id = models.CharField(max_length=100, unique=True, blank=True, help_text="External system reference (e.g., SAP, Oracle)")
    # Core attributes
    contract_type = models.ForeignKey(ContractType, null=True, blank=True, on_delete=models.PROTECT)
    counterparty = models.CharField(max_length=255, help_text="Vendor, client, employee, landlord, etc.")
    # Ownership & governance
    owner = models.ForeignKey(
        User, null=True, blank=True, on_delete=models.SET_NULL, related_name="owned_contracts"
    )
    department = models.CharField(max_length=100, blank=True, help_text="e.g., Legal, Procurement, Operations")
    # Dates
    effective_date = models.DateField(null=True, blank=True)
    expiry_date = models.DateField(null=True, blank=True)
    renewal_date = models.DateField(null=True, blank=True, help_text="Suggested renewal review date")
    # Financial
    currency = models.CharField(max_length=10, default="INR", help_text="ISO 4217 currency code")
    contract_value = models.DecimalField(
        max_digits=18, decimal_places=2, null=True, blank=True, help_text="Total contract value"
    )
    # Payment terms
    payment_terms = models.TextField(
        blank=True, help_text="e.g., 'Net 30', '2/10 net 30', 'Monthly in arrears'"
    )
    # Status & workflow
    status = models.CharField(
        max_length=20, choices=ContractStatus.choices, default=ContractStatus.DRAFT, db_index=True
    )
    approval_status = models.CharField(
        max_length=20, blank=True, help_text="e.g., 'Approved', 'Pending Legal Review'"
    )
    # Risk & metadata
    risk_rating = models.CharField(
        max_length=20, blank=True,
        help_text="e.g., 'Critical', 'High', 'Medium', 'Low', 'Informational'"
    )
    tags = models.JSONField(
        default=list, blank=True, help_text="Free-form tags for filtering and search"
    )
    metadata = models.JSONField(default=dict, blank=True, help_text="Additional key-value metadata")
    # Relationships
    vendor = models.ForeignKey(
        Vendor, null=True, blank=True, on_delete=models.SET_NULL, related_name="contracts"
    )
    # Timestamps
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    created_by = models.ForeignKey(
        User, null=True, blank=True, on_delete=models.SET_NULL, related_name="created_contracts"
    )


# ── ContractDocument ────────────────────────────────────────────────────────

class ContractDocument(models.Model):
    """Uploaded contract documents with versioning."""

    class Meta:
        verbose_name = "Contract Document"
        verbose_name_plural = "Contract Documents"
        ordering = ["-is_current", "-uploaded_at"]
        indexes = [
            models.Index(fields=["contract", "is_current"]),
            models.Index(fields=["contract", "uploaded_at"]),
        ]

    def __str__(self):
        return f"Document {self.version} – {self.contract.contract_number}"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    contract = models.ForeignKey(
        "Contract", on_delete=models.CASCADE, related_name="documents"
    )
    # Document file
    document = models.FileField(
        upload_to="contracts/%Y/%m/%d/",
        storage=None,  # Will be configured in settings
        help_text="Upload contract document (PDF, DOCX, DOC, TXT, Image)",
    )
    # Versioning
    version = models.PositiveIntegerField(default=1)
    is_current = models.BooleanField(default=True, help_text="Is this the current active version")
    # Metadata from extraction
    extracted_metadata = models.JSONField(default=dict, blank=True, help_text="Key-value metadata extracted from document")
    # OCR and processing status
    extraction_status = models.CharField(
        max_length=20, default="PENDING", choices=[
            ("PENDING", "Pending extraction"),
            ("EXTRACTED", "Extracted"),
            ("FAILED", "Extraction failed"),
        ],
        db_index=True,
    )
    # AI analysis status
    ai_analysis_status = models.CharField(
        max_length=20, default="PENDING", choices=[
            ("PENDING", "Pending AI analysis"),
            ("ANALYZED", "Analyzed"),
            ("FAILED", "AI analysis failed"),
        ],
        db_index=True,
    )
    # Audit
    uploaded_by = models.ForeignKey(
        User, null=True, blank=True, on_delete=models.SET_NULL
    )
    uploaded_at = models.DateTimeField(auto_now_add=True)


# ── ContractVersion ────────────────────────────────────────────────────────

class ContractVersion(models.Model):
    """Historical contract versions for comparison and audit."""

    class Meta:
        verbose_name = "Contract Version"
        verbose_name_plural = "Contract Versions"
        ordering = ["-version"]
        unique_together = ["contract", "version"]

    def __str__(self):
        return f"v{self.version} – {self.contract.contract_number}"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    contract = models.ForeignKey(
        "Contract", on_delete=models.CASCADE, related_name="versions"
    )
    version = models.PositiveIntegerField()
    # The document file at this version
    document = models.FileField(
        upload_to="contracts/versions/%Y/%m/%d/",
        help_text="Document file for this version",
    )
    # Snapshot of extracted metadata at this version
    metadata_snapshot = models.JSONField(default=dict, blank=True)
    # Notes about what changed
    change_notes = models.TextField(blank=True, help_text="What changed in this version")
    # Timestamps
    created_at = models.DateTimeField(auto_now_add=True)
    created_by = models.ForeignKey(
        User, null=True, blank=True, on_delete=models.SET_NULL
    )


# ── ContractParty ─────────────────────────────────────────────────────────

class ContractParty(models.Model):
    """Parties involved in a contract."""

    class Meta:
        verbose_name = "Contract Party"
        verbose_name_plural = "Contract Parties"
        ordering = ["party_order"]
        unique_together = ["contract", "party_order"]

    def __str__(self):
        return f"{self.name} ({self.role})"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    contract = models.ForeignKey("Contract", on_delete=models.CASCADE, related_name="parties")
    party_order = models.PositiveSmallIntegerField(help_text="Order of appearance, e.g., 1 for first party, 2 for second")
    name = models.CharField(max_length=255)
    role = models.CharField(max_length=100, help_text="e.g., 'Buyer', 'Seller', 'Landlord', 'Tenant', 'Employer', 'Employee'")
    # Optional: vendor or user linkage
    vendor = models.ForeignKey(
        Vendor, null=True, blank=True, on_delete=models.SET_NULL, related_name="contract_parties"
    )
    # Contact information
    email = models.EmailField(blank=True)
    phone = models.CharField(max_length=50, blank=True)
    # Address
    address = models.TextField(blank=True)
    # Active status
    is_primary = models.BooleanField(default=False, help_text="Primary party to the contract")


# ── ContractClauseCategory ────────────────────────────────────────────────

class ContractClauseCategory(models.Model):
    """Categories for contract clauses."""

    class Meta:
        verbose_name = "Contract Clause Category"
        verbose_name_plural = "Contract Clause Categories"
        ordering = ["name"]

    def __str__(self):
        return self.name

    name = models.CharField(max_length=100, unique=True)
    description = models.TextField(blank=True)
    # AI classification hint
    ai_hint = models.CharField(max_length=100, blank=True, help_text="AI model hint for this category")
    # Associated risks (many-to-many, but we'll keep simple)
    associated_risks = models.CharField(
        max_length=200, blank=True,
        help_text="Comma-separated risk categories typically associated"
    )


# ── ContractClause ────────────────────────────────────────────────────────

class ContractClause(models.Model):
    """Extracted clauses from contract documents."""

    class Meta:
        verbose_name = "Contract Clause"
        verbose_name_plural = "Contract Clauses"
        ordering = ["-is_primary", "-clause_order"]
        indexes = [
            models.Index(fields=["contract", "category"]),
            models.Index(fields=["contract", "risk_classification"]),
            models.Index(fields=["contract", "is_primary"]),
        ]

    def __str__(self):
        return f"{self.title} – {self.category}"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    contract = models.ForeignKey("Contract", on_delete=models.CASCADE, related_name="clauses")
    # Position in document
    clause_order = models.PositiveIntegerField(default=1, help_text="Position within the document")
    # Clause identification
    title = models.CharField(max_length=255, help_text="Short title/description of the clause")
    category = models.ForeignKey(
        ContractClauseCategory, null=True, blank=True, on_delete=models.SET_NULL
    )
    # The exact clause text extracted
    clause_text = models.TextField(help_text="Exact clause text as appearing in the document")
    # Source location
    page_number = models.PositiveIntegerField(null=True, blank=True, help_text="Page number in the original document")
    # AI extraction metadata
    risk_classification = models.CharField(
        max_length=20, blank=True,
        help_text="Critical, High, Medium, Low, Informational"
    )
    ai_confidence = models.DecimalField(
        max_digits=4, decimal_places=2, null=True, blank=True,
        help_text="AI model confidence score (0.00 - 1.00)"
    )
    ai_explanation = models.TextField(
        blank=True, help_text="AI explanation of the clause's purpose and implications"
    )
    # Highlight indicators (for UI rendering)
    is_primary = models.BooleanField(default=True, help_text="Is this a key/primary clause")
    # Related entities (JSON references to ContractParty, etc.)
    related_entities = models.JSONField(default=dict, blank=True, help_text="References to related parties, dates, values")
    # Audit
    extracted_at = models.DateTimeField(auto_now_add=True)


# ── ContractRisk ──────────────────────────────────────────────────────────

class ContractRisk(models.Model):
    """Identified risks within a contract."""

    class Meta:
        verbose_name = "Contract Risk"
        verbose_name_plural = "Contract Risks"
        ordering = ["-severity", "-identified_at"]
        unique_together = ["contract", "risk_id"]

    def __str__(self):
        return f"[{self.severity}] {self.title} – {self.clause}"

    class Severity(models.TextChoices):
        CRITICAL = "CRITICAL"
        HIGH = "HIGH"
        MEDIUM = "MEDIUM"
        LOW = "LOW"
        INFO = "INFO"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    contract = models.ForeignKey("Contract", on_delete=models.CASCADE, related_name="risks")
    # Risk identification
    risk_id = models.CharField(max_length=50, help_text="Unique risk identifier within this contract")
    title = models.CharField(max_length=255, help_text="Short title describing the risk")
    description = models.TextField(help_text="Detailed description of the risk")
    severity = models.CharField(
        max_length=10, choices=Severity.choices, default=Severity.MEDIUM, db_index=True
    )
    # Source
    related_clause = models.ForeignKey(
        "ContractClause", null=True, blank=True, on_delete=models.SET_NULL, related_name="risks"
    )
    related_section = models.CharField(max_length=100, blank=True, help_text="e.g., 'Section 4.2', 'Clause 12'")
    # Risk details
    risk_category = models.CharField(max_length=100, blank=True, help_text="e.g., 'Liability', 'Termination', 'Payment', 'SLA'")
    explanation = models.TextField(help_text="Why this is a risk and potential business impact")
    suggested_action = models.TextField(blank=True, help_text="Recommended mitigation or review action")
    # Status
    review_status = models.CharField(
        max_length = 20, blank=True,
        help_text="e.g., 'Pending Review', 'Mitigated', 'Accepted', 'Rejected'"
    )
    # Timestamps
    identified_at = models.DateTimeField(auto_now_add=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)
    reviewed_by = models.ForeignKey(
        User, null=True, blank=True, on_delete=models.SET_NULL, related_name="reviewed_risks"
    )


# ── ContractObligation ────────────────────────────────────────────────────

class ContractObligation(models.Model):
    """Contractual obligations extracted and converted into trackable business tasks."""

    class Meta:
        verbose_name = "Contract Obligation"
        verbose_name_plural = "Contract Obligations"
        ordering = ["-frequency", "due_date"]
        indexes = [
            models.Index(fields=["contract", "frequency"]),
            models.Index(fields=["contract", "due_date"]),
            models.Index(fields=["contract", "completion_status"]),
        ]

    def __str__(self):
        return f"Obligation {self.id} – {self.description[:80]}"

    class Frequency(models.TextChoices):
        ONE_TIME = "ONE_TIME"
        MONTHLY = "MONTHLY"
        QUARTERLY = "QUARTERLY"
        ANNUAL = "ANNUAL"
        EVENT_BASED = "EVENT_BASED"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    contract = models.ForeignKey("Contract", on_delete=models.CASCADE, related_name="obligations")
    # Obligation description
    description = models.TextField(help_text="The contractual obligation")
    # Responsible parties
    responsible_party = models.CharField(max_length=255, help_text="e.g., 'Vendor', 'Customer', 'Supplier'")
    internal_owner = models.ForeignKey(
        User, null=True, blank=True, on_delete=models.SET_NULL, related_name="owned_obligations"
    )
    # Dates
    start_date = models.DateField(null=True, blank=True, help_text "When the obligation begins")
    due_date = models.DateField(null=True, blank=True, help_text="When the obligation is due")
    # Frequency
    frequency = models.CharField(
        max_length=20, choices=Frequency.choices, default=Frequency.ONE_TIME, db_index=True
    )
    # Completion tracking
    completion_status = models.CharField(
        max_length = 20, default="PENDING", choices=[
            ("PENDING", "Pending"),
            ("IN_PROGRESS", "In Progress"),
            ("COMPLETED", "Completed"),
            ("OVERDUE", "Overdue"),
            ("WAIVED", "Waived"),
        ], db_index=True
    )
    # Evidence
    evidence_attachment = models.FileField(
        upload_to="obligations/evidence/%Y/%m/%d/",
        null=True, blank=True,
        help_text="Supporting documentation for obligation compliance"
    )
    # Reminder configuration
    reminder_configured = models.BooleanField(default=False, help_text="Whether automated reminders are enabled")
    reminder_interval_days = models.PositiveIntegerField(
        null=True, blank=True,
        help_text "How many days before the due date to send reminders"
    )
    # Escalation configuration
    escalation_configured = models.BooleanField(default=False, help_text="Whether escalation notifications are enabled")
    escalation_interval_days = models.PositiveIntegerField(
        null=True, blank=True,
        help_text "How many days after the due date to escalate"
    )
    # Timestamps
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)


# ── ContractSLA ────────────────────────────────────────────────────────────

class ContractSLA(models.Model):
    """Service Level Agreements extracted from contracts."""

    class Meta:
        verbose_name = "Contract SLA"
        verbose_name_plural = "Contract SLAs"
        ordering = ["-is_primary", "-created_at"]

    def __str__(self):
        return f"SLA – {self.metric} (Target: {self.target_value})"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    contract = models.ForeignKey("Contract", on_delete=models.CASCADE, related_name="slas")
    # SLA metric
    metric = models.CharField(max_length=100, help_text="e.g., 'Availability', 'Response Time', 'Throughput'")
    # Target value
    target_value = models.CharField(max_length=100, help_text="e.g., '99.5%', ' < 2 hours', '1000 req/s'")
    # Current performance (for comparison)
    current_value = models.CharField(max_length=100, null=True, blank=True, help_text="Latest measured performance")
    # Measurement period
    measurement_period = models.CharField(max_length=50, blank=True, help_text="e.g., 'Monthly', 'Per quarter'")
    # Penalties for non-compliance
    penalty_description = models.TextField(blank=True, help_text="What happens if SLA is violated")
    # Is this the primary SLA
    is_primary = models.BooleanField(default=True, help_text="Is this the main SLA for this contract")
    # Timestamps
    created_at = models.DateTimeField(auto_now_add=True)


# ── ContractRenewal ───────────────────────────────────────────────────────

class ContractRenewal(models.Model):
    """Renewal tracking and workflow management."""

    class Meta:
        verbose_name = "Contract Renewal"
        verbose_name_plural = "Contract Renewals"
        ordering = ["-renewal_notice_sent"]

    def __str__(self):
        return f"Renewal – {self.contract.contract_number} (Due: {self.due_date})"

    class Status(models.TextChoices):
        PENDING = "PENDING"
        RENEWAL_REQUESTED = "RENEWAL_REQUESTED"
        UNDER_REVIEW = "UNDER_REVIEW"
        NEGOTIATION = "NEGOTIATION"
        APPROVED = "APPROVED"
        REJECTED = "REJECTED"
        RENEWED = "RENEWED"
        TERMINATED = "TERMINATED"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    contract = models.ForeignKey("Contract", on_delete=models.CASCADE, related_name="renewals")
    # Renewal dates
    due_date = models.DateField(help_text="Date by which renewal decision is needed")
    # Notice periods
    notice_period_days = models.PositiveIntegerField(
        default=90, help_text "Number of days before expiry to send first notice"
    )
    # Renewal configuration
    auto_renewal = models.BooleanField(default=False, help_text="Whether the contract auto-renews")
    renewal_cost = models.DecimalField(
        max_digits=18, decimal_places=2, null=True, blank=True,
        help_text "Expected renewal cost, if known"
    )
    # Status workflow
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.PENDING, db_index=True
    )
    # Related obligations and SLAs
    related_obligations = models.ManyToManyField(
        "ContractObligation", blank=True, related_name="related_renewals"
    )
    related_slas = models.ManyToManyField(
        "ContractSLA", blank=True, related_name="related_renewals"
    )
    # Decision notes
    decision_notes = models.TextField(blank=True, help_text "Notes from the renewal decision process")
    # Timestamps
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    decided_at = models.DateTimeField(null=True, blank=True)
    decided_by = models.ForeignKey(
        User, null=True, blank=True, on_delete=models.SET_NULL, related_name="made_renewal_decisions"
    )