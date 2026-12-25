import logging
import re
import uuid
from datetime import timedelta
from decimal import Decimal, InvalidOperation

from celery import shared_task
from django.conf import settings
from django.core.mail import send_mail
from django.db import transaction
from django.utils import timezone
from django.utils.dateparse import parse_date

from accounts.models import Membership
from audit.models import AuditLog
from invoices.models import ExtractionResult, Invoice, InvoiceLine
from notifications.models import Notification, NotificationPreference
from vendors.services import TransientExtractionError
from .extraction import RuleExtractionError, extract_rule_invoice, invoice_extraction_provider


def _clean_numeric_value(value):
    """Clean extracted numeric strings: remove %, commas, spaces, convert to Decimal-compatible string."""
    if value is None:
        return None
    if isinstance(value, (int, float)):
        return str(value)
    # Remove %, commas, currency symbols, spaces
    cleaned = re.sub(r'[%,₹$\s]', '', str(value))
    # Handle empty string
    if cleaned == '':
        return None
    return cleaned


def _decimal_amount(value):
    cleaned = _clean_numeric_value(value)
    if cleaned is None:
        return None
    try:
        return Decimal(cleaned)
    except (InvalidOperation, TypeError, ValueError):
        return None


def _calculated_extracted_line_total(lines):
    """Sum taxable values and GST once, preferring explicit GST components."""
    total = Decimal('0.00')
    for line in lines:
        taxable_value = _decimal_amount(line.get('taxable_value')) or Decimal('0.00')
        component_tax = sum(
            (_decimal_amount(line.get(field)) or Decimal('0.00'))
            for field in ('cgst_amount', 'sgst_amount', 'igst_amount')
        )
        tax = component_tax if component_tax else (_decimal_amount(line.get('gst_amount')) or Decimal('0.00'))
        total += taxable_value + tax
    return total.quantize(Decimal('0.01'))


def _normalize_hsn_sac(value):
    """Convert HSN/SAC from scientific notation to plain string (e.g., 9.6E+07 -> 96000000)."""
    if value is None:
        return None
    str_val = str(value).strip()
    if not str_val:
        return None
    # Handle scientific notation
    if 'E' in str_val.upper():
        try:
            # Convert to int to remove scientific notation
            num = float(str_val)
            if num == int(num):
                return str(int(num))
            return str(num)
        except (ValueError, OverflowError):
            return str_val
    return str_val


def _clean_line_data(line, allowed_fields):
    """Clean line data before saving to InvoiceLine."""
    cleaned = {}
    numeric_fields = {
        'quantity',
        'rate',
        'taxable_value',
        'gst_rate',
        'gst_amount',
        'cgst_rate',
        'cgst_amount',
        'sgst_rate',
        'sgst_amount',
        'igst_rate',
        'igst_amount',
        'tds_amount',
    }
    for key, value in line.items():
        if key not in allowed_fields:
            continue
        if key == 'hsn_sac':
            cleaned[key] = _normalize_hsn_sac(value)
        elif key in numeric_fields:
            cleaned[key] = _clean_numeric_value(value)
        else:
            cleaned[key] = value
    return cleaned

logger = logging.getLogger(__name__)


@shared_task
def maintain_extraction_queue():
    import redis

    from invoices.extraction import recover_stalled_extractions

    recovered = recover_stalled_extractions()
    client = redis.Redis.from_url(settings.CELERY_BROKER_URL, socket_connect_timeout=3, socket_timeout=3)
    client.set('kriyopay:extraction-worker-heartbeat', timezone.now().isoformat(), ex=180)
    return {'recovered': recovered}


@shared_task
def escalate_overdue_invoice_exceptions(batch_size=500):
    """Advance overdue AP exceptions on a durable, deduplicated SLA schedule."""

    from accounts.workspace_access import workspace_is_operational
    from exceptions_app.models import ExceptionEscalation, ExceptionSLA, InvoiceException

    from .phase2_extended import notify

    now = timezone.now()
    candidates = (
        InvoiceException.objects.filter(
            status__in=[InvoiceException.Status.OPEN, InvoiceException.Status.ASSIGNED],
            sla_due_at__lte=now,
        )
        .order_by('sla_due_at', 'id')
        .values_list('id', flat=True)[: max(1, min(int(batch_size), 2000))]
    )
    escalated = 0
    for exception_id in candidates:
        with transaction.atomic():
            exc = (
                InvoiceException.objects.select_for_update(of=('self',))
                .select_related('tenant', 'invoice', 'assigned_to')
                .filter(pk=exception_id)
                .first()
            )
            if (
                not exc
                or exc.status not in {InvoiceException.Status.OPEN, InvoiceException.Status.ASSIGNED}
                or not exc.sla_due_at
                or exc.sla_due_at > now
            ):
                continue
            if not workspace_is_operational(exc.tenant):
                continue
            sla = ExceptionSLA.objects.filter(tenant=exc.tenant, exception_code=exc.code, active=True).first()
            roles = sla.escalation_roles if sla and sla.escalation_roles else ['OWNER', 'FINANCE']
            recipient = (
                Membership.objects.filter(tenant=exc.tenant, is_active=True, role__in=roles)
                .exclude(user_id=exc.assigned_to_id)
                .select_related('user')
                .order_by('user_id')
                .first()
            )
            level = exc.escalation_level + 1
            event, created = ExceptionEscalation.objects.get_or_create(
                tenant=exc.tenant,
                exception=exc,
                level=level,
                defaults={
                    'escalated_to': recipient.user if recipient else None,
                    'reason': 'Automated SLA deadline exceeded',
                },
            )
            if not created:
                continue
            exc.escalation_level = level
            exc.priority = 'CRITICAL' if level >= 3 else 'HIGH'
            # Keep the escalation cadence bounded by the SLA interval; a missed
            # worker run cannot generate a burst of repeated alerts.
            interval = max(1, sla.due_after_hours if sla else 24)
            exc.sla_due_at = now + timedelta(hours=interval)
            exc.save(update_fields=['escalation_level', 'priority', 'sla_due_at'])
            if recipient:
                notify(
                    exc.tenant,
                    recipient.user,
                    'AP exception escalated',
                    f'{exc.code} is overdue for invoice {exc.invoice.invoice_number or exc.invoice_id}.',
                    '/exceptions',
                )
            AuditLog.objects.create(
                tenant=exc.tenant,
                action='INVOICE_EXCEPTION_SLA_ESCALATED',
                object_type='Exception',
                object_id=str(exc.id),
                metadata={'level': level, 'recipient_id': str(recipient.user_id) if recipient else None},
            )
            escalated += 1
    return {'escalated': escalated}


def _confidence_at_least(value, threshold):
    try:
        return float(value) >= threshold
    except (TypeError, ValueError):
        return False


@shared_task(bind=True, max_retries=3, acks_late=True, reject_on_worker_lost=True)
def extract_invoice(self, invoice_id, extraction_id=None):
    # Claim under the invoice lock so duplicate deliveries never run together.
    with transaction.atomic():
        invoice = Invoice.objects.select_for_update(of=('self',)).select_related('document').get(id=invoice_id)
        from accounts.workspace_access import workspace_is_operational

        if not workspace_is_operational(invoice.tenant):
            return {'status': 'WORKSPACE_UNAVAILABLE'}
        if not invoice.document_id:
            return {'status': 'MANUAL_ENTRY'}
        if extraction_id:
            extraction = ExtractionResult.objects.select_for_update().filter(id=extraction_id, invoice=invoice).first()
            if not extraction:
                return {'status': 'IGNORED'}
        else:
            extraction = invoice.extractions.order_by('-created_at').first()
            if not extraction:
                extraction = ExtractionResult.objects.create(
                    tenant=invoice.tenant, invoice=invoice, status='QUEUED', provider=invoice_extraction_provider()
                )
        if extraction.status != 'QUEUED':
            return {'status': extraction.status, 'duplicate_delivery': True}
        latest = invoice.extractions.order_by('-created_at').values_list('id', flat=True).first()
        if latest != extraction.id or invoice.status not in {Invoice.Status.UPLOADED, Invoice.Status.EXTRACTING}:
            return {'status': 'IGNORED'}
        if extraction.provider != 'rules' or invoice_extraction_provider() != 'rules':
            extraction.status = 'FAILED'
            extraction.output = {'warnings': ['This extraction provider is disabled. Retry using invoice rules or enter fields manually.']}
            extraction.save(update_fields=['status', 'output', 'updated_at'])
            invoice.status = Invoice.Status.REVIEW_REQUIRED
            invoice.save(update_fields=['status', 'updated_at'])
            return {'status': 'ACCESS_DISABLED'}
        claim = uuid.uuid4()
        extraction.claim_token = claim
        extraction.status = 'PROCESSING'
        extraction.attempts += 1
        extraction.save(update_fields=['claim_token', 'status', 'attempts', 'updated_at'])
        invoice.status = Invoice.Status.EXTRACTING
        invoice.save(update_fields=['status', 'updated_at'])
    try:
        if invoice.document.tenant_id != invoice.tenant_id:
            raise RuntimeError('Source document does not belong to the invoice workspace.')
        output = extract_rule_invoice(invoice.document)
        with transaction.atomic():
            invoice = Invoice.objects.select_for_update().get(id=invoice_id)
            extraction = ExtractionResult.objects.select_for_update().get(id=extraction.id)
            if (
                extraction.status != 'PROCESSING'
                or extraction.claim_token != claim
                or invoice.status != Invoice.Status.EXTRACTING
            ):
                return {'status': 'STALE_RESULT_IGNORED'}
            fields = output.get('fields', {})
            printed_total = _decimal_amount(fields.get('printed_invoice_total'))
            printed_taxable = _decimal_amount(fields.get('printed_taxable_total'))
            for field in (
                'supplier_name',
                'supplier_gstin',
                'supplier_address',
                'buyer_name',
                'buyer_gstin',
                'buyer_address',
                'invoice_number',
                'po_number',
            ):
                if field in fields:
                    setattr(invoice, field, fields[field] or '')
            for field in ('invoice_date', 'due_date'):
                if field in fields:
                    setattr(invoice, field, parse_date(fields[field]) if fields[field] else None)
            for field in ('taxable_total', 'gst_total', 'tds_total', 'invoice_total'):
                if field in fields:
                    cleaned_value = _decimal_amount(fields[field])
                    setattr(invoice, field, cleaned_value if cleaned_value is not None else Decimal('0'))
            if extraction.provider == 'rules':
                calculated = (
                    Decimal(str(invoice.taxable_total)) + Decimal(str(invoice.gst_total)) - Decimal(str(invoice.tds_total))
                )
                if abs(calculated - Decimal(str(invoice.invoice_total))) > Decimal('0.02'):
                    output.setdefault('warnings', []).append(
                        f'Printed total {invoice.invoice_total} differs from taxable + GST - TDS ({calculated}). '
                        'The review form shows the calculated total. Check it against the source document.'
                    )
                    invoice.invoice_total = calculated
                    output['totals_review_version'] = invoice.version
            if any(
                printed is not None and abs(printed - current) > Decimal('0.02')
                for printed, current in ((printed_total, invoice.invoice_total), (printed_taxable, invoice.taxable_total))
            ):
                output['totals_review_version'] = invoice.version
            invoice.save()
            def _infer_gst_breakdown(line, invoice_gst_total=None, all_line_gst_amounts=None):
                """Infer CGST/SGST/IGST from combined GST fields for Indian invoices."""
                cleaned = dict(line)
                # If we have gst_rate/gst_amount but no cgst/sgst/igst, infer them
                gst_rate = _clean_numeric_value(line.get('gst_rate'))
                gst_amount = _clean_numeric_value(line.get('gst_amount'))
                has_cgst = line.get('cgst_rate') or line.get('cgst_amount')
                has_sgst = line.get('sgst_rate') or line.get('sgst_amount')
                has_igst = line.get('igst_rate') or line.get('igst_amount')

                if gst_rate is not None and gst_amount is not None and not (has_cgst or has_sgst or has_igst):
                    # Use header GST total to determine if line gst_amount is total or per-component
                    if invoice_gst_total is not None:
                        header_gst = _clean_numeric_value(invoice_gst_total)
                        if header_gst is not None and float(gst_amount) > 0:
                            sum_line_gst = sum(float(_clean_numeric_value(l.get('gst_amount')) or 0) for l in all_line_gst_amounts) if all_line_gst_amounts else float(gst_amount)
                            ratio = float(header_gst) / sum_line_gst if sum_line_gst > 0 else 0

                            if 0.9 <= ratio <= 1.1:
                                # Header GST ≈ sum of line GST amounts → line gst_rate is TOTAL rate
                                # Cannot auto-split without knowing intra/inter state
                                # Leave cgst/sgst/igst blank for user to fill during review
                                pass
                            elif 1.8 <= ratio <= 2.2:
                                # Header GST ≈ 2x sum of line GST → line gst_amount is PER-COMPONENT
                                # This means line shows CGST or SGST only, duplicate for both
                                cleaned['cgst_rate'] = gst_rate
                                cleaned['cgst_amount'] = gst_amount
                                cleaned['sgst_rate'] = gst_rate
                                cleaned['sgst_amount'] = gst_amount
                                return cleaned
                    # Default: leave cgst/sgst/igst blank - user will fill during review
                    # Don't guess the split
                return cleaned

            extracted_lines = output.get('lines', [])
            if extracted_lines:
                invoice.lines.all().delete()
                allowed_line_fields = {
                    'item_code',
                    'description',
                    'hsn_sac',
                    'quantity',
                    'uom',
                    'rate',
                    'taxable_value',
                    'gst_rate',
                    'gst_amount',
                    'cgst_rate',
                    'cgst_amount',
                    'sgst_rate',
                    'sgst_amount',
                    'igst_rate',
                    'igst_amount',
                    'tds_amount',
                }
                invoice_gst_total = output.get('fields', {}).get('gst_total')
                for line_no, line in enumerate(extracted_lines, 1):
                    inferred_line = _infer_gst_breakdown(line, invoice_gst_total, extracted_lines)
                    cleaned_line = _clean_line_data(inferred_line, allowed_line_fields)
                    InvoiceLine.objects.create(
                        tenant=invoice.tenant,
                        invoice=invoice,
                        line_no=line_no,
                        **{key: value for key, value in cleaned_line.items() if value is not None},
                    )
                printed_invoice_total = _decimal_amount(fields.get('invoice_total'))
                calculated_line_total = _calculated_extracted_line_total(extracted_lines)
                if printed_invoice_total is not None and abs(printed_invoice_total - calculated_line_total) > Decimal('0.01'):
                    warnings = output.setdefault('warnings', [])
                    if not isinstance(warnings, list):
                        warnings = output['warnings'] = []
                    warnings.append(
                        'Printed invoice total '
                        f'₹{printed_invoice_total:.2f} differs from the calculated line total '
                        f'₹{calculated_line_total:.2f}; review the source invoice before approval.'
                    )
            if extraction:
                extraction.output = output
                extraction.confidence = output.get('confidence', {})
                extraction.status = 'COMPLETED'
                extraction.claim_token = None
                extraction.save(
                    update_fields=['provider', 'output', 'confidence', 'status', 'claim_token', 'updated_at']
                )
            else:
                ExtractionResult.objects.create(
                    tenant=invoice.tenant,
                    invoice=invoice,
                    provider=invoice_extraction_provider(),
                    output=output,
                    confidence=output.get('confidence', {}),
                    status='COMPLETED',
                )
            invoice.status = Invoice.Status.REVIEW_REQUIRED
            invoice.save(update_fields=['status', 'updated_at'])
            from invoices.automation import queue_invoice_workflow

            # Rule extraction requires a human review before matching or approval.
            AuditLog.objects.create(
                tenant=invoice.tenant,
                actor=invoice.uploaded_by,
                action='EXTRACTION_COMPLETED',
                object_type='Invoice',
                object_id=str(invoice.id),
                metadata={'provider': extraction.provider, 'parser': output.get('provider'), 'workflow_queued': False},
            )
        return {'status': 'COMPLETED', 'invoice_id': str(invoice.id)}
    except Exception as error:
        # Keep provider details and invoice contents out of logs while making
        # otherwise generic extraction failures diagnosable by operators.
        logger.error(
            'Invoice extraction failed: invoice_id=%s extraction_id=%s provider=%s error_type=%s',
            invoice_id,
            extraction_id or getattr(extraction, 'id', None),
            extraction.provider,
            type(error).__name__,
        )
        retry = False
        with transaction.atomic():
            invoice = Invoice.objects.select_for_update().get(id=invoice_id)
            extraction = ExtractionResult.objects.select_for_update().get(id=extraction.id)
            if (
                extraction.claim_token != claim
                or extraction.status != 'PROCESSING'
                or invoice.status != Invoice.Status.EXTRACTING
            ):
                return {'status': 'STALE_FAILURE_IGNORED'}
            retry = isinstance(error, (TransientExtractionError, TimeoutError)) and extraction.attempts < 4
            warning = (
                'Extraction provider is temporarily unavailable. Retrying automatically.'
                if retry
                else str(error)
                if isinstance(error, RuleExtractionError)
                else 'Extraction could not be completed. Retry extraction or review the invoice manually.'
            )
            extraction.status = 'QUEUED' if retry else 'FAILED'
            extraction.claim_token = None
            extraction.output = {
                'warnings': [warning],
                'error_code': 'PROVIDER_TEMPORARY' if retry else 'EXTRACTION_FAILED',
                'attempts': extraction.attempts,
            }
            extraction.save(update_fields=['status', 'claim_token', 'output', 'updated_at'])
            invoice.status = Invoice.Status.EXTRACTING if retry else Invoice.Status.EXTRACTION_FAILED
            invoice.save(update_fields=['status', 'updated_at'])
            if retry:
                AuditLog.objects.create(
                    tenant=invoice.tenant,
                    actor=invoice.uploaded_by,
                    action='EXTRACTION_RETRY_SCHEDULED',
                    object_type='Invoice',
                    object_id=str(invoice.id),
                    metadata={'attempt': extraction.attempts},
                )
        if retry:
            raise self.retry(
                exc=TransientExtractionError('Temporary extraction failure'),
                countdown=min(30 * (2 ** (extraction.attempts - 1)), 120),
                args=(str(invoice.id), str(extraction.id)),
            ) from error
        AuditLog.objects.create(
            tenant=invoice.tenant,
            actor=invoice.uploaded_by,
            action='EXTRACTION_FAILED',
            object_type='Invoice',
            object_id=str(invoice.id),
            metadata={'extraction_id': str(extraction.id) if extraction else None, 'retryable': True},
        )
        controls = invoice.tenant.settings.get('fleet_controls', {})
        recipient_roles = controls.get(
            'recipient_roles', [Membership.Role.OWNER, Membership.Role.FINANCE, Membership.Role.PURCHASE]
        )
        channels = controls.get('channels', ['IN_APP'])
        for member in Membership.objects.filter(
            tenant=invoice.tenant, is_active=True, role__in=recipient_roles
        ).select_related('user'):
            preference = NotificationPreference.objects.filter(tenant=invoice.tenant, user=member.user).first()
            if preference and not preference.preferences.get('invoices', True):
                continue
            duplicate = Notification.objects.filter(
                tenant=invoice.tenant,
                recipient=member.user,
                payload__invoice_id=str(invoice.id),
                payload__category='invoices',
            ).exists()
            if duplicate:
                continue
            for channel in channels:
                notification = Notification.objects.create(
                    tenant=invoice.tenant,
                    recipient=member.user,
                    channel=channel,
                    status='UNREAD' if channel == 'IN_APP' else 'PENDING',
                    payload={
                        'title': 'Invoice extraction failed',
                        'body': f'Invoice {invoice.invoice_number or invoice.id} could not be extracted. Review the invoice and retry extraction.',
                        'link': '/invoices',
                        'category': 'invoices',
                        'invoice_id': str(invoice.id),
                    },
                )
                if channel == 'EMAIL':
                    sent = send_mail(
                        'Invoice extraction failed',
                        f'Invoice {invoice.invoice_number or invoice.id} in {invoice.tenant.name} could not be extracted. Review and retry in your workspace.',
                        settings.DEFAULT_FROM_EMAIL,
                        [member.user.email],
                        fail_silently=True,
                    )
                    if sent:
                        notification.status = 'SENT'
                        notification.save(update_fields=['status'])
        raise


@shared_task(bind=True, max_retries=3, acks_late=True, reject_on_worker_lost=True)
def advance_invoice(self, invoice_id, run_id):

    from invoices.automation import _state, advance_workflow

    with transaction.atomic():
        invoice = Invoice.objects.select_for_update().filter(pk=invoice_id).first()
        if not invoice:
            return {'status': 'REMOVED'}
        state = invoice.automation or {}
        if (
            state.get('run_id') != run_id
            or state.get('version') != invoice.version
            or state.get('status') not in {'QUEUED', 'RETRY'}
        ):
            return {'status': 'STALE_IGNORED'}
        attempts = int(state.get('attempts', 0)) + 1
        _state(invoice, 'RUNNING', 'Validating supplier, totals and matching records.', attempts=attempts)
    try:
        return advance_workflow(invoice_id, run_id)
    except Exception as cause:
        with transaction.atomic():
            invoice = Invoice.objects.select_for_update().get(pk=invoice_id)
            if invoice.automation.get('run_id') != run_id or invoice.automation.get('version') != invoice.version:
                return {'status': 'STALE_IGNORED'}
            if attempts >= 4:
                return _state(
                    invoice, 'FAILED', 'Automatic processing could not finish. Review the invoice or retry automation.'
                )
            delay = min(30 * (2 ** (attempts - 1)), 120)
            _state(
                invoice,
                'RETRY',
                'Temporary processing failure; retrying automatically.',
                next_attempt_at=(timezone.now() + timedelta(seconds=delay)).isoformat(),
            )
        raise self.retry(countdown=delay, args=(invoice_id, run_id)) from cause


@shared_task
def maintain_invoice_workflows():

    from django.utils.dateparse import parse_datetime

    from invoices.automation import _dispatch, _state, queue_invoice_workflow

    # Recheck only resumable dependency waits, never uncertain extraction fields.
    waiting = Invoice.objects.filter(
        automation__status='NEEDS_ATTENTION',
        automation__recheck_after__lte=timezone.now().isoformat(),
        status__in=['REVIEW_REQUIRED', 'EXCEPTION', 'MATCHED'],
    ).order_by('updated_at')[:100]
    for invoice in waiting:
        queue_invoice_workflow(
            invoice,
            reviewed=invoice.automation.get('reviewed') is True
            and invoice.automation.get('version') == invoice.version,
        )
    cutoff = timezone.now() - timedelta(minutes=5)
    pending = (
        Invoice.objects.filter(automation__status__in=['QUEUED', 'RETRY', 'RUNNING'])
        .order_by('updated_at')
        .values_list('id', flat=True)[:200]
    )
    published = 0
    for invoice_id in pending:
        with transaction.atomic():
            invoice = Invoice.objects.select_for_update().get(pk=invoice_id)
            state = invoice.automation or {}
            if state.get('version') != invoice.version:
                _state(invoice, 'STOPPED', 'Invoice version changed; old processing request stopped.')
                continue
            if state.get('status') == 'RUNNING':
                updated = parse_datetime(state.get('updated_at', ''))
                if not updated or updated > cutoff:
                    continue
                _state(
                    invoice,
                    'RETRY',
                    'Recovering interrupted automatic processing.',
                    next_attempt_at=timezone.now().isoformat(),
                )
            if invoice.automation.get('status') not in {'QUEUED', 'RETRY'}:
                continue
            next_attempt = parse_datetime(invoice.automation.get('next_attempt_at', ''))
            if next_attempt and next_attempt > timezone.now():
                continue
            if int(invoice.automation.get('attempts', 0)) >= 4:
                _state(
                    invoice,
                    'FAILED',
                    'Automatic processing stopped after repeated interruptions. Retry after checking the worker.',
                )
                continue
            transaction.on_commit(lambda pk=invoice.pk, run_id=state['run_id']: _dispatch(pk, run_id))
            published += 1
    return {'published': published}
