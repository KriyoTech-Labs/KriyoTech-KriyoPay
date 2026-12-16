"""API views for the tenant-isolated reconciliation engine."""

from decimal import Decimal, InvalidOperation
from uuid import UUID

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import HasTenantMembership
from audit.models import AuditLog
from config.branch_scope import scope_to_selected_branch, selected_branch_ids
from invoices.models import Invoice

from . import analytics, ml_engine
from .models import (
    BankTransactionEnrichment,
    DocumentFingerprint,
    DuplicateCluster,
    DuplicateClusterMember,
    ExtractionCorrection,
    MatchingCandidate,
    MLModelVersion,
    PaymentReconciliation,
    QualityInspection,
    ReconciliationApprovalDecision,
    ReconciliationApprovalInstance,
    ReconciliationApprovalStep,
    ReconciliationApprovalWorkflow,
    ReconciliationKPISnapshot,
    ReconciliationMatch,
    ReconciliationSession,
    SpendLeakageSignal,
    TenantReconciliationPolicy,
    VendorReconciliationPerformance,
    VendorStatementEntryMatch,
    VendorStatementReconciliation,
)
from .serializers import (
    ApprovalDecisionSerializer,
    ApprovalEscalationCheckSerializer,
    BankTransactionEnrichmentSerializer,
    CandidateDecisionSerializer,
    CreateDefaultWorkflowsSerializer,
    DuplicateClusterDecisionSerializer,
    DuplicateClusterMemberSerializer,
    DuplicateClusterSerializer,
    DocumentFingerprintSerializer,
    ExtractionCorrectionCreateSerializer,
    ExtractionCorrectionSerializer,
    KPISnapshotRequestSerializer,
    LeakageDecisionSerializer,
    MatchDecisionSerializer,
    MatchingCandidateSerializer,
    MLModelVersionSerializer,
    PaymentReconcileRequestSerializer,
    PaymentReconciliationSerializer,
    PolicySerializer,
    PolicyUpdateSerializer,
    QualityInspectionCreateSerializer,
    QualityInspectionSerializer,
    ReconciliationApprovalInstanceSerializer,
    ReconciliationApprovalStepSerializer,
    ReconciliationApprovalWorkflowCreateSerializer,
    ReconciliationApprovalWorkflowSerializer,
    ReconciliationKPISnapshotSerializer,
    ReconciliationMatchSerializer,
    ReconciliationSessionSerializer,
    ReportRequestSerializer,
    SessionCreateSerializer,
    SessionRunSerializer,
    SpendLeakageSerializer,
    TrainModelSerializer,
    VendorPerformanceGenerateSerializer,
    VendorPerformanceRequestSerializer,
    VendorReconciliationPerformanceSerializer,
    VendorStatementEntryMatchSerializer,
    VendorStatementReconcileRequestSerializer,
    VendorStatementReconciliationSerializer,
)
from .sessions import run_session


def _role(request, *roles):
    return getattr(getattr(request, 'membership', None), 'role', None) in roles


def _require_approver(request):
    from accounts.models import Membership

    if not _role(request, Membership.Role.OWNER, Membership.Role.FINANCE, Membership.Role.APPROVER):
        raise PermissionDenied('Approver, finance, or owner role is required for this decision.')


def _audit(request, action, instance, metadata=None):
    AuditLog.objects.create(
        tenant=request.tenant,
        branch=getattr(instance, 'branch', None),
        actor=request.user,
        action=action,
        object_type=type(instance).__name__,
        object_id=str(instance.pk),
        metadata=metadata or {},
    )


def _tenant_object(model, request, pk, **extra):
    row = model.objects.filter(pk=pk, tenant=request.tenant, **extra).first()
    if row is None:
        raise ValidationError({'detail': 'Record not found in this workspace.'})
    return row


class ReconciliationSessionViewSet(viewsets.ModelViewSet):
    serializer_class = ReconciliationSessionSerializer
    permission_classes = [HasTenantMembership]
    http_method_names = ['get', 'post', 'head', 'options']

    def get_queryset(self):
        return scope_to_selected_branch(
            ReconciliationSession.objects.filter(tenant=self.request.tenant), self.request
        ).select_related('branch', 'created_by').order_by('-created_at')

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        serializer = SessionCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        branch_ids = [str(value) for value in data.get('branch_ids', [])]
        allowed = selected_branch_ids(request)
        if allowed is not None and branch_ids and not set(branch_ids).issubset({str(value) for value in allowed}):
            raise PermissionDenied('You cannot run reconciliation for a branch outside your scope.')
        invoice_ids = [str(value) for value in data.get('invoice_ids', [])]
        if invoice_ids:
            invoices = Invoice.objects.filter(tenant=request.tenant, id__in=invoice_ids)
            if branch_ids:
                invoices = invoices.filter(branch_id__in=branch_ids)
            elif allowed is not None:
                invoices = invoices.filter(branch_id__in=allowed)
            if invoices.count() != len(set(invoice_ids)):
                raise ValidationError({'invoice_ids': 'One or more invoices are outside the selected scope.'})
        scope = {
            'invoice_ids': invoice_ids,
            'branch_ids': branch_ids,
            'policy': data.get('policy', {}),
        }
        branch_id = branch_ids[0] if len(branch_ids) == 1 else None
        session, created = ReconciliationSession.objects.get_or_create(
            tenant=request.tenant,
            idempotency_key=data.get('idempotency_key', ''),
            defaults={
                'name': data['name'],
                'branch_id': branch_id,
                'scope': scope,
                'created_by': request.user,
                'rules_version': 'hybrid-1',
            },
        ) if data.get('idempotency_key') else (
            ReconciliationSession.objects.create(
                tenant=request.tenant,
                name=data['name'],
                branch_id=branch_id,
                scope=scope,
                created_by=request.user,
                rules_version='hybrid-1',
            ),
            True,
        )
        if not created:
            return Response(ReconciliationSessionSerializer(session).data, status=status.HTTP_200_OK)
        _audit(request, 'RECONCILIATION_SESSION_CREATED', session, {'scope': scope})
        return Response(ReconciliationSessionSerializer(session).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'], url_path='run')
    def run(self, request, pk=None):
        serializer = SessionRunSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        session = self.get_object()
        if session.status in {
            ReconciliationSession.Status.RUNNING,
            ReconciliationSession.Status.COMPLETED,
            ReconciliationSession.Status.PARTIAL,
        }:
            raise ValidationError({'detail': 'This session has already been run. Create a new session to rerun.'})
        if serializer.validated_data['synchronous']:
            session = run_session(session.id, actor_id=request.user.id)
            return Response(ReconciliationSessionSerializer(session).data)
        from .tasks import run_reconciliation_session

        task = run_reconciliation_session.delay(str(session.id), str(request.user.id))
        _audit(request, 'RECONCILIATION_SESSION_QUEUED', session, {'task_id': task.id})
        return Response(
            {'id': str(session.id), 'status': ReconciliationSession.Status.RUNNING, 'task_id': task.id},
            status=status.HTTP_202_ACCEPTED,
        )


class ReconciliationMatchViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = ReconciliationMatchSerializer
    permission_classes = [HasTenantMembership]
    filterset_fields = {
        'outcome': ['exact', 'in'], 'decision': ['exact', 'in'], 'invoice_id': ['exact'],
        'session_id': ['exact'], 'confidence_band': ['exact'],
    }
    ordering_fields = ['created_at', 'confidence', 'outcome']

    def get_queryset(self):
        return scope_to_selected_branch(
            ReconciliationMatch.objects.filter(tenant=self.request.tenant), self.request
        ).select_related('invoice', 'invoice__vendor', 'session', 'branch').prefetch_related('items').order_by('-created_at')

    @action(detail=True, methods=['post'], url_path='decision')
    @transaction.atomic
    def decision(self, request, pk=None):
        _require_approver(request)
        serializer = MatchDecisionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        match = self.get_object()
        data = serializer.validated_data
        match.decision = data['decision']
        match.decision_note = data.get('note', '')
        match.decision_by = request.user
        match.decision_at = timezone.now()
        match.save(update_fields=['decision', 'decision_note', 'decision_by', 'decision_at', 'updated_at'])
        _audit(request, 'RECONCILIATION_MATCH_DECIDED', match, {'decision': match.decision})
        return Response(ReconciliationMatchSerializer(match).data)


class MatchingCandidateViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = MatchingCandidateSerializer
    permission_classes = [HasTenantMembership]
    filterset_fields = {'invoice_id': ['exact'], 'candidate_type': ['exact'], 'status': ['exact']}

    def get_queryset(self):
        rows = MatchingCandidate.objects.filter(tenant=self.request.tenant)
        invoice_id = self.request.query_params.get('invoice_id')
        if invoice_id:
            try:
                allowed = selected_branch_ids(self.request)
                queryset = Invoice.objects.filter(tenant=self.request.tenant, id=UUID(str(invoice_id)))
                if allowed is not None:
                    queryset = queryset.filter(branch_id__in=allowed)
                if not queryset.exists():
                    return rows.none()
            except ValueError:
                return rows.none()
        return rows.select_related('reviewed_by').order_by('rank', 'created_at')

    @action(detail=True, methods=['post'], url_path='decision')
    @transaction.atomic
    def decision(self, request, pk=None):
        _require_approver(request)
        serializer = CandidateDecisionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        candidate = _tenant_object(MatchingCandidate, request, pk)
        data = serializer.validated_data
        candidate.status = data['decision']
        candidate.reviewed_by = request.user
        candidate.reviewed_at = timezone.now()
        candidate.explanation = {**candidate.explanation, 'rationale': data.get('rationale', '')}
        candidate.save(update_fields=['status', 'reviewed_by', 'reviewed_at', 'explanation'])
        invoice = candidate.invoice
        if data['decision'] == MatchingCandidate.Status.REJECTED:
            from .models import MLMatchFeedback

            MLMatchFeedback.objects.create(
                tenant=request.tenant,
                invoice=invoice,
                candidate=candidate,
                label=MLMatchFeedback.Label.REJECTED,
                rationale=data.get('rationale', ''),
                created_by=request.user,
            )
        AuditLog.objects.create(
            tenant=request.tenant,
            branch=invoice.branch,
            actor=request.user,
            action='MATCH_CANDIDATE_DECIDED',
            object_type='MatchingCandidate',
            object_id=str(candidate.id),
            metadata={'decision': candidate.status, 'candidate_type': candidate.candidate_type},
        )
        return Response(MatchingCandidateSerializer(candidate).data)


class ExtractionCorrectionViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = ExtractionCorrectionSerializer
    permission_classes = [HasTenantMembership]
    filterset_fields = {'invoice_id': ['exact'], 'field': ['exact']}

    def get_queryset(self):
        return scope_to_selected_branch(
            ExtractionCorrection.objects.filter(tenant=self.request.tenant), self.request
        ).select_related('invoice', 'corrected_by').order_by('-created_at')

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        serializer = ExtractionCorrectionCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        invoice_id = request.data.get('invoice')
        if not invoice_id:
            raise ValidationError({'invoice': 'This field is required.'})
        invoice = _tenant_object(Invoice, request, invoice_id)
        if not data.get('document_id') and invoice.document_id:
            data['document_id'] = invoice.document_id
        apply = data.pop('apply_to_invoice', False)
        original = data.get('original_value')
        if original is None:
            original = getattr(invoice, data['field'], None)
            data['original_value'] = original
        correction = ExtractionCorrection.objects.create(
            tenant=request.tenant,
            branch=invoice.branch,
            invoice=invoice,
            corrected_by=request.user,
            **data,
        )
        if apply:
            self._apply(invoice, data['field'], data['corrected_value'])
        _audit(request, 'EXTRACTION_CORRECTION_RECORDED', correction, {
            'field': data['field'], 'apply_to_invoice': apply,
        })
        return Response(ExtractionCorrectionSerializer(correction).data, status=status.HTTP_201_CREATED)

    @staticmethod
    def _apply(invoice, field, value):
        from invoices.policies import ensure_invoice_editable

        ensure_invoice_editable(invoice)
        mapping = {
            'invoice_number': str(value),
            'invoice_date': value,
            'supplier_name': str(value),
            'invoice_total': Decimal(str(value)),
            'taxable_amount': Decimal(str(value)),
            'gst_total': Decimal(str(value)),
            'po_number': str(value or ''),
            'currency': str(value),
        }
        if field not in mapping:
            raise ValidationError({'field': 'This field cannot be written directly to an invoice.'})
        setattr(invoice, field, mapping[field])
        invoice.save(update_fields=[field, 'updated_at'])


class QualityInspectionViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = QualityInspectionSerializer
    permission_classes = [HasTenantMembership]
    filterset_fields = {'grn_id': ['exact'], 'result': ['exact'], 'vendor_id': ['exact']}

    def get_queryset(self):
        return scope_to_selected_branch(
            QualityInspection.objects.filter(tenant=self.request.tenant), self.request
        ).select_related('grn', 'vendor', 'branch').order_by('-created_at')

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        serializer = QualityInspectionCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        from procurement.models import GRN

        grn = _tenant_object(GRN, request, data.pop('grn'))
        allowed = selected_branch_ids(request)
        if allowed is not None and grn.branch_id and grn.branch_id not in allowed:
            raise PermissionDenied('You cannot record quality results for this branch.')
        accepted = data.pop('accepted_quantity', Decimal('0'))
        rejected = data.pop('rejected_quantity', Decimal('0'))
        if accepted < 0 or rejected < 0:
            raise ValidationError({'accepted_quantity': 'Quantities cannot be negative.'})
        if accepted == 0 and data['result'] != 'REJECTED':
            raise ValidationError({'accepted_quantity': 'Accepted quantity is required unless the inspection is rejected.'})
        result = data['result']
        inspection = QualityInspection.objects.create(
            tenant=request.tenant,
            branch=grn.branch,
            grn=grn,
            vendor=grn.vendor,
            created_by=request.user,
            accepted_quantity=accepted,
            rejected_quantity=rejected,
            **data,
        )
        grn.quality_status = result
        grn.quality_note = data.get('note', '')
        grn.save(update_fields=['quality_status', 'quality_note'])
        _audit(request, 'QUALITY_INSPECTION_RECORDED', inspection, {'grn_id': str(grn.id), 'result': result})
        return Response(QualityInspectionSerializer(inspection).data, status=status.HTTP_201_CREATED)


class SpendLeakageViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = SpendLeakageSerializer
    permission_classes = [HasTenantMembership]
    filterset_fields = {
        'invoice_id': ['exact'], 'code': ['exact'], 'classification': ['exact'], 'status': ['exact'],
    }

    def get_queryset(self):
        return scope_to_selected_branch(
            SpendLeakageSignal.objects.filter(tenant=self.request.tenant), self.request
        ).select_related('invoice').order_by('-created_at')

    @action(detail=True, methods=['post'], url_path='decision')
    @transaction.atomic
    def decision(self, request, pk=None):
        _require_approver(request)
        serializer = LeakageDecisionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        signal = self.get_object()
        data = serializer.validated_data
        signal.status = data['status']
        signal.note = data.get('note', '')
        signal.decision_by = request.user
        signal.decision_at = timezone.now()
        signal.save(update_fields=['status', 'note', 'decision_by', 'decision_at', 'updated_at'])
        _audit(request, 'SPEND_LEAKAGE_DECIDED', signal, {'status': signal.status, 'code': signal.code})
        return Response(SpendLeakageSerializer(signal).data)


class OverviewView(APIView):
    permission_classes = [HasTenantMembership]

    def get(self, request):
        filters = {
            'from': request.query_params.get('from'),
            'to': request.query_params.get('to'),
            'vendor_id': request.query_params.get('vendor_id'),
            'status': request.query_params.get('status'),
        }
        allowed = selected_branch_ids(request)
        branch_id = request.query_params.get('branch_id')
        if branch_id:
            if allowed is not None and str(branch_id) not in {str(value) for value in allowed}:
                raise PermissionDenied('You do not have access to this branch.')
            filters['branch_id'] = branch_id
        elif allowed is not None and len(allowed) == 1:
            filters['branch_id'] = next(iter(allowed))
        return Response(analytics.overview(request.tenant, filters))


class ReportView(APIView):
    permission_classes = [HasTenantMembership]

    def post(self, request):
        serializer = ReportRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        filters = {
            'from': data.get('from_date'),
            'to': data.get('to_date'),
            'vendor_id': data.get('vendor_id'),
            'status': data.get('status'),
            'branch_id': data.get('branch_id'),
        }
        allowed = selected_branch_ids(request)
        if filters['branch_id'] and allowed is not None and str(filters['branch_id']) not in {str(value) for value in allowed}:
            raise PermissionDenied('You do not have access to this branch.')
        rows, title = analytics.report_rows(request.tenant, data['name'], filters)
        fmt = data['format']
        _audit(request, 'RECONCILIATION_REPORT_GENERATED', request.tenant, {
            'report': data['name'], 'format': fmt, 'rows': len(rows),
        })
        if fmt == 'json':
            return Response({'title': title, 'rows': rows})
        from .exports import report_response

        return report_response(rows, title, fmt, f'reconciliation-{data["name"]}')


class PolicyView(APIView):
    permission_classes = [HasTenantMembership]

    def get(self, request):
        policy, _ = TenantReconciliationPolicy.objects.get_or_create(tenant=request.tenant)
        return Response(PolicySerializer(policy).data)

    @transaction.atomic
    def put(self, request):
        return self._update(request, partial=False)

    @transaction.atomic
    def patch(self, request):
        return self._update(request, partial=True)

    def _update(self, request, partial):
        policy, _ = TenantReconciliationPolicy.objects.get_or_create(tenant=request.tenant)
        serializer = PolicyUpdateSerializer(data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        for field, value in serializer.validated_data.items():
            setattr(policy, field, value)
        policy.version += 1
        policy.save()
        _audit(request, 'RECONCILIATION_POLICY_UPDATED', policy, serializer.validated_data)
        return Response(PolicySerializer(policy).data)


class MLModelVersionViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = MLModelVersionSerializer
    permission_classes = [HasTenantMembership]
    filterset_fields = {'status': ['exact']}

    def get_queryset(self):
        return MLModelVersion.objects.filter(tenant=self.request.tenant).select_related('created_by').order_by('-created_at')

    @action(detail=True, methods=['post'], url_path='activate')
    @transaction.atomic
    def activate(self, request, pk=None):
        model = self.get_object()
        try:
            ml_engine.activate_model(model, actor=request.user)
        except ValueError as error:
            raise ValidationError({'detail': str(error)}) from error
        _audit(request, 'RECONCILIATION_MODEL_ACTIVATED', model)
        return Response(MLModelVersionSerializer(model).data)


class TrainModelView(APIView):
    permission_classes = [HasTenantMembership]

    def post(self, request):
        serializer = TrainModelSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if not ml_engine.SKLEARN_AVAILABLE:
            raise ValidationError({
                'detail': 'ML training dependencies are not installed on this deployment. '
                          'Reconciliation continues with deterministic evidence scoring.'
            })
        from .tasks import train_reconciliation_model

        task = train_reconciliation_model.delay(
            str(request.tenant.id), str(request.user.id), data.get('notes', ''), data['limit']
        )
        _audit(request, 'RECONCILIATION_MODEL_TRAINING_QUEUED', request.tenant, {'task_id': task.id})
        return Response({'task_id': task.id, 'status': 'TRAINING'}, status=status.HTTP_202_ACCEPTED)


class EngineStatusView(APIView):
    permission_classes = [HasTenantMembership]

    def get(self, request):
        policy, _ = TenantReconciliationPolicy.objects.get_or_create(tenant=request.tenant)
        return Response({
            'ml_training_available': ml_engine.SKLEARN_AVAILABLE,
            'rules_version': 'hybrid-1',
            'confidence_bands': {
                'high': str(policy.high_confidence_min),
                'medium': str(policy.medium_confidence_min),
            },
            'matching_candidate_count': MatchingCandidate.objects.filter(tenant=request.tenant).count(),
            'model_versions': MLModelVersion.objects.filter(tenant=request.tenant).count(),
        })


class InvoiceOptionsView(APIView):
    permission_classes = [HasTenantMembership]

    def get(self, request):
        from .serializers import InvoiceOptionSerializer

        rows = scope_to_selected_branch(Invoice.objects.filter(tenant=request.tenant), request)
        search = request.query_params.get('search', '').strip()[:200]
        if search:
            rows = rows.filter(
                Q(invoice_number__icontains=search)
                | Q(supplier_name__icontains=search)
                | Q(vendor__name__icontains=search)
            )
        rows = rows.select_related('vendor').order_by('-created_at')[:50]
        return Response(InvoiceOptionSerializer(rows, many=True).data)


# ============================================================
# NEW VIEWS: Vendor Statement Reconciliation
# ============================================================

class VendorStatementReconciliationViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = VendorStatementReconciliationSerializer
    permission_classes = [HasTenantMembership]
    filterset_fields = {'outcome': ['exact'], 'supplier_statement__vendor': ['exact']}

    def get_queryset(self):
        return scope_to_selected_branch(
            VendorStatementReconciliation.objects.filter(tenant=self.request.tenant), self.request
        ).select_related('supplier_statement', 'supplier_statement__vendor', 'branch').order_by('-created_at')

    @action(detail=True, methods=['post'], url_path='reconcile')
    @transaction.atomic
    def reconcile(self, request, pk=None):
        from .vendor_statement_reconciliation import match_supplier_statement

        reconciliation = self.get_object()
        result = match_supplier_statement(reconciliation.supplier_statement, actor=request.user)
        return Response(VendorStatementReconciliationSerializer(result).data)


class VendorStatementEntryMatchViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = VendorStatementEntryMatchSerializer
    permission_classes = [HasTenantMembership]
    filterset_fields = {'status': ['exact'], 'statement_line__statement': ['exact']}

    def get_queryset(self):
        return scope_to_selected_branch(
            VendorStatementEntryMatch.objects.filter(tenant=self.request.tenant), self.request
        ).select_related('statement_line', 'matched_invoice', 'matched_payment', 'branch').order_by('-created_at')


class VendorStatementReconcileView(APIView):
    permission_classes = [HasTenantMembership]

    def post(self, request):
        serializer = VendorStatementReconcileRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        from .tasks import reconcile_vendor_statements_task

        task = reconcile_vendor_statements_task.delay(
            str(request.tenant.id),
            str(request.user.id),
            serializer.validated_data.get('vendor_id'),
            serializer.validated_data.get('since_date'),
        )
        return Response({'task_id': task.id, 'status': 'QUEUED'}, status=status.HTTP_202_ACCEPTED)


# ============================================================
# NEW VIEWS: Payment Reconciliation
# ============================================================

class PaymentReconciliationViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = PaymentReconciliationSerializer
    permission_classes = [HasTenantMembership]
    filterset_fields = {
        'outcome': ['exact'], 'invoice': ['exact'], 'payment': ['exact'],
        'bank_transaction': ['exact'],
    }

    def get_queryset(self):
        return scope_to_selected_branch(
            PaymentReconciliation.objects.filter(tenant=self.request.tenant), self.request
        ).select_related('invoice', 'invoice__vendor', 'payment', 'bank_transaction', 'branch').order_by('-created_at')


class BankTransactionEnrichmentViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = BankTransactionEnrichmentSerializer
    permission_classes = [HasTenantMembership]
    filterset_fields = {'enrichment_status': ['exact']}

    def get_queryset(self):
        return scope_to_selected_branch(
            BankTransactionEnrichment.objects.filter(tenant=self.request.tenant), self.request
        ).select_related('bank_transaction', 'branch').order_by('-created_at')


class PaymentReconcileView(APIView):
    permission_classes = [HasTenantMembership]

    def post(self, request):
        serializer = PaymentReconcileRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        from .tasks import reconcile_payments_task

        task = reconcile_payments_task.delay(
            str(request.tenant.id),
            str(request.user.id),
            serializer.validated_data.get('since_date'),
            serializer.validated_data.get('branch_id'),
        )
        return Response({'task_id': task.id, 'status': 'QUEUED'}, status=status.HTTP_202_ACCEPTED)


# ============================================================
# NEW VIEWS: Duplicate Detection
# ============================================================

class DuplicateClusterViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = DuplicateClusterSerializer
    permission_classes = [HasTenantMembership]
    filterset_fields = {'status': ['exact'], 'detection_method': ['exact']}

    def get_queryset(self):
        return scope_to_selected_branch(
            DuplicateCluster.objects.filter(tenant=self.request.tenant), self.request
        ).select_related('primary_invoice', 'primary_invoice__vendor', 'branch').prefetch_related('members__invoice').order_by('-created_at')

    @action(detail=True, methods=['post'], url_path='decision')
    @transaction.atomic
    def decision(self, request, pk=None):
        _require_approver(request)
        serializer = DuplicateClusterDecisionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        cluster = self.get_object()
        from .duplicate_detection import review_duplicate_cluster

        result = review_duplicate_cluster(
            cluster,
            serializer.validated_data['decision'],
            request.user,
            serializer.validated_data.get('note', '')
        )
        return Response(DuplicateClusterSerializer(result).data)


class DuplicateClusterMemberViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = DuplicateClusterMemberSerializer
    permission_classes = [HasTenantMembership]
    filterset_fields = {'cluster': ['exact'], 'match_type': ['exact']}

    def get_queryset(self):
        return DuplicateClusterMember.objects.filter(
            tenant=self.request.tenant
        ).select_related('invoice', 'invoice__vendor').order_by('-similarity_score')


class DocumentFingerprintViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = DocumentFingerprintSerializer
    permission_classes = [HasTenantMembership]
    filterset_fields = {'algorithm': ['exact']}

    def get_queryset(self):
        return scope_to_selected_branch(
            DocumentFingerprint.objects.filter(tenant=self.request.tenant), self.request
        ).select_related('document').order_by('-created_at')


class DuplicateDetectionView(APIView):
    permission_classes = [HasTenantMembership]

    def post(self, request):
        serializer = DuplicateDetectionRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        from .tasks import run_duplicate_detection

        task = run_duplicate_detection.delay(
            str(request.tenant.id),
            str(request.user.id),
            serializer.validated_data.get('invoice_id'),
        )
        return Response({'task_id': task.id, 'status': 'QUEUED'}, status=status.HTTP_202_ACCEPTED)


# ============================================================
# NEW VIEWS: Approval Workflows
# ============================================================

class ReconciliationApprovalWorkflowViewSet(viewsets.ModelViewSet):
    serializer_class = ReconciliationApprovalWorkflowSerializer
    permission_classes = [HasTenantMembership]
    filterset_fields = {'trigger': ['exact'], 'is_active': ['exact']}

    def get_queryset(self):
        return scope_to_selected_branch(
            ReconciliationApprovalWorkflow.objects.filter(tenant=self.request.tenant), self.request
        ).prefetch_related('steps').order_by('-created_at')

    def get_serializer_class(self):
        if self.action == 'create':
            return ReconciliationApprovalWorkflowCreateSerializer
        return ReconciliationApprovalWorkflowSerializer

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        serializer = ReconciliationApprovalWorkflowCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        branch_id = data.get('branch')
        branch = None
        if branch_id:
            from tenants.models import Branch
            branch = Branch.objects.filter(pk=branch_id, tenant=request.tenant).first()
            if not branch:
                raise ValidationError({'branch': 'Branch not found.'})

        workflow = ReconciliationApprovalWorkflow.objects.create(
            tenant=request.tenant,
            branch=branch,
            name=data['name'],
            description=data.get('description', ''),
            trigger=data['trigger'],
            trigger_conditions=data.get('trigger_conditions', {}),
            created_by=request.user,
        )

        steps_data = data.get('steps', [])
        for i, step_data in enumerate(steps_data):
            ReconciliationApprovalStep.objects.create(
                workflow=workflow,
                sequence=step_data.get('sequence', i + 1),
                role=step_data['role'],
                sla_hours=step_data.get('sla_hours', 48),
                required_approvals=step_data.get('required_approvals', 1),
                approval_threshold=Decimal(step_data['approval_threshold']) if step_data.get('approval_threshold') else None,
                auto_approve_below_threshold=step_data.get('auto_approve_below_threshold', False),
                can_delegate=step_data.get('can_delegate', True),
            )

        _audit(request, 'RECONCILIATION_WORKFLOW_CREATED', workflow, {'trigger': workflow.trigger})
        return Response(ReconciliationApprovalWorkflowSerializer(workflow).data, status=status.HTTP_201_CREATED)


class ReconciliationApprovalStepViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = ReconciliationApprovalStepSerializer
    permission_classes = [HasTenantMembership]
    filterset_fields = {'workflow': ['exact'], 'role': ['exact']}

    def get_queryset(self):
        return ReconciliationApprovalStep.objects.filter(
            workflow__tenant=self.request.tenant
        ).select_related('workflow', 'assignee', 'escalation_step').order_by('workflow', 'sequence')


class ReconciliationApprovalInstanceViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = ReconciliationApprovalInstanceSerializer
    permission_classes = [HasTenantMembership]
    filterset_fields = {'status': ['exact'], 'workflow': ['exact']}

    def get_queryset(self):
        return scope_to_selected_branch(
            ReconciliationApprovalInstance.objects.filter(tenant=self.request.tenant), self.request
        ).select_related(
            'workflow', 'current_step', 'exception', 'reconciliation_match',
            'vendor_statement_reconciliation', 'payment_reconciliation',
            'duplicate_cluster', 'spend_leakage', 'created_by'
        ).prefetch_related('decisions__step', 'decisions__decided_by').order_by('-created_at')

    @action(detail=True, methods=['post'], url_path='decision')
    @transaction.atomic
    def decision(self, request, pk=None):
        _require_approver(request)
        serializer = ApprovalDecisionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        instance = self.get_object()
        from .approval_workflow import process_approval_decision

        result = process_approval_decision(
            instance,
            instance.current_step,
            serializer.validated_data['decision'],
            request.user,
            serializer.validated_data.get('comments', '')
        )
        return Response(ReconciliationApprovalInstanceSerializer(result).data)


# ============================================================
# NEW VIEWS: Analytics Snapshots
# ============================================================

class ReconciliationKPISnapshotViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = ReconciliationKPISnapshotSerializer
    permission_classes = [HasTenantMembership]
    filterset_fields = {'period': ['exact']}
    ordering_fields = ['period_start', 'created_at']

    def get_queryset(self):
        return scope_to_selected_branch(
            ReconciliationKPISnapshot.objects.filter(tenant=self.request.tenant), self.request
        ).select_related('branch').order_by('-period_start')


class KPISnapshotGenerateView(APIView):
    permission_classes = [HasTenantMembership]

    def post(self, request):
        serializer = KPISnapshotRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        from .tasks import generate_kpi_snapshot

        task = generate_kpi_snapshot.delay(
            str(request.tenant.id),
            serializer.validated_data.get('period', 'MONTHLY'),
            serializer.validated_data.get('branch_id'),
            str(request.user.id),
        )
        return Response({'task_id': task.id, 'status': 'QUEUED'}, status=status.HTTP_202_ACCEPTED)


class VendorReconciliationPerformanceViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = VendorReconciliationPerformanceSerializer
    permission_classes = [HasTenantMembership]
    filterset_fields = {'vendor': ['exact']}

    def get_queryset(self):
        return scope_to_selected_branch(
            VendorReconciliationPerformance.objects.filter(tenant=self.request.tenant), self.request
        ).select_related('vendor', 'branch').order_by('-period_start')


class VendorPerformanceGenerateView(APIView):
    permission_classes = [HasTenantMembership]

    def post(self, request):
        serializer = VendorPerformanceRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        from .tasks import compute_vendor_performance_task

        task = compute_vendor_performance_task.delay(
            str(request.tenant.id),
            serializer.validated_data.get('branch_id'),
            str(request.user.id),
        )
        return Response({'task_id': task.id, 'status': 'QUEUED'}, status=status.HTTP_202_ACCEPTED)


class ReconciliationTrendsView(APIView):
    permission_classes = [HasTenantMembership]

    def get(self, request):
        from .analytics_snapshots import get_reconciliation_trends

        days = int(request.query_params.get('days', 90))
        branch_id = request.query_params.get('branch_id')
        branch = None
        if branch_id:
            from tenants.models import Branch
            branch = Branch.objects.filter(pk=branch_id, tenant=request.tenant).first()

        trends = get_reconciliation_trends(request.tenant, branch=branch, days=days)
        return Response(trends)


class ExceptionAgingView(APIView):
    permission_classes = [HasTenantMembership]

    def get(self, request):
        from .analytics_snapshots import get_exception_aging

        branch_id = request.query_params.get('branch_id')
        branch = None
        if branch_id:
            from tenants.models import Branch
            branch = Branch.objects.filter(pk=branch_id, tenant=request.tenant).first()

        aging = get_exception_aging(request.tenant, branch=branch)
        return Response(aging)


class ReconciliationEfficiencyView(APIView):
    permission_classes = [HasTenantMembership]

    def get(self, request):
        from .analytics_snapshots import get_reconciliation_efficiency_report

        branch_id = request.query_params.get('branch_id')
        branch = None
        if branch_id:
            from tenants.models import Branch
            branch = Branch.objects.filter(pk=branch_id, tenant=request.tenant).first()

        from_date = request.query_params.get('from')
        to_date = request.query_params.get('to')
        period_start = None
        period_end = None
        if from_date:
            from django.utils.dateparse import parse_date
            period_start = parse_date(from_date)
        if to_date:
            from django.utils.dateparse import parse_date
            period_end = parse_date(to_date)

        report = get_reconciliation_efficiency_report(
            request.tenant, branch=branch, period_start=period_start, period_end=period_end
        )
        return Response(report)


class ApprovalEscalationCheckView(APIView):
    permission_classes = [HasTenantMembership]

    def post(self, request):
        serializer = ApprovalEscalationCheckSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        from .tasks import check_approval_escalations_task

        task = check_approval_escalations_task.delay()
        return Response({'task_id': task.id, 'status': 'QUEUED'}, status=status.HTTP_202_ACCEPTED)


class CreateDefaultWorkflowsView(APIView):
    permission_classes = [HasTenantMembership]

    def post(self, request):
        from .tasks import create_default_workflows_task

        task = create_default_workflows_task.delay(str(request.tenant.id), str(request.user.id))
        return Response({'task_id': task.id, 'status': 'QUEUED'}, status=status.HTTP_202_ACCEPTED)


class BankTransactionEnrichView(APIView):
    permission_classes = [HasTenantMembership]

    def post(self, request):
        from .tasks import enrich_bank_transactions_task

        task = enrich_bank_transactions_task.delay(
            str(request.tenant.id),
            request.data.get('statement_id'),
            str(request.user.id),
        )
        return Response({'task_id': task.id, 'status': 'QUEUED'}, status=status.HTTP_202_ACCEPTED)
