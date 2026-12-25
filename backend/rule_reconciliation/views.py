"""REST APIs for deterministic, rule-based invoice reconciliation.

All endpoints are tenant-scoped via HasTenantMembership, branch-scoped via
config.branch_scope, and write actions are RBAC-guarded. No AI/ML services are
invoked by any view in this module.
"""

from django.core.paginator import Paginator
from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import Membership
from accounts.permissions import HasTenantMembership
from audit.models import AuditLog
from config.branch_scope import apply_branch_filter, get_selected_branch, selected_branch_ids
from exceptions_app.models import InvoiceException

from rule_reconciliation.models import RuleConfig, RuleReconciliation
from rule_reconciliation.serializers import (
    ReconciliationDetailSerializer,
    ReconciliationSummarySerializer,
    RuleConfigSerializer,
)
from rule_reconciliation.services import (
    DuplicateInvoiceError,
    approve_reconciliation,
    apply_reviewed_invoice,
    assign_exception,
    dashboard_data,
    filtered_queryset,
    register_manual_invoice,
    reject_reconciliation,
    resolve_exception,
    run_reconciliation,
    submit_for_approval,
    upload_invoice_file,
)
from rule_reconciliation.services.approval_service import ApprovalError
from rule_reconciliation.services.exception_service import ExceptionResolutionError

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
    'created_at': 'created_at',
    '-created_at': '-created_at',
    'updated_at': 'updated_at',
    '-updated_at': '-updated_at',
    'status': 'status',
    '-status': '-status',
    'invoice__invoice_number': 'invoice__invoice_number',
    '-invoice__invoice_number': '-invoice__invoice_number',
    'invoice__invoice_date': 'invoice__invoice_date',
    '-invoice__invoice_date': '-invoice__invoice_date',
    'invoice__invoice_total': 'invoice__invoice_total',
    '-invoice__invoice_total': '-invoice__invoice_total',
}


def _require_role(request, roles):
    if request.membership.role not in roles:
        raise PermissionDenied('Your workspace role does not have access to this action.')


def _error_response(exc, conflict=False):
    return Response(
        {'error': {'code': 'RULE_RECONCILIATION_CONFLICT' if conflict else 'VALIDATION_ERROR', 'message': str(exc)}},
        status=status.HTTP_409_CONFLICT if conflict else status.HTTP_400_BAD_REQUEST,
    )


def _get_reconciliation(request, pk):
    qs = apply_branch_filter(
        RuleReconciliation.objects.filter(tenant=request.tenant).select_related('invoice', 'branch'),
        request,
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
            'count': paginator.count,
            'page': page_obj.number,
            'page_size': page_size,
            'num_pages': paginator.num_pages,
            'results': serializer_cls(page_obj.object_list, many=True).data,
        }
    )


class RuleInvoiceCollection(APIView):
    permission_classes = [HasTenantMembership]

    def get(self, request):
        _require_role(request, READ_ROLES)
        qs = filtered_queryset(request.tenant, request.query_params, selected_branch_ids(request))
        return _paginate(qs, request, ReconciliationSummarySerializer)

    def post(self, request):
        _require_role(request, WRITE_ROLES)
        try:
            branch = get_selected_branch(request)
            invoice, reconciliation = register_manual_invoice(
                request.tenant, branch, request.user, request.data
            )
        except DuplicateInvoiceError as exc:
            return _error_response(exc, conflict=True)
        except ValueError as exc:
            return _error_response(exc)
        return Response(
            {'invoice_id': str(invoice.pk), 'reconciliation': ReconciliationDetailSerializer(reconciliation).data},
            status=status.HTTP_201_CREATED,
        )


class RuleInvoiceUpload(APIView):
    permission_classes = [HasTenantMembership]

    def post(self, request):
        _require_role(request, WRITE_ROLES)
        file = request.FILES.get('file')
        if file is None:
            return _error_response(ValueError('Upload a PDF (.pdf) or Excel (.xlsx) invoice file.'))
        try:
            branch = get_selected_branch(request)
            invoice, reconciliation, parsed = upload_invoice_file(request.tenant, branch, request.user, file)
        except ValueError as exc:
            return _error_response(exc)
        return Response(
            {
                'invoice_id': str(invoice.pk),
                'reconciliation': ReconciliationDetailSerializer(reconciliation).data,
                'extraction': parsed,
            },
            status=status.HTTP_201_CREATED,
        )


class RuleInvoiceDetail(APIView):
    permission_classes = [HasTenantMembership]

    def get(self, request, pk):
        _require_role(request, READ_ROLES)
        reconciliation = _get_reconciliation(request, pk)
        if reconciliation is None:
            return Response({'error': {'code': 'NOT_FOUND', 'message': 'Reconciliation not found.'}}, status=404)
        return Response(ReconciliationDetailSerializer(reconciliation).data)

    def patch(self, request, pk):
        """Apply user-verified / corrected extracted data before running rules."""
        _require_role(request, WRITE_ROLES)
        reconciliation = _get_reconciliation(request, pk)
        if reconciliation is None:
            return Response({'error': {'code': 'NOT_FOUND', 'message': 'Reconciliation not found.'}}, status=404)
        try:
            invoice, reconciliation = apply_reviewed_invoice(reconciliation.invoice, request.user, request.data)
        except DuplicateInvoiceError as exc:
            return _error_response(exc, conflict=True)
        except ValueError as exc:
            return _error_response(exc)
        return Response(ReconciliationDetailSerializer(reconciliation).data)


class RuleInvoiceRun(APIView):
    permission_classes = [HasTenantMembership]

    def post(self, request, pk):
        _require_role(request, WRITE_ROLES)
        reconciliation = _get_reconciliation(request, pk)
        if reconciliation is None:
            return Response({'error': {'code': 'NOT_FOUND', 'message': 'Reconciliation not found.'}}, status=404)
        try:
            reconciliation, run = run_reconciliation(reconciliation.invoice, actor=request.user)
        except ValueError as exc:
            return _error_response(exc)
        return Response(
            {
                'run_id': str(run.pk),
                'run_number': run.run_number,
                'status': run.status,
                'reconciliation': ReconciliationDetailSerializer(reconciliation).data,
            }
        )


class RuleDecisions(APIView):
    permission_classes = [HasTenantMembership]

    def _action(self, request, pk):
        _require_role(request, APPROVER_ROLES)
        reconciliation = _get_reconciliation(request, pk)
        if reconciliation is None:
            return None, Response({'error': {'code': 'NOT_FOUND', 'message': 'Reconciliation not found.'}}, status=404)
        action = request.path.rstrip('/').rsplit('/', 1)[-1]
        try:
            if action == 'submit-for-approval':
                reconciliation = submit_for_approval(request.tenant, request.user, reconciliation)
            elif action == 'approve':
                reconciliation = approve_reconciliation(
                    request.tenant, request.user, reconciliation, request.data.get('note', '')
                )
            elif action == 'reject':
                reconciliation = reject_reconciliation(
                    request.tenant, request.user, reconciliation, request.data.get('reason', '')
                )
            else:
                return None, _error_response(ValueError('Unknown decision action.'))
        except ApprovalError as exc:
            return None, _error_response(exc)
        return Response(ReconciliationDetailSerializer(reconciliation).data), None

    def post(self, request, pk):
        result, error = self._action(request, pk)
        return error if error is not None else result


class RuleDashboard(APIView):
    permission_classes = [HasTenantMembership]

    def get(self, request):
        _require_role(request, READ_ROLES)
        return Response(dashboard_data(request.tenant, request.query_params, selected_branch_ids(request)))


class RuleExceptionCollection(APIView):
    permission_classes = [HasTenantMembership]

    def get(self, request):
        _require_role(request, READ_ROLES)
        qs = InvoiceException.objects.filter(tenant=request.tenant).select_related('invoice', 'assigned_to')
        qs = apply_branch_filter(qs, request)
        status_filter = request.query_params.get('status')
        if status_filter:
            qs = qs.filter(status__in=[s.strip() for s in status_filter.split(',') if s.strip()])
        code = request.query_params.get('code')
        if code:
            qs = qs.filter(code=code)
        severity = request.query_params.get('severity')
        if severity:
            qs = qs.filter(severity=severity)
        search = (request.query_params.get('search') or '').strip()
        if search:
            from django.db.models import Q

            qs = qs.filter(
                Q(invoice__invoice_number__icontains=search)
                | Q(description__icontains=search)
                | Q(code__icontains=search)
            )
        qs = qs.order_by('-created_at')
        try:
            page = max(1, int(request.query_params.get('page', 1)))
            page_size = min(50, max(1, int(request.query_params.get('page_size', 25))))
        except (TypeError, ValueError):
            raise ValidationError({'page': 'Provide positive integer pagination values.'}) from None
        paginator = Paginator(qs, page_size)
        page_obj = paginator.get_page(page)
        return Response(
            {
                'count': paginator.count,
                'page': page_obj.number,
                'page_size': page_size,
                'num_pages': paginator.num_pages,
                'results': [
                    {
                        'id': str(e.pk),
                        'invoice_id': str(e.invoice_id),
                        'invoice_number': e.invoice.invoice_number,
                        'code': e.code,
                        'description': e.description,
                        'expected_value': e.expected_value,
                        'actual_value': e.actual_value,
                        'severity': e.severity,
                        'priority': e.priority,
                        'blocking': e.blocking,
                        'status': e.status,
                        'assigned_to_id': str(e.assigned_to_id) if e.assigned_to_id else None,
                        'assigned_to': e.assigned_to.get_full_name() if e.assigned_to_id else None,
                        'resolution_action': e.resolution_action,
                        'resolution_note': e.resolution_note,
                        'override_reason': e.override_reason,
                        'details': e.details,
                        'sla_due_at': e.sla_due_at,
                        'created_at': e.created_at,
                        'resolved_at': e.resolved_at,
                    }
                    for e in page_obj.object_list
                ],
            }
        )


class RuleExceptionAssign(APIView):
    permission_classes = [HasTenantMembership]

    def post(self, request, pk):
        _require_role(request, EXCEPTION_ROLES)
        exception = InvoiceException.objects.filter(tenant=request.tenant, pk=pk).first()
        if exception is None:
            return Response({'error': {'code': 'NOT_FOUND', 'message': 'Exception not found.'}}, status=404)
        assignee_id = request.data.get('assigned_to_id')
        assignee = None
        if assignee_id:
            from accounts.models import User

            assignee = User.objects.filter(pk=assignee_id, membership__tenant=request.tenant, membership__is_active=True).first()
            if assignee is None:
                return _error_response(ValueError('Assignee is not an active member of this workspace.'))
        exception = assign_exception(request.tenant, request.user, exception, assignee)
        return Response({'id': str(exception.pk), 'status': exception.status, 'assigned_to_id': str(assignee.pk) if assignee else None})


class RuleExceptionResolve(APIView):
    permission_classes = [HasTenantMembership]

    def post(self, request, pk):
        _require_role(request, EXCEPTION_ROLES)
        exception = InvoiceException.objects.filter(tenant=request.tenant, pk=pk).first()
        if exception is None:
            return Response({'error': {'code': 'NOT_FOUND', 'message': 'Exception not found.'}}, status=404)
        try:
            exception = resolve_exception(
                request.tenant,
                request.user,
                exception,
                request.data.get('action', ''),
                request.data.get('note', ''),
            )
        except ExceptionResolutionError as exc:
            return _error_response(exc)
        return Response(
            {
                'id': str(exception.pk),
                'status': exception.status,
                'resolution_action': exception.resolution_action,
                'resolution_note': exception.resolution_note,
                'resolved_at': exception.resolved_at,
            }
        )


class RuleConfigView(APIView):
    permission_classes = [HasTenantMembership]

    def get(self, request):
        _require_role(request, READ_ROLES)
        config, _ = RuleConfig.objects.get_or_create(tenant=request.tenant)
        return Response(RuleConfigSerializer(config).data)

    def patch(self, request):
        _require_role(request, WRITE_ROLES)
        config, _ = RuleConfig.objects.get_or_create(tenant=request.tenant)
        serializer = RuleConfigSerializer(config, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save(version=config.version + 1)
        return Response(RuleConfigSerializer(config).data)


class RuleAuditLogCollection(APIView):
    permission_classes = [HasTenantMembership]

    def get(self, request):
        _require_role(request, READ_ROLES)
        qs = AuditLog.objects.filter(tenant=request.tenant, action__startswith='RULE_').order_by('-created_at')[:200]
        return Response(
            {
                'results': [
                    {
                        'id': str(log.pk),
                        'action': log.action,
                        'object_type': log.object_type,
                        'object_id': log.object_id,
                        'actor_id': str(log.actor_id) if log.actor_id else None,
                        'metadata': log.metadata,
                        'created_at': log.created_at,
                    }
                    for log in qs
                ]
            }
        )
