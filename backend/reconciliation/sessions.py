"""Session lifecycle helpers shared by API handlers and Celery workers."""

from django.db import transaction
from django.utils import timezone

from audit.models import AuditLog
from invoices.models import Invoice

from .hybrid_engine import reconcile_invoice
from .models import ReconciliationSession
from .spend_leakage import evaluate_invoice


def scoped_invoices(session):
    from config.branch_scope import selected_branch_ids

    queryset = Invoice.objects.filter(tenant_id=session.tenant_id)
    ids = (session.scope or {}).get('invoice_ids')
    if ids:
        queryset = queryset.filter(id__in=ids)
    branch_ids = (session.scope or {}).get('branch_ids')
    if branch_ids:
        queryset = queryset.filter(branch_id__in=branch_ids)
    elif session.branch_id:
        queryset = queryset.filter(branch_id=session.branch_id)
    return queryset.select_related('vendor')


@transaction.atomic
def start_session(session, actor=None):
    if session.status in {ReconciliationSession.Status.RUNNING, ReconciliationSession.Status.COMPLETED}:
        return session
    session.status = ReconciliationSession.Status.RUNNING
    session.started_at = timezone.now()
    session.error = ''
    session.save(update_fields=['status', 'started_at', 'error', 'updated_at'])
    AuditLog.objects.create(
        tenant=session.tenant,
        branch=session.branch,
        actor=actor,
        action='RECONCILIATION_SESSION_STARTED',
        object_type='ReconciliationSession',
        object_id=str(session.id),
        metadata={'scope': session.scope},
    )
    return session


@transaction.atomic
def run_session(session_id, actor_id=None, raise_errors=False):
    session = ReconciliationSession.objects.select_for_update().get(pk=session_id)
    start_session(session, actor=None)
    actor = None
    if actor_id:
        from accounts.models import User

        actor = User.objects.filter(id=actor_id, memberships__tenant_id=session.tenant_id).first()

    outcomes, failures = {}, []
    invoices = scoped_invoices(session)
    for invoice in invoices.iterator(chunk_size=100):
        try:
            match = reconcile_invoice(invoice, session=session, actor=actor)
            evaluate_invoice(invoice)
            outcomes[match.outcome] = outcomes.get(match.outcome, 0) + 1
        except Exception as error:
            failures.append({'invoice_id': str(invoice.id), 'error': str(error)[:500]})
            if raise_errors:
                raise

    session.refresh_from_db()
    session.status = ReconciliationSession.Status.FAILED if failures and not outcomes else (
        ReconciliationSession.Status.PARTIAL if failures else ReconciliationSession.Status.COMPLETED
    )
    session.completed_at = timezone.now()
    session.summary = {
        'outcomes': outcomes,
        'invoice_count': len(outcomes) + len(failures),
        'failures': failures[:50],
    }
    if failures:
        session.error = failures[0]['error']
    session.save(update_fields=['status', 'completed_at', 'summary', 'error', 'updated_at'])
    AuditLog.objects.create(
        tenant=session.tenant,
        branch=session.branch,
        actor=actor,
        action='RECONCILIATION_SESSION_FINISHED',
        object_type='ReconciliationSession',
        object_id=str(session.id),
        metadata={'status': session.status, 'summary': session.summary},
    )
    return session
