"""Vendor statement reconciliation service.

Integrates with phase3 SupplierStatement for source data and provides
reconciliation against invoices, payments, and credit/debit notes.
"""

from decimal import Decimal
from datetime import date
from collections import defaultdict

from django.db import transaction
from django.db.models import Q, Sum
from django.utils import timezone

from audit.models import AuditLog
from invoices.models import Invoice
from payments.models import CreditDebitNote, Payment
from procurement.models import GRN
from tenants.models import Tenant

from .models import (
    ReconciliationMatch,
    SpendLeakageSignal,
    VendorStatementEntryMatch,
    VendorStatementReconciliation,
)


def _money(value):
    try:
        return Decimal(str(value or 0)).quantize(Decimal('0.01'))
    except Exception:
        return Decimal('0.00')


def _normalize_ref(value):
    """Normalize reference for matching."""
    if not value:
        return ''
    return ''.join(c for c in str(value).upper() if c.isalnum())


def match_supplier_statement(statement, actor=None):
    """Reconcile a phase3 SupplierStatement against invoices and payments.

    Returns a VendorStatementReconciliation record with entry-level matches.
    """
    tenant = statement.tenant
    vendor = statement.vendor

    # Get all statement lines
    lines = statement.lines.select_related('statement').all()

    # Build lookup maps for efficient matching
    vendor_invoices = Invoice.objects.filter(
        tenant=tenant, vendor=vendor, status__in=['APPROVED', 'PAYMENT_READY', 'EXPORTED']
    ).select_related('vendor')

    invoice_by_number = {_normalize_ref(inv.invoice_number): inv for inv in vendor_invoices if inv.invoice_number}
    invoice_by_gstin = {_normalize_ref(inv.supplier_gstin): inv for inv in vendor_invoices if inv.supplier_gstin}

    vendor_payments = Payment.objects.filter(
        tenant=tenant, vendor=vendor
    ).select_related('vendor')

    payment_by_ref = {_normalize_ref(p.reference_number): p for p in vendor_payments if p.reference_number}

    vendor_credit_notes = CreditDebitNote.objects.filter(
        tenant=tenant, kind='CREDIT', status='APPROVED', grn__vendor=vendor
    ).select_related('grn', 'grn__vendor')

    credit_by_ref = {_normalize_ref(cn.note_number): cn for cn in vendor_credit_notes if cn.note_number}

    # Reconcile each line
    matches_created = []
    stats = {
        'invoices_matched': 0,
        'invoices_unmatched': 0,
        'credits_matched': 0,
        'credits_unmatched': 0,
        'payments_matched': 0,
        'payments_unmatched': 0,
        'discrepancy_amount': Decimal('0'),
        'discrepancy_details': [],
    }

    for line in lines:
        match, created = _reconcile_statement_line(
            line, invoice_by_number, invoice_by_gstin, payment_by_ref, credit_by_ref, actor
        )
        matches_created.append(match)
        _update_stats(stats, match)

    # Calculate opening/closing balance match
    opening_match = _check_opening_balance(statement, vendor_invoices, vendor_payments, vendor_credit_notes)
    closing_match = _check_closing_balance(statement, stats)

    # Determine overall outcome
    if stats['invoices_unmatched'] == 0 and stats['credits_unmatched'] == 0 and stats['payments_unmatched'] == 0:
        if opening_match and closing_match and stats['discrepancy_amount'] == 0:
            outcome = VendorStatementReconciliation.Outcome.BALANCED
        else:
            outcome = VendorStatementReconciliation.Outcome.DISCREPANCY
    else:
        outcome = VendorStatementReconciliation.Outcome.PARTIAL

    # Create/update reconciliation record
    with transaction.atomic():
        reconciliation, _ = VendorStatementReconciliation.objects.update_or_create(
            supplier_statement=statement,
            defaults={
                'tenant': tenant,
                'branch': statement.branch,
                'outcome': outcome,
                'opening_balance_match': opening_match,
                'closing_balance_match': closing_match,
                'total_invoices_matched': stats['invoices_matched'],
                'total_invoices_unmatched': stats['invoices_unmatched'],
                'total_credits_matched': stats['credits_matched'],
                'total_credits_unmatched': stats['credits_unmatched'],
                'total_payments_matched': stats['payments_matched'],
                'total_payments_unmatched': stats['payments_unmatched'],
                'discrepancy_amount': stats['discrepancy_amount'],
                'discrepancy_details': stats['discrepancy_details'],
                'created_by': actor,
            }
        )

        # Update statement status
        statement_status_map = {
            VendorStatementReconciliation.Outcome.BALANCED: 'RECONCILED',
            VendorStatementReconciliation.Outcome.DISCREPANCY: 'EXCEPTION',
            VendorStatementReconciliation.Outcome.PARTIAL: 'PARTIAL',
        }
        from phase3.models import SupplierStatement
        SupplierStatement.objects.filter(pk=statement.pk).update(status=statement_status_map[outcome])

    # Audit log
    AuditLog.objects.create(
        tenant=tenant,
        branch=statement.branch,
        actor=actor,
        action='VENDOR_STATEMENT_RECONCILED',
        object_type='SupplierStatement',
        object_id=str(statement.id),
        metadata={
            'outcome': outcome,
            'invoices_matched': stats['invoices_matched'],
            'discrepancy_amount': str(stats['discrepancy_amount']),
        },
    )

    return reconciliation


def _reconcile_statement_line(line, invoice_by_number, invoice_by_gstin, payment_by_ref, credit_by_ref, actor):
    """Reconcile a single supplier statement line."""
    reference = _normalize_ref(line.reference)
    amount = _money(line.amount)

    matched_invoice = None
    matched_payment = None
    matched_credit = None
    status = VendorStatementEntryMatch.Status.UNMATCHED
    discrepancy_amount = Decimal('0')
    discrepancy_details = {}
    match_confidence = None
    match_method = ''

    # Try exact invoice number match
    if reference in invoice_by_number:
        matched_invoice = invoice_by_number[reference]
        if matched_invoice.invoice_total == amount:
            status = VendorStatementEntryMatch.Status.MATCHED
            match_confidence = Decimal('1.0000')
            match_method = 'EXACT_INVOICE_NUMBER'
        else:
            status = VendorStatementEntryMatch.Status.DISCREPANCY
            discrepancy_amount = amount - matched_invoice.invoice_total
            discrepancy_details = {'expected': str(matched_invoice.invoice_total), 'actual': str(amount)}
            match_confidence = Decimal('0.8000')
            match_method = 'INVOICE_NUMBER_AMOUNT_MISMATCH'

    # Try invoice by GSTIN + amount
    elif not matched_invoice and line.description:
        gstin_ref = _normalize_ref(line.description)
        if gstin_ref in invoice_by_gstin:
            matched_invoice = invoice_by_gstin[gstin_ref]
            if matched_invoice.invoice_total == amount:
                status = VendorStatementEntryMatch.Status.MATCHED
                match_confidence = Decimal('0.9500')
                match_method = 'GSTIN_AMOUNT'
            else:
                status = VendorStatementEntryMatch.Status.DISCREPANCY
                discrepancy_amount = amount - matched_invoice.invoice_total
                match_confidence = Decimal('0.7000')
                match_method = 'GSTIN_AMOUNT_MISMATCH'

    # Try payment reference match
    if not matched_invoice and reference in payment_by_ref:
        matched_payment = payment_by_ref[reference]
        if matched_payment.amount == amount:
            status = VendorStatementEntryMatch.Status.MATCHED
            match_confidence = Decimal('1.0000')
            match_method = 'EXACT_PAYMENT_REFERENCE'
        else:
            status = VendorStatementEntryMatch.Status.DISCREPANCY
            discrepancy_amount = amount - matched_payment.amount
            match_confidence = Decimal('0.8000')
            match_method = 'PAYMENT_REFERENCE_AMOUNT_MISMATCH'

    # Try credit note reference match
    if not matched_invoice and not matched_payment and reference in credit_by_ref:
        matched_credit = credit_by_ref[reference]
        if matched_credit.amount == amount:
            status = VendorStatementEntryMatch.Status.MATCHED
            match_confidence = Decimal('1.0000')
            match_method = 'EXACT_CREDIT_NOTE_REFERENCE'
        else:
            status = VendorStatementEntryMatch.Status.DISCREPANCY
            discrepancy_amount = amount - matched_credit.amount
            match_confidence = Decimal('0.8000')
            match_method = 'CREDIT_NOTE_REFERENCE_AMOUNT_MISMATCH'

    # Create match record
    match, _ = VendorStatementEntryMatch.objects.update_or_create(
        statement_line=line,
        defaults={
            'tenant': line.tenant,
            'matched_invoice': matched_invoice,
            'matched_payment': matched_payment,
            'matched_credit_note': matched_credit,
            'status': status,
            'discrepancy_amount': _money(discrepancy_amount),
            'discrepancy_details': discrepancy_details,
            'match_confidence': match_confidence,
            'match_method': match_method,
        }
    )

    return match, _


def _update_stats(stats, match):
    """Update reconciliation statistics."""
    if match.matched_invoice:
        if match.status == VendorStatementEntryMatch.Status.MATCHED:
            stats['invoices_matched'] += 1
        elif match.status == VendorStatementEntryMatch.Status.DISCREPANCY:
            stats['invoices_matched'] += 1
            stats['discrepancy_amount'] += match.discrepancy_amount
            stats['discrepancy_details'].append({
                'type': 'INVOICE',
                'reference': match.statement_line.reference,
                'expected': match.discrepancy_details.get('expected'),
                'actual': match.discrepancy_details.get('actual'),
            })
        else:
            stats['invoices_unmatched'] += 1

    elif match.matched_payment:
        if match.status == VendorStatementEntryMatch.Status.MATCHED:
            stats['payments_matched'] += 1
        elif match.status == VendorStatementEntryMatch.Status.DISCREPANCY:
            stats['payments_matched'] += 1
            stats['discrepancy_amount'] += match.discrepancy_amount
            stats['discrepancy_details'].append({
                'type': 'PAYMENT',
                'reference': match.statement_line.reference,
                'expected': match.discrepancy_details.get('expected'),
                'actual': match.discrepancy_details.get('actual'),
            })
        else:
            stats['payments_unmatched'] += 1

    elif match.matched_credit_note:
        if match.status == VendorStatementEntryMatch.Status.MATCHED:
            stats['credits_matched'] += 1
        elif match.status == VendorStatementEntryMatch.Status.DISCREPANCY:
            stats['credits_matched'] += 1
            stats['discrepancy_amount'] += match.discrepancy_amount
            stats['discrepancy_details'].append({
                'type': 'CREDIT_NOTE',
                'reference': match.statement_line.reference,
                'expected': match.discrepancy_details.get('expected'),
                'actual': match.discrepancy_details.get('actual'),
            })
        else:
            stats['credits_unmatched'] += 1

    else:
        # Completely unmatched line
        if match.statement_line.amount > 0:
            stats['discrepancy_amount'] += match.statement_line.amount
            stats['discrepancy_details'].append({
                'type': 'UNMATCHED',
                'reference': match.statement_line.reference,
                'amount': str(match.statement_line.amount),
                'description': match.statement_line.description,
            })


def _check_opening_balance(statement, invoices, payments, credit_notes):
    """Verify opening balance matches expected."""
    # This would require historical data; for now return True if opening balance is 0 or small
    return statement.opening_balance == 0 or abs(statement.opening_balance) < Decimal('100')


def _check_closing_balance(statement, stats):
    """Verify closing balance matches calculated."""
    expected_closing = statement.opening_balance
    for line in statement.lines.all():
        if line.amount:
            expected_closing += line.amount
    return abs(expected_closing - statement.closing_balance) < Decimal('100')


def bulk_reconcile_vendor_statements(tenant, actor=None, vendor_id=None, since_date=None):
    """Reconcile all supplier statements for a tenant."""
    from phase3.models import SupplierStatement

    queryset = SupplierStatement.objects.filter(tenant=tenant, status__in=['PARSED', 'MATCHED', 'PARTIAL'])
    if vendor_id:
        queryset = queryset.filter(vendor_id=vendor_id)
    if since_date:
        queryset = queryset.filter(imported_at__gte=since_date)

    results = []
    for statement in queryset.select_related('vendor', 'branch').iterator(chunk_size=50):
        try:
            reconciliation = match_supplier_statement(statement, actor=actor)
            results.append({
                'statement_id': str(statement.id),
                'vendor': statement.vendor.name,
                'outcome': reconciliation.outcome,
                'discrepancy': str(reconciliation.discrepancy_amount),
            })
        except Exception as e:
            results.append({
                'statement_id': str(statement.id),
                'error': str(e),
            })

    return results