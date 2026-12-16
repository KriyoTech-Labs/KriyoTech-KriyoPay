from datetime import date
from decimal import Decimal

import pytest
from rest_framework.test import APIClient

from accounts.models import Membership, User
from invoices.models import DuplicateCheck, Invoice, InvoiceLine
from procurement.models import GRN, GRNLine, PurchaseOrder, PurchaseOrderLine
from tenants.models import Tenant
from vendors.models import Vendor

from .feature_extraction import extract_features
from .ml_engine import score_candidate
from .models import (
    MatchingCandidate,
    ReconciliationMatch,
    ReconciliationSession,
    SpendLeakageSignal,
)
from .sessions import run_session
from .spend_leakage import evaluate_invoice


def _tenant(name, key):
    from tenants.models import default_branch_for

    tenant = Tenant.objects.create(name=name, workspace_key=key)
    return tenant, default_branch_for(tenant.id)


def _owner(tenant, username):
    user = User.objects.create_user(username=username, email=f'{username}@test.local', password='pass-123')
    Membership.objects.create(tenant=tenant, user=user, role=Membership.Role.OWNER, branch_scope_enabled=False)
    return user


def _client(tenant, user):
    client = APIClient(HTTP_X_WORKSPACE=tenant.workspace_key)
    client.force_authenticate(user=user)
    return client


def _rows(response):
    payload = response.json()
    return payload['results'] if isinstance(payload, dict) and 'results' in payload else payload


def _invoice_with_lines(tenant, vendor, number, po_number='PO-REC-1', rate=Decimal('5')):
    po = PurchaseOrder.objects.filter(tenant=tenant, vendor=vendor, number=po_number).first()
    if po is None:
        po = PurchaseOrder.objects.create(
            tenant=tenant, vendor=vendor, number=po_number, order_date=date.today(), status='APPROVED'
        )
        PurchaseOrderLine.objects.create(
            tenant=tenant, purchase_order=po, line_no=1, item_code='W1', description='Widget',
            quantity=Decimal('10'), uom='EA', rate=Decimal('5'), gst_rate=Decimal('18'),
        )
        grn = GRN.objects.create(tenant=tenant, vendor=vendor, purchase_order=po, number=f'GRN-{number}')
        GRNLine.objects.create(
            tenant=tenant, grn=grn, purchase_order_line=po.lines.first(), description='Widget',
            item_code='W1', quantity_received=Decimal('10'), uom='EA',
        )
    invoice = Invoice.objects.create(tenant=tenant, vendor=vendor, invoice_number=number, po_number=po_number)
    InvoiceLine.objects.create(
        tenant=tenant, invoice=invoice, line_no=1, item_code='W1', description='Widget',
        quantity=Decimal('10'), rate=rate, gst_rate=Decimal('18'),
    )
    return invoice


@pytest.mark.django_db
def test_reconciliation_is_deterministic_and_does_not_auto_approve():
    tenant, _ = _tenant('Reconcile One', 'reconcile-one')
    vendor = Vendor.objects.create(tenant=tenant, name='Recon Supplier', approved=True)
    invoice = _invoice_with_lines(tenant, vendor, 'REC-INV-1')
    session = ReconciliationSession.objects.create(tenant=tenant, name='Batch 1')

    result = run_session(session.id)

    assert result.status == ReconciliationSession.Status.COMPLETED, result.summary
    match = ReconciliationMatch.objects.get(session=session, invoice=invoice)
    assert match.outcome == ReconciliationMatch.Outcome.MATCHED
    assert match.decision == ReconciliationMatch.Decision.PENDING
    assert match.confidence_source == 'DETERMINISTIC'
    assert match.confidence_band == 'HIGH'
    assert match.items.exists()


@pytest.mark.django_db
def test_fuzzy_and_ml_scores_are_advisory_only():
    tenant, _ = _tenant('Reconcile Two', 'reconcile-two')
    vendor = Vendor.objects.create(tenant=tenant, name='Recon Supplier', approved=True)
    invoice = _invoice_with_lines(tenant, vendor, 'REC-INV-2')
    duplicate = _invoice_with_lines(tenant, vendor, 'REC-INV-2-COPY')
    features = extract_features(invoice, duplicate)
    assert 0 <= features['vendor_name_similarity'] <= 1

    score = score_candidate(invoice, duplicate, tenant)
    assert score['probability'] is False
    assert score['source'] == 'RULE_FALLBACK'
    assert 'No trained model is active' in score['warning']

    session = ReconciliationSession.objects.create(tenant=tenant, name='Batch 2')
    run_session(session.id)
    assert MatchingCandidate.objects.filter(tenant=tenant, invoice=invoice).exists()
    match = ReconciliationMatch.objects.get(session=session, invoice=invoice)
    assert match.decision == ReconciliationMatch.Decision.PENDING


@pytest.mark.django_db
def test_pending_duplicate_is_potential_not_fraud():
    tenant, _ = _tenant('Reconcile Three', 'reconcile-three')
    vendor = Vendor.objects.create(tenant=tenant, name='Supplier', approved=True)
    invoice = _invoice_with_lines(tenant, vendor, 'REC-INV-3')
    other = _invoice_with_lines(tenant, vendor, 'REC-INV-3B')
    DuplicateCheck.objects.create(
        tenant=tenant, invoice=invoice, candidate_invoice=other, kind='SAME_NUMBER', score=99,
        decision=DuplicateCheck.Decision.PENDING,
    )

    evaluate_invoice(invoice)
    signal = SpendLeakageSignal.objects.get(tenant=tenant, invoice=invoice, code='POTENTIAL_DUPLICATE')

    assert signal.classification == SpendLeakageSignal.Classification.POTENTIAL
    assert 'fraud' not in str(signal.evidence).lower()


@pytest.mark.django_db
def test_api_scopes_sessions_and_matches_by_tenant():
    tenant_a, _ = _tenant('Reconcile API A', 'reconcile-api-a')
    tenant_b, _ = _tenant('Reconcile API B', 'reconcile-api-b')
    user_a = _owner(tenant_a, 'recon-api-a')
    user_b = _owner(tenant_b, 'recon-api-b')
    vendor_a = Vendor.objects.create(tenant=tenant_a, name='Vendor A', approved=True)
    vendor_b = Vendor.objects.create(tenant=tenant_b, name='Vendor B', approved=True)
    invoice_a = _invoice_with_lines(tenant_a, vendor_a, 'API-A-1')
    invoice_b = _invoice_with_lines(tenant_b, vendor_b, 'API-B-1')
    session_a = ReconciliationSession.objects.create(tenant=tenant_a, name='A')
    session_b = ReconciliationSession.objects.create(tenant=tenant_b, name='B')
    run_session(session_a.id)
    run_session(session_b.id)

    response = _client(tenant_a, user_a).get('/api/v1/reconciliation/sessions')
    assert response.status_code == 200
    assert [row['id'] for row in _rows(response)] == [str(session_a.id)]

    response = _client(tenant_a, user_a).get('/api/v1/reconciliation/matches')
    assert response.status_code == 200
    assert {row['invoice'] for row in _rows(response)} == {str(invoice_a.id)}


@pytest.mark.django_db
def test_session_create_and_synchronous_run_endpoint():
    tenant, _ = _tenant('Reconcile API Run', 'reconcile-api-run')
    user = _owner(tenant, 'recon-api-run')
    vendor = Vendor.objects.create(tenant=tenant, name='Vendor', approved=True)
    invoice = _invoice_with_lines(tenant, vendor, 'API-RUN-1')
    client = _client(tenant, user)

    created = client.post('/api/v1/reconciliation/sessions', {
        'name': 'Run batch', 'invoice_ids': [str(invoice.id)],
    }, format='json')
    assert created.status_code == 201, created.data

    session_id = created.json()['id']
    run = client.post(f'/api/v1/reconciliation/sessions/{session_id}/run', {'synchronous': True}, format='json')
    assert run.status_code == 200, run.data
    assert run.json()['status'] == ReconciliationSession.Status.COMPLETED
    assert ReconciliationMatch.objects.filter(session_id=session_id, invoice=invoice).exists()


@pytest.mark.django_db
def test_policy_endpoint_updates_thresholds_without_auto_approval():
    tenant, _ = _tenant('Reconcile Policy', 'reconcile-policy')
    user = _owner(tenant, 'recon-policy')
    client = _client(tenant, user)

    response = client.patch('/api/v1/reconciliation/policy', {
        'high_confidence_min': '0.9700', 'max_candidates': 5,
    }, format='json')
    assert response.status_code == 200, response.data
    assert response.json()['high_confidence_min'] == '0.9700'

    status_response = client.get('/api/v1/reconciliation/engine-status')
    assert status_response.status_code == 200
    assert status_response.json()['confidence_bands']['high'] == '0.9700'
