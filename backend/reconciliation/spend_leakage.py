"""Spend leakage detection.

Confirmed signals are derived from blocking accounting exceptions. Potential
signals are review indicators only; they never label a vendor or transaction
as fraudulent.
"""

from decimal import Decimal

from django.db.models import Count

from exceptions_app.models import InvoiceException
from invoices.models import DuplicateCheck, Invoice
from payments.models import CreditDebitNote

from .models import SpendLeakageSignal

CONFIRMED_CODES = {
    'DUPLICATE_INVOICE': 'DUPLICATE_BILLING',
    'RATE_VARIANCE': 'PRICE_VARIANCE',
    'QTY_OVER_INVOICE': 'EXCESS_QUANTITY',
    'TAX_MISMATCH': 'TAX_CALCULATION_ERROR',
}


def _money(value):
    try:
        return Decimal(str(value or 0)).quantize(Decimal('0.01'))
    except Exception:
        return Decimal('0.00')


def _po_total(invoice):
    if not invoice.po_number or not invoice.vendor_id:
        return None
    from procurement.models import PurchaseOrder

    po = (
        PurchaseOrder.objects.filter(tenant_id=invoice.tenant_id, vendor_id=invoice.vendor_id, number=invoice.po_number)
        .order_by('-revision')
        .first()
    )
    if not po:
        return None
    return sum(
        ((line.quantity * line.rate) * (Decimal('1') + line.gst_rate / Decimal('100')) for line in po.lines.all()),
        Decimal('0'),
    )


def _record(tenant, invoice, code, classification, amount, evidence):
    signal = SpendLeakageSignal.objects.filter(tenant=tenant, invoice=invoice, code=code).first()
    if signal is None:
        return SpendLeakageSignal.objects.create(
            tenant=tenant,
            invoice=invoice,
            code=code,
            classification=classification,
            amount=_money(amount),
            evidence=evidence,
            status=SpendLeakageSignal.Status.OPEN,
        )
    changed = evidence.get('revision') != (signal.evidence or {}).get('revision')
    if changed and signal.status in {
        SpendLeakageSignal.Status.DISMISSED,
        SpendLeakageSignal.Status.RESOLVED,
    }:
        signal.status = SpendLeakageSignal.Status.OPEN
    signal.classification = classification
    signal.amount = _money(amount)
    signal.evidence = evidence
    signal.save(update_fields=['classification', 'amount', 'evidence', 'status', 'updated_at'])
    return signal


def evaluate_invoice(invoice):
    """Evaluate one tenant invoice and persist deduplicated leakage signals."""

    tenant = invoice.tenant
    po_total = _po_total(invoice)
    overbilling = max(Decimal('0'), invoice.invoice_total - po_total) if po_total is not None else Decimal('0')
    signals = []

    for exception in invoice.exceptions.filter(status__in=['OPEN', 'ASSIGNED'], blocking=True):
        code = CONFIRMED_CODES.get(exception.code)
        if not code:
            continue
        amount = invoice.invoice_total if exception.code == 'DUPLICATE_INVOICE' else overbilling
        signals.append(
            _record(
                tenant,
                invoice,
                code,
                SpendLeakageSignal.Classification.CONFIRMED,
                amount,
                {
                    'revision': str(exception.id),
                    'exception_code': exception.code,
                    'exception_id': str(exception.id),
                    'invoice_total': str(invoice.invoice_total),
                    'po_total': str(po_total) if po_total is not None else None,
                    'basis': 'Blocking accounting rule outcome',
                },
            )
        )

    pending_duplicates = invoice.duplicate_checks.filter(decision=DuplicateCheck.Decision.PENDING)
    if pending_duplicates.exists():
        signals.append(
            _record(
                tenant,
                invoice,
                'POTENTIAL_DUPLICATE',
                SpendLeakageSignal.Classification.POTENTIAL,
                invoice.invoice_total,
                {
                    'revision': f"pending:{pending_duplicates.count()}",
                    'duplicate_checks': [str(row.id) for row in pending_duplicates[:10]],
                    'basis': 'Unreviewed duplicate candidate',
                },
            )
        )

    if invoice.vendor_id and invoice.invoice_number:
        repeated = (
            Invoice.objects.filter(tenant=tenant, vendor_id=invoice.vendor_id, invoice_number=invoice.invoice_number)
            .exclude(pk=invoice.pk)
            .count()
        )
        if repeated:
            signals.append(
                _record(
                    tenant,
                    invoice,
                    'REPEATED_REFERENCE',
                    SpendLeakageSignal.Classification.POTENTIAL,
                    invoice.invoice_total,
                    {
                        'revision': f'repeated:{repeated}',
                        'matching_invoice_count': repeated,
                        'basis': 'Same vendor and invoice number used by another invoice',
                    },
                )
            )

    unmatched_notes = CreditDebitNote.objects.filter(
        tenant=tenant, kind='CREDIT', status='APPROVED', invoice__isnull=True,
        grn__vendor_id=invoice.vendor_id,
    )
    if unmatched_notes.exists():
        amount = sum((_money(note.amount) for note in unmatched_notes[:100]), Decimal('0'))
        signals.append(
            _record(
                tenant,
                invoice,
                'UNMATCHED_CREDIT_NOTE',
                SpendLeakageSignal.Classification.POTENTIAL,
                amount,
                {
                    'revision': f'notes:{unmatched_notes.count()}',
                    'credit_note_count': unmatched_notes.count(),
                    'basis': 'Approved credit note is not linked to an invoice',
                },
            )
        )

    return signals


def refresh_signals(tenant, invoices=None):
    queryset = invoices if invoices is not None else Invoice.objects.filter(tenant=tenant)
    results = []
    for invoice in queryset.select_related('vendor').only('id', 'tenant_id', 'vendor_id', 'invoice_number', 'invoice_total')[:1000]:
        results.extend(evaluate_invoice(invoice))
    return results
