from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from audit.models import AuditLog

from .models import ExtractionResult, Invoice
from .policies import ensure_invoice_editable


def invoice_extraction_provider():
    # Invoice documents currently support local rules and manual entry only.
    provider = getattr(settings, 'INVOICE_EXTRACTION_PROVIDER', 'rules')
    return 'manual' if provider == 'manual' else 'rules'


class RuleExtractionError(ValueError):
    """A user-facing failure to read the source invoice."""


def extract_rule_invoice(document):
    from rule_reconciliation.services.invoice_parser_service import DocumentParseError

    try:
        parsed = _extract_rule_invoice(document)
    except DocumentParseError as exc:
        message = str(exc)
        if message.startswith(('No selectable text found', 'Image OCR is unavailable', 'No text was detected')):
            raise RuleExtractionError(message) from exc
        raise RuleExtractionError('The invoice document could not be read. Check the file or enter its fields manually.') from exc
    if not parsed['fields'] and not parsed['lines']:
        raise RuleExtractionError('No invoice fields were recognized. Review the source and enter the fields manually.')
    return parsed


def _extract_rule_invoice(document):
    """Parse the existing source document using the deterministic invoice parser."""
    from rule_reconciliation.services.invoice_parser_service import (
        DocumentParseError,
        _clean_fields,
        _extract_amounts,
        _extract_identifiers,
        _extract_text_lines,
        parse_invoice_file,
    )

    with document.file.open('rb') as source:
        if document.media_type.startswith('image/'):
            try:
                import pytesseract
                from PIL import Image

                with Image.open(source) as image:
                    text = pytesseract.image_to_string(image)
            except (ImportError, OSError, ValueError, RuntimeError) as exc:
                raise DocumentParseError('Image OCR is unavailable. Review the invoice manually.') from exc
            if not text.strip():
                raise DocumentParseError('No text was detected in the image.')
            parsed = {
                'fields': _clean_fields({**_extract_identifiers(text), **_extract_amounts(text)}),
                'lines': _extract_text_lines(text),
                'warnings': ['Image OCR was used. Review all extracted values.'],
                'provider': 'deterministic-ocr',
            }
        else:
            parsed = parse_invoice_file(source)
    fields = parsed['fields']
    if 'gst_total' not in fields and any(key in fields for key in ('cgst_total', 'sgst_total', 'igst_total')):
        fields['gst_total'] = str(sum(Decimal(fields.get(key, '0')) for key in ('cgst_total', 'sgst_total', 'igst_total')))
    if 'invoice_total' not in fields and 'taxable_total' in fields:
        fields['invoice_total'] = str(
            Decimal(fields['taxable_total']) + Decimal(fields.get('gst_total', '0')) - Decimal(fields.get('tds_total', '0'))
        )
    # The parser uses Decimal for arithmetic. ExtractionResult.output is JSON.
    parsed['lines'] = [
        {key: str(value) if isinstance(value, Decimal) else value for key, value in line.items()}
        for line in parsed['lines']
    ]
    return parsed


def queue_invoice_extraction(invoice, actor=None):
    """Dispatch extraction after commit. Local rules run without a broker."""
    provider = invoice_extraction_provider()
    if provider == 'manual' or not invoice.document_id:
        return None

    with transaction.atomic():
        locked = Invoice.objects.select_for_update().get(id=invoice.id, tenant_id=invoice.tenant_id)
        ensure_invoice_editable(locked)
        if locked.document.tenant_id != locked.tenant_id:
            from rest_framework.exceptions import ValidationError

            raise ValidationError({'document': 'Source document must belong to this workspace.'})
        extraction = None
        if locked.status == Invoice.Status.EXTRACTING:
            active = locked.extractions.filter(status__in=['QUEUED', 'PROCESSING']).order_by('-created_at').first()
            if active:
                if active.provider == provider:
                    if provider != 'rules' or active.status == 'PROCESSING':
                        return active
                    extraction = active
                else:
                    active.status = 'FAILED'
                    active.claim_token = None
                    active.output = {'warnings': ['Extraction was replaced by the current invoice provider.']}
                    active.save(update_fields=['status', 'claim_token', 'output', 'updated_at'])

        if extraction is None:
            extraction = ExtractionResult.objects.create(
                tenant=locked.tenant,
                invoice=locked,
                provider=provider,
                status='QUEUED',
            )
        locked.status = Invoice.Status.EXTRACTING
        locked.save(update_fields=['status', 'updated_at'])
        AuditLog.objects.create(
            tenant=locked.tenant,
            actor=actor or locked.uploaded_by,
            action='EXTRACTION_QUEUED',
            object_type='Invoice',
            object_id=str(locked.id),
            metadata={'provider': invoice_extraction_provider(), 'extraction_id': str(extraction.id)},
        )
        invoice.status = locked.status

        def dispatch():
            try:
                from .tasks import extract_invoice

                if provider == 'rules':
                    extract_invoice.run(str(locked.id), str(extraction.id))
                else:
                    extract_invoice.delay(str(locked.id), str(extraction.id))
            except Exception:
                ExtractionResult.objects.filter(id=extraction.id).update(
                    status='FAILED',
                    updated_at=timezone.now(),
                    output={'warnings': ['Local invoice extraction could not start. Retry extraction or review the source manually.']},
                )
                Invoice.objects.filter(id=locked.id, status=Invoice.Status.EXTRACTING).update(
                    status=Invoice.Status.EXTRACTION_FAILED, updated_at=timezone.now()
                )
                AuditLog.objects.create(
                    tenant=locked.tenant,
                    actor=actor or locked.uploaded_by,
                    action='EXTRACTION_QUEUE_FAILED',
                    object_type='Invoice',
                    object_id=str(locked.id),
                    metadata={'extraction_id': str(extraction.id)},
                )

        transaction.on_commit(dispatch)
        return extraction


def recover_stalled_extractions():
    """Release abandoned jobs for explicit retry; fence out late worker results."""

    cutoff = timezone.now() - timedelta(seconds=settings.EXTRACTION_STALE_SECONDS)
    stale = ExtractionResult.objects.filter(status__in=['QUEUED', 'PROCESSING'], updated_at__lt=cutoff).values_list(
        'id', 'invoice_id'
    )
    recovered = 0
    for extraction_id, invoice_id in stale.iterator():
        with transaction.atomic():
            invoice = Invoice.objects.select_for_update().get(id=invoice_id)
            job = ExtractionResult.objects.select_for_update().get(id=extraction_id)
            if job.status not in {'QUEUED', 'PROCESSING'} or job.updated_at >= cutoff:
                continue
            job.status = 'FAILED'
            job.claim_token = None
            job.output = {
                'warnings': ['Extraction stopped responding. The job has been released; retry extraction to continue.'],
                'error_code': 'WORKER_STALLED',
            }
            job.save(update_fields=['status', 'claim_token', 'output', 'updated_at'])
            latest = invoice.extractions.order_by('-created_at').values_list('id', flat=True).first()
            if latest == job.id and invoice.status == Invoice.Status.EXTRACTING:
                invoice.status = Invoice.Status.EXTRACTION_FAILED
                invoice.save(update_fields=['status', 'updated_at'])
            AuditLog.objects.create(
                tenant=invoice.tenant,
                action='EXTRACTION_STALLED_RECOVERED',
                object_type='Invoice',
                object_id=str(invoice.id),
                metadata={'extraction_id': str(job.id)},
            )
            recovered += 1
    return recovered
