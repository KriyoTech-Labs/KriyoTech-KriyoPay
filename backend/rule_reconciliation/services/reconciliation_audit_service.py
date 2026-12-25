"""Append-only audit logging for deterministic reconciliation actions."""

from audit.models import AuditLog


def log_action(tenant, actor, action, instance, metadata=None, branch=None):
    return AuditLog.objects.create(
        tenant=tenant,
        branch_id=getattr(branch, 'pk', branch) or getattr(instance, 'branch_id', None),
        actor=actor,
        action=action,
        object_type=type(instance).__name__,
        object_id=str(instance.pk),
        metadata=metadata or {},
    )


def log_upload(tenant, actor, invoice, extraction_provider, warnings=None):
    return log_action(
        tenant,
        actor,
        'RULE_INVOICE_UPLOADED',
        invoice,
        {'provider': extraction_provider, 'warnings': warnings or []},
    )


def log_extraction_confirmed(tenant, actor, invoice, changed_fields=None):
    return log_action(
        tenant,
        actor,
        'RULE_EXTRACTION_CONFIRMED',
        invoice,
        {'version': invoice.version, 'changed_fields': changed_fields or []},
    )


def log_reconciliation_run(tenant, actor, reconciliation, run):
    return log_action(
        tenant,
        actor,
        'RULE_RECONCILIATION_RUN',
        reconciliation,
        {
            'run_number': run.run_number,
            'status': run.status,
            'summary': run.summary,
            'rules_version': run.rules_version,
        },
    )


def log_exception_resolution(tenant, actor, exception, action, note):
    return log_action(
        tenant,
        actor,
        'RULE_EXCEPTION_RESOLVED',
        exception,
        {
            'invoice_id': str(exception.invoice_id),
            'code': exception.code,
            'action': action,
            'note': note,
            'expected_value': exception.expected_value,
            'actual_value': exception.actual_value,
        },
    )


def log_decision(tenant, actor, reconciliation, decision, note=''):
    return log_action(
        tenant,
        actor,
        f'RULE_INVOICE_{decision}',
        reconciliation,
        {'invoice_id': str(reconciliation.invoice_id), 'status': reconciliation.status, 'note': note},
    )
