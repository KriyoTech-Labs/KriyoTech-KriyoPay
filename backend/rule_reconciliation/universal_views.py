"""REST APIs for the universal rule-based reconciliation engine.

Endpoints live under /api/v1/reconciliation/ and support all document categories
(supplier invoice, freight invoice, fuel bill, vehicle maintenance invoice).
Tenant-scoped via HasTenantMembership, branch-scoped via config.branch_scope,
RBAC-guarded writes. No AI/ML services are invoked.
"""

from django.core.paginator import Paginator
from django.db.models import Count, Q
from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import Membership
from accounts.permissions import HasTenantMembership
from audit.models import AuditLog
from config.branch_scope import apply_branch_filter, get_selected_branch, selected_branch_ids

from rule_reconciliation.models import (
    InvoiceException,
    ReconciliationExecution,
    ReconciliationRecord,
    RuleConfig,
)
from rule_reconciliation.services import (
    ExceptionManager,
    ReconciliationEngine,
    RuleConfigurationService,
    ToleranceManager,
)
from rule_reconciliation.services.config import UnknownRuleCode
from rule_reconciliation.strategies.registry import (
    is_document_type_supported,
    supported_document_types,
)
from rule_reconciliation.universal_serializers import (
    ExceptionResolveSerializer,
    ReconciliationExceptionSerializer,
    ReconciliationResultSerializer,
    RuleConfigSerializer,
    UniversalReconciliationDetailSerializer,
    UniversalReconciliationExecutionSerializer,
    UniversalReconciliationSummarySerializer,
)

READ_ROLES = {
    Membership.Role.OWNER,
    Membership.Role.FINANCE,
    Membership.Role.APPROVER,
    Membership.Role.AUDITOR,
    Membership.Role.PURCHASE,
    Membership.Role.STORE,
}
WRITE_ROLES = {Membership.Role.OWNER, Membership.Role.FINANCE}
APPROVER_ROLES = WRITE_ROLES | {Membership.Role.APPROVER}
EXCEPTION_ROLES = APPROVER_ROLES | {Membership.Role.PURCHASE, Membership.Role.STORE}

ORDERING_FIELDS = {
    'created_at': 'created_at', '-created_at': '-created_at',
    'updated_at': 'updated_at', '-updated_at': '-updated_at',
    'status': 'status', '-status': '-status',
    'document_type': 'document_type', '-document_type': '-document_type',
    'matched_amount': 'matched_amount', '-matched_amount': '-matched_amount',
}


def _require_role(request, roles):
    if request.membership.role not in roles:
        raise PermissionDenied('Your workspace role does not have access to this action.')


def _error_response(exc, conflict=False):
    return Response(
        {'error': {'code': 'UNIVERSAL_RECONCILIATION_CONFLICT' if conflict else 'VALIDATION_ERROR',
                   'message': str(exc)}},
        status=status.HTTP_409_CONFLICT if conflict else status.HTTP_400_BAD_REQUEST,
    )


def _get_record(request, pk):
    qs = apply_branch_filter(
        ReconciliationRecord.objects.filter(tenant=request.tenant), request,
    )
    return qs.filter(pk=pk).first()


def _paginate(queryset, request, serializer_cls):
    try:
        page = max(1, int(request.query_params.get('page', 1)))
        page_size = min(50, max(1, int(request.query_params.get('page_size', 25))))
    except (TypeError, ValueError):
        raise ValidationError({'page': 'Provide positive integer pagination values.'}) from None
    ordering = request.query_params.get('ordering', '-created_at')
    queryset = queryset.order_by(ORDERING_FIELDS.get(ordering, '-created_at'))
    paginator = Paginator(queryset, page_size)
    page_obj = paginator.get_page(page)
    return Response(
        {
            'count': paginator.count, 'page': page_obj.number,
            'page_size': page_size, 'num_pages': paginator.num_pages,
            'results': serializer_cls(page_obj.object_list, many=True).data,
        }
    )


class UniversalReconciliationCollection(APIView):
    """List reconciliation records; execute reconciliation for a document."""
    permission_classes = [HasTenantMembership]

    def get(self, request):
        _require_role(request, READ_ROLES)
        qs = ReconciliationRecord.objects.filter(tenant=request.tenant)
        qs = apply_branch_filter(qs, request)
        doc_type = request.query_params.get('document_type')
        if doc_type:
            qs = qs.filter(document_type=doc_type)
        status_filter = request.query_params.get('status')
        if status_filter:
            qs = qs.filter(status__in=[s.strip() for s in status_filter.split(',') if s.strip()])
        approval_status = request.query_params.get('approval_status')
        if approval_status:
            qs = qs.filter(approval_status=approval_status)
        search = (request.query_params.get('search') or '').strip()
        if search:
            qs = qs.filter(
                Q(document_label__icontains=search)
                | Q(document_id__icontains=search)
                | Q(invoice__invoice_number__icontains=search)
            )
        return _paginate(qs, request, UniversalReconciliationSummarySerializer)

    def post(self, request):
        """Execute reconciliation for a document.

        Body: {document_type, document_id, config?, reference_document_ids?}
        """
        _require_role(request, WRITE_ROLES)
        document_type = request.data.get('document_type')
        document_id = request.data.get('document_id')
        if not document_type or not document_id:
            return _error_response(ValidationError('document_type and document_id are required.'))
        try:
            record, execution, result = ReconciliationEngine.execute(
                document_type=document_type,
                document_id=document_id,
                tenant=request.tenant,
                user=request.user,
                config=request.data.get('config'),
                reference_document_ids=request.data.get('reference_document_ids', []),
                branch=get_selected_branch(request),
            )
        except Exception as exc:  # noqa: BLE001
            return _error_response(exc)
        return Response(
            {
                'record_id': str(record.pk),
                'execution_id': str(execution.pk),
                'run_number': execution.run_number,
                'status': execution.status,
                'record': UniversalReconciliationDetailSerializer(record).data,
                'result_summary': result.summary,
            },
            status=status.HTTP_201_CREATED,
        )


class UniversalReconciliationDetail(APIView):
    permission_classes = [HasTenantMembership]

    def get(self, request, pk):
        _require_role(request, READ_ROLES)
        record = _get_record(request, pk)
        if record is None:
            return Response({'error': {'code': 'NOT_FOUND', 'message': 'Reconciliation record not found.'}}, status=404)
        return Response(UniversalReconciliationDetailSerializer(record).data)


class UniversalReconciliationRerun(APIView):
    permission_classes = [HasTenantMembership]

    def post(self, request, pk):
        _require_role(request, WRITE_ROLES)
        record = _get_record(request, pk)
        if record is None:
            return Response({'error': {'code': 'NOT_FOUND', 'message': 'Reconciliation record not found.'}}, status=404)
        try:
            record, execution, result = ReconciliationEngine.rerun(
                record=record, user=request.user,
                config=request.data.get('config'),
                branch=get_selected_branch(request) or record.branch,
            )
        except Exception as exc:  # noqa: BLE001
            return _error_response(exc)
        return Response(
            {
                'execution_id': str(execution.pk),
                'run_number': execution.run_number,
                'status': execution.status,
                'record': UniversalReconciliationDetailSerializer(record).data,
            }
        )


class UniversalReconciliationResults(APIView):
    permission_classes = [HasTenantMembership]

    def get(self, request, pk):
        _require_role(request, READ_ROLES)
        record = _get_record(request, pk)
        if record is None:
            return Response({'error': {'code': 'NOT_FOUND', 'message': 'Reconciliation record not found.'}}, status=404)
        run_number = request.query_params.get('run_number')
        qs = ReconciliationExecution.objects.filter(reconciliation=record)
        if run_number:
            qs = qs.filter(run_number=run_number)
        execution = qs.order_by('-run_number').first()
        if execution is None:
            return Response({'error': {'code': 'NOT_FOUND', 'message': 'No execution found.'}}, status=404)
        return Response(UniversalReconciliationExecutionSerializer(execution).data)


class UniversalReconciliationExceptions(APIView):
    permission_classes = [HasTenantMembership]

    def get(self, request, pk):
        _require_role(request, READ_ROLES)
        record = _get_record(request, pk)
        if record is None:
            return Response({'error': {'code': 'NOT_FOUND', 'message': 'Reconciliation record not found.'}}, status=404)
        qs = InvoiceException.objects.filter(tenant=request.tenant, invoice=record.invoice) if record.invoice_id else InvoiceException.objects.none()
        status_filter = request.query_params.get('status')
        if status_filter:
            qs = qs.filter(status__in=[s.strip() for s in status_filter.split(',') if s.strip()])
        qs = qs.order_by('-created_at')
        return _paginate(qs, request, ReconciliationExceptionSerializer)


class UniversalExceptionCollection(APIView):
    permission_classes = [HasTenantMembership]

    def get(self, request):
        _require_role(request, READ_ROLES)
        qs = InvoiceException.objects.filter(tenant=request.tenant)
        qs = apply_branch_filter(qs, request)
        status_filter = request.query_params.get('status')
        if status_filter:
            qs = qs.filter(status__in=[s.strip() for s in status_filter.split(',') if s.strip()])
        exception_type = request.query_params.get('exception_type')
        if exception_type:
            qs = qs.filter(code=exception_type)
        severity = request.query_params.get('severity')
        if severity:
            qs = qs.filter(severity=severity)
        search = (request.query_params.get('search') or '').strip()
        if search:
            qs = qs.filter(
                Q(code__icontains=search) | Q(description__icontains=search)
            )
        qs = qs.order_by('-created_at')
        return _paginate(qs, request, ReconciliationExceptionSerializer)


class UniversalExceptionResolve(APIView):
    permission_classes = [HasTenantMembership]

    def post(self, request, pk):
        _require_role(request, EXCEPTION_ROLES)
        exception = InvoiceException.objects.filter(tenant=request.tenant, pk=pk).first()
        if exception is None:
            return Response({'error': {'code': 'NOT_FOUND', 'message': 'Exception not found.'}}, status=404)
        serializer = ExceptionResolveSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            exception = ExceptionManager.resolve(
                tenant=request.tenant, actor=request.user, exception=exception,
                action=serializer.validated_data['action'],
                note=serializer.validated_data.get('note', ''),
            )
        except ValueError as exc:
            return _error_response(exc)
        return Response(
            {
                'id': str(exception.pk), 'status': exception.status,
                'resolution_action': exception.resolution_action,
                'resolution_note': exception.resolution_note,
                'resolved_at': exception.resolved_at,
            }
        )


class UniversalDashboard(APIView):
    permission_classes = [HasTenantMembership]

    def get(self, request):
        _require_role(request, READ_ROLES)
        qs = ReconciliationRecord.objects.filter(tenant=request.tenant)
        qs = apply_branch_filter(qs, request)
        doc_type = request.query_params.get('document_type')
        if doc_type:
            qs = qs.filter(document_type=doc_type)
        status_filter = request.query_params.get('status')
        if status_filter:
            qs = qs.filter(status__in=[s.strip() for s in status_filter.split(',') if s.strip()])
        date_from = request.query_params.get('date_from')
        date_to = request.query_params.get('date_to')
        if date_from:
            qs = qs.filter(created_at__date__gte=date_from)
        if date_to:
            qs = qs.filter(created_at__date__lte=date_to)
        search = (request.query_params.get('search') or '').strip()
        if search:
            qs = qs.filter(document_label__icontains=search)

        from decimal import Decimal
        rows = list(qs)
        counts = {}
        for row in rows:
            counts[row.status] = counts.get(row.status, 0) + 1
        total_value = sum([(row.matched_amount or Decimal('0')) for row in rows]) if rows else Decimal('0')
        approved_value = sum(
            [(row.matched_amount or Decimal('0'))
             for row in rows
             if row.status == ReconciliationRecord.Status.APPROVED
             or row.approval_status == 'APPROVED']
        ) if rows else Decimal('0')
        pending_approvals = sum(1 for row in rows if row.approval_status == 'PENDING')
        outstanding_value = total_value - approved_value

        statuses = [c.value for c in ReconciliationRecord.Status]
        status_breakdown = [{'status': s, 'count': counts.get(s, 0)} for s in statuses]

        monthly = {}
        for row in rows:
            key = (row.created_at or row.updated_at).strftime('%Y-%m')
            m = monthly.setdefault(key, {'total': 0, 'matched': 0, 'mismatched': 0, 'amount': Decimal('0')})
            m['total'] += 1
            m['amount'] += row.matched_amount or Decimal('0')
            if row.status == ReconciliationRecord.Status.MATCHED:
                m['matched'] += 1
            elif row.status in {ReconciliationRecord.Status.MISMATCHED, ReconciliationRecord.Status.DUPLICATE}:
                m['mismatched'] += 1
        trend = [
            {'month': k, **v, 'amount': str(v['amount'])}
            for k, v in sorted(monthly.items())
        ][-12:]

        exception_counts = (
            InvoiceException.objects.filter(tenant=request.tenant)
            .values('code').annotate(count=Count('id'))
        )
        exception_breakdown = [{'code': e['code'], 'count': e['count']} for e in exception_counts]

        return Response({
            'kpis': {
                'total_reconciliations': len(rows),
                'matched': counts.get(ReconciliationRecord.Status.MATCHED, 0),
                'partially_matched': counts.get(ReconciliationRecord.Status.PARTIALLY_MATCHED, 0),
                'mismatched': counts.get(ReconciliationRecord.Status.MISMATCHED, 0),
                'duplicates': counts.get(ReconciliationRecord.Status.DUPLICATE, 0),
                'under_review': counts.get(ReconciliationRecord.Status.UNDER_REVIEW, 0),
                'pending_approvals': pending_approvals,
                'approved': counts.get(ReconciliationRecord.Status.APPROVED, 0),
                'rejected': counts.get(ReconciliationRecord.Status.REJECTED, 0),
                'total_value': str(total_value),
                'reconciled_value': str(approved_value),
                'outstanding_value': str(outstanding_value),
            },
            'charts': {
                'status_breakdown': status_breakdown,
                'monthly_trend': trend,
                'monthly_amounts': trend,
                'exception_types': exception_breakdown,
            },
        })


class UniversalRuleCollection(APIView):
    permission_classes = [HasTenantMembership]

    def get(self, request):
        _require_role(request, READ_ROLES)
        document_type = request.query_params.get('document_type')
        rules = []
        for dt in supported_document_types():
            if document_type and dt != document_type:
                continue
            for rd in RuleConfigurationService.canonical_rules_for(dt):
                rules.append({
                    'rule_code': rd['rule_code'], 'document_type': dt,
                    'name': rd['name'], 'description': rd.get('description', ''),
                    'category': rd.get('category', ''), 'severity': rd.get('severity', 'HIGH'),
                    'is_enabled': True, 'is_blocking': rd.get('is_blocking', True),
                    'execution_priority': rd.get('execution_priority', 100),
                    'tolerance_amount': str(rd.get('tolerance_amount', '0.00')),
                    'tolerance_percent': str(rd.get('tolerance_percent', '0.000')),
                })
        # Override with persisted enabled/severity/tolerance from active config
        for doc_type in {r['document_type'] for r in rules}:
            config = RuleConfigurationService.get_active_configuration(request.tenant, doc_type)
            if config:
                persisted = {r['rule_code']: r for r in config.rules}
                for r in rules:
                    if r['document_type'] == doc_type and r['rule_code'] in persisted:
                        p = persisted[r['rule_code']]
                        r['is_enabled'] = p.get('enabled', r['is_enabled'])
                        r['severity'] = p.get('severity', r['severity'])
                        r['is_blocking'] = p.get('is_blocking', r['is_blocking'])
                        r['execution_priority'] = p.get('execution_priority', r['execution_priority'])
                        r['tolerance_amount'] = str(p.get('tolerance_amount', r['tolerance_amount']))
                        r['tolerance_percent'] = str(p.get('tolerance_percent', r['tolerance_percent']))
        return Response({'results': rules})


class UniversalRuleConfigurationView(APIView):
    permission_classes = [HasTenantMembership]

    def get(self, request, document_type):
        _require_role(request, READ_ROLES)
        if document_type not in dict(ReconciliationRecord.DocumentType.choices):
            return Response({'error': {'code': 'VALIDATION_ERROR', 'message': 'Unknown document type.'}}, status=400)
        config = RuleConfigurationService.get_active_configuration(request.tenant, document_type)
        if config is None:
            return Response({'error': {'code': 'NOT_FOUND', 'message': 'No active configuration for this document type.'}}, status=404)
        return Response(RuleConfigSerializer(config).data)

    def put(self, request, document_type):
        _require_role(request, WRITE_ROLES)
        if document_type not in dict(ReconciliationRecord.DocumentType.choices):
            return Response({'error': {'code': 'VALIDATION_ERROR', 'message': 'Unknown document type.'}}, status=400)
        rules = request.data.get('rules')
        if not isinstance(rules, list):
            return _error_response(ValidationError('rules must be a list.'))
        try:
            config = RuleConfigurationService.update_configuration(
                request.tenant, document_type, rules, actor=request.user,
            )
        except ValueError as exc:
            return _error_response(exc)
        return Response(RuleConfigSerializer(config).data)


class UniversalRuleConfigurationHistory(APIView):
    permission_classes = [HasTenantMembership]

    def get(self, request, document_type):
        _require_role(request, READ_ROLES)
        if document_type not in dict(ReconciliationRecord.DocumentType.choices):
            return Response({'error': {'code': 'VALIDATION_ERROR', 'message': 'Unknown document type.'}}, status=400)
        qs = RuleConfigurationService.get_configuration_history(request.tenant, document_type)
        return Response({'results': RuleConfigSerializer(qs, many=True).data})


class UniversalDocumentTypes(APIView):
    permission_classes = [HasTenantMembership]

    def get(self, request):
        _require_role(request, READ_ROLES)
        return Response({
            'results': [
                {'code': c.value, 'label': c.label}
                for c in ReconciliationRecord.DocumentType
            ]
        })


class UniversalAuditLogCollection(APIView):
    permission_classes = [HasTenantMembership]

    def get(self, request):
        _require_role(request, READ_ROLES)
        qs = AuditLog.objects.filter(tenant=request.tenant, action__startswith='RECONCILIATION_').order_by('-created_at')[:200]
        return Response({
            'results': [
                {
                    'id': str(log.pk), 'action': log.action,
                    'object_type': log.object_type, 'object_id': log.object_id,
                    'actor_id': str(log.actor_id) if log.actor_id else None,
                    'metadata': log.metadata, 'created_at': log.created_at,
                }
                for log in qs
            ]
        })
