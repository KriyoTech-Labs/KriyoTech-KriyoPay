"""Generic deterministic reconciliation engine.

Dispatches to the registered strategy for a document type, executes it, and
persists an immutable execution (RuleRun) + reconciliation record. Shared
exception and audit services are used by all document types. No AI/ML.
"""

from __future__ import annotations

from decimal import Decimal, InvalidOperation
import json
from typing import Any, Dict, List, Optional, Tuple

from django.core.serializers.json import DjangoJSONEncoder
from django.db import transaction
from django.db.models import Max
from django.utils import timezone

from accounts.models import User
from audit.models import AuditLog
from exceptions_app.models import InvoiceException
from invoices.models import Invoice

from rule_reconciliation.models import (
    RuleConfig,
    RuleReconciliation,
    RuleResult,
    RuleRun,
)
from rule_reconciliation.strategies.base import (
    ReconciliationStrategy,
    RuleCheck,
    StrategyContext,
    StrategyResult,
)
from rule_reconciliation.strategies.registry import (
    document_registry,
    get_strategy_for,
    is_document_type_supported,
)


class EngineError(ValueError):
    pass


class UnsupportedDocumentType(EngineError):
    pass


class DocumentNotFound(EngineError):
    pass


def _to_decimal(value, default=Decimal('0')) -> Decimal:
    try:
        if value is None or value == '':
            return default
        if isinstance(value, Decimal):
            return value
        return Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError):
        return default


class ToleranceManager:
    """Resolves effective tolerance values for a rule from configuration."""

    @staticmethod
    def tolerance_for(document_type: str, rule_code: str, config: Dict[str, Any]):
        rules = config.get('rules') or []
        amount_tol = Decimal('0')
        percent_tol = Decimal('0')
        for entry in rules:
            if entry.get('rule_code') == rule_code:
                amount_tol = _to_decimal(entry.get('tolerance_amount', Decimal('0')))
                percent_tol = _to_decimal(entry.get('tolerance_percent', Decimal('0')))
                break
        return amount_tol, percent_tol

    @staticmethod
    def amount_within_tolerance(expected, actual, amount_tol, percent_tol) -> bool:
        exp = _to_decimal(expected)
        act = _to_decimal(actual)
        diff = abs(act - exp)
        allowed = max(_to_decimal(amount_tol), abs(exp) * _to_decimal(percent_tol) / Decimal(100))
        return diff <= allowed


class ExceptionManager:
    """Central exception management for reconciliation results."""

    @staticmethod
    def create_from_rule_checks(
        tenant, record: RuleReconciliation, execution: RuleRun,
        rule_checks: List[RuleCheck], actor: Optional[User] = None, branch=None,
    ) -> List[InvoiceException]:
        if record.invoice_id is None:
            return []
        created: List[InvoiceException] = []
        seen = set()
        for check in rule_checks:
            if check.status in {'PASS', 'SKIP'}:
                continue
            key = (check.rule_code, check.exception_code or check.rule_code)
            if key in seen:
                continue
            seen.add(key)
            exception = InvoiceException.objects.create(
                tenant=tenant,
                branch=branch,
                invoice=record.invoice,
                match_result=None,
                code=check.exception_code or check.rule_code,
                description=check.message[:2000],
                expected_value=str(check.expected)[:2000],
                actual_value=str(check.actual)[:2000],
                severity=check.severity or 'HIGH',
                priority=check.severity or 'HIGH',
                blocking=check.is_blocking,
                status=InvoiceException.Status.OPEN,
                details={'evidence': check.evidence},
            )
            created.append(exception)
        return created

    @staticmethod
    def resolve(tenant, actor, exception, action: str, note: str) -> InvoiceException:
        valid_actions = {'ACCEPT_VARIANCE', 'CORRECT_AND_RERUN', 'REJECT', 'MARK_FALSE_POSITIVE'}
        if action not in valid_actions:
            raise EngineError(f'Invalid resolution action: {action}')
        if not (note or '').strip():
            raise EngineError('A written justification is required to resolve an exception.')
        if exception.status in {InvoiceException.Status.RESOLVED, InvoiceException.Status.OVERRIDDEN}:
            raise EngineError('This exception is already resolved.')
        if exception.tenant_id != tenant.pk:
            raise EngineError('Exception not found in this workspace.')

        exception.resolution_action = action
        exception.resolution_note = note.strip()[:2000]
        exception.override_reason = note.strip()[:2000] if action in {'ACCEPT_VARIANCE', 'REJECT'} else ''
        exception.status = (
            InvoiceException.Status.OVERRIDDEN
            if action in {'ACCEPT_VARIANCE', 'REJECT'}
            else InvoiceException.Status.RESOLVED
        )
        exception.resolved_at = timezone.now()
        exception.save()
        AuditLog.objects.create(
            tenant=tenant, actor=actor, action='RECONCILIATION_EXCEPTION_RESOLVED',
            object_type=type(exception).__name__, object_id=str(exception.pk),
            metadata={'action': action, 'code': exception.code, 'note': note},
        )
        return exception

    @staticmethod
    def has_blocking_open(record: RuleReconciliation) -> bool:
        return InvoiceException.objects.filter(
            tenant=record.tenant, invoice=record.invoice,
            blocking=True,
            status__in={InvoiceException.Status.OPEN, InvoiceException.Status.ASSIGNED},
        ).exists()


def _map_exception_type(code: str) -> str:
    mapping = {
        'SUPPLIER_MATCH': 'SUPPLIER_MISMATCH', 'GSTIN_VALIDATION': 'GSTIN_MISMATCH',
        'GSTIN_MISMATCH': 'GSTIN_MISMATCH', 'AMOUNT_MATCH': 'AMOUNT_MISMATCH',
        'AMOUNT_MISMATCH': 'AMOUNT_MISMATCH', 'FUEL_QUANTITY_MATCH': 'QUANTITY_MISMATCH',
        'QUANTITY_MISMATCH': 'QUANTITY_MISMATCH', 'QTY_OVER_INVOICE': 'QUANTITY_MISMATCH',
        'FUEL_PRICE_VALIDATION': 'RATE_MISMATCH', 'RATE_MISMATCH': 'RATE_MISMATCH',
        'RATE_VARIANCE': 'RATE_MISMATCH', 'FREIGHT_RATE_VALIDATION': 'RATE_MISMATCH',
        'DUPLICATE_MATCH': 'DUPLICATE_DOCUMENT', 'DUPLICATE_FREIGHT_INVOICE': 'DUPLICATE_DOCUMENT',
        'DUPLICATE_FUEL_TRANSACTION': 'DUPLICATE_DOCUMENT',
        'DUPLICATE_MAINTENANCE_INVOICE': 'DUPLICATE_DOCUMENT',
        'TRIP_REFERENCE_MATCH': 'TRIP_MISMATCH', 'TRIP_MISMATCH': 'TRIP_MISMATCH',
        'VEHICLE_REGISTRATION_MATCH': 'VEHICLE_MISMATCH', 'VEHICLE_MISMATCH': 'VEHICLE_MISMATCH',
        'WORK_ORDER_MATCH': 'WORK_ORDER_MISMATCH', 'WORK_ORDER_MISMATCH': 'WORK_ORDER_MISMATCH',
        'TAX_CALCULATION': 'TAX_MISMATCH', 'TAX_MISMATCH': 'TAX_MISMATCH',
        'TAX_VALIDATION': 'TAX_MISMATCH', 'LOADING_UNLOADING_CHARGE_VALIDATION': 'UNAPPROVED_CHARGE',
        'DETENTION_CHARGE_VALIDATION': 'UNAPPROVED_CHARGE',
        'TOLL_ADDITIONAL_EXPENSE_VALIDATION': 'UNAPPROVED_CHARGE', 'UNAPPROVED_CHARGE': 'UNAPPROVED_CHARGE',
        'MISSING_GRN': 'REFERENCE_NOT_FOUND', 'PO_NOT_FOUND': 'REFERENCE_NOT_FOUND',
        'REFERENCE_NOT_FOUND': 'REFERENCE_NOT_FOUND',
        'INVALID_GST_COMBINATION': 'INVALID_TAX_COMBINATION', 'ALREADY_PROCESSED': 'ALREADY_PROCESSED',
    }
    return mapping.get(code, 'AMOUNT_MISMATCH')


class ReconciliationEngine:
    """Central reconciliation engine."""

    @classmethod
    def execute(
        cls, *,
        document_type: str,
        document_id,
        tenant,
        user: Optional[User] = None,
        config: Optional[Dict[str, Any]] = None,
        reference_document_ids: Optional[List[str]] = None,
        branch=None,
    ) -> Tuple[RuleReconciliation, RuleRun, StrategyResult]:
        if not is_document_type_supported(document_type):
            raise UnsupportedDocumentType(
                f'Document type {document_type} is not supported by the reconciliation engine.'
            )

        strategy_cls = get_strategy_for(document_type)
        strategy: ReconciliationStrategy = strategy_cls()

        context = StrategyContext(
            document_type=document_type,
            document_id=str(document_id),
            tenant_id=str(tenant.pk),
            branch_id=str(branch.pk) if branch else None,
            user_id=str(user.pk) if user else None,
            config=config or {},
            reference_document_ids=reference_document_ids or [],
        )

        if not strategy.validate_document(context):
            raise DocumentNotFound(
                f'Document {document_id} of type {document_type} not found or not reconcilable in this tenant.'
            )

        context = strategy.prepare_context(context)
        result: StrategyResult = strategy.execute_reconciliation(context)
        return cls._persist(
            tenant=tenant, strategy=strategy, context=context, result=result,
            user=user, branch=branch,
        )

    @classmethod
    def rerun(
        cls, *,
        record: RuleReconciliation,
        user: Optional[User] = None,
        config: Optional[Dict[str, Any]] = None,
        branch=None,
    ) -> Tuple[RuleReconciliation, RuleRun, StrategyResult]:
        return cls.execute(
            document_type=record.document_type,
            document_id=record.document_id if record.document_id else record.invoice_id,
            tenant=record.tenant,
            user=user,
            config=config,
            reference_document_ids=[],
            branch=branch or record.branch,
        )

    @classmethod
    def _persist(
        cls, *, tenant, strategy: ReconciliationStrategy, context: StrategyContext,
        result: StrategyResult, user: Optional[User], branch=None,
    ) -> Tuple[RuleReconciliation, RuleRun, StrategyResult]:
        document_id = context.document_id if context.document_id else str(context.resolved_document.pk)
        invoice = context.resolved_document if isinstance(context.resolved_document, Invoice) else None

        with transaction.atomic():
            record, created = RuleReconciliation.objects.select_for_update().get_or_create(
                tenant=tenant,
                document_type=context.document_type,
                document_id=document_id,
                defaults={
                    'branch': branch,
                    'invoice': invoice,
                    'status': RuleReconciliation.Status.PENDING_RECONCILIATION,
                    'run_number': 0,
                    'summary': {},
                },
            )
            previous_status = record.status
            if branch and not record.branch_id:
                record.branch = branch
            record.status = _map_status(result.status)
            record.run_number = (record.run_number or 0) + 1
            record.summary = result.summary
            record.save()

            max_exec = (
                record.runs.aggregate(m=Max('run_number'))['m'] or 0
            )
            execution_number = max_exec + 1
            execution = RuleRun.objects.create(
                tenant=tenant,
                branch=branch or record.branch,
                reconciliation=record,
                run_number=execution_number,
                status=_map_status(result.status),
                rules_version='rules-1.0',
                totals=result.totals,
                summary=result.summary,
                comparison_rows=result.comparison_rows,
                config_snapshot=json.loads(json.dumps(context.config, cls=DjangoJSONEncoder)),
                triggered_by=user,
                completed_at=timezone.now(),
            )

            for check in result.rule_checks:
                RuleResult.objects.create(
                    tenant=tenant,
                    run=execution,
                    rule_code=check.rule_code,
                    status=check.status,
                    severity=check.severity,
                    expected=str(check.expected),
                    actual=str(check.actual),
                    difference=str(check.difference),
                    tolerance=str(check.tolerance),
                    message=check.message,
                    evidence=check.evidence,
                )

            # Central exception management.
            ExceptionManager.create_from_rule_checks(
                tenant, record, execution, result.rule_checks,
                actor=user, branch=branch or record.branch,
            )

            record.last_run = execution
            record.save(update_fields=['last_run', 'updated_at'])

            AuditLog.objects.create(
                tenant=tenant, actor=user, action='RECONCILIATION_RUN',
                object_type='RuleRun', object_id=str(execution.pk),
                metadata={
                    'record_id': str(record.pk), 'document_type': record.document_type,
                    'document_id': str(record.document_id),
                    'run_number': execution.run_number, 'status': execution.status,
                    'summary': execution.summary,
                },
            )

        return record, execution, result


def _map_status(strategy_status: str) -> str:
    mapping = {
        'MATCHED': RuleReconciliation.Status.MATCHED,
        'PARTIALLY_MATCHED': RuleReconciliation.Status.PARTIALLY_MATCHED,
        'MISMATCHED': RuleReconciliation.Status.MISMATCHED,
        'DUPLICATE': RuleReconciliation.Status.DUPLICATE,
        'UNDER_REVIEW': RuleReconciliation.Status.UNDER_REVIEW,
    }
    return mapping.get(strategy_status, RuleReconciliation.Status.MISMATCHED)
