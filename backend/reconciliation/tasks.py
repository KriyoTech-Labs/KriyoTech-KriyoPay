"""Celery tasks for tenant-scoped reconciliation work."""

import logging

from celery import shared_task

logger = logging.getLogger(__name__)


@shared_task(bind=True, name='reconciliation.run_session')
def run_reconciliation_session(self, session_id, actor_id=None):
    """Run a reconciliation session outside the request/response cycle."""

    from .sessions import run_session

    session = run_session(session_id, actor_id=actor_id)
    return {'session_id': str(session.id), 'status': session.status, 'summary': session.summary}


@shared_task(bind=True, name='reconciliation.train_model')
def train_reconciliation_model(self, tenant_id, actor_id=None, notes='', limit=20000):
    """Train a versioned ranking model from explicit human feedback.

    Training is operator-triggered and isolated to one tenant. The model is
    advisory only; activation is a separate audited action.
    """

    from accounts.models import User
    from tenants.models import Tenant

    from .ml_engine import train_model

    tenant = Tenant.objects.filter(pk=tenant_id, is_deleted=False).first()
    if not tenant:
        raise ValueError('Tenant not found or deleted.')
    actor = User.objects.filter(pk=actor_id).first() if actor_id else None
    version = train_model(tenant, actor=actor, notes=notes, limit=limit)
    return {'version_id': str(version.id), 'version': version.version_label, 'samples': version.training_samples}


@shared_task(bind=True, name='reconciliation.vendor_statement_reconcile')
def reconcile_vendor_statements_task(self, tenant_id, actor_id=None, vendor_id=None, since_date=None):
    """Reconcile all supplier statements for a tenant."""

    from accounts.models import User
    from tenants.models import Tenant

    from .vendor_statement_reconciliation import bulk_reconcile_vendor_statements

    tenant = Tenant.objects.filter(pk=tenant_id, is_deleted=False).first()
    if not tenant:
        raise ValueError('Tenant not found or deleted.')
    actor = User.objects.filter(pk=actor_id).first() if actor_id else None

    since = None
    if since_date:
        from django.utils.dateparse import parse_datetime
        since = parse_datetime(since_date)

    results = bulk_reconcile_vendor_statements(tenant, actor=actor, vendor_id=vendor_id, since_date=since)
    return {'tenant_id': tenant_id, 'results': results}


@shared_task(bind=True, name='reconciliation.payment_reconcile')
def reconcile_payments_task(self, tenant_id, actor_id=None, since_date=None, branch_id=None):
    """Reconcile all invoices with payments for a tenant."""

    from accounts.models import User
    from tenants.models import Tenant

    from .payment_reconciliation import bulk_reconcile_payments

    tenant = Tenant.objects.filter(pk=tenant_id, is_deleted=False).first()
    if not tenant:
        raise ValueError('Tenant not found or deleted.')
    actor = User.objects.filter(pk=actor_id).first() if actor_id else None

    since = None
    if since_date:
        from django.utils.dateparse import parse_datetime
        since = parse_datetime(since_date)

    results = bulk_reconcile_payments(tenant, actor=actor, since_date=since, branch_id=branch_id)
    return {'tenant_id': tenant_id, 'results': results}


@shared_task(bind=True, name='reconciliation.duplicate_detection')
def run_duplicate_detection(self, tenant_id, actor_id=None, invoice_id=None):
    """Run duplicate detection for invoices."""

    from accounts.models import User
    from invoices.models import Invoice
    from tenants.models import Tenant

    from .duplicate_detection import detect_invoice_duplicates, build_duplicate_clusters

    tenant = Tenant.objects.filter(pk=tenant_id, is_deleted=False).first()
    if not tenant:
        raise ValueError('Tenant not found or deleted.')
    actor = User.objects.filter(pk=actor_id).first() if actor_id else None

    if invoice_id:
        invoice = Invoice.objects.filter(pk=invoice_id, tenant=tenant).first()
        if not invoice:
            raise ValueError('Invoice not found.')
        checks = detect_invoice_duplicates(invoice, tenant)
        return {'invoice_id': invoice_id, 'checks_created': len(checks)}

    # Run for all recent invoices
    from django.utils import timezone
    from datetime import timedelta

    recent_invoices = Invoice.objects.filter(
        tenant=tenant,
        created_at__gte=timezone.now() - timedelta(days=7)
    ).select_related('vendor')[:500]

    total_checks = 0
    for invoice in recent_invoices:
        checks = detect_invoice_duplicates(invoice, tenant)
        total_checks += len(checks)

    # Build clusters
    clusters = build_duplicate_clusters(tenant, actor=actor)

    return {
        'tenant_id': tenant_id,
        'invoices_processed': recent_invoices.count(),
        'checks_created': total_checks,
        'clusters_created': len(clusters),
    }


@shared_task(bind=True, name='reconciliation.kpi_snapshot')
def generate_kpi_snapshot(self, tenant_id, period='MONTHLY', branch_id=None, actor_id=None):
    """Generate KPI snapshot for a tenant."""

    from accounts.models import User
    from tenants.models import Tenant, Branch

    from .analytics_snapshots import compute_kpi_snapshot

    tenant = Tenant.objects.filter(pk=tenant_id, is_deleted=False).first()
    if not tenant:
        raise ValueError('Tenant not found or deleted.')
    actor = User.objects.filter(pk=actor_id).first() if actor_id else None

    branch = None
    if branch_id:
        branch = Branch.objects.filter(pk=branch_id, tenant=tenant).first()

    snapshot = compute_kpi_snapshot(
        tenant, branch=branch, period=period, actor=actor
    )
    return {'tenant_id': tenant_id, 'snapshot_id': str(snapshot.id), 'period': period}


@shared_task(bind=True, name='reconciliation.vendor_performance')
def compute_vendor_performance_task(self, tenant_id, branch_id=None, actor_id=None):
    """Compute vendor performance metrics."""

    from accounts.models import User
    from tenants.models import Tenant, Branch

    from .analytics_snapshots import compute_vendor_performance

    tenant = Tenant.objects.filter(pk=tenant_id, is_deleted=False).first()
    if not tenant:
        raise ValueError('Tenant not found or deleted.')
    actor = User.objects.filter(pk=actor_id).first() if actor_id else None

    branch = None
    if branch_id:
        branch = Branch.objects.filter(pk=branch_id, tenant=tenant).first()

    results = compute_vendor_performance(tenant, branch=branch)
    return {'tenant_id': tenant_id, 'vendor_count': results.count()}


@shared_task(bind=True, name='reconciliation.approval_escalations')
def check_approval_escalations_task(self):
    """Check for overdue approval instances and escalate."""

    from .approval_workflow import check_approval_escalations

    count = check_approval_escalations()
    return {'escalated_count': count}


@shared_task(bind=True, name='reconciliation.create_default_workflows')
def create_default_workflows_task(self, tenant_id, actor_id=None):
    """Create default approval workflows for a tenant."""

    from accounts.models import User
    from tenants.models import Tenant

    from .approval_workflow import create_default_workflows

    tenant = Tenant.objects.filter(pk=tenant_id, is_deleted=False).first()
    if not tenant:
        raise ValueError('Tenant not found or deleted.')
    actor = User.objects.filter(pk=actor_id).first() if actor_id else None

    workflows = create_default_workflows(tenant, actor=actor)
    return {'tenant_id': tenant_id, 'workflows_created': len(workflows)}


@shared_task(bind=True, name='reconciliation.enrich_bank_transactions')
def enrich_bank_transactions_task(self, tenant_id, statement_id=None, actor_id=None):
    """Enrich bank transactions for reconciliation."""

    from accounts.models import User
    from tenants.models import Tenant

    from .payment_reconciliation import enrich_bank_transaction
    from phase3.models import BankTransaction, BankStatement

    tenant = Tenant.objects.filter(pk=tenant_id, is_deleted=False).first()
    if not tenant:
        raise ValueError('Tenant not found or deleted.')
    actor = User.objects.filter(pk=actor_id).first() if actor_id else None

    txns = BankTransaction.objects.filter(tenant=tenant, enrichment__isnull=True)
    if statement_id:
        txns = txns.filter(statement_id=statement_id)

    enriched = 0
    for txn in txns.iterator(chunk_size=100):
        enrich_bank_transaction(txn, actor=actor)
        enriched += 1

    return {'tenant_id': tenant_id, 'enriched_count': enriched}