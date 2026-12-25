"""Invoice registration, deterministic upload parsing and extraction review."""

import hashlib
from decimal import Decimal

from django.db import IntegrityError, transaction

from documents.models import Document
from exceptions_app.models import InvoiceException
from invoices.models import DuplicateCheck, ExtractionResult, Invoice, InvoiceLine
from rule_reconciliation.models import InvoiceIdentity, RuleConfig, RuleReconciliation

from . import reconciliation_audit_service as audit
from .invoice_parser_service import DocumentParseError, parse_invoice_file
from .normalization import money, normalize_gstin, normalize_invoice_number

APPLICABLE_FIELDS = (
    'supplier_name',
    'supplier_gstin',
    'supplier_address',
    'buyer_name',
    'buyer_gstin',
    'buyer_address',
    'invoice_number',
    'invoice_date',
    'due_date',
    'po_number',
    'taxable_total',
    'cgst_total',
    'sgst_total',
    'igst_total',
    'gst_total',
    'tds_total',
    'invoice_total',
    'category',
)


class DuplicateInvoiceError(ValueError):
    def __init__(self, message, candidate_id=None):
        super().__init__(message)
        self.candidate_id = candidate_id


def get_or_create_config(tenant):
    config, _created = RuleConfig.objects.get_or_create(tenant=tenant)
    return config


def _declared_totals(data):
    """Compute a clean, self-consistent fallback so Invoice.clean() can pass."""
    taxable = money(data.get('taxable_total') or Decimal('0'))
    cgst = money(data.get('cgst_total') or Decimal('0'))
    sgst = money(data.get('sgst_total') or Decimal('0'))
    igst = money(data.get('igst_total') or Decimal('0'))
    tds = money(data.get('tds_total') or Decimal('0'))
    gst = money(data.get('gst_total')) if data.get('gst_total') is not None else money(cgst + sgst + igst)
    total = money(data.get('invoice_total')) if data.get('invoice_total') is not None else money(taxable + gst - tds)
    return {
        'taxable_total': taxable,
        'cgst_total': cgst,
        'sgst_total': sgst,
        'igst_total': igst,
        'gst_total': gst,
        'tds_total': tds,
        'invoice_total': total,
    }


def _safe_totals(data):
    """Fallback totals guaranteed to satisfy the legacy Invoice.clean() equation."""
    totals = _declared_totals(data)
    totals['invoice_total'] = money(totals['taxable_total'] + totals['gst_total'] - totals['tds_total'])
    return {key: value for key, value in totals.items() if key not in {'cgst_total', 'sgst_total', 'igst_total'}}


def _persist_declared_totals(invoice, data):
    """Persist declared amounts as-is so tax validation can flag bad arithmetic."""
    declared = _declared_totals(data)
    Invoice.objects.filter(pk=invoice.pk).update(**{
        key: value for key, value in declared.items() if key not in {'cgst_total', 'sgst_total', 'igst_total'}
    })
    invoice.refresh_from_db()


def _create_lines(invoice, lines_data):
    invoice.lines.all().delete()
    created = []
    for index, row in enumerate(lines_data or [], start=1):
        created.append(
            InvoiceLine.objects.create(
                tenant=invoice.tenant,
                invoice=invoice,
                line_no=row.get('line_no') or index,
                item_code=str(row.get('item_code') or '').strip()[:100],
                description=str(row.get('description') or '').strip()[:255] or f'Line {index}',
                hsn_sac=str(row.get('hsn_sac') or '').strip()[:20],
                quantity=row.get('quantity') or Decimal('0'),
                uom=str(row.get('uom') or '').strip()[:30],
                rate=row.get('rate') or Decimal('0'),
                taxable_value=money(row.get('taxable_value') or Decimal('0')),
                gst_rate=row.get('gst_rate') or Decimal('0'),
                gst_amount=money(row.get('gst_amount') or Decimal('0')),
                cgst_rate=row.get('cgst_rate') or Decimal('0'),
                cgst_amount=money(row.get('cgst_amount') or Decimal('0')),
                sgst_rate=row.get('sgst_rate') or Decimal('0'),
                sgst_amount=money(row.get('sgst_amount') or Decimal('0')),
                igst_rate=row.get('igst_rate') or Decimal('0'),
                igst_amount=money(row.get('igst_amount') or Decimal('0')),
                tds_amount=money(row.get('tds_amount') or Decimal('0')),
            )
        )
    return created


def _identity_values(invoice):
    checksum = invoice.document.checksum_sha256 if invoice.document_id else ''
    return {
        'supplier_gstin_normalized': normalize_gstin(invoice.supplier_gstin),
        'invoice_number_normalized': normalize_invoice_number(invoice.invoice_number),
        'invoice_date': invoice.invoice_date,
        'invoice_total': invoice.invoice_total,
        'document_checksum': checksum or '',
    }


def _save_identity(invoice):
    values = _identity_values(invoice)
    identity = InvoiceIdentity.objects.filter(invoice=invoice).first()
    if identity is None:
        identity = InvoiceIdentity(tenant=invoice.tenant, branch=invoice.branch, invoice=invoice, **values)
    else:
        for key, value in values.items():
            setattr(identity, key, value)
    try:
        with transaction.atomic():
            identity.save()
    except IntegrityError as exc:
        raise DuplicateInvoiceError(
            'An invoice with this supplier GSTIN and invoice number is already registered in this workspace.'
        ) from exc
    return identity


def _assert_no_duplicate_identity(tenant, values, exclude_invoice_id=None):
    queryset = InvoiceIdentity.objects.filter(tenant=tenant)
    if exclude_invoice_id:
        queryset = queryset.exclude(invoice_id=exclude_invoice_id)
    if values['document_checksum']:
        hit = queryset.filter(document_checksum=values['document_checksum']).first()
        if hit:
            raise DuplicateInvoiceError(
                'This document has already been registered in this workspace.', candidate_id=str(hit.invoice_id)
            )
    if values['supplier_gstin_normalized'] and values['invoice_number_normalized']:
        hit = queryset.filter(
            supplier_gstin_normalized=values['supplier_gstin_normalized'],
            invoice_number_normalized=values['invoice_number_normalized'],
        ).first()
        if hit:
            raise DuplicateInvoiceError(
                'An invoice with this supplier GSTIN and invoice number is already registered.',
                candidate_id=str(hit.invoice_id),
            )


@transaction.atomic
def register_manual_invoice(tenant, branch, actor, data):
    """Register a manually entered invoice and mark it ready for reconciliation."""
    totals = _declared_totals(data)
    invoice = Invoice(
        tenant=tenant,
        branch=branch,
        uploaded_by=actor,
        status=Invoice.Status.REVIEW_REQUIRED,
        source_channel='MANUAL',
        **_safe_totals(data),
    )
    for field in APPLICABLE_FIELDS:
        if field in data and field not in totals:
            setattr(invoice, field, data[field])
    if data.get('supplier_gstin'):
        invoice.supplier_gstin = normalize_gstin(data['supplier_gstin'])[:15]
    if data.get('vendor_id'):
        invoice.vendor_id = data['vendor_id']
    invoice.save()
    _persist_declared_totals(invoice, data)
    _create_lines(invoice, data.get('lines'))
    _assert_no_duplicate_identity(tenant, _identity_values(invoice), exclude_invoice_id=invoice.pk)
    _save_identity(invoice)
    reconciliation = RuleReconciliation.objects.create(
        tenant=tenant,
        branch=invoice.branch,
        invoice=invoice,
        status=RuleReconciliation.Status.PENDING_RECONCILIATION,
    )
    ExtractionResult.objects.create(
        tenant=tenant,
        invoice=invoice,
        provider='manual',
        output={'fields': {field: str(getattr(invoice, field, '') or '') for field in APPLICABLE_FIELDS}, 'lines': []},
        status='COMPLETED',
    )
    audit.log_action(tenant, actor, 'RULE_INVOICE_REGISTERED', invoice, {'source': 'manual'})
    return invoice, reconciliation


@transaction.atomic
def upload_invoice_file(tenant, branch, actor, file):
    """Parse PDF/XLSX deterministically, store the document and extracted values for review."""
    try:
        parsed = parse_invoice_file(file)
    except DocumentParseError as exc:
        raise ValueError(str(exc)) from exc
    file.seek(0)
    digest = hashlib.sha256(file.read()).hexdigest()
    file.seek(0)
    existing = Document.objects.filter(tenant=tenant, checksum_sha256=digest).first()
    existing_invoice = Invoice.objects.filter(tenant=tenant, document=existing).first() if existing else None

    doc = Document.objects.create(
        tenant=tenant,
        filename=(getattr(file, 'name', '') or 'invoice')[ :255],
        media_type=getattr(file, 'content_type', '') or 'application/octet-stream',
        checksum_sha256=digest,
        size_bytes=file.size,
        uploaded_by=actor,
        file=file,
    )
    fields = parsed['fields']
    invoice = Invoice(
        tenant=tenant,
        branch=branch,
        document=doc,
        uploaded_by=actor,
        status=Invoice.Status.REVIEW_REQUIRED,
        source_channel='UPLOAD',
        **_safe_totals(fields),
    )
    totals = _declared_totals(fields)
    for field in APPLICABLE_FIELDS:
        if field in fields and field not in totals:
            setattr(invoice, field, fields[field])
    if invoice.supplier_gstin:
        invoice.supplier_gstin = normalize_gstin(invoice.supplier_gstin)[:15]
    invoice.save()
    _persist_declared_totals(invoice, fields)
    _create_lines(invoice, parsed['lines'])
    if any(
        printed_key in fields and abs(money(fields[printed_key]) - totals[amount_key]) > Decimal('0.02')
        for printed_key, amount_key in (
            ('printed_invoice_total', 'invoice_total'), ('printed_taxable_total', 'taxable_total')
        )
    ):
        parsed['totals_review_version'] = invoice.version
    ExtractionResult.objects.create(
        tenant=tenant,
        invoice=invoice,
        provider=parsed['provider'],
        output=parsed,
        status='COMPLETED',
    )
    reconciliation = RuleReconciliation.objects.create(
        tenant=tenant,
        branch=invoice.branch,
        invoice=invoice,
        status=RuleReconciliation.Status.DRAFT,
        summary={'warnings': parsed.get('warnings', []), 'extraction_provider': parsed['provider']},
    )
    audit.log_upload(tenant, actor, invoice, parsed['provider'], parsed.get('warnings', []))
    if existing_invoice:
        DuplicateCheck.objects.create(
            tenant=tenant,
            invoice=invoice,
            candidate_invoice=existing_invoice,
            kind=DuplicateCheck.Kind.FILE,
            score=Decimal('1'),
            reasons=['Identical SHA-256 document checksum'],
        )
        InvoiceException.objects.create(
            tenant=tenant,
            invoice=invoice,
            code='DUPLICATE_INVOICE',
            description='This document is an exact copy of an already registered invoice.',
            expected_value=str(existing_invoice.invoice_number),
            actual_value=str(invoice.invoice_number or digest[:12]),
            severity='HIGH',
            blocking=True,
            details={'checksum': digest, 'candidate_invoice_id': str(existing_invoice.pk)},
        )
        reconciliation.status = RuleReconciliation.Status.DUPLICATE
        reconciliation.duplicate_of = existing_invoice
        reconciliation.save(update_fields=['status', 'duplicate_of', 'updated_at'])
        invoice.status = Invoice.Status.EXCEPTION
        Invoice.objects.filter(pk=invoice.pk).update(status=Invoice.Status.EXCEPTION)
    return invoice, reconciliation, parsed


@transaction.atomic
def apply_reviewed_invoice(invoice, actor, data):
    """Apply user-verified/corrected extraction values before reconciliation."""
    from invoices.policies import ensure_invoice_editable

    invoice = Invoice.objects.select_for_update().get(pk=invoice.pk, tenant_id=invoice.tenant_id)
    ensure_invoice_editable(invoice)
    reviewed_fields = sorted(key for key in data if key in APPLICABLE_FIELDS)
    defaults = {field: getattr(invoice, field) for field in ('taxable_total', 'gst_total', 'tds_total', 'invoice_total')}
    if any(field in data for field in ('cgst_total', 'sgst_total', 'igst_total')):
        defaults.pop('gst_total')
    data = {**defaults, **data}
    totals = _declared_totals(data)
    for field in APPLICABLE_FIELDS:
        if field in data:
            setattr(invoice, field, data[field])
    if 'supplier_gstin' in data and data['supplier_gstin']:
        invoice.supplier_gstin = normalize_gstin(data['supplier_gstin'])[:15]
    for key, value in totals.items():
        setattr(invoice, key, value)
    # First satisfy legacy Invoice.clean(), then persist declared (possibly wrong) math.
    safe = _safe_totals(data)
    for key, value in safe.items():
        setattr(invoice, key, value)
    invoice.version += 1
    invoice.status = Invoice.Status.REVIEW_REQUIRED
    invoice.save()
    _persist_declared_totals(invoice, data)
    if 'lines' in data:
        _create_lines(invoice, data['lines'])
    _assert_no_duplicate_identity(invoice.tenant, _identity_values(invoice), exclude_invoice_id=invoice.pk)
    _save_identity(invoice)
    reconciliation, _ = RuleReconciliation.objects.get_or_create(
        tenant=invoice.tenant,
        invoice=invoice,
        defaults={'branch': invoice.branch, 'status': RuleReconciliation.Status.PENDING_RECONCILIATION},
    )
    reconciliation.status = RuleReconciliation.Status.PENDING_RECONCILIATION
    reconciliation.approval_status = RuleReconciliation.ApprovalStatus.NOT_REQUESTED
    reconciliation.duplicate_of = None
    reconciliation.save(update_fields=['status', 'approval_status', 'duplicate_of', 'updated_at'])
    audit.log_extraction_confirmed(invoice.tenant, actor, invoice, reviewed_fields)
    return invoice, reconciliation
