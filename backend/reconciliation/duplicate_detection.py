"""Enhanced duplicate invoice detection service.

Detects exact duplicates, near duplicates, re-uploaded documents,
and modified invoice copies using document fingerprints and ML.
"""

import hashlib
from decimal import Decimal
from datetime import timedelta

from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from audit.models import AuditLog
from documents.models import Document
from invoices.models import Invoice, DuplicateCheck

from .models import (
    DocumentFingerprint,
    DuplicateCluster,
    DuplicateClusterMember,
    SpendLeakageSignal,
)
from .feature_extraction import text_similarity, normalize_gstin, _ratio_difference


def _money(value):
    try:
        return Decimal(str(value or 0)).quantize(Decimal('0.01'))
    except Exception:
        return Decimal('0.00')


def compute_document_fingerprint(document, algorithm='SHA256'):
    """Compute fingerprint for a document."""
    if not document.file:
        return None

    # Read file content
    document.file.seek(0)
    content = document.file.read()
    document.file.seek(0)

    if algorithm == 'SHA256':
        fingerprint = hashlib.sha256(content).hexdigest()
    elif algorithm == 'CONTENT_HASH':
        # Hash of extracted text content for near-duplicate detection
        from invoices.extraction import extract_text_from_document
        text = extract_text_from_document(document) or ''
        fingerprint = hashlib.sha256(text.encode('utf-8')).hexdigest()
    else:
        fingerprint = hashlib.sha256(content).hexdigest()

    # Create or update fingerprint record
    fp, created = DocumentFingerprint.objects.update_or_create(
        document=document,
        defaults={
            'tenant': document.tenant,
            'algorithm': algorithm,
            'fingerprint': fingerprint,
            'content_hash': hashlib.sha256(content).hexdigest()[:64],
        }
    )

    return fp


def find_duplicate_fingerprints(document, tenant):
    """Find documents with matching fingerprints."""
    fingerprints = DocumentFingerprint.objects.filter(
        tenant=tenant,
        fingerprint__in=DocumentFingerprint.objects.filter(document=document).values_list('fingerprint', flat=True)
    ).exclude(document=document).select_related('document')

    return fingerprints


def detect_invoice_duplicates(invoice, tenant, methods=None):
    """Detect duplicate invoices using multiple methods.

    Returns list of DuplicateCheck records created/updated.
    """
    methods = methods or ['EXACT', 'NEAR', 'FINGERPRINT']
    checks = []

    # Get candidate invoices (same vendor, similar date range)
    candidates = Invoice.objects.filter(
        tenant=tenant
    ).exclude(pk=invoice.pk)

    if invoice.vendor_id:
        candidates = candidates.filter(Q(vendor_id=invoice.vendor_id) | Q(supplier_gstin__iexact=invoice.supplier_gstin))
    elif invoice.supplier_gstin:
        candidates = candidates.filter(supplier_gstin__iexact=invoice.supplier_gstin)
    elif invoice.supplier_name:
        candidates = candidates.filter(supplier_name__iexact=invoice.supplier_name)

    if invoice.invoice_date:
        window = invoice.invoice_date
        candidates = candidates.filter(
            Q(invoice_date__isnull=True) |
            Q(invoice_date__range=(window - timedelta(days=90), window + timedelta(days=90)))
        )

    candidates = candidates.select_related('vendor', 'document')[:500]

    for candidate in candidates:
        # Skip if already checked
        existing = DuplicateCheck.objects.filter(
            tenant=tenant, invoice=invoice, candidate_invoice=candidate
        ).first()
        if existing:
            checks.append(existing)
            continue

        # Run detection methods
        for method in methods:
            if method == 'EXACT':
                check = _check_exact_duplicate(invoice, candidate, tenant)
            elif method == 'NEAR':
                check = _check_near_duplicate(invoice, candidate, tenant)
            elif method == 'FINGERPRINT':
                check = _check_fingerprint_duplicate(invoice, candidate, tenant)
            else:
                continue

            if check:
                checks.append(check)

    return checks


def _check_exact_duplicate(invoice, candidate, tenant):
    """Check for exact duplicate (same vendor, invoice number, amount)."""
    reasons = []
    score = Decimal('0')

    # Same vendor GSTIN
    gstin_match = normalize_gstin(invoice.supplier_gstin) and \
                  normalize_gstin(invoice.supplier_gstin) == normalize_gstin(candidate.supplier_gstin)
    if gstin_match:
        reasons.append('SAME_GSTIN')
        score += Decimal('0.30')

    # Same invoice number
    if invoice.invoice_number and candidate.invoice_number:
        if invoice.invoice_number.strip().upper() == candidate.invoice_number.strip().upper():
            reasons.append('EXACT_INVOICE_NUMBER')
            score += Decimal('0.40')

    # Same amount
    if invoice.invoice_total == candidate.invoice_total:
        reasons.append('EXACT_AMOUNT')
        score += Decimal('0.20')

    # Same date
    if invoice.invoice_date and candidate.invoice_date:
        if invoice.invoice_date == candidate.invoice_date:
            reasons.append('EXACT_DATE')
            score += Decimal('0.10')

    if not reasons:
        return None

    score = min(score, Decimal('1.0000'))

    check = DuplicateCheck.objects.create(
        tenant=tenant,
        invoice=invoice,
        candidate_invoice=candidate,
        kind=DuplicateCheck.Kind.EXACT,
        score=score,
        reasons=reasons,
    )

    return check


def _check_near_duplicate(invoice, candidate, tenant):
    """Check for near duplicate (similar but not exact)."""
    reasons = []
    score = Decimal('0')

    # Invoice number similarity
    num_sim = text_similarity(invoice.invoice_number, candidate.invoice_number)
    if num_sim >= 0.85:
        reasons.append('SIMILAR_INVOICE_NUMBER')
        score += Decimal(str(num_sim * 0.30))

    # GSTIN match
    gstin_match = normalize_gstin(invoice.supplier_gstin) and \
                  normalize_gstin(invoice.supplier_gstin) == normalize_gstin(candidate.supplier_gstin)
    if gstin_match:
        reasons.append('SAME_GSTIN')
        score += Decimal('0.25')

    # Amount similarity
    amount_dist = _ratio_difference(invoice.invoice_total, candidate.invoice_total)
    if amount_dist == 0:
        reasons.append('SAME_AMOUNT')
        score += Decimal('0.20')
    elif amount_dist < 0.05:
        reasons.append('NEAR_AMOUNT')
        score += Decimal('0.10')

    # Date proximity
    if invoice.invoice_date and candidate.invoice_date:
        date_diff = abs((invoice.invoice_date - candidate.invoice_date).days)
        if date_diff <= 3:
            reasons.append('NEAR_DATE')
            score += Decimal('0.15')
        elif date_diff <= 7:
            reasons.append('WEEK_DATE')
            score += Decimal('0.05')

    # Vendor name similarity
    vendor_sim = text_similarity(invoice.supplier_name, candidate.supplier_name)
    if vendor_sim > 0.9:
        reasons.append('SIMILAR_VENDOR_NAME')
        score += Decimal(str(vendor_sim * 0.10))

    if not reasons or score < Decimal('0.50'):
        return None

    score = min(score, Decimal('1.0000'))

    check = DuplicateCheck.objects.create(
        tenant=tenant,
        invoice=invoice,
        candidate_invoice=candidate,
        kind=DuplicateCheck.Kind.NEAR,
        score=score,
        reasons=reasons,
    )

    return check


def _check_fingerprint_duplicate(invoice, candidate, tenant):
    """Check for duplicate based on document fingerprints."""
    if not invoice.document_id or not candidate.document_id:
        return None

    # Check if documents have matching content hashes
    inv_fps = DocumentFingerprint.objects.filter(document=invoice.document)
    cand_fps = DocumentFingerprint.objects.filter(document=candidate.document)

    for inv_fp in inv_fps:
        for cand_fp in cand_fps:
            if inv_fp.content_hash == cand_fp.content_hash:
                # Exact document content match
                check = DuplicateCheck.objects.create(
                    tenant=tenant,
                    invoice=invoice,
                    candidate_invoice=candidate,
                    kind=DuplicateCheck.Kind.FILE,
                    score=Decimal('1.0000'),
                    reasons=['IDENTICAL_DOCUMENT_CONTENT'],
                )
                return check

    return None


def build_duplicate_clusters(tenant, min_score=Decimal('0.70'), actor=None):
    """Build clusters of duplicate invoices for review."""
    # Get all pending duplicate checks above threshold
    checks = DuplicateCheck.objects.filter(
        tenant=tenant,
        decision=DuplicateCheck.Decision.PENDING,
        score__gte=min_score
    ).select_related('invoice', 'candidate_invoice', 'invoice__vendor', 'candidate_invoice__vendor')

    # Group by primary invoice
    clusters = {}
    for check in checks:
        primary_id = str(check.invoice_id)
        if primary_id not in clusters:
            clusters[primary_id] = {
                'primary': check.invoice,
                'members': [],
                'max_score': check.score,
                'methods': set(),
            }
        clusters[primary_id]['members'].append({
            'check': check,
            'candidate': check.candidate_invoice,
            'score': check.score,
        })
        clusters[primary_id]['methods'].update(check.reasons)

    # Create cluster records
    created_clusters = []
    for primary_id, data in clusters.items():
        if len(data['members']) < 1:
            continue

        # Determine detection method
        methods = data['methods']
        if 'IDENTICAL_DOCUMENT_CONTENT' in methods:
            detection_method = 'FINGERPRINT_EXACT'
        elif 'EXACT_INVOICE_NUMBER' in methods and 'SAME_GSTIN' in methods:
            detection_method = 'EXACT_MATCH'
        elif 'SAME_GSTIN' in methods and 'SAME_AMOUNT' in methods:
            detection_method = 'VENDOR_AMOUNT_MATCH'
        else:
            detection_method = 'NEAR_DUPLICATE'

        with transaction.atomic():
            cluster = DuplicateCluster.objects.create(
                tenant=tenant,
                primary_invoice=data['primary'],
                detection_method=detection_method,
                cluster_score=data['max_score'],
                status=DuplicateCluster.Status.PENDING_REVIEW,
            )

            # Create members
            for member_data in data['members']:
                check = member_data['check']
                candidate = member_data['candidate']

                # Determine match type
                if 'IDENTICAL_DOCUMENT_CONTENT' in check.reasons:
                    match_type = DuplicateClusterMember.MatchType.EXACT
                elif 'EXACT_INVOICE_NUMBER' in check.reasons:
                    match_type = DuplicateClusterMember.MatchType.EXACT
                elif check.kind == DuplicateCheck.Kind.FILE:
                    match_type = DuplicateClusterMember.MatchType.REUPLOAD
                elif check.kind == DuplicateCheck.Kind.NEAR:
                    match_type = DuplicateClusterMember.MatchType.NEAR
                else:
                    match_type = DuplicateClusterMember.MatchType.MODIFIED

                DuplicateClusterMember.objects.create(
                    tenant=tenant,
                    cluster=cluster,
                    invoice=candidate,
                    match_type=match_type,
                    similarity_score=check.score,
                    matching_fields=check.reasons,
                    evidence={
                        'duplicate_check_id': str(check.id),
                        'reasons': check.reasons,
                    }
                )

            created_clusters.append(cluster)

            # Audit log
            AuditLog.objects.create(
                tenant=tenant,
                branch=data['primary'].branch,
                actor=actor,
                action='DUPLICATE_CLUSTER_CREATED',
                object_type='DuplicateCluster',
                object_id=str(cluster.id),
                metadata={
                    'primary_invoice': data['primary'].invoice_number,
                    'member_count': len(data['members']),
                    'detection_method': detection_method,
                },
            )

    return created_clusters


def review_duplicate_cluster(cluster, decision, actor, note=''):
    """Review and resolve a duplicate cluster."""
    if decision == 'CONFIRMED':
        cluster.status = DuplicateCluster.Status.CONFIRMED_DUPLICATE
        # Update all duplicate checks
        for member in cluster.members.all():
            check = DuplicateCheck.objects.filter(
                tenant=cluster.tenant,
                invoice=cluster.primary_invoice,
                candidate_invoice=member.invoice
            ).first()
            if check:
                check.decision = DuplicateCheck.Decision.CONFIRM_DUPLICATE
                check.decision_note = note
                check.decided_by = actor
                check.decided_at = timezone.now()
                check.save(update_fields=['decision', 'decision_note', 'decided_by', 'decided_at'])

        # Create spend leakage signal
        SpendLeakageSignal.objects.get_or_create(
            tenant=cluster.tenant,
            invoice=cluster.primary_invoice,
            code='DUPLICATE_INVOICE',
            defaults={
                'classification': SpendLeakageSignal.Classification.CONFIRMED,
                'amount': cluster.primary_invoice.invoice_total,
                'evidence': {
                    'cluster_id': str(cluster.id),
                    'detection_method': cluster.detection_method,
                    'member_count': cluster.members.count(),
                },
                'status': SpendLeakageSignal.Status.OPEN,
            }
        )

    elif decision == 'DISMISSED':
        cluster.status = DuplicateCluster.Status.FALSE_POSITIVE
        for member in cluster.members.all():
            check = DuplicateCheck.objects.filter(
                tenant=cluster.tenant,
                invoice=cluster.primary_invoice,
                candidate_invoice=member.invoice
            ).first()
            if check:
                check.decision = DuplicateCheck.Decision.NOT_DUPLICATE
                check.decision_note = note
                check.decided_by = actor
                check.decided_at = timezone.now()
                check.save(update_fields=['decision', 'decision_note', 'decided_by', 'decided_at'])

    cluster.reviewed_by = actor
    cluster.reviewed_at = timezone.now()
    cluster.review_note = note
    cluster.save(update_fields=['status', 'reviewed_by', 'reviewed_at', 'review_note', 'updated_at'])

    # Audit log
    AuditLog.objects.create(
        tenant=cluster.tenant,
        branch=cluster.primary_invoice.branch,
        actor=actor,
        action='DUPLICATE_CLUSTER_REVIEWED',
        object_type='DuplicateCluster',
        object_id=str(cluster.id),
        metadata={'decision': decision, 'note': note},
    )

    return cluster


def detect_reuploaded_documents(tenant, document, actor=None):
    """Detect if a newly uploaded document is a re-upload of an existing one."""
    # Compute fingerprint for new document
    fp = compute_document_fingerprint(document)

    if not fp:
        return []

    # Find matching fingerprints
    matches = find_duplicate_fingerprints(document, tenant)

    results = []
    for match_fp in matches:
        existing_doc = match_fp.document

        # Check if existing document is linked to an invoice
        existing_invoice = Invoice.objects.filter(document=existing_doc, tenant=tenant).first()
        if existing_invoice:
            results.append({
                'existing_document_id': str(existing_doc.id),
                'existing_invoice_id': str(existing_invoice.id),
                'existing_invoice_number': existing_invoice.invoice_number,
                'match_algorithm': match_fp.algorithm,
                'confidence': 'HIGH',
            })

    return results


def find_modified_invoice_copies(tenant, invoice, threshold=Decimal('0.80')):
    """Find potentially modified copies of an invoice (same vendor, similar amounts)."""
    candidates = Invoice.objects.filter(
        tenant=tenant,
        vendor=invoice.vendor
    ).exclude(pk=invoice.pk).exclude(
        duplicate_checks__decision=DuplicateCheck.Decision.NOT_DUPLICATE
    )

    if invoice.invoice_date:
        candidates = candidates.filter(
            invoice_date__range=(
                invoice.invoice_date - timedelta(days=180),
                invoice.invoice_date + timedelta(days=180)
            )
        )

    results = []
    for candidate in candidates.select_related('vendor')[:100]:
        # Skip if amounts are too different
        amount_ratio = _ratio_difference(invoice.invoice_total, candidate.invoice_total)
        if amount_ratio > 0.5:
            continue

        # Check for systematic modifications (round numbers, tax adjustments)
        modifications = []

        # Check if one is a round-number version of the other
        inv_total = invoice.invoice_total
        cand_total = candidate.invoice_total
        if abs(inv_total - round(inv_total)) < Decimal('1') and abs(cand_total - round(cand_total)) >= Decimal('1'):
            modifications.append('ROUND_NUMBER_ADJUSTMENT')
        elif abs(cand_total - round(cand_total)) < Decimal('1') and abs(inv_total - round(inv_total)) >= Decimal('1'):
            modifications.append('ROUND_NUMBER_ADJUSTMENT')

        # Check tax calculation differences
        if invoice.gst_total != candidate.gst_total:
            tax_diff = abs(invoice.gst_total - candidate.gst_total)
            if tax_diff > Decimal('0'):
                modifications.append('TAX_CALCULATION_DIFFERENCE')

        # Check line item count difference
        inv_lines = invoice.lines.count()
        cand_lines = candidate.lines.count()
        if abs(inv_lines - cand_lines) > 0:
            modifications.append('LINE_ITEM_COUNT_DIFFERENCE')

        if modifications:
            score = Decimal('0.85') - Decimal(str(len(modifications) * 0.05))
            score = max(score, threshold)
            results.append({
                'candidate_invoice_id': str(candidate.id),
                'candidate_invoice_number': candidate.invoice_number,
                'modifications': modifications,
                'amount_ratio': float(amount_ratio),
                'confidence_score': float(score),
            })

    return results