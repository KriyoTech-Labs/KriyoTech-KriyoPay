"""Rules 2 & 7: Invoice identity matching and deterministic duplicate detection."""

from decimal import Decimal

from invoices.models import DuplicateCheck, Invoice
from rule_reconciliation.models import InvoiceIdentity, RuleReconciliation

from .normalization import decimal_str, normalize_gstin, normalize_invoice_number, within_tolerance
from .rule_types import check

PROCESSED_STATUSES = {
    Invoice.Status.MATCHED,
    Invoice.Status.APPROVAL_PENDING,
    Invoice.Status.APPROVED,
    Invoice.Status.PAYMENT_READY,
    Invoice.Status.EXPORTED,
}


def match_invoice_identity(invoice):
    """Rule 2: normalized invoice number, required fields, and already-processed check."""
    normalized = normalize_invoice_number(invoice.invoice_number)
    evidence = {
        'invoice_number': invoice.invoice_number,
        'invoice_number_normalized': normalized,
        'invoice_date': invoice.invoice_date.isoformat() if invoice.invoice_date else '',
        'invoice_total': decimal_str(invoice.invoice_total),
    }
    if not normalized:
        return (
            check(
                'INVOICE_MATCH',
                'FAIL',
                'Unique, non-empty invoice number',
                '(missing)',
                message='Invoice number is missing.',
                exception_code='INVOICE_NUMBER_MISSING',
                evidence=evidence,
            ),
            None,
        )
    if not invoice.invoice_date:
        return (
            check(
                'INVOICE_MATCH',
                'FAIL',
                'Invoice date',
                '(missing)',
                message='Invoice date is missing.',
                exception_code='INVOICE_DATE_MISSING',
                evidence=evidence,
            ),
            None,
        )
    if invoice.status == Invoice.Status.EXPORTED or (
        invoice.payment_status in {'PAID', 'PARTIALLY_PAID'}
    ):
        return (
            check(
                'INVOICE_MATCH',
                'FAIL',
                'Unprocessed invoice',
                f'{invoice.status} / {invoice.payment_status}',
                message='Invoice has already been processed for payment.',
                exception_code='ALREADY_PROCESSED',
                evidence=evidence,
            ),
            None,
        )
    return (
        check('INVOICE_MATCH', 'PASS', normalized, invoice.invoice_number, message='Invoice identity normalized and verified.', evidence=evidence),
        normalized,
    )


def detect_duplicates(invoice, normalized_number=None, config=None):
    """Rule 7: supplier + invoice number + date + amount + processed-state duplicate detection.

    Enforcement uses both application checks and the PostgreSQL unique partial
    constraints on ``InvoiceIdentity``. Never silently approves a suspected duplicate.
    """
    tenant = invoice.tenant
    gstin = normalize_gstin(invoice.supplier_gstin)
    normalized_number = normalized_number or normalize_invoice_number(invoice.invoice_number)
    total = Decimal(str(invoice.invoice_total or Decimal('0')))
    amount_tol = Decimal(str((config or {}).get('amount_tolerance_amount', Decimal('0.02'))))

    candidates = Invoice.objects.filter(tenant=tenant).exclude(pk=invoice.pk).select_related('document', 'vendor')
    matches = []

    for other in candidates:
        reasons = []
        other_gstin = normalize_gstin(other.supplier_gstin) or normalize_gstin(other.vendor.gstin if other.vendor_id else '')
        same_supplier = bool(gstin and other_gstin and gstin == other_gstin)
        if not same_supplier and invoice.vendor_id and other.vendor_id == invoice.vendor_id:
            same_supplier = True
        same_number = bool(normalized_number and normalize_invoice_number(other.invoice_number) == normalized_number)
        same_date = bool(invoice.invoice_date and other.invoice_date == invoice.invoice_date)
        same_amount, diff, _ = within_tolerance(total, other.invoice_total, amount_tol, Decimal('0'))
        same_file = bool(
            invoice.document_id
            and other.document_id
            and invoice.document.checksum_sha256
            and invoice.document.checksum_sha256 == other.document.checksum_sha256
        )
        if same_file:
            reasons.append('identical document checksum')
        if same_supplier and same_number:
            reasons.append('supplier GSTIN + invoice number')
        if same_supplier and same_number and same_date:
            reasons.append('invoice date')
        if same_supplier and same_number and same_amount:
            reasons.append('invoice amount')

        exact = same_file or (same_supplier and same_number and same_date and same_amount)
        near = (same_supplier and same_number) or (same_supplier and same_date and same_amount and not same_number)
        if not (exact or near):
            continue
        kind = DuplicateCheck.Kind.EXACT if exact else DuplicateCheck.Kind.NEAR
        if DuplicateCheck.objects.filter(
            tenant=tenant, invoice=invoice, candidate_invoice=other,
            decision=DuplicateCheck.Decision.NOT_DUPLICATE,
        ).exists():
            continue
        other_processed = other.status in PROCESSED_STATUSES or other.payment_status in {'PAID', 'PARTIALLY_PAID'}
        matches.append(
            {
                'invoice': other,
                'kind': kind,
                'reasons': reasons,
                'processed': other_processed,
                'amount_difference': decimal_str(diff),
            }
        )

    # Identity table check (DB-enforced uniqueness from registration/review).
    if normalized_number and gstin:
        identity = InvoiceIdentity.objects.filter(
            tenant=tenant,
            supplier_gstin_normalized=gstin,
            invoice_number_normalized=normalized_number,
        ).exclude(invoice=invoice).first()
        dismissed = identity and DuplicateCheck.objects.filter(
            tenant=tenant, invoice=invoice, candidate_invoice_id=identity.invoice_id,
            decision=DuplicateCheck.Decision.NOT_DUPLICATE,
        ).exists()
        if identity and not dismissed and not any(m['invoice'].pk == identity.invoice_id for m in matches):
            matches.append(
                {
                    'invoice': identity.invoice,
                    'kind': DuplicateCheck.Kind.EXACT,
                    'reasons': ['registered supplier/invoice-number identity'],
                    'processed': identity.invoice.status in PROCESSED_STATUSES,
                    'amount_difference': '0.00',
                }
            )

    exceptions = []
    for match in matches[:10]:
        other = match['invoice']
        DuplicateCheck.objects.get_or_create(
            tenant=tenant,
            invoice=invoice,
            candidate_invoice=other,
            kind=match['kind'],
            defaults={
                'score': Decimal('1') if match['kind'] == DuplicateCheck.Kind.EXACT else Decimal('0.90'),
                'reasons': match['reasons'],
            },
        )
        processed_label = ' (already processed)' if match['processed'] else ''
        exceptions.append(
            {
                'code': 'DUPLICATE_INVOICE',
                'description': f'Duplicate invoice detected: {", ".join(match["reasons"])}{processed_label}.',
                'expected': f'Unique invoice per supplier/number/date/amount, candidate {other.invoice_number}',
                'actual': f'{invoice.invoice_number} / {decimal_str(invoice.invoice_total)}',
                'severity': 'HIGH',
                'details': {
                    'candidate_invoice_id': str(other.pk),
                    'candidate_status': other.status,
                    'candidate_processed': match['processed'],
                    'kind': match['kind'],
                    'reasons': match['reasons'],
                },
            }
        )

    # Avoid creating duplicate OPEN/ASSIGNED exceptions on repeated runs.
    unique_exceptions = []
    seen = set()
    for item in exceptions:
        key = item['details']['candidate_invoice_id']
        if key not in seen:
            seen.add(key)
            unique_exceptions.append(item)

    status = 'FAIL' if unique_exceptions else 'PASS'
    result = check(
        'DUPLICATE_MATCH',
        status,
        'No duplicate supplier + invoice number + date + amount',
        f'{len(unique_exceptions)} candidate(s)',
        message=(
            f'{len(unique_exceptions)} duplicate candidate(s) require review; never auto-approved.'
            if unique_exceptions
            else 'No duplicate invoice detected.'
        ),
        exception_code='DUPLICATE_INVOICE' if unique_exceptions else None,
        evidence={
            'candidates': [
                {
                    'invoice_id': str(e['details']['candidate_invoice_id']),
                    'status': e['details']['candidate_status'],
                    'reasons': e['details']['reasons'],
                }
                for e in unique_exceptions
            ]
        },
    )
    return result, unique_exceptions
