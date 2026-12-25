"""Deterministic rule-based invoice reconciliation models.

This module intentionally reuses the tenant's existing Invoice, InvoiceLine,
Vendor, PurchaseOrder, GRN, Document, InvoiceException and AuditLog records.
It adds only the state, rule evidence and duplicate-key tables required for
explainable, deterministic 2-way/3-way reconciliation.
"""

import uuid
from decimal import Decimal

from django.db import models
from django.db.models import Q

from accounts.models import User
from invoices.models import Invoice, InvoiceLine
from procurement.models import PurchaseOrderLine
from tenants.models import Branch, Tenant, default_branch_for


def _scope_branch(instance):
    """Mirror the tenant/branch convention used by the existing domain apps."""
    if instance.branch_id and instance.tenant_id:
        branch_tenant_id = Branch.objects.filter(pk=instance.branch_id).values_list('tenant_id', flat=True).first()
        if branch_tenant_id != instance.tenant_id:
            raise ValueError('Branch must belong to the same tenant as the record.')
    elif not instance.branch_id and instance.tenant_id:
        instance.branch = default_branch_for(instance.tenant_id)
        return {'branch'}
    return set()


class RuleConfig(models.Model):
    """Tenant-level tolerances and policy for deterministic reconciliation.

    When ``reuse_matching_setting`` is true (default), rate/quantity/tax
    tolerances fall back to the existing ``matching.MatchingSetting`` values so
    workspace matching controls remain the single source of truth.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.OneToOneField(Tenant, on_delete=models.CASCADE, related_name='rule_reconciliation_config')
    reuse_matching_setting = models.BooleanField(default=True)
    amount_tolerance_amount = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    amount_tolerance_percent = models.DecimalField(max_digits=7, decimal_places=3, default=Decimal('0.000'))
    rate_tolerance_amount = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    rate_tolerance_percent = models.DecimalField(max_digits=7, decimal_places=3, default=Decimal('0.000'))
    quantity_tolerance_amount = models.DecimalField(max_digits=18, decimal_places=6, default=Decimal('0.000000'))
    quantity_tolerance_percent = models.DecimalField(max_digits=7, decimal_places=3, default=Decimal('0.000'))
    tax_tolerance_amount = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.02'))
    tax_tolerance_percent = models.DecimalField(max_digits=7, decimal_places=3, default=Decimal('0.000'))
    allow_partial_delivery = models.BooleanField(default=True)
    allow_partial_invoicing = models.BooleanField(default=True)
    require_grn = models.BooleanField(default=True)
    require_approved_vendor = models.BooleanField(default=True)
    version = models.PositiveIntegerField(default=1)
    rules = models.JSONField(default=list, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    def effective(self):
        """Return a plain dict of effective tolerance and policy values."""
        values = {
            'amount_tolerance_amount': self.amount_tolerance_amount,
            'amount_tolerance_percent': self.amount_tolerance_percent,
            'rate_tolerance_amount': self.rate_tolerance_amount,
            'rate_tolerance_percent': self.rate_tolerance_percent,
            'quantity_tolerance_amount': self.quantity_tolerance_amount,
            'quantity_tolerance_percent': self.quantity_tolerance_percent,
            'tax_tolerance_amount': self.tax_tolerance_amount,
            'tax_tolerance_percent': self.tax_tolerance_percent,
            'allow_partial_delivery': self.allow_partial_delivery,
            'allow_partial_invoicing': self.allow_partial_invoicing,
            'require_grn': self.require_grn,
            'require_approved_vendor': self.require_approved_vendor,
        }
        if self.reuse_matching_setting:
            setting = getattr(self.tenant, 'matching_settings', None)
            if setting is not None:
                values['rate_tolerance_amount'] = max(values['rate_tolerance_amount'], setting.rate_tolerance_amount)
                values['rate_tolerance_percent'] = max(values['rate_tolerance_percent'], setting.rate_tolerance_percent)
                values['quantity_tolerance_amount'] = max(
                    values['quantity_tolerance_amount'], setting.quantity_tolerance_amount
                )
                values['quantity_tolerance_percent'] = max(
                    values['quantity_tolerance_percent'], setting.quantity_tolerance_percent
                )
                values['tax_tolerance_percent'] = max(values['tax_tolerance_percent'], setting.tax_tolerance_percent)
                values['allow_partial_delivery'] = setting.allow_partial_grn
        return values


class RuleReconciliation(models.Model):
    """Per-document reconciliation state, separate from invoice approval state.

    Supports multiple document categories (supplier invoice, freight invoice,
    fuel bill, vehicle maintenance invoice) through ``document_type``. The
    ``invoice`` field is kept for backward compatibility with supplier invoices;
    for other document categories ``document_id`` references the source record
    and ``invoice`` is left null.
    """

    class DocumentType(models.TextChoices):
        SUPPLIER_INVOICE = 'SUPPLIER_INVOICE', 'Supplier Invoice'
        FREIGHT_INVOICE = 'FREIGHT_INVOICE', 'Freight Invoice'
        FUEL_BILL = 'FUEL_BILL', 'Fuel Bill'
        MAINTENANCE_INVOICE = 'MAINTENANCE_INVOICE', 'Vehicle Maintenance Invoice'

    class Status(models.TextChoices):
        DRAFT = 'DRAFT'
        PENDING_RECONCILIATION = 'PENDING_RECONCILIATION'
        MATCHED = 'MATCHED'
        PARTIALLY_MATCHED = 'PARTIALLY_MATCHED'
        MISMATCHED = 'MISMATCHED'
        DUPLICATE = 'DUPLICATE'
        UNDER_REVIEW = 'UNDER_REVIEW'
        APPROVED = 'APPROVED'
        REJECTED = 'REJECTED'

    class ApprovalStatus(models.TextChoices):
        NOT_REQUESTED = 'NOT_REQUESTED'
        PENDING = 'PENDING'
        APPROVED = 'APPROVED'
        REJECTED = 'REJECTED'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='rule_reconciliations')
    branch = models.ForeignKey(
        Branch, null=True, blank=True, on_delete=models.PROTECT, related_name='rule_reconciliations'
    )
    document_type = models.CharField(
        max_length=40, choices=DocumentType.choices, default=DocumentType.SUPPLIER_INVOICE, db_index=True
    )
    # document_id references the source document for non-invoice categories.
    document_id = models.UUIDField(null=True, blank=True, db_index=True)
    # invoice is kept for supplier-invoice backward compatibility.
    invoice = models.ForeignKey(
        Invoice, null=True, blank=True, on_delete=models.CASCADE, related_name='rule_reconciliations'
    )
    status = models.CharField(max_length=28, choices=Status.choices, default=Status.DRAFT, db_index=True)
    approval_status = models.CharField(
        max_length=20, choices=ApprovalStatus.choices, default=ApprovalStatus.NOT_REQUESTED, db_index=True
    )
    rules_version = models.CharField(max_length=30, default='rules-1.0')
    run_number = models.PositiveIntegerField(default=0)
    last_run = models.ForeignKey('RuleRun', null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    duplicate_of = models.ForeignKey(
        Invoice, null=True, blank=True, on_delete=models.SET_NULL, related_name='rule_duplicate_of'
    )
    summary = models.JSONField(default=dict)
    approved_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    approved_at = models.DateTimeField(null=True, blank=True)
    approval_note = models.TextField(blank=True)
    rejected_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    rejected_at = models.DateTimeField(null=True, blank=True)
    rejection_reason = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=['tenant', 'document_type', 'document_id'],
                name='uniq_rule_reconciliation_document',
                condition=~models.Q(document_id__isnull=True),
            ),
            models.UniqueConstraint(
                fields=['tenant', 'invoice'],
                name='uniq_rule_reconciliation_invoice',
                condition=~models.Q(invoice__isnull=True),
            ),
        ]
        indexes = [
            models.Index(fields=['tenant', 'branch', 'status']),
            models.Index(fields=['tenant', 'status', 'updated_at']),
            models.Index(fields=['tenant', 'approval_status']),
            models.Index(fields=['tenant', 'document_type', 'document_id']),
        ]

    def save(self, *args, **kwargs):
        scope = _scope_branch(self)
        if scope and kwargs.get('update_fields') is not None:
            kwargs['update_fields'] = set(kwargs['update_fields']) | scope
        super().save(*args, **kwargs)


class RuleRun(models.Model):
    """Immutable snapshot of one reconciliation execution."""

    class Status(models.TextChoices):
        MATCHED = 'MATCHED'
        PARTIALLY_MATCHED = 'PARTIALLY_MATCHED'
        MISMATCHED = 'MISMATCHED'
        DUPLICATE = 'DUPLICATE'
        UNDER_REVIEW = 'UNDER_REVIEW'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='rule_runs')
    branch = models.ForeignKey(Branch, null=True, blank=True, on_delete=models.PROTECT, related_name='rule_runs')
    reconciliation = models.ForeignKey(RuleReconciliation, on_delete=models.CASCADE, related_name='runs')
    run_number = models.PositiveIntegerField()
    status = models.CharField(max_length=28, choices=Status.choices)
    rules_version = models.CharField(max_length=30, default='rules-1.0')
    totals = models.JSONField(default=dict)
    comparison_rows = models.JSONField(default=list)
    summary = models.JSONField(default=dict)
    config_snapshot = models.JSONField(default=dict)
    triggered_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL)
    started_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['reconciliation', 'run_number'], name='uniq_rule_reconciliation_run')
        ]
        indexes = [models.Index(fields=['tenant', 'branch', 'started_at'])]

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise ValueError('Reconciliation runs are immutable')
        scope = _scope_branch(self)
        if scope and kwargs.get('update_fields') is not None:
            kwargs['update_fields'] = set(kwargs['update_fields']) | scope
        super().save(*args, **kwargs)


class RuleResult(models.Model):
    """Outcome of one matching rule for one run (the rule-by-rule audit trail)."""

    class Status(models.TextChoices):
        PASS = 'PASS'
        FAIL = 'FAIL'
        WARN = 'WARN'
        SKIP = 'SKIP'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='rule_results')
    run = models.ForeignKey(RuleRun, on_delete=models.CASCADE, related_name='rule_results')
    rule_code = models.CharField(max_length=48)
    status = models.CharField(max_length=8, choices=Status.choices)
    severity = models.CharField(max_length=12, default='HIGH')
    expected = models.TextField(blank=True)
    actual = models.TextField(blank=True)
    difference = models.TextField(blank=True)
    tolerance = models.TextField(blank=True)
    message = models.TextField(blank=True)
    evidence = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['run', 'rule_code'], name='uniq_rule_run_code')]
        indexes = [models.Index(fields=['tenant', 'run', 'status'])]

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise ValueError('Rule results are immutable')
        super().save(*args, **kwargs)


class LineComparison(models.Model):
    """Line-level invoice / PO / GRN comparison evidence for one run."""

    class Status(models.TextChoices):
        MATCHED = 'MATCHED'
        PARTIAL = 'PARTIAL'
        MISMATCHED = 'MISMATCHED'
        MISSING_EVIDENCE = 'MISSING_EVIDENCE'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='rule_line_comparisons')
    run = models.ForeignKey(RuleRun, on_delete=models.CASCADE, related_name='line_comparisons')
    invoice_line = models.ForeignKey(InvoiceLine, null=True, blank=True, on_delete=models.SET_NULL)
    purchase_order_line = models.ForeignKey(PurchaseOrderLine, null=True, blank=True, on_delete=models.SET_NULL)
    grn_line_ids = models.JSONField(default=list)
    status = models.CharField(max_length=20, choices=Status.choices)
    values = models.JSONField(default=dict)
    exceptions = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [models.Index(fields=['tenant', 'run', 'status'])]

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise ValueError('Line comparisons are immutable')
        super().save(*args, **kwargs)


class InvoiceIdentity(models.Model):
    """Deterministic duplicate-prevention keys enforced by PostgreSQL.

    Only invoices registered through this module receive an identity row, so
    historical invoices are never blocked by legacy duplicate data.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name='invoice_identities')
    branch = models.ForeignKey(Branch, null=True, blank=True, on_delete=models.PROTECT, related_name='invoice_identities')
    invoice = models.OneToOneField(Invoice, on_delete=models.CASCADE, related_name='rule_identity')
    supplier_gstin_normalized = models.CharField(max_length=15, blank=True)
    invoice_number_normalized = models.CharField(max_length=100, blank=True)
    invoice_date = models.DateField(null=True, blank=True)
    invoice_total = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    document_checksum = models.CharField(max_length=64, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=['tenant', 'supplier_gstin_normalized', 'invoice_number_normalized'],
                condition=~Q(supplier_gstin_normalized='') & ~Q(invoice_number_normalized=''),
                name='uniq_rule_invoice_supplier_number',
            ),
            models.UniqueConstraint(
                fields=['tenant', 'document_checksum'],
                condition=~Q(document_checksum=''),
                name='uniq_rule_invoice_document_checksum',
            ),
        ]
        indexes = [
            models.Index(fields=['tenant', 'supplier_gstin_normalized', 'invoice_number_normalized']),
            models.Index(fields=['tenant', 'document_checksum']),
        ]

    def save(self, *args, **kwargs):
        scope = _scope_branch(self)
        if scope and kwargs.get('update_fields') is not None:
            kwargs['update_fields'] = set(kwargs['update_fields']) | scope
        super().save(*args, **kwargs)
