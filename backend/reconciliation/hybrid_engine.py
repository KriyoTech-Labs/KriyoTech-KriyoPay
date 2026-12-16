"""Hybrid reconciliation orchestration.

Pipeline: exact/rule matching (authoritative) -> fuzzy candidates -> ML
ranking -> human review. This module never approves an invoice or resolves an
exception; it only records evidence and recommendations.
"""

from decimal import Decimal

from django.db import transaction
from django.utils import timezone

from audit.models import AuditLog
from exceptions_app.models import InvoiceException
from invoices.models import DuplicateCheck
from matching.services import run_matching as run_rule_matching
from procurement.models import PurchaseOrder

from . import candidate_generation, four_way, ml_engine
from .models import (
    MatchingCandidate,
    ReconciliationMatch,
    ReconciliationMatchItem,
    ReconciliationSession,
    TenantReconciliationPolicy,
)


def get_policy(tenant):
    policy, _ = TenantReconciliationPolicy.objects.get_or_create(tenant=tenant)
    return policy


def _decimal_score(value):
    try:
        return Decimal(str(value)).quantize(Decimal('0.0001'))
    except Exception:
        return None


def _blocking_codes(invoice, quality_codes):
    codes = set(
        invoice.exceptions.filter(status__in=['OPEN', 'ASSIGNED'], blocking=True).values_list('code', flat=True)
    )
    codes.update(quality_codes)
    return sorted(codes)


def _link_evidence(invoice):
    from procurement.models import GRN
    from payments.models import PaymentAllocation

    purchase_order = (
        PurchaseOrder.objects.filter(tenant_id=invoice.tenant_id, vendor_id=invoice.vendor_id, number=invoice.po_number)
        .order_by('-revision')
        .first()
        if invoice.po_number and invoice.vendor_id
        else None
    )
    grn = (
        GRN.objects.filter(
            tenant_id=invoice.tenant_id,
            vendor_id=invoice.vendor_id,
            purchase_order=purchase_order,
        )
        .order_by('-received_at')
        .first()
        if purchase_order
        else None
    )
    payment = (
        PaymentAllocation.objects.filter(tenant_id=invoice.tenant_id, invoice=invoice)
        .select_related('payment')
        .order_by('-payment__paid_at')
        .values_list('payment', flat=True)
        .first()
    )
    inspection = None
    if grn:
        from .models import QualityInspection

        inspection = (
            QualityInspection.objects.filter(tenant_id=invoice.tenant_id, grn=grn)
            .order_by('-inspected_date', '-created_at')
            .first()
        )
    return purchase_order, grn, inspection, payment


def _record_candidates(invoice, session, policy, actor):
    if not policy.allow_ml_suggestions:
        return []
    rows = candidate_generation.generate_invoice_candidates(invoice, policy.max_candidates)
    if invoice.exceptions.filter(code='MISSING_PO', status__in=['OPEN', 'ASSIGNED']).exists():
        rows.extend(candidate_generation.generate_po_candidates(invoice, policy.max_candidates))
    persisted = []
    for rank, row in enumerate(rows, start=1):
        score = ml_engine.score_candidate(invoice, row['candidate'], invoice.tenant)
        persisted.append(
            MatchingCandidate.objects.create(
                tenant=invoice.tenant,
                session=session,
                invoice=invoice,
                candidate_type=row['candidate_type'],
                candidate_id=row['candidate'].pk,
                score=_decimal_score(score['score']),
                score_source=score['source'],
                probability=score['probability'],
                rank=rank,
                explanation={'reasons': row['reasons'], 'score': score},
                features=score['features'],
            )
        )
    return persisted


def _record_items(match, rule_result, quality_codes, quality_evidence):
    items = []
    details = rule_result.details if rule_result else {}
    for line in details.get('lines', []):
        if line.get('match_method') == 'DESCRIPTION_FUZZY':
            items.append(
                ReconciliationMatchItem(
                    tenant_id=match.tenant_id,
                    match=match,
                    field_name='description_similarity',
                    expected='unique PO line',
                    actual=str(line.get('description_similarity', '')),
                    status=ReconciliationMatchItem.Status.WARN,
                    source='FUZZY',
                    explanation='Fuzzy description selected a unique candidate; deterministic checks remain authoritative.',
                )
            )
        if 'received_quantity' in line:
            items.append(
                ReconciliationMatchItem(
                    tenant_id=match.tenant_id,
                    match=match,
                    field_name='received_quantity',
                    expected=line.get('received_quantity', ''),
                    actual=line.get('line_id', ''),
                    status=ReconciliationMatchItem.Status.INFO,
                    source='GRN',
                )
            )
        if line.get('rate_variance') not in (None, ''):
            items.append(
                ReconciliationMatchItem(
                    tenant_id=match.tenant_id,
                    match=match,
                    field_name='rate_variance',
                    expected='0',
                    actual=str(line.get('rate_variance')),
                    status=ReconciliationMatchItem.Status.FAIL if 'RATE_VARIANCE' in line.get('exceptions', []) else ReconciliationMatchItem.Status.INFO,
                    source='PO',
                )
            )
    for code in set(details.get('codes', [])) | set(quality_codes):
        items.append(
            ReconciliationMatchItem(
                tenant_id=match.tenant_id,
                match=match,
                field_name=code,
                status=ReconciliationMatchItem.Status.FAIL,
                source='RULE',
                explanation='Blocking or warning rule outcome; see exception details.',
            )
        )
    for evidence in quality_evidence:
        items.append(
            ReconciliationMatchItem(
                tenant_id=match.tenant_id,
                match=match,
                field_name=evidence['code'],
                status=ReconciliationMatchItem.Status.MISSING,
                source='QUALITY_INSPECTION',
                explanation=str(evidence),
            )
        )
    ReconciliationMatchItem.objects.bulk_create(items)


@transaction.atomic
def reconcile_invoice(invoice, session=None, actor=None):
    """Run the hybrid pipeline for one invoice and persist the recommendation."""

    invoice = type(invoice).objects.select_for_update().get(pk=invoice.pk, tenant_id=invoice.tenant_id)
    policy = get_policy(invoice.tenant)
    if session is None:
        session, _ = ReconciliationSession.objects.get_or_create(
            tenant=invoice.tenant,
            name=f'Single invoice {invoice.invoice_number}',
            scope={'invoice_ids': [str(invoice.pk)], 'single': True},
            created_by=actor,
        )

    rule_result = run_rule_matching(invoice, actor=actor)
    quality_codes, quality_evidence = four_way.evaluate(invoice, rule_result, policy)
    blocking = _blocking_codes(invoice, quality_codes)
    pending_duplicates = invoice.duplicate_checks.filter(decision=DuplicateCheck.Decision.PENDING).exists()

    candidates = _record_candidates(invoice, session, policy, actor)
    top_candidate = candidates[0] if candidates else None

    if blocking:
        outcome = ReconciliationMatch.Outcome.EXCEPTION
        method = ReconciliationMatch.Method.RULE
        confidence = Decimal('1.0000')
        confidence_source = 'DETERMINISTIC'
    elif pending_duplicates:
        outcome = ReconciliationMatch.Outcome.REVIEW_REQUIRED
        method = ReconciliationMatch.Method.RULE
        confidence = top_candidate.score if top_candidate else Decimal('0.5000')
        confidence_source = top_candidate.score_source if top_candidate else 'RULE_FALLBACK'
    else:
        outcome = ReconciliationMatch.Outcome.MATCHED
        method = ReconciliationMatch.Method.EXACT if invoice.vendor_match_method == 'GSTIN' else ReconciliationMatch.Method.RULE
        confidence = Decimal('1.0000')
        confidence_source = 'DETERMINISTIC'

    band = policy.band(confidence)
    if outcome == ReconciliationMatch.Outcome.REVIEW_REQUIRED and band == 'LOW' and policy.require_human_review_for_low_confidence:
        pass  # Already routed to review; no automatic approval path exists.

    purchase_order, grn, inspection, payment = _link_evidence(invoice)
    match, created = ReconciliationMatch.objects.update_or_create(
        session=session,
        invoice=invoice,
        defaults={
            'tenant': invoice.tenant,
            'branch': invoice.branch,
            'purchase_order': purchase_order,
            'grn': grn,
            'quality_inspection': inspection,
            'payment': payment,
            'rule_result': rule_result,
            'outcome': outcome,
            'method': method,
            'confidence': confidence,
            'confidence_source': confidence_source,
            'confidence_band': band,
            'invoice_version': invoice.version,
            'explanation': {
                'rule_outcome': rule_result.outcome,
                'blocking_codes': blocking,
                'quality_codes': quality_codes,
                'pending_duplicate_review': pending_duplicates,
                'candidate_count': len(candidates),
                'top_candidate_id': str(top_candidate.id) if top_candidate else None,
                'policy': {
                    'high_confidence_min': str(policy.high_confidence_min),
                    'medium_confidence_min': str(policy.medium_confidence_min),
                    'allow_ml_suggestions': policy.allow_ml_suggestions,
                    'require_quality_acceptance': policy.require_quality_acceptance,
                },
                'note': 'ML output is advisory. No invoice approval or payment action was taken.',
            },
        },
    )
    if not created:
        match.items.all().delete()
    _record_items(match, rule_result, quality_codes, quality_evidence)

    AuditLog.objects.create(
        tenant=invoice.tenant,
        branch=invoice.branch,
        actor=actor,
        action='RECONCILIATION_RUN',
        object_type='Invoice',
        object_id=str(invoice.id),
        metadata={
            'session_id': str(session.id),
            'outcome': outcome,
            'blocking_codes': blocking,
            'confidence_source': confidence_source,
            'candidate_count': len(candidates),
        },
    )
    return match
