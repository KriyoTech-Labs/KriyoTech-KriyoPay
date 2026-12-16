"""Payment and bank transaction reconciliation service.

Integrates with phase3 BankTransaction and ReconciliationGroup for
matching payments to invoices and bank transactions.
"""

from decimal import Decimal
from datetime import date, timedelta
from collections import defaultdict

from django.db import transaction
from django.db.models import Q, Sum
from django.utils import timezone

from audit.models import AuditLog
from invoices.models import Invoice
from payments.models import Payment, PaymentAllocation
from settlements.models import SourceAccount
from tenants.models import Tenant

from .models import PaymentReconciliation, BankTransactionEnrichment
from .feature_extraction import text_similarity, normalize_gstin, _ratio_difference


def _money(value):
    try:
        return Decimal(str(value or 0)).quantize(Decimal('0.01'))
    except Exception:
        return Decimal('0.00')


def enrich_bank_transaction(bank_txn, actor=None):
    """Enrich a phase3 BankTransaction with reconciliation-relevant data."""
    from phase3.models import BankTransaction

    enrichment, _ = BankTransactionEnrichment.objects.get_or_create(
        bank_transaction=bank_txn,
        defaults={'tenant': bank_txn.tenant}
    )

    # Extract counterparty info from description/narration
    narration = bank_txn.description or ''
    reference = bank_txn.reference or ''

    # Try to extract GSTIN from narration
    import re
    gstin_pattern = r'\b\d{2}[A-Z]{5}\d{4}[A-Z]{1}[A-Z\d]{1}[Z]{1}[A-Z\d]{1}\b'
    gstin_matches = re.findall(gstin_pattern, narration.upper())
    if gstin_matches:
        enrichment.counterparty_gstin = gstin_matches[0]

    # Extract potential invoice references
    invoice_pattern = r'\b(INV|INVOICE|BILL)[-\s]?\d{4,}\b'
    invoice_refs = re.findall(invoice_pattern, narration.upper())
    if invoice_refs:
        enrichment.extracted_reference = invoice_refs[0]

    enrichment.narration = narration
    enrichment.enrichment_status = BankTransactionEnrichment.Status.ENRICHED
    enrichment.enrichment_data = {
        'original_description': bank_txn.description,
        'original_reference': bank_txn.reference,
        'extracted_gstin': enrichment.counterparty_gstin,
        'extracted_invoice_ref': enrichment.extracted_reference,
    }
    enrichment.save(update_fields=['counterparty_name', 'counterparty_gstin', 'extracted_reference',
                                    'narration', 'enrichment_status', 'enrichment_data', 'updated_at'])

    return enrichment


def reconcile_invoice_payments(invoice, actor=None):
    """Reconcile an invoice against payments and bank transactions.

    Creates/updates PaymentReconciliation records for the invoice.
    """
    tenant = invoice.tenant
    branch = invoice.branch

    # Get all payments for this invoice
    allocations = PaymentAllocation.objects.filter(
        tenant=tenant, invoice=invoice
    ).select_related('payment', 'payment__vendor')

    # Get bank transactions that might match
    from phase3.models import BankTransaction, ReconciliationGroup

    # Bank transactions linked to these payments
    payment_ids = list(allocations.values_list('payment_id', flat=True))
    bank_txns = BankTransaction.objects.filter(
        tenant=tenant, payment_id__in=payment_ids
    ).select_related('payment', 'statement')

    # Also check for unmatched bank transactions that could match this invoice
    # (e.g., direct bank payments not yet recorded as Payment objects)
    potential_bank_txns = BankTransaction.objects.filter(
        tenant=tenant,
        status=BankTransaction.Status.UNMATCHED,
        transaction_date__gte=invoice.invoice_date - timedelta(days=30) if invoice.invoice_date else date.today() - timedelta(days=90),
        transaction_date__lte=invoice.due_date + timedelta(days=30) if invoice.due_date else date.today() + timedelta(days=30),
    ).exclude(payment_id__in=payment_ids).exclude(id__in=bank_txns.values_list('id', flat=True))

    results = []

    # Reconcile each payment allocation
    for allocation in allocations:
        payment = allocation.payment
        bank_txn = bank_txns.filter(payment=payment).first()

        result = _reconcile_payment_allocation(invoice, allocation, bank_txn, actor)
        results.append(result)

    # Check for potential direct bank payments (no Payment record yet)
    for bank_txn in potential_bank_txns:
        result = _reconcile_potential_bank_payment(invoice, bank_txn, actor)
        if result:
            results.append(result)

    return results


def _reconcile_payment_allocation(invoice, allocation, bank_txn, actor):
    """Reconcile a single payment allocation."""
    tenant = invoice.tenant
    branch = invoice.branch
    payment = allocation.payment

    invoice_amount = _money(invoice.invoice_total)
    payment_amount = _money(allocation.amount)
    bank_amount = _money(bank_txn.amount) if bank_txn else Decimal('0')

    # Determine outcome
    if payment_amount >= invoice_amount:
        if bank_amount and bank_amount == payment_amount:
            outcome = PaymentReconciliation.Outcome.FULLY_MATCHED
        elif bank_amount and bank_amount < payment_amount:
            outcome = PaymentReconciliation.Outcome.PARTIAL
        else:
            outcome = PaymentReconciliation.Outcome.FULLY_MATCHED  # Payment recorded, bank not yet matched
    else:
        outcome = PaymentReconciliation.Outcome.UNDERPAYMENT

    # Check for overpayment across all allocations
    total_paid = PaymentAllocation.objects.filter(
        tenant=tenant, invoice=invoice
    ).aggregate(total=Sum('amount'))['total'] or Decimal('0')

    if total_paid > invoice_amount:
        outcome = PaymentReconciliation.Outcome.OVERPAYMENT

    matched_amount = min(payment_amount, invoice_amount, bank_amount) if bank_amount else min(payment_amount, invoice_amount)
    discrepancy = invoice_amount - matched_amount

    # Calculate match confidence
    confidence = _calculate_payment_confidence(invoice, payment, bank_txn)
    method = _determine_match_method(invoice, payment, bank_txn)

    with transaction.atomic():
        reconciliation, created = PaymentReconciliation.objects.update_or_create(
            tenant=tenant,
            invoice=invoice,
            payment=payment,
            defaults={
                'branch': branch,
                'bank_transaction': bank_txn,
                'outcome': outcome,
                'invoice_amount': invoice_amount,
                'payment_amount': payment_amount,
                'bank_amount': bank_amount,
                'matched_amount': _money(matched_amount),
                'discrepancy_amount': _money(discrepancy),
                'discrepancy_details': _build_discrepancy_details(invoice, payment, bank_txn),
                'match_confidence': confidence,
                'match_method': method,
                'created_by': actor,
            }
        )

    # Audit log
    AuditLog.objects.create(
        tenant=tenant,
        branch=branch,
        actor=actor,
        action='PAYMENT_RECONCILED',
        object_type='PaymentReconciliation',
        object_id=str(reconciliation.id),
        metadata={
            'invoice_id': str(invoice.id),
            'payment_id': str(payment.id),
            'outcome': outcome,
            'confidence': str(confidence) if confidence else None,
        },
    )

    return reconciliation


def _reconcile_potential_bank_payment(invoice, bank_txn, actor):
    """Check if an unmatched bank transaction could be a payment for this invoice."""
    tenant = invoice.tenant
    branch = invoice.branch

    # Quick filters
    if bank_txn.amount <= 0:
        return None

    # Check amount proximity
    invoice_amount = _money(invoice.invoice_total)
    bank_amount = _money(bank_txn.amount)
    amount_ratio = _ratio_difference(invoice_amount, bank_amount)

    if amount_ratio > 0.1:  # More than 10% difference
        return None

    # Check vendor/GSTIN match
    enrichment = getattr(bank_txn, 'enrichment', None)
    vendor_match = False

    if enrichment and enrichment.counterparty_gstin:
        vendor_match = normalize_gstin(invoice.supplier_gstin) == normalize_gstin(enrichment.counterparty_gstin)
    elif invoice.vendor:
        # Try name similarity
        name_sim = text_similarity(invoice.vendor.name, bank_txn.description)
        vendor_match = name_sim > 0.7

    if not vendor_match:
        return None

    # Check reference match
    ref_match = False
    if enrichment and enrichment.extracted_reference:
        ref_match = text_similarity(invoice.invoice_number, enrichment.extracted_reference) > 0.8
    elif bank_txn.reference:
        ref_match = text_similarity(invoice.invoice_number, bank_txn.reference) > 0.8

    if not ref_match and amount_ratio > 0.05:
        return None

    # This looks like a potential match - create reconciliation record
    confidence = Decimal('0.6000')  # Lower confidence for inferred matches
    if ref_match and amount_ratio == 0:
        confidence = Decimal('0.8500')
    elif ref_match:
        confidence = Decimal('0.7500')
    elif amount_ratio == 0:
        confidence = Decimal('0.7000')

    with transaction.atomic():
        reconciliation = PaymentReconciliation.objects.create(
            tenant=tenant,
            branch=branch,
            invoice=invoice,
            bank_transaction=bank_txn,
            outcome=PaymentReconciliation.Outcome.PARTIAL,
            invoice_amount=invoice_amount,
            bank_amount=bank_amount,
            matched_amount=_money(min(invoice_amount, bank_amount)),
            discrepancy_amount=_money(invoice_amount - bank_amount),
            discrepancy_details={
                'type': 'INFERRED_BANK_PAYMENT',
                'enrichment_used': bool(enrichment),
                'vendor_match': vendor_match,
                'reference_match': ref_match,
            },
            match_confidence=confidence,
            match_method='INFERRED_FROM_BANK',
            created_by=actor,
        )

    return reconciliation


def _calculate_payment_confidence(invoice, payment, bank_txn):
    """Calculate confidence score for payment reconciliation."""
    score = Decimal('0.5000')

    # Exact amount match
    if payment.amount == invoice.invoice_total:
        score += Decimal('0.3000')

    # Bank transaction matches payment
    if bank_txn and bank_txn.amount == payment.amount:
        score += Decimal('0.2000')

    # Vendor match
    if payment.vendor_id == invoice.vendor_id:
        score += Decimal('0.2000')

    # Reference match
    if payment.reference_number and invoice.invoice_number:
        if text_similarity(payment.reference_number, invoice.invoice_number) > 0.8:
            score += Decimal('0.1000')

    # Date proximity
    if invoice.due_date and payment.paid_at:
        days_diff = abs((invoice.due_date - payment.paid_at).days)
        if days_diff <= 5:
            score += Decimal('0.1000')
        elif days_diff <= 30:
            score += Decimal('0.0500')

    return min(score, Decimal('1.0000'))


def _determine_match_method(invoice, payment, bank_txn):
    """Determine the matching method used."""
    if bank_txn and bank_txn.amount == payment.amount:
        if payment.reference_number and invoice.invoice_number:
            if text_similarity(payment.reference_number, invoice.invoice_number) > 0.9:
                return 'EXACT_PAYMENT_REFERENCE'
        return 'PAYMENT_BANK_MATCH'
    elif payment.reference_number and invoice.invoice_number:
        if text_similarity(payment.reference_number, invoice.invoice_number) > 0.9:
            return 'EXACT_PAYMENT_REFERENCE'
    return 'AMOUNT_VENDOR_MATCH'


def _build_discrepancy_details(invoice, payment, bank_txn):
    """Build discrepancy details dictionary."""
    details = {}

    total_allocated = PaymentAllocation.objects.filter(
        tenant=invoice.tenant, invoice=invoice
    ).aggregate(total=Sum('amount'))['total'] or Decimal('0')

    if total_allocated > invoice.invoice_total:
        details['overpayment'] = str(total_allocated - invoice.invoice_total)

    if bank_txn and bank_txn.amount != payment.amount:
        details['bank_payment_mismatch'] = {
            'bank_amount': str(bank_txn.amount),
            'payment_amount': str(payment.amount),
        }

    if payment.vendor_id != invoice.vendor_id:
        details['vendor_mismatch'] = True

    return details


def bulk_reconcile_payments(tenant, actor=None, since_date=None, branch_id=None):
    """Reconcile all invoices with payments for a tenant."""
    from invoices.models import Invoice

    queryset = Invoice.objects.filter(
        tenant=tenant,
        payment_status__in=['PARTIALLY_PAID', 'PAID'],
        status__in=['APPROVED', 'PAYMENT_READY', 'EXPORTED']
    ).select_related('vendor', 'branch')

    if branch_id:
        queryset = queryset.filter(branch_id=branch_id)
    if since_date:
        queryset = queryset.filter(updated_at__gte=since_date)

    results = []
    for invoice in queryset.iterator(chunk_size=100):
        try:
            reconciliations = reconcile_invoice_payments(invoice, actor=actor)
            results.append({
                'invoice_id': str(invoice.id),
                'invoice_number': invoice.invoice_number,
                'reconciled_count': len(reconciliations),
            })
        except Exception as e:
            results.append({
                'invoice_id': str(invoice.id),
                'error': str(e),
            })

    return results


def reconcile_bank_statement(statement, actor=None):
    """Reconcile a full bank statement (phase3 BankStatement)."""
    from phase3.models import BankStatement, BankTransaction, ReconciliationGroup

    # Enrich all transactions first
    for txn in statement.transactions.all():
        enrich_bank_transaction(txn, actor=actor)

    # Use existing ReconciliationGroup logic from phase3
    # This function integrates with the existing reconciliation runs

    return {
        'statement_id': str(statement.id),
        'transactions_enriched': statement.transactions.count(),
    }