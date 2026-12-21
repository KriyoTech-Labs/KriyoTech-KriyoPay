from django.db import IntegrityError, transaction
from django.db.models import Avg, Count, Q, Sum
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from datetime import date, timedelta
from calendar import monthrange
from decimal import Decimal, ROUND_HALF_UP
from pathlib import PurePath
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView
from secrets import token_hex
import hashlib
import os

import secrets

from accounts.models import Invitation, Membership
from audit.models import AuditLog
from admin_console.kriyohr_products import gateway_configured, price_payload, subscription_access, workspace_hr_subscription
from admin_console.models import KriyoHRPrice

from .hr_permissions import KriyoHRBillingMembership, KriyoHREntitlement, KriyoHRLeaveAccess
from .notifications import notify_hr_employee, notify_hr_reviewers
from .models import HRAttendance, HRAttendanceCorrection, HRCandidate, HRAnnouncement, HRCompOffRequest, HRDepartment, HRDesignation, HREmployee, HREmployeeAsset, HREmployeeDocument, HREmployeeGatePass, HREmployeeGrievance, HREmployeeShiftAssignment, HREmployeeSalary, HREmployeeSalaryComponent, HREmployeeTraining, HRFormTemplate, HRGoal, HRHelpdeskTicket, HRHoliday, HRInterview, HRJobApplication, HRJobOffer, HRJobPosting, HRKPI, HRLeaveBalance, HRLeaveRequest, HRLeaveType, HRLoanApplication, HROnboardingPlan, HRPerformanceAppraisal, HRReimbursementClaim, HRReimbursementReceipt, HRSalaryComponent, HRShift, HROvertimeRequest, HRTimesheet, HRTrainingCourse, HRCertification, HRSurvey, HRSurveyQuestion, HRSurveyResponse, HRSurveyAnswer, HRPayrollRun, HRPayrollStatement, HRTaxDeclaration, HRFeatureAssignment

from .receipt_scanning import InfectedReceipt, ReceiptScannerUnavailable, scan_receipt
from .serializers import (
    HRAttendanceCorrectionCreateSerializer, HRAttendanceCorrectionSerializer, HRAttendanceSerializer,
    HRDepartmentSerializer, HRDesignationSerializer, HREmployeeSerializer,
    HRHolidaySerializer, HRLeaveBalanceSerializer, HRLeaveBalanceGrantSerializer,
    HRGatePassCreateSerializer, HRGatePassSerializer, HRGatePassDecisionSerializer,
    HRSalaryRevisionCreateSerializer, HRSalaryRevisionSerializer,
    HRSalaryComponentSerializer, HREmployeeSalaryComponentWriteSerializer,
    HREmployeeSalaryComponentSerializer, HREmployeeSalaryComponentUpdateSerializer,
    HRPayrollRunCreateSerializer, HRPayrollRunSerializer, HRPayrollStatementSerializer, HRPayrollWorkweekSerializer,
    HROnboardingPlanWriteSerializer, HROnboardingPlanSerializer,
    HROvertimeRequestCreateSerializer, HROvertimeRequestSerializer,
    HRCandidateSerializer, HRInterviewCreateSerializer, HRInterviewSerializer,
    HRInterviewUpdateSerializer, HRJobApplicationCreateSerializer,
    HRJobApplicationSerializer, HRJobApplicationStatusSerializer, HRJobPostingSerializer,
    HRResumeParseSerializer, HRResumeParseResultSerializer,
    HRJobOfferCreateSerializer, HRJobOfferSerializer, HRJobOfferUpdateSerializer,
    HRTaxDeclarationCreateSerializer, HRTaxDeclarationUpdateSerializer, HRTaxDeclarationReviewSerializer, HRTaxDeclarationProofUploadSerializer, HRTaxDeclarationSerializer,
    HRReimbursementClaimCreateSerializer, HRReimbursementClaimSerializer,
    HRReimbursementReceiptSerializer, HRReimbursementReceiptUploadSerializer,
    HREmployeeShiftAssignmentCreateSerializer, HREmployeeShiftAssignmentSerializer,
    HREmployeeShiftAssignmentUpdateSerializer, HRShiftSerializer,
    HRLeaveRequestCreateSerializer, HRLeaveRequestSerializer, HRLeaveTypeSerializer,
    HRCompOffRequestCreateSerializer, HRCompOffRequestSerializer,
    HRLoanApplicationCreateSerializer, HRLoanApplicationSerializer,
    HRTimesheetCreateSerializer, HRTimesheetSerializer,
    HREmployeeTrainingSerializer, HRTrainingCourseSerializer, HRTrainingEnrollmentUpdateSerializer, HRFormTemplateSerializer, HREmployeeAssetCreateSerializer, HREmployeeAssetUpdateSerializer, HREmployeeAssetSerializer, HRPerformanceAppraisalSerializer, HRAnnouncementSerializer,
    HRHelpdeskTicketCreateSerializer, HRHelpdeskTicketSerializer, HRHelpdeskTicketUpdateSerializer,
    HREmployeeGrievanceCreateSerializer, HREmployeeGrievanceSerializer, HREmployeeGrievanceUpdateSerializer,
    HRGoalSerializer, HRKPISerializer,
    HRCertificationSerializer,
    HRSurveyCreateSerializer, HRSurveySerializer, HRSurveyAnswerInputSerializer, HRSurveyStatusSerializer,
    HREmployeeDocumentSerializer, HREmployeeDocumentUploadSerializer,
)


def audit_hr(request, action, employee, changed_fields=()):
    AuditLog.objects.create(
        tenant=request.tenant, actor=request.user, action=action, object_type='HREmployee', object_id=str(employee.pk),
        metadata={'changed_fields': list(changed_fields)},
    )


def audit_hr_dimension(request, action, record, model_name, changed_fields=()):
    AuditLog.objects.create(
        tenant=request.tenant, actor=request.user, action=action, object_type=model_name, object_id=str(record.pk),
        metadata={'changed_fields': list(changed_fields)},
    )


class HRTrainingCourseCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HRTrainingCourse.objects.filter(tenant=request.tenant)
        if not getattr(request, 'hr_leave_admin', False):
            rows = rows.filter(is_active=True)
        return Response(HRTrainingCourseSerializer(rows[:200], many=True).data)

    @transaction.atomic
    def post(self, request):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR manager permission is required.'}, status=403)
        serializer = HRTrainingCourseSerializer(data=request.data, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        record = serializer.save(tenant=request.tenant, created_by=request.user)
        audit_hr_dimension(request, 'HR_TRAINING_COURSE_CREATED', record, 'HRTrainingCourse', serializer.validated_data.keys())
        return Response(HRTrainingCourseSerializer(record).data, status=201)


class HRFormTemplateCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HRFormTemplate.objects.filter(tenant=request.tenant)
        if not getattr(request, 'hr_leave_admin', False):
            rows = rows.filter(is_active=True)
        return Response(HRFormTemplateSerializer(rows[:200], many=True).data)

    @transaction.atomic
    def post(self, request):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR manager permission is required.'}, status=403)
        serializer = HRFormTemplateSerializer(data=request.data, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        record = serializer.save(tenant=request.tenant, created_by=request.user)
        audit_hr_dimension(request, 'HR_FORM_TEMPLATE_CREATED', record, 'HRFormTemplate', ('name', 'description'))
        return Response(HRFormTemplateSerializer(record).data, status=201)


class HREmployeeAssetCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HREmployeeAsset.objects.filter(tenant=request.tenant).select_related('employee')
        if not getattr(request, 'hr_leave_admin', False):
            rows = rows.filter(employee=request.hr_employee)
        return Response(HREmployeeAssetSerializer(rows[:200], many=True).data)

    @transaction.atomic
    def post(self, request):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR manager permission is required.'}, status=403)
        serializer = HREmployeeAssetCreateSerializer(data=request.data, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        try:
            record = serializer.save(tenant=request.tenant, created_by=request.user)
        except IntegrityError:
            return Response({'error': 'This asset tag is already used in this workspace.'}, status=409)
        if record.employee_id:
            record.assigned_on = timezone.now()
            record.save(update_fields=['assigned_on', 'updated_at'])
        audit_hr_dimension(request, 'HR_EMPLOYEE_ASSET_CREATED', record, 'HREmployeeAsset', ('asset_tag', 'name', 'category', 'employee', 'status'))
        record = HREmployeeAsset.objects.select_related('employee').get(pk=record.pk)
        return Response(HREmployeeAssetSerializer(record).data, status=201)


class HREmployeeAssetDetail(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def patch(self, request, asset_id):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR manager permission is required.'}, status=403)
        record = get_object_or_404(HREmployeeAsset.objects.select_for_update().select_related('employee'), tenant=request.tenant, pk=asset_id)
        previous_employee_id = record.employee_id
        serializer = HREmployeeAssetUpdateSerializer(record, data=request.data, partial=True, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        changed_fields = tuple(serializer.validated_data.keys())
        record = serializer.save()
        if record.status == HREmployeeAsset.Status.AVAILABLE:
            record.assigned_on = None
        elif record.employee_id and record.employee_id != previous_employee_id:
            record.assigned_on = timezone.now()
        record.save(update_fields=['assigned_on', 'updated_at'])
        safe_fields = tuple(field for field in changed_fields if field not in {'serial_number', 'notes'})
        audit_hr_dimension(request, 'HR_EMPLOYEE_ASSET_UPDATED', record, 'HREmployeeAsset', safe_fields)
        record = HREmployeeAsset.objects.select_related('employee').get(pk=record.pk)
        return Response(HREmployeeAssetSerializer(record).data)


class HRTaxDeclarationCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HRTaxDeclaration.objects.filter(tenant=request.tenant).select_related('employee', 'reviewer')
        if not getattr(request, 'hr_leave_admin', False):
            rows = rows.filter(employee=request.hr_employee)
        financial_year = request.query_params.get('financial_year')
        if financial_year:
            try:
                year_value = int(financial_year)
            except ValueError:
                return Response({'error': 'Financial year must be a number.'}, status=400)
            if not 2000 <= year_value <= 2200:
                return Response({'error': 'Financial year must be between 2000 and 2200.'}, status=400)
            rows = rows.filter(financial_year=year_value)
        audit_hr_dimension(request, 'HR_TAX_DECLARATIONS_VIEWED', request.tenant, 'HRTaxDeclaration')
        return Response({
            'results': HRTaxDeclarationSerializer(rows[:200], many=True, context={'request': request}).data,
            'can_create': bool(getattr(request, 'hr_employee', None)),
        })

    @transaction.atomic
    def post(self, request):
        employee = getattr(request, 'hr_employee', None)
        if not employee:
            return Response({'error': 'Link your Connect identity to an active HR employee profile before creating a declaration.'}, status=409)
        serializer = HRTaxDeclarationCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        record = serializer.save(tenant=request.tenant, employee=employee)
        audit_hr_dimension(request, 'HR_TAX_DECLARATION_CREATED', record, 'HRTaxDeclaration', ('declaration_created',))
        return Response(HRTaxDeclarationSerializer(record, context={'request': request}).data, status=201)


class HRTaxDeclarationDetail(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def put(self, request, declaration_id):
        record = get_object_or_404(HRTaxDeclaration.objects.select_for_update().select_related('employee'), tenant=request.tenant, pk=declaration_id)
        if not request.hr_employee or record.employee_id != request.hr_employee.pk:
            return Response({'error': 'Only the employee who owns this declaration can edit it.'}, status=403)
        if record.status not in {HRTaxDeclaration.Status.DRAFT, HRTaxDeclaration.Status.REJECTED}:
            return Response({'error': 'Only draft or rejected declarations can be edited.'}, status=409)
        serializer = HRTaxDeclarationUpdateSerializer(record, data=request.data)
        serializer.is_valid(raise_exception=True)
        record = serializer.save(status=HRTaxDeclaration.Status.DRAFT, approved_amount=None, reviewer=None, review_note='')
        audit_hr_dimension(request, 'HR_TAX_DECLARATION_UPDATED', record, 'HRTaxDeclaration', ('declaration_updated',))
        return Response(HRTaxDeclarationSerializer(record, context={'request': request}).data)


class HRTaxDeclarationSubmit(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def post(self, request, declaration_id):
        record = get_object_or_404(HRTaxDeclaration.objects.select_for_update().select_related('employee'), tenant=request.tenant, pk=declaration_id)
        if not request.hr_employee or record.employee_id != request.hr_employee.pk:
            return Response({'error': 'Only the employee who owns this declaration can submit it.'}, status=403)
        if record.status != HRTaxDeclaration.Status.DRAFT:
            return Response({'error': 'Only draft declarations can be submitted.'}, status=409)
        record.status = HRTaxDeclaration.Status.SUBMITTED
        record.save(update_fields=['status', 'updated_at'])
        audit_hr_dimension(request, 'HR_TAX_DECLARATION_SUBMITTED', record, 'HRTaxDeclaration', ('status',))
        notify_hr_reviewers(request.tenant, record.employee, 'Tax declaration needs review', 'An employee submitted a tax declaration for review.', '/hr/tax-declarations')
        return Response(HRTaxDeclarationSerializer(record, context={'request': request}).data)


class HRTaxDeclarationReview(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def post(self, request, declaration_id):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR manager permission is required.'}, status=403)
        record = get_object_or_404(HRTaxDeclaration.objects.select_for_update().select_related('employee'), tenant=request.tenant, pk=declaration_id)
        if record.employee.user_id == request.user.pk:
            return Response({'error': 'Another HR reviewer must review your declaration.'}, status=403)
        if record.status != HRTaxDeclaration.Status.SUBMITTED:
            return Response({'error': 'Only submitted declarations can be reviewed.'}, status=409)
        serializer = HRTaxDeclarationReviewSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data
        amount = values.get('approved_amount', record.declared_amount)
        if values['approve'] and not record.proof_file:
            return Response({'error': 'A clean supporting proof file is required before approval.'}, status=409)
        if amount > record.declared_amount:
            return Response({'error': 'Approved amount cannot exceed the declared amount.'}, status=422)
        record.status = HRTaxDeclaration.Status.APPROVED if values['approve'] else HRTaxDeclaration.Status.REJECTED
        record.approved_amount = amount if values['approve'] else Decimal('0.00')
        record.review_note = values['note']
        record.reviewer = request.user
        record.save(update_fields=['status', 'approved_amount', 'review_note', 'reviewer', 'updated_at'])
        audit_hr_dimension(request, 'HR_TAX_DECLARATION_REVIEWED', record, 'HRTaxDeclaration', ('status',))
        notify_hr_employee(record.employee, 'Tax declaration reviewed', 'Your tax declaration review is complete.', '/hr/tax-declarations')
        return Response(HRTaxDeclarationSerializer(record, context={'request': request}).data)


class HRTaxDeclarationProof(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def post(self, request, declaration_id):
        record = get_object_or_404(HRTaxDeclaration.objects.select_for_update().select_related('employee'), tenant=request.tenant, pk=declaration_id)
        if not request.hr_employee or record.employee_id != request.hr_employee.pk:
            return Response({'error': 'Only the employee who owns this declaration can upload proof.'}, status=403)
        if record.status not in {HRTaxDeclaration.Status.DRAFT, HRTaxDeclaration.Status.REJECTED}:
            return Response({'error': 'Proof can be uploaded only while the declaration is a draft or rejected.'}, status=409)
        serializer = HRTaxDeclarationProofUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        upload = serializer.validated_data['file']
        try:
            scan_receipt(upload)
        except ReceiptScannerUnavailable:
            return Response({'error': 'Secure proof scanning is temporarily unavailable. Try again later.'}, status=503)
        except InfectedReceipt:
            audit_hr_dimension(request, 'HR_TAX_PROOF_REJECTED', record, 'HRTaxDeclaration', ('proof_rejected',))
            return Response({'error': 'This proof file could not be accepted.'}, status=400)
        digest = hashlib.sha256()
        for chunk in upload.chunks():
            digest.update(chunk)
        upload.seek(0)
        old_file = record.proof_file.name if record.proof_file else None
        filename = (upload.name or 'proof').replace('\\', '/').split('/')[-1]
        filename = ''.join(char for char in filename if char.isprintable() and char not in '\r\n')[:255] or 'proof'
        record.proof_file.save(filename, upload, save=False)
        record.proof_original_filename = filename
        record.proof_media_type = upload.content_type
        record.proof_checksum_sha256 = digest.hexdigest()
        record.proof_size_bytes = upload.size
        record.save(update_fields=['proof_file', 'proof_original_filename', 'proof_media_type', 'proof_checksum_sha256', 'proof_size_bytes', 'updated_at'])
        if old_file:
            from .storage import hr_private_storage
            hr_private_storage.delete(old_file)
        audit_hr_dimension(request, 'HR_TAX_PROOF_UPLOADED', record, 'HRTaxDeclaration', ('proof_uploaded',))
        return Response({'has_proof': True}, status=201)


class HRTaxDeclarationProofDownload(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request, declaration_id):
        record = get_object_or_404(HRTaxDeclaration.objects.select_related('employee'), tenant=request.tenant, pk=declaration_id)
        if not getattr(request, 'hr_leave_admin', False) and (not request.hr_employee or record.employee_id != request.hr_employee.pk):
            return Response({'error': 'You cannot access this declaration proof.'}, status=403)
        if not record.proof_file:
            return Response({'error': 'No proof file is available.'}, status=404)
        audit_hr_dimension(request, 'HR_TAX_PROOF_DOWNLOADED', record, 'HRTaxDeclaration', ('proof_downloaded',))
        filename = PurePath(record.proof_original_filename).name or 'tax-declaration-proof'
        response = FileResponse(record.proof_file.open('rb'), as_attachment=True, filename=filename, content_type='application/octet-stream')
        response['X-Content-Type-Options'] = 'nosniff'
        response['Cache-Control'] = 'private, no-store'
        return response


class HRTrainingEnrollmentCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HREmployeeTraining.objects.filter(tenant=request.tenant).select_related('employee', 'course')
        if not getattr(request, 'hr_leave_admin', False):
            employee = request.hr_employee
            rows = rows.filter(Q(employee=employee) | Q(employee__manager=employee))
        return Response(HREmployeeTrainingSerializer(rows[:200], many=True).data)

    @transaction.atomic
    def post(self, request):
        employee_id = request.data.get('employee_id')
        if not getattr(request, 'hr_leave_admin', False):
            if employee_id and str(employee_id) != str(request.hr_employee.pk):
                return Response({'error': 'Employees can enroll only themselves.'}, status=403)
            employee = request.hr_employee
        else:
            employee = get_object_or_404(HREmployee, tenant=request.tenant, pk=employee_id, status=HREmployee.Status.ACTIVE)
        course = get_object_or_404(HRTrainingCourse, tenant=request.tenant, pk=request.data.get('course_id'), is_active=True)
        try:
            with transaction.atomic():
                record = HREmployeeTraining.objects.create(tenant=request.tenant, employee=employee, course=course)
        except IntegrityError:
            return Response({'error': 'This employee is already enrolled in this course.'}, status=409)
        audit_hr_dimension(request, 'HR_TRAINING_ENROLLMENT_CREATED', record, 'HREmployeeTraining', ('employee_id', 'course_id'))
        return Response(HREmployeeTrainingSerializer(record).data, status=201)


class HRTrainingEnrollmentDetail(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def patch(self, request, enrollment_id):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR manager permission is required to update training status.'}, status=403)
        record = get_object_or_404(HREmployeeTraining.objects.select_for_update().select_related('employee', 'course'), tenant=request.tenant, pk=enrollment_id)
        serializer = HRTrainingEnrollmentUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        status_value = serializer.validated_data['status']
        record.status = status_value
        if status_value == HREmployeeTraining.Status.COMPLETED:
            record.completion_date = serializer.validated_data.get('completion_date') or timezone.localdate()
        else:
            record.completion_date = None
        record.save(update_fields=['status', 'completion_date', 'updated_at'])
        audit_hr_dimension(request, 'HR_TRAINING_ENROLLMENT_UPDATED', record, 'HREmployeeTraining', ('status', 'completion_date'))
        return Response(HREmployeeTrainingSerializer(record).data)


class HRPerformanceAppraisalCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HRPerformanceAppraisal.objects.filter(tenant=request.tenant).select_related('employee', 'reviewer')
        if not getattr(request, 'hr_leave_admin', False):
            employee = request.hr_employee
            rows = rows.filter(Q(employee=employee) | Q(employee__manager=employee) | Q(reviewer=employee))
        return Response(HRPerformanceAppraisalSerializer(rows[:200], many=True).data)

    @transaction.atomic
    def post(self, request):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR manager permission is required to create performance reviews.'}, status=403)
        serializer = HRPerformanceAppraisalSerializer(data=request.data, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        record = serializer.save(tenant=request.tenant)
        audit_hr_dimension(request, 'HR_PERFORMANCE_APPRAISAL_CREATED', record, 'HRPerformanceAppraisal', serializer.validated_data.keys())
        record = HRPerformanceAppraisal.objects.select_related('employee', 'reviewer').get(pk=record.pk)
        return Response(HRPerformanceAppraisalSerializer(record).data, status=201)


class HRPerformanceAppraisalDetail(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request, appraisal_id):
        record = get_object_or_404(HRPerformanceAppraisal.objects.select_related('employee', 'reviewer'), tenant=request.tenant, pk=appraisal_id)
        if not getattr(request, 'hr_leave_admin', False):
            employee = request.hr_employee
            if record.employee_id != employee.pk and record.reviewer_id != employee.pk and record.employee.manager_id != employee.pk:
                return Response({'error': 'You are not authorized to view this review.'}, status=403)
        return Response(HRPerformanceAppraisalSerializer(record).data)

    @transaction.atomic
    def patch(self, request, appraisal_id):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR manager permission is required to update performance reviews.'}, status=403)
        record = get_object_or_404(HRPerformanceAppraisal.objects.select_for_update().select_related('employee', 'reviewer'), tenant=request.tenant, pk=appraisal_id)
        serializer = HRPerformanceAppraisalSerializer(record, data=request.data, partial=True, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        record = serializer.save()
        audit_hr_dimension(request, 'HR_PERFORMANCE_APPRAISAL_UPDATED', record, 'HRPerformanceAppraisal', serializer.validated_data.keys())
        record = HRPerformanceAppraisal.objects.select_related('employee', 'reviewer').get(pk=record.pk)
        return Response(HRPerformanceAppraisalSerializer(record).data)


class HRAnnouncementCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HRAnnouncement.objects.filter(tenant=request.tenant)
        if not getattr(request, 'hr_leave_admin', False):
            rows = rows.filter(is_active=True)
        return Response(HRAnnouncementSerializer(rows[:200], many=True).data)

    @transaction.atomic
    def post(self, request):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR manager permission is required to publish announcements.'}, status=403)
        serializer = HRAnnouncementSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        record = serializer.save(tenant=request.tenant, author=request.user)
        audit_hr_dimension(request, 'HR_ANNOUNCEMENT_CREATED', record, 'HRAnnouncement', serializer.validated_data.keys())
        return Response(HRAnnouncementSerializer(record).data, status=201)


class HRAnnouncementDetail(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def patch(self, request, announcement_id):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR manager permission is required to edit announcements.'}, status=403)
        record = get_object_or_404(HRAnnouncement.objects.select_for_update(), tenant=request.tenant, pk=announcement_id)
        serializer = HRAnnouncementSerializer(record, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        record = serializer.save()
        audit_hr_dimension(request, 'HR_ANNOUNCEMENT_UPDATED', record, 'HRAnnouncement', serializer.validated_data.keys())
        return Response(HRAnnouncementSerializer(record).data)


class HRHelpdeskTicketCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HRHelpdeskTicket.objects.filter(tenant=request.tenant).select_related('employee', 'assigned_to')
        if not getattr(request, 'hr_leave_admin', False):
            rows = rows.filter(employee=request.hr_employee)
        status_filter = request.query_params.get('status')
        if status_filter in HRHelpdeskTicket.Status.values:
            rows = rows.filter(status=status_filter)
        category = request.query_params.get('category')
        if category:
            rows = rows.filter(category=category[:60])
        return Response(HRHelpdeskTicketSerializer(rows[:200], many=True).data)

    @transaction.atomic
    def post(self, request):
        employee = getattr(request, 'hr_employee', None)
        if getattr(request, 'hr_leave_admin', False) and request.data.get('employee_id'):
            employee = get_object_or_404(HREmployee, tenant=request.tenant, pk=request.data.get('employee_id'), status=HREmployee.Status.ACTIVE)
        if not employee:
            return Response({'error': 'Link an active employee profile before creating a helpdesk ticket.'}, status=409)
        serializer = HRHelpdeskTicketCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        record = serializer.save(tenant=request.tenant, employee=employee)
        audit_hr_dimension(request, 'HR_HELPDESK_TICKET_CREATED', record, 'HRHelpdeskTicket', serializer.validated_data.keys())
        record = HRHelpdeskTicket.objects.select_related('employee').get(pk=record.pk)
        return Response(HRHelpdeskTicketSerializer(record).data, status=201)


class HRHelpdeskTicketDetail(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def patch(self, request, ticket_id):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR manager permission is required to update helpdesk tickets.'}, status=403)
        record = get_object_or_404(HRHelpdeskTicket.objects.select_for_update().select_related('employee', 'assigned_to'), tenant=request.tenant, pk=ticket_id)
        serializer = HRHelpdeskTicketUpdateSerializer(record, data=request.data, partial=True, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        record = serializer.save()
        audit_hr_dimension(request, 'HR_HELPDESK_TICKET_UPDATED', record, 'HRHelpdeskTicket', serializer.validated_data.keys())
        record = HRHelpdeskTicket.objects.select_related('employee', 'assigned_to').get(pk=record.pk)
        return Response(HRHelpdeskTicketSerializer(record).data)


class HREmployeeGrievanceCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HREmployeeGrievance.objects.filter(tenant=request.tenant).select_related('employee', 'against_employee', 'investigator')
        if not getattr(request, 'hr_leave_admin', False):
            rows = rows.filter(employee=request.hr_employee)
        return Response(HREmployeeGrievanceSerializer(rows[:200], many=True, context={'request': request}).data)

    @transaction.atomic
    def post(self, request):
        employee = getattr(request, 'hr_employee', None)
        if not employee:
            return Response({'error': 'Link an active employee profile before filing a grievance.'}, status=409)
        serializer = HREmployeeGrievanceCreateSerializer(data=request.data, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        record = serializer.save(tenant=request.tenant, employee=employee)
        audit_hr_dimension(request, 'HR_GRIEVANCE_CREATED', record, 'HREmployeeGrievance', serializer.validated_data.keys())
        record = HREmployeeGrievance.objects.select_related('employee', 'against_employee', 'investigator').get(pk=record.pk)
        return Response(HREmployeeGrievanceSerializer(record, context={'request': request}).data, status=201)


class HREmployeeGrievanceDetail(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request, grievance_id):
        record = get_object_or_404(HREmployeeGrievance.objects.select_related('employee', 'against_employee', 'investigator'), tenant=request.tenant, pk=grievance_id)
        if not getattr(request, 'hr_leave_admin', False) and record.employee_id != request.hr_employee.pk:
            return Response({'error': 'You are not authorized to view this grievance.'}, status=403)
        return Response(HREmployeeGrievanceSerializer(record, context={'request': request}).data)

    @transaction.atomic
    def patch(self, request, grievance_id):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR manager permission is required to investigate grievances.'}, status=403)
        record = get_object_or_404(HREmployeeGrievance.objects.select_for_update().select_related('employee', 'against_employee', 'investigator'), tenant=request.tenant, pk=grievance_id)
        serializer = HREmployeeGrievanceUpdateSerializer(record, data=request.data, partial=True, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        record = serializer.save()
        audit_hr_dimension(request, 'HR_GRIEVANCE_UPDATED', record, 'HREmployeeGrievance', serializer.validated_data.keys())
        record = HREmployeeGrievance.objects.select_related('employee', 'against_employee', 'investigator').get(pk=record.pk)
        return Response(HREmployeeGrievanceSerializer(record, context={'request': request}).data)


class HRGoalCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HRGoal.objects.filter(tenant=request.tenant).select_related('employee', 'appraisal')
        if not getattr(request, 'hr_leave_admin', False):
            rows = rows.filter(Q(employee=request.hr_employee) | Q(employee__manager=request.hr_employee))
        status_filter = request.query_params.get('status')
        if status_filter in HRGoal.Status.values:
            rows = rows.filter(status=status_filter)
        return Response(HRGoalSerializer(rows[:200], many=True).data)

    @transaction.atomic
    def post(self, request):
        data = request.data.copy()
        if not getattr(request, 'hr_leave_admin', False):
            requested_employee = data.get('employee_id')
            if requested_employee and str(requested_employee) != str(request.hr_employee.pk):
                return Response({'error': 'Employees can create goals only for themselves.'}, status=403)
            data['employee_id'] = str(request.hr_employee.pk)
        serializer = HRGoalSerializer(data=data, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        record = serializer.save(tenant=request.tenant)
        audit_hr_dimension(request, 'HR_GOAL_CREATED', record, 'HRGoal', serializer.validated_data.keys())
        record = HRGoal.objects.select_related('employee', 'appraisal').get(pk=record.pk)
        return Response(HRGoalSerializer(record).data, status=201)


class HRGoalDetail(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request, goal_id):
        record = get_object_or_404(HRGoal.objects.select_related('employee', 'appraisal'), tenant=request.tenant, pk=goal_id)
        if not getattr(request, 'hr_leave_admin', False) and record.employee_id != request.hr_employee.pk and record.employee.manager_id != request.hr_employee.pk:
            return Response({'error': 'You are not authorized to view this goal.'}, status=403)
        return Response(HRGoalSerializer(record).data)

    @transaction.atomic
    def patch(self, request, goal_id):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR manager permission is required to update goals.'}, status=403)
        record = get_object_or_404(HRGoal.objects.select_for_update().select_related('employee', 'appraisal'), tenant=request.tenant, pk=goal_id)
        serializer = HRGoalSerializer(record, data=request.data, partial=True, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        record = serializer.save()
        audit_hr_dimension(request, 'HR_GOAL_UPDATED', record, 'HRGoal', serializer.validated_data.keys())
        record = HRGoal.objects.select_related('employee', 'appraisal').get(pk=record.pk)
        return Response(HRGoalSerializer(record).data)


class HRKPICollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HRKPI.objects.filter(tenant=request.tenant).select_related('employee', 'goal')
        if not getattr(request, 'hr_leave_admin', False):
            rows = rows.filter(Q(employee=request.hr_employee) | Q(employee__manager=request.hr_employee))
        status_filter = request.query_params.get('status')
        if status_filter in HRKPI.Status.values:
            rows = rows.filter(status=status_filter)
        return Response(HRKPISerializer(rows[:200], many=True).data)

    @transaction.atomic
    def post(self, request):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR manager permission is required to create KPIs.'}, status=403)
        serializer = HRKPISerializer(data=request.data, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        record = serializer.save(tenant=request.tenant)
        audit_hr_dimension(request, 'HR_KPI_CREATED', record, 'HRKPI', serializer.validated_data.keys())
        record = HRKPI.objects.select_related('employee', 'goal').get(pk=record.pk)
        return Response(HRKPISerializer(record).data, status=201)


class HRKPIDetail(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request, kpi_id):
        record = get_object_or_404(HRKPI.objects.select_related('employee', 'goal'), tenant=request.tenant, pk=kpi_id)
        if not getattr(request, 'hr_leave_admin', False) and record.employee_id != request.hr_employee.pk and record.employee.manager_id != request.hr_employee.pk:
            return Response({'error': 'You are not authorized to view this KPI.'}, status=403)
        return Response(HRKPISerializer(record).data)

    @transaction.atomic
    def patch(self, request, kpi_id):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR manager permission is required to update KPIs.'}, status=403)
        record = get_object_or_404(HRKPI.objects.select_for_update().select_related('employee', 'goal'), tenant=request.tenant, pk=kpi_id)
        serializer = HRKPISerializer(record, data=request.data, partial=True, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        record = serializer.save()
        audit_hr_dimension(request, 'HR_KPI_UPDATED', record, 'HRKPI', serializer.validated_data.keys())
        record = HRKPI.objects.select_related('employee', 'goal').get(pk=record.pk)
        return Response(HRKPISerializer(record).data)


class HRPerformanceScore(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request, employee_id):
        employee = get_object_or_404(HREmployee, tenant=request.tenant, pk=employee_id)
        if not getattr(request, 'hr_leave_admin', False) and employee.pk != request.hr_employee.pk and employee.manager_id != request.hr_employee.pk:
            return Response({'error': 'You are not authorized to view this performance score.'}, status=403)
        kpis = list(HRKPI.objects.filter(tenant=request.tenant, employee=employee, status=HRKPI.Status.ACTIVE))
        total_weight = sum((float(kpi.weightage) for kpi in kpis), 0.0)
        weighted_score = sum((min(float(kpi.achieved_value or 0) / float(kpi.target_value) * 100, 100.0) * float(kpi.weightage) / 100 for kpi in kpis if kpi.target_value > 0), 0.0)
        score = round(weighted_score / total_weight * 100, 2) if total_weight else 0.0
        return Response({'score': score, 'total_weight': total_weight, 'kpi_count': len(kpis)})


class HRCertificationCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HRCertification.objects.filter(tenant=request.tenant).select_related('employee')
        if not getattr(request, 'hr_leave_admin', False):
            rows = rows.filter(Q(employee=request.hr_employee) | Q(employee__manager=request.hr_employee))
        return Response(HRCertificationSerializer(rows[:200], many=True, context={'tenant': request.tenant}).data)

    @transaction.atomic
    def post(self, request):
        data = request.data.copy()
        if not getattr(request, 'hr_leave_admin', False):
            if not request.hr_employee:
                return Response({'error': 'Link an active employee profile before adding a certification.'}, status=409)
            requested_employee = data.get('employee_id')
            if requested_employee and str(requested_employee) != str(request.hr_employee.pk):
                return Response({'error': 'Employees can add certifications only to their own profile.'}, status=403)
            data['employee_id'] = str(request.hr_employee.pk)
        serializer = HRCertificationSerializer(data=data, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        if not serializer.validated_data.get('employee'):
            return Response({'employee_id': ['Select an employee in this workspace.']}, status=400)
        record = None
        for _ in range(3):
            verification_id = f'CERT-{token_hex(6).upper()}'
            if HRCertification.objects.filter(verification_id=verification_id).exists():
                continue
            try:
                with transaction.atomic():
                    record = serializer.save(tenant=request.tenant, verification_id=verification_id)
                break
            except IntegrityError:
                continue
        if record is None:
            return Response({'error': 'Could not allocate a unique certification verification code.'}, status=503)
        audit_hr_dimension(request, 'HR_CERTIFICATION_CREATED', record, 'HRCertification', serializer.validated_data.keys())
        record = HRCertification.objects.select_related('employee').get(pk=record.pk)
        return Response(HRCertificationSerializer(record, context={'tenant': request.tenant}).data, status=201)


class HRCertificationVerification(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request, verification_id):
        record = get_object_or_404(HRCertification.objects.select_related('employee'), tenant=request.tenant, verification_id=verification_id.upper())
        if not getattr(request, 'hr_leave_admin', False) and record.employee_id != request.hr_employee.pk:
            return Response({'error': 'You are not authorized to verify this certification.'}, status=403)
        expired = bool(record.expiry_date and record.expiry_date < timezone.localdate())
        audit_hr_dimension(request, 'HR_CERTIFICATION_VERIFIED', record, 'HRCertification', ())
        return Response({'verification_id': record.verification_id, 'name': record.name, 'issuing_authority': record.issuing_authority,
            'issue_date': record.issue_date, 'expiry_date': record.expiry_date, 'is_expired': expired, 'is_valid': not expired})


class HRCertificationDetail(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def patch(self, request, certification_id):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR manager permission is required to update certifications.'}, status=403)
        record = get_object_or_404(HRCertification.objects.select_for_update().select_related('employee'), tenant=request.tenant, pk=certification_id)
        serializer = HRCertificationSerializer(record, data=request.data, partial=True, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        record = serializer.save()
        audit_hr_dimension(request, 'HR_CERTIFICATION_UPDATED', record, 'HRCertification', serializer.validated_data.keys())
        record = HRCertification.objects.select_related('employee').get(pk=record.pk)
        return Response(HRCertificationSerializer(record, context={'tenant': request.tenant}).data)


class HRSurveyCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HRSurvey.objects.filter(tenant=request.tenant).prefetch_related('questions')
        if not getattr(request, 'hr_leave_admin', False):
            rows = rows.filter(status=HRSurvey.Status.ACTIVE).filter(Q(expires_at__isnull=True) | Q(expires_at__gt=timezone.now()))
        return Response(HRSurveySerializer(rows[:100], many=True, context={'request': request}).data)

    @transaction.atomic
    def post(self, request):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR manager permission is required to create surveys.'}, status=403)
        serializer = HRSurveyCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        record = serializer.save(tenant=request.tenant, created_by=request.user)
        audit_hr_dimension(request, 'HR_SURVEY_CREATED', record, 'HRSurvey', ('title', 'description', 'expires_at', 'question_count'))
        record = HRSurvey.objects.prefetch_related('questions').get(pk=record.pk)
        return Response(HRSurveySerializer(record, context={'request': request}).data, status=201)


class HRSurveyStatus(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def patch(self, request, survey_id):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR manager permission is required to manage surveys.'}, status=403)
        record = get_object_or_404(HRSurvey.objects.select_for_update().prefetch_related('questions'), tenant=request.tenant, pk=survey_id)
        serializer = HRSurveyStatusSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        new_status = serializer.validated_data['status']
        if record.status == HRSurvey.Status.CLOSED and new_status != HRSurvey.Status.CLOSED:
            return Response({'error': 'Closed surveys cannot be reopened.'}, status=409)
        if new_status == HRSurvey.Status.ACTIVE and record.expires_at and record.expires_at <= timezone.now():
            return Response({'error': 'An expired survey cannot be activated.'}, status=409)
        record.status = new_status
        record.save(update_fields=['status', 'updated_at'])
        audit_hr_dimension(request, 'HR_SURVEY_STATUS_UPDATED', record, 'HRSurvey', ('status',))
        return Response(HRSurveySerializer(record, context={'request': request}).data)


class HRSurveyResponseCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def post(self, request, survey_id):
        employee = getattr(request, 'hr_employee', None)
        if not employee:
            return Response({'error': 'Link an active employee profile before responding to surveys.'}, status=409)
        survey = get_object_or_404(HRSurvey.objects.prefetch_related('questions'), tenant=request.tenant, pk=survey_id)
        if survey.status != HRSurvey.Status.ACTIVE or (survey.expires_at and survey.expires_at <= timezone.now()):
            return Response({'error': 'This survey is not accepting responses.'}, status=409)
        if HRSurveyResponse.objects.filter(tenant=request.tenant, survey=survey, employee=employee).exists():
            return Response({'error': 'You have already submitted a response to this survey.'}, status=409)
        payload = HRSurveyAnswerInputSerializer(data=request.data.get('answers'), many=True, allow_empty=True)
        payload.is_valid(raise_exception=True)
        questions = list(survey.questions.all())
        by_id = {str(question.pk): question for question in questions}
        supplied = {}
        for answer in payload.validated_data:
            question_id = str(answer['question_id'])
            if question_id in supplied or question_id not in by_id:
                return Response({'error': 'Answers must reference distinct questions in this survey.'}, status=400)
            supplied[question_id] = answer
        for question in questions:
            answer = supplied.get(str(question.pk))
            if question.is_required and not answer:
                return Response({'error': f'Answer the required question: {question.question_text}'}, status=400)
            if not answer:
                continue
            answer_text = answer.get('answer_text', '').strip()
            rating_value = answer.get('rating_value')
            if not question.is_required and not answer_text and rating_value is None:
                continue
            if question.question_type == HRSurveyQuestion.QuestionType.RATING:
                if rating_value is None or answer_text:
                    return Response({'error': 'Rating questions require a 1–5 value and no text answer.'}, status=400)
            elif question.question_type == HRSurveyQuestion.QuestionType.MULTIPLE_CHOICE:
                if not answer_text or answer_text not in question.options or rating_value is not None:
                    return Response({'error': 'Choose one of the listed options.'}, status=400)
            elif rating_value is not None or (question.is_required and not answer_text):
                return Response({'error': 'Text questions require a text answer and no rating value.'}, status=400)
        if any(str(answer['question_id']) not in by_id for answer in payload.validated_data):
            return Response({'error': 'Answers must reference questions in this survey.'}, status=400)
        try:
            with transaction.atomic():
                response_record = HRSurveyResponse.objects.create(tenant=request.tenant, survey=survey, employee=employee)
                HRSurveyAnswer.objects.bulk_create([
                    HRSurveyAnswer(response=response_record, question=by_id[question_id], answer_text=answer.get('answer_text', '').strip(), rating_value=answer.get('rating_value'))
                    for question_id, answer in supplied.items()
                ])
        except IntegrityError:
            return Response({'error': 'You have already submitted a response to this survey.'}, status=409)
        audit_hr_dimension(request, 'HR_SURVEY_RESPONSE_SUBMITTED', response_record, 'HRSurveyResponse', ('survey_id', 'answer_count'))
        return Response({'submitted': True}, status=201)


class HRSurveyResults(APIView):
    permission_classes = [KriyoHRLeaveAccess]
    MIN_RESPONSES_FOR_AGGREGATES = 5

    def get(self, request, survey_id):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR manager permission is required to view survey results.'}, status=403)
        survey = get_object_or_404(HRSurvey.objects.prefetch_related('questions'), tenant=request.tenant, pk=survey_id)
        responses = HRSurveyResponse.objects.filter(tenant=request.tenant, survey=survey)
        response_count = responses.count()
        if response_count < self.MIN_RESPONSES_FOR_AGGREGATES:
            results = {'survey_id': str(survey.pk), 'response_count': response_count, 'results_suppressed': True, 'questions': []}
        else:
            summaries = []
            for question in survey.questions.all():
                answers = HRSurveyAnswer.objects.filter(response__tenant=request.tenant, response__survey=survey, question=question)
                if question.question_type == HRSurveyQuestion.QuestionType.RATING:
                    distribution = list(answers.values('rating_value').annotate(count=Count('id')).order_by('rating_value'))
                    if any(0 < row['count'] < self.MIN_RESPONSES_FOR_AGGREGATES for row in distribution):
                        summary = {'aggregate_suppressed': True}
                    else:
                        summary = {'aggregate_suppressed': False, 'rating_distribution': distribution, 'average': answers.aggregate(value=Avg('rating_value'))['value']}
                elif question.question_type == HRSurveyQuestion.QuestionType.MULTIPLE_CHOICE:
                    counts = {row['answer_text']: row['count'] for row in answers.values('answer_text').annotate(count=Count('id'))}
                    if any(0 < counts.get(option, 0) < self.MIN_RESPONSES_FOR_AGGREGATES for option in question.options):
                        summary = {'aggregate_suppressed': True}
                    else:
                        summary = {'aggregate_suppressed': False, 'choice_counts': [{'option': option, 'count': counts.get(option, 0)} for option in question.options]}
                else:
                    text_count = answers.exclude(answer_text='').count()
                    summary = {'text_response_count': text_count if text_count >= self.MIN_RESPONSES_FOR_AGGREGATES else None,
                        'text_aggregate_suppressed': 0 < text_count < self.MIN_RESPONSES_FOR_AGGREGATES, 'text_response_content': 'HIDDEN'}
                summaries.append({'question_id': str(question.pk), 'question_text': question.question_text, 'question_type': question.question_type, **summary})
            results = {'survey_id': str(survey.pk), 'response_count': response_count, 'results_suppressed': False, 'questions': summaries}
        audit_hr_dimension(request, 'HR_SURVEY_RESULTS_VIEWED', survey, 'HRSurvey', ('aggregate_results',))
        return Response(results)


class HREmployeeDocumentCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HREmployeeDocument.objects.filter(tenant=request.tenant).select_related('employee')
        if not getattr(request, 'hr_leave_admin', False):
            rows = rows.filter(employee=request.hr_employee)
        return Response(HREmployeeDocumentSerializer(rows[:200], many=True).data)

    @transaction.atomic
    def post(self, request):
        serializer = HREmployeeDocumentUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if getattr(request, 'hr_leave_admin', False):
            employee_id = serializer.validated_data.get('employee_id')
            if not employee_id:
                return Response({'error': 'Select an employee for this document.'}, status=400)
            employee = get_object_or_404(HREmployee, tenant=request.tenant, pk=employee_id, status=HREmployee.Status.ACTIVE)
        else:
            employee = request.hr_employee
            if serializer.validated_data.get('employee_id') and serializer.validated_data['employee_id'] != employee.pk:
                return Response({'error': 'You can upload documents only to your own profile.'}, status=403)
        upload = serializer.validated_data['file']
        digest = hashlib.sha256()
        for chunk in upload.chunks():
            digest.update(chunk)
        upload.seek(0)
        filename = (upload.name or 'document').replace('\\', '/').split('/')[-1]
        filename = ''.join(char for char in filename if char.isprintable() and char not in '\r\n')[:255] or 'document'
        record = HREmployeeDocument.objects.create(
            tenant=request.tenant, employee=employee, document_type=serializer.validated_data['document_type'],
            file=upload, original_filename=filename, media_type=upload.content_type,
            checksum_sha256=digest.hexdigest(), size_bytes=upload.size, uploaded_by=request.user,
        )
        audit_hr_dimension(request, 'HR_EMPLOYEE_DOCUMENT_UPLOADED', record, 'HREmployeeDocument', ('file', 'document_type'))
        return Response(HREmployeeDocumentSerializer(record).data, status=201)


class HREmployeeDocumentDownload(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request, document_id):
        record = get_object_or_404(HREmployeeDocument, tenant=request.tenant, pk=document_id)
        if not getattr(request, 'hr_leave_admin', False) and record.employee_id != request.hr_employee.pk:
            return Response({'error': 'You can access documents only on your own profile.'}, status=403)
        audit_hr_dimension(request, 'HR_EMPLOYEE_DOCUMENT_DOWNLOADED', record, 'HREmployeeDocument', ('download',))
        response = FileResponse(record.file.open('rb'), as_attachment=True, filename=os.path.basename(record.original_filename), content_type='application/octet-stream')
        response['X-Content-Type-Options'] = 'nosniff'
        response['Cache-Control'] = 'private, no-store'
        return response


class HRJobPostingCollection(APIView):
    permission_classes = [KriyoHREntitlement]

    def get(self, request):
        rows = HRJobPosting.objects.filter(tenant=request.tenant).select_related('department')[:200]
        return Response(HRJobPostingSerializer(rows, many=True).data)

    @transaction.atomic
    def post(self, request):
        serializer = HRJobPostingSerializer(data=request.data, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        record = serializer.save(tenant=request.tenant, created_by=request.user)
        audit_hr_dimension(request, 'HR_JOB_POSTING_CREATED', record, 'HRJobPosting', serializer.validated_data.keys())
        return Response(HRJobPostingSerializer(record).data, status=201)


class HRJobPostingDetail(APIView):
    permission_classes = [KriyoHREntitlement]

    @transaction.atomic
    def patch(self, request, job_id):
        record = get_object_or_404(HRJobPosting.objects.select_for_update().select_related('department'), tenant=request.tenant, pk=job_id)
        serializer = HRJobPostingSerializer(record, data=request.data, partial=True, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        record = serializer.save()
        audit_hr_dimension(request, 'HR_JOB_POSTING_UPDATED', record, 'HRJobPosting', serializer.validated_data.keys())
        return Response(HRJobPostingSerializer(record).data)


class HRCandidateCollection(APIView):
    permission_classes = [KriyoHREntitlement]

    def get(self, request):
        rows = HRCandidate.objects.filter(tenant=request.tenant)[:200]
        return Response(HRCandidateSerializer(rows, many=True, context={'tenant': request.tenant}).data)

    @transaction.atomic
    def post(self, request):
        serializer = HRCandidateSerializer(data=request.data, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        try:
            record = serializer.save(tenant=request.tenant)
        except IntegrityError:
            return Response({'error': 'A candidate with this email already exists in this workspace.'}, status=409)
        audit_hr_dimension(request, 'HR_CANDIDATE_CREATED', record, 'HRCandidate', ('first_name', 'last_name', 'email', 'phone', 'parsed_skills', 'source'))
        return Response(HRCandidateSerializer(record).data, status=201)


class HRCandidateResumeParse(APIView):
    permission_classes = [KriyoHREntitlement]

    def post(self, request):
        serializer = HRResumeParseSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        normalized = serializer.validated_data['resume_text'].casefold()
        keywords = (
            'python', 'java', 'javascript', 'typescript', 'react', 'next.js', 'fastapi', 'django',
            'sql', 'postgres', 'mysql', 'mongodb', 'aws', 'azure', 'docker', 'kubernetes', 'git',
            'html', 'css', 'rest api', 'leadership', 'communication',
        )
        skills = [keyword for keyword in keywords if keyword in normalized]
        summary = 'Found skills: ' + ', '.join(skills) if skills else 'No predefined skills matched the resume text.'
        # Keep this computation transient. Audit only that parsing occurred, never resume text or results.
        audit_hr_dimension(request, 'HR_CANDIDATE_RESUME_PARSED', request.tenant, 'HRCandidate', ('resume_text_processed',))
        return Response(HRResumeParseResultSerializer({'parsed_skills': skills, 'summary': summary}).data)


class HRJobApplicationCollection(APIView):
    permission_classes = [KriyoHREntitlement]

    def get(self, request):
        rows = HRJobApplication.objects.filter(tenant=request.tenant).select_related('job', 'candidate')[:200]
        return Response(HRJobApplicationSerializer(rows, many=True).data)

    @transaction.atomic
    def post(self, request):
        serializer = HRJobApplicationCreateSerializer(data=request.data, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        try:
            record = serializer.save(tenant=request.tenant)
        except IntegrityError:
            return Response({'error': 'This candidate already has an application for this job.'}, status=409)
        audit_hr_dimension(request, 'HR_JOB_APPLICATION_CREATED', record, 'HRJobApplication', ('job_id', 'candidate_id'))
        record = HRJobApplication.objects.select_related('job', 'candidate').get(pk=record.pk)
        return Response(HRJobApplicationSerializer(record).data, status=201)


class HRJobApplicationStatus(APIView):
    permission_classes = [KriyoHREntitlement]

    @transaction.atomic
    def patch(self, request, application_id):
        record = get_object_or_404(HRJobApplication.objects.select_for_update(), tenant=request.tenant, pk=application_id)
        if record.status in {HRJobApplication.Status.HIRED, HRJobApplication.Status.REJECTED}:
            return Response({'error': 'Hired or rejected applications are closed.'}, status=409)
        serializer = HRJobApplicationStatusSerializer(record, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        record = serializer.save()
        audit_hr_dimension(request, 'HR_JOB_APPLICATION_STATUS_UPDATED', record, 'HRJobApplication', ('status',))
        record = HRJobApplication.objects.select_related('job', 'candidate').get(pk=record.pk)
        return Response(HRJobApplicationSerializer(record).data)


class HRJobOfferCollection(APIView):
    permission_classes = [KriyoHREntitlement]

    def get(self, request):
        rows = HRJobOffer.objects.filter(tenant=request.tenant).select_related('application__candidate', 'application__job')[:200]
        audit_hr_dimension(request, 'HR_JOB_OFFERS_VIEWED', request.tenant, 'HRJobOffer')
        return Response(HRJobOfferSerializer(rows, many=True).data)

    @transaction.atomic
    def post(self, request):
        serializer = HRJobOfferCreateSerializer(data=request.data, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        application = serializer.validated_data['application']
        if HRJobOffer.objects.filter(tenant=request.tenant, application=application).exists():
            return Response({'error': 'An offer already exists for this application.'}, status=409)
        record = serializer.save(tenant=request.tenant, created_by=request.user)
        application.status = HRJobApplication.Status.OFFERED
        application.save(update_fields=['status', 'updated_at'])
        # Offer salary and notes are deliberately excluded from audit metadata.
        audit_hr_dimension(request, 'HR_JOB_OFFER_CREATED', record, 'HRJobOffer', ('application', 'title', 'joining_date', 'status'))
        audit_hr_dimension(request, 'HR_JOB_APPLICATION_STATUS_UPDATED', application, 'HRJobApplication', ('status',))
        record = HRJobOffer.objects.select_related('application__candidate', 'application__job').get(pk=record.pk)
        return Response(HRJobOfferSerializer(record).data, status=201)


class HRJobOfferDetail(APIView):
    permission_classes = [KriyoHREntitlement]

    @transaction.atomic
    def patch(self, request, offer_id):
        record = get_object_or_404(HRJobOffer.objects.select_for_update().select_related('application__candidate', 'application__job'), tenant=request.tenant, pk=offer_id)
        serializer = HRJobOfferUpdateSerializer(record, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        changed_fields = tuple(serializer.validated_data.keys())
        record = serializer.save()
        # Audit field names only: no salary value or private offer notes.
        safe_fields = tuple(field for field in changed_fields if field not in {'salary_amount', 'notes'})
        audit_hr_dimension(request, 'HR_JOB_OFFER_UPDATED', record, 'HRJobOffer', safe_fields)
        return Response(HRJobOfferSerializer(record).data)


class HRInterviewCollection(APIView):
    permission_classes = [KriyoHREntitlement]

    def get(self, request):
        rows = HRInterview.objects.filter(tenant=request.tenant).select_related('application__job', 'application__candidate')[:200]
        return Response(HRInterviewSerializer(rows, many=True).data)

    @transaction.atomic
    def post(self, request):
        serializer = HRInterviewCreateSerializer(data=request.data, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        record = serializer.save(tenant=request.tenant, interviewer=serializer.validated_data.get('interviewer', request.user))
        audit_hr_dimension(request, 'HR_INTERVIEW_SCHEDULED', record, 'HRInterview', ('application_id', 'interviewer_id', 'scheduled_at'))
        record = HRInterview.objects.select_related('application__job', 'application__candidate').get(pk=record.pk)
        return Response(HRInterviewSerializer(record).data, status=201)


class HRInterviewDetail(APIView):
    permission_classes = [KriyoHREntitlement]

    @transaction.atomic
    def patch(self, request, interview_id):
        record = get_object_or_404(HRInterview.objects.select_for_update().select_related('application__job', 'application__candidate'), tenant=request.tenant, pk=interview_id)
        serializer = HRInterviewUpdateSerializer(record, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        record = serializer.save()
        audit_hr_dimension(request, 'HR_INTERVIEW_UPDATED', record, 'HRInterview', serializer.validated_data.keys())
        return Response(HRInterviewSerializer(record).data)


def timesheet_hours_for_day(tenant, employee, entry_date, exclude_id=None):
    rows = HRTimesheet.objects.filter(tenant=tenant, employee=employee, entry_date=entry_date).exclude(status=HRTimesheet.Status.REJECTED)
    if exclude_id:
        rows = rows.exclude(pk=exclude_id)
    return rows.aggregate(total=Sum('hours_worked'))['total'] or 0


class HROvertimeRequestCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HROvertimeRequest.objects.filter(tenant=request.tenant).select_related('employee', 'employee__manager', 'employee__manager__user')
        if not getattr(request, 'hr_leave_admin', False):
            rows = rows.filter(Q(employee=request.hr_employee) | Q(employee__manager=request.hr_employee))
        status_filter = request.query_params.get('status')
        if status_filter in HROvertimeRequest.Status.values:
            rows = rows.filter(status=status_filter)
        return Response(HROvertimeRequestSerializer(rows[:200], many=True, context={'request': request}).data)

    @transaction.atomic
    def post(self, request):
        employee = getattr(request, 'hr_employee', None)
        if not employee:
            return Response({'error': 'Link this Connect identity to an active employee profile before requesting overtime.'}, status=409)
        employee = get_object_or_404(HREmployee.objects.select_for_update(), tenant=request.tenant, pk=employee.pk, status=HREmployee.Status.ACTIVE)
        serializer = HROvertimeRequestCreateSerializer(data=request.data, context={'employee': employee})
        serializer.is_valid(raise_exception=True)
        record = serializer.save(tenant=request.tenant, employee=employee)
        audit_hr_dimension(request, 'HR_OVERTIME_REQUESTED', record, 'HROvertimeRequest', ('request_date', 'attendance_id', 'hours'))
        record = HROvertimeRequest.objects.select_related('employee', 'employee__manager', 'employee__manager__user').get(pk=record.pk)
        notify_hr_reviewers(request.tenant, record.employee, 'Overtime request needs review', 'An employee submitted an overtime request.', '/hr/overtime')
        return Response(HROvertimeRequestSerializer(record, context={'request': request}).data, status=201)


class HROvertimeRequestDecision(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def post(self, request, overtime_id):
        action = request.data.get('action')
        if action not in {'APPROVE', 'REJECT'}:
            return Response({'error': 'Action must be APPROVE or REJECT.'}, status=400)
        target = get_object_or_404(HROvertimeRequest.objects.only('employee_id'), tenant=request.tenant, pk=overtime_id)
        get_object_or_404(HREmployee.objects.select_for_update(), tenant=request.tenant, pk=target.employee_id)
        record = get_object_or_404(HROvertimeRequest.objects.select_for_update().select_related(
            'employee', 'employee__manager', 'employee__manager__user'
        ), tenant=request.tenant, pk=overtime_id)
        if record.status != HROvertimeRequest.Status.PENDING:
            return Response({'error': 'Only pending overtime requests can be decided.'}, status=409)
        is_manager = bool(record.employee.manager_id and record.employee.manager.user_id == request.user.pk)
        if record.employee.user_id == request.user.pk or not (getattr(request, 'hr_leave_admin', False) or is_manager):
            return Response({'error': 'Only the assigned manager, HR, or workspace owner can decide this overtime request.'}, status=403)
        record.status = HROvertimeRequest.Status.APPROVED if action == 'APPROVE' else HROvertimeRequest.Status.REJECTED
        record.decided_by = request.user
        record.decided_at = timezone.now()
        record.save(update_fields=['status', 'decided_by', 'decided_at', 'updated_at'])
        audit_action = 'HR_OVERTIME_APPROVED' if action == 'APPROVE' else 'HR_OVERTIME_REJECTED'
        audit_hr_dimension(request, audit_action, record, 'HROvertimeRequest', ('status',))
        record = HROvertimeRequest.objects.select_related('employee', 'employee__manager', 'employee__manager__user').get(pk=record.pk)
        notify_hr_employee(record.employee, 'Overtime request updated', 'Your overtime request was reviewed.', '/hr/overtime')
        return Response(HROvertimeRequestSerializer(record, context={'request': request}).data)


class HRTimesheetCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HRTimesheet.objects.filter(tenant=request.tenant).select_related('employee', 'employee__manager', 'employee__manager__user')
        if not getattr(request, 'hr_leave_admin', False):
            rows = rows.filter(Q(employee=request.hr_employee) | Q(employee__manager=request.hr_employee))
        status_filter = request.query_params.get('status')
        if status_filter in HRTimesheet.Status.values:
            rows = rows.filter(status=status_filter)
        return Response(HRTimesheetSerializer(rows[:200], many=True, context={'request': request}).data)

    @transaction.atomic
    def post(self, request):
        employee = getattr(request, 'hr_employee', None)
        if not employee:
            return Response({'error': 'Link this Connect identity to an active employee profile before recording time.'}, status=409)
        employee = get_object_or_404(HREmployee.objects.select_for_update(), tenant=request.tenant, pk=employee.pk, status=HREmployee.Status.ACTIVE)
        serializer = HRTimesheetCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        entry_date, hours = serializer.validated_data['entry_date'], serializer.validated_data['hours_worked']
        if timesheet_hours_for_day(request.tenant, employee, entry_date) + hours > 24:
            return Response({'error': 'Total active timesheet hours for a workday cannot exceed 24.'}, status=400)
        record = serializer.save(tenant=request.tenant, employee=employee)
        audit_hr_dimension(request, 'HR_TIMESHEET_CREATED', record, 'HRTimesheet', ('entry_date', 'project_reference', 'task_description', 'hours_worked'))
        record = HRTimesheet.objects.select_related('employee', 'employee__manager', 'employee__manager__user').get(pk=record.pk)
        return Response(HRTimesheetSerializer(record, context={'request': request}).data, status=201)


class HRTimesheetDetail(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def patch(self, request, timesheet_id):
        employee = getattr(request, 'hr_employee', None)
        if not employee:
            return Response({'error': 'Link this Connect identity to an active employee profile before editing a timesheet.'}, status=409)
        get_object_or_404(HREmployee.objects.select_for_update(), tenant=request.tenant, pk=employee.pk, status=HREmployee.Status.ACTIVE)
        record = get_object_or_404(HRTimesheet.objects.select_for_update(), tenant=request.tenant, employee=employee, pk=timesheet_id)
        if record.status != HRTimesheet.Status.DRAFT:
            return Response({'error': 'Only draft timesheets can be edited.'}, status=409)
        serializer = HRTimesheetCreateSerializer(record, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        entry_date = serializer.validated_data.get('entry_date', record.entry_date)
        hours = serializer.validated_data.get('hours_worked', record.hours_worked)
        if timesheet_hours_for_day(request.tenant, employee, entry_date, exclude_id=record.pk) + hours > 24:
            return Response({'error': 'Total active timesheet hours for a workday cannot exceed 24.'}, status=400)
        record = serializer.save()
        audit_hr_dimension(request, 'HR_TIMESHEET_UPDATED', record, 'HRTimesheet', serializer.validated_data.keys())
        record = HRTimesheet.objects.select_related('employee', 'employee__manager', 'employee__manager__user').get(pk=record.pk)
        return Response(HRTimesheetSerializer(record, context={'request': request}).data)


class HRTimesheetSubmit(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def post(self, request, timesheet_id):
        employee = getattr(request, 'hr_employee', None)
        if not employee:
            return Response({'error': 'Link this Connect identity to an employee profile before submitting time.'}, status=409)
        record = get_object_or_404(HRTimesheet.objects.select_for_update(), tenant=request.tenant, employee=employee, pk=timesheet_id)
        if record.status != HRTimesheet.Status.DRAFT:
            return Response({'error': 'Only draft timesheets can be submitted.'}, status=409)
        record.status = HRTimesheet.Status.SUBMITTED
        record.save(update_fields=['status', 'updated_at'])
        audit_hr_dimension(request, 'HR_TIMESHEET_SUBMITTED', record, 'HRTimesheet', ('status',))
        record = HRTimesheet.objects.select_related('employee', 'employee__manager', 'employee__manager__user').get(pk=record.pk)
        notify_hr_reviewers(request.tenant, record.employee, 'Timesheet needs review', 'An employee submitted a timesheet for review.', '/hr/timesheets')
        return Response(HRTimesheetSerializer(record, context={'request': request}).data)


class HRTimesheetDecision(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def post(self, request, timesheet_id):
        action = request.data.get('action')
        if action not in {'APPROVE', 'REJECT'}:
            return Response({'error': 'Action must be APPROVE or REJECT.'}, status=400)
        target = get_object_or_404(HRTimesheet.objects.only('employee_id'), tenant=request.tenant, pk=timesheet_id)
        get_object_or_404(HREmployee.objects.select_for_update(), tenant=request.tenant, pk=target.employee_id)
        record = get_object_or_404(HRTimesheet.objects.select_for_update().select_related('employee', 'employee__manager', 'employee__manager__user'), tenant=request.tenant, pk=timesheet_id)
        if record.status != HRTimesheet.Status.SUBMITTED:
            return Response({'error': 'Only submitted timesheets can be decided.'}, status=409)
        is_manager = bool(record.employee.manager_id and record.employee.manager.user_id == request.user.pk)
        if record.employee.user_id == request.user.pk or not (getattr(request, 'hr_leave_admin', False) or is_manager):
            return Response({'error': 'Only the assigned manager, HR, or workspace owner can decide this timesheet.'}, status=403)
        record.status = HRTimesheet.Status.APPROVED if action == 'APPROVE' else HRTimesheet.Status.REJECTED
        record.approver = request.user
        record.decided_at = timezone.now()
        record.save(update_fields=['status', 'approver', 'decided_at', 'updated_at'])
        audit_action = 'HR_TIMESHEET_APPROVED' if action == 'APPROVE' else 'HR_TIMESHEET_REJECTED'
        audit_hr_dimension(request, audit_action, record, 'HRTimesheet', ('status',))
        record = HRTimesheet.objects.select_related('employee', 'employee__manager', 'employee__manager__user').get(pk=record.pk)
        notify_hr_employee(record.employee, 'Timesheet reviewed', 'Your submitted timesheet was reviewed.', '/hr/timesheets')
        return Response(HRTimesheetSerializer(record, context={'request': request}).data)


class HRShiftCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HRShift.objects.filter(tenant=request.tenant)
        if not getattr(request, 'hr_leave_admin', False):
            rows = rows.filter(is_active=True)
        return Response(HRShiftSerializer(rows, many=True).data)

    @transaction.atomic
    def post(self, request):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR administrator or workspace owner permission required.'}, status=403)
        serializer = HRShiftSerializer(data=request.data, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        try:
            record = serializer.save(tenant=request.tenant)
        except IntegrityError:
            return Response({'error': 'This shift already exists in the workspace.'}, status=409)
        audit_hr_dimension(request, 'HR_SHIFT_CREATED', record, 'HRShift', serializer.validated_data.keys())
        return Response(HRShiftSerializer(record).data, status=201)


class HRShiftDetail(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def patch(self, request, shift_id):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR administrator or workspace owner permission required.'}, status=403)
        record = get_object_or_404(HRShift.objects.select_for_update(), tenant=request.tenant, pk=shift_id)
        serializer = HRShiftSerializer(record, data=request.data, partial=True, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        try:
            record = serializer.save()
        except IntegrityError:
            return Response({'error': 'This shift already exists in the workspace.'}, status=409)
        audit_hr_dimension(request, 'HR_SHIFT_UPDATED', record, 'HRShift', serializer.validated_data.keys())
        return Response(HRShiftSerializer(record).data)


class HREmployeeShiftAssignmentCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HREmployeeShiftAssignment.objects.filter(tenant=request.tenant).select_related('employee', 'shift')
        if not getattr(request, 'hr_leave_admin', False):
            rows = rows.filter(Q(employee=request.hr_employee) | Q(employee__manager=request.hr_employee))
            if request.query_params.get('employee_id'):
                rows = rows.filter(employee_id=request.query_params['employee_id'])
        return Response(HREmployeeShiftAssignmentSerializer(rows[:200], many=True).data)

    @transaction.atomic
    def post(self, request):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR administrator or workspace owner permission required.'}, status=403)
        serializer = HREmployeeShiftAssignmentCreateSerializer(data=request.data, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        employee = get_object_or_404(HREmployee.objects.select_for_update(), tenant=request.tenant, pk=serializer.validated_data['employee_id'].pk)
        shift = serializer.validated_data['shift_id']
        start_date = serializer.validated_data['start_date']
        end_date = serializer.validated_data.get('end_date')
        overlap_query = HREmployeeShiftAssignment.objects.filter(tenant=request.tenant, employee=employee, is_active=True).filter(Q(end_date__isnull=True) | Q(end_date__gte=start_date))
        if end_date:
            overlap_query = overlap_query.filter(start_date__lte=end_date)
        overlap = overlap_query.exists()
        if overlap:
            return Response({'error': 'This employee already has an active shift during the requested date range.'}, status=409)
        record = HREmployeeShiftAssignment.objects.create(
            tenant=request.tenant, employee=employee, shift=shift, start_date=start_date, end_date=end_date,
        )
        audit_hr_dimension(request, 'HR_SHIFT_ASSIGNED', record, 'HREmployeeShiftAssignment', ('employee_id', 'shift_id', 'start_date', 'end_date'))
        record = HREmployeeShiftAssignment.objects.select_related('employee', 'shift').get(pk=record.pk)
        return Response(HREmployeeShiftAssignmentSerializer(record).data, status=201)


class HREmployeeShiftAssignmentDetail(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def patch(self, request, assignment_id):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR administrator or workspace owner permission required.'}, status=403)
        record = get_object_or_404(HREmployeeShiftAssignment.objects.select_for_update(), tenant=request.tenant, pk=assignment_id)
        serializer = HREmployeeShiftAssignmentUpdateSerializer(record, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        record = serializer.save()
        audit_hr_dimension(request, 'HR_SHIFT_ASSIGNMENT_UPDATED', record, 'HREmployeeShiftAssignment', serializer.validated_data.keys())
        record = HREmployeeShiftAssignment.objects.select_related('employee', 'shift').get(pk=record.pk)
        return Response(HREmployeeShiftAssignmentSerializer(record).data)


class HRAttendanceCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HRAttendance.objects.filter(tenant=request.tenant).select_related('employee', 'employee__manager')
        if not getattr(request, 'hr_leave_admin', False):
            rows = rows.filter(Q(employee=request.hr_employee) | Q(employee__manager=request.hr_employee))
        today_row = None
        if getattr(request, 'hr_employee', None):
            today_row = rows.filter(employee=request.hr_employee, attendance_date=timezone.localdate()).first()
        summary = rows.filter(attendance_date=timezone.localdate()).aggregate(
            present=Count('pk', filter=Q(status=HRAttendance.Status.PRESENT)),
            remote=Count('pk', filter=Q(status=HRAttendance.Status.WORK_FROM_HOME)),
            in_progress=Count('pk', filter=Q(check_in_at__isnull=False, check_out_at__isnull=True)),
        )
        date_filter = request.query_params.get('date')
        if date_filter:
            try:
                selected_date = date.fromisoformat(date_filter)
            except ValueError:
                return Response({'error': 'Date must use YYYY-MM-DD format.'}, status=400)
            rows = rows.filter(attendance_date=selected_date)
        return Response({'employee_id': str(request.hr_employee.pk) if getattr(request, 'hr_employee', None) else None,
                         'today': HRAttendanceSerializer(today_row).data if today_row else None,
                         'summary': summary,
                         'results': HRAttendanceSerializer(rows[:200], many=True).data})

    @transaction.atomic
    def post(self, request):
        employee = getattr(request, 'hr_employee', None)
        if not employee:
            return Response({'error': 'Link this Connect identity to an active employee profile before recording attendance.'}, status=409)
        employee = get_object_or_404(HREmployee.objects.select_for_update(), tenant=request.tenant, pk=employee.pk, status=HREmployee.Status.ACTIVE)
        action = request.data.get('action')
        if action not in {'CHECK_IN', 'CHECK_OUT'}:
            return Response({'error': 'Action must be CHECK_IN or CHECK_OUT.'}, status=400)
        now = timezone.now()
        day = timezone.localdate(now)
        if action == 'CHECK_IN':
            if HRAttendance.objects.filter(tenant=request.tenant, employee=employee, attendance_date=day).exists():
                return Response({'error': 'Attendance has already been started for today.'}, status=409)
            status_value = HRAttendance.Status.WORK_FROM_HOME if request.data.get('work_from_home') is True else HRAttendance.Status.PRESENT
            record = HRAttendance.objects.create(tenant=request.tenant, employee=employee, attendance_date=day, check_in_at=now, status=status_value)
            audit_hr_dimension(request, 'HR_ATTENDANCE_CHECKED_IN', record, 'HRAttendance', ('check_in_at', 'status'))
        else:
            record = HRAttendance.objects.select_for_update().filter(tenant=request.tenant, employee=employee, attendance_date=day).first()
            if not record:
                return Response({'error': 'Check in before checking out.'}, status=409)
            if record.check_out_at:
                return Response({'error': 'Attendance has already been checked out.'}, status=409)
            record.check_out_at = now
            record.save(update_fields=['check_out_at', 'updated_at'])
            audit_hr_dimension(request, 'HR_ATTENDANCE_CHECKED_OUT', record, 'HRAttendance', ('check_out_at',))
        return Response(HRAttendanceSerializer(record).data, status=201 if action == 'CHECK_IN' else 200)


class HRAttendanceCorrectionCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HRAttendanceCorrection.objects.filter(tenant=request.tenant).select_related('employee', 'employee__manager', 'employee__manager__user')
        if not getattr(request, 'hr_leave_admin', False):
            rows = rows.filter(Q(employee=request.hr_employee) | Q(employee__manager=request.hr_employee))
        return Response(HRAttendanceCorrectionSerializer(rows[:200], many=True, context={'request': request}).data)

    @transaction.atomic
    def post(self, request):
        employee = getattr(request, 'hr_employee', None)
        if not employee:
            return Response({'error': 'Link this Connect identity to an active employee profile before requesting a correction.'}, status=409)
        serializer = HRAttendanceCorrectionCreateSerializer(data=request.data, context={'employee': employee})
        serializer.is_valid(raise_exception=True)
        try:
            record = serializer.save(tenant=request.tenant, employee=employee)
        except IntegrityError:
            return Response({'error': 'A pending attendance correction already exists for this date.'}, status=409)
        audit_hr_dimension(request, 'HR_ATTENDANCE_CORRECTION_REQUESTED', record, 'HRAttendanceCorrection', ('attendance_date', 'requested_check_in', 'requested_check_out'))
        record = HRAttendanceCorrection.objects.select_related('employee', 'employee__manager', 'employee__manager__user').get(pk=record.pk)
        notify_hr_reviewers(request.tenant, record.employee, 'Attendance correction needs review', 'An employee submitted an attendance correction.', '/hr/attendance')
        return Response(HRAttendanceCorrectionSerializer(record, context={'request': request}).data, status=201)


class HRAttendanceCorrectionDecision(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def post(self, request, correction_id):
        action = request.data.get('action')
        if action not in {'APPROVE', 'REJECT'}:
            return Response({'error': 'Action must be APPROVE or REJECT.'}, status=400)
        record = get_object_or_404(HRAttendanceCorrection.objects.select_for_update().select_related(
            'employee', 'employee__manager', 'employee__manager__user'
        ), tenant=request.tenant, pk=correction_id)
        if record.status != HRAttendanceCorrection.Status.PENDING:
            return Response({'error': 'Only pending corrections can be decided.'}, status=409)
        is_owner_or_hr = getattr(request, 'hr_leave_admin', False)
        is_manager = bool(record.employee.manager_id and record.employee.manager.user_id == request.user.pk)
        if record.employee.user_id == request.user.pk or not (is_owner_or_hr or is_manager):
            return Response({'error': 'Only the assigned manager, HR, or workspace owner can decide this correction.'}, status=403)
        if action == 'APPROVE':
            attendance = HRAttendance.objects.select_for_update().filter(
                tenant=request.tenant, employee=record.employee, attendance_date=record.attendance_date,
            ).first()
            if attendance is None:
                attendance = HRAttendance(tenant=request.tenant, employee=record.employee,
                    attendance_date=record.attendance_date, check_in_at=record.requested_check_in)
            check_in = record.requested_check_in or attendance.check_in_at
            check_out = record.requested_check_out or attendance.check_out_at
            if check_in and check_out and check_out <= check_in:
                return Response({'error': 'The corrected check-out must be later than check-in.'}, status=400)
            if record.requested_check_in:
                attendance.check_in_at = record.requested_check_in
            if record.requested_check_out:
                attendance.check_out_at = record.requested_check_out
            attendance.save()
        record.status = HRAttendanceCorrection.Status.APPROVED if action == 'APPROVE' else HRAttendanceCorrection.Status.REJECTED
        record.decided_by = request.user
        record.decided_at = timezone.now()
        record.save(update_fields=['status', 'decided_by', 'decided_at', 'updated_at'])
        audit_action = 'HR_ATTENDANCE_CORRECTION_APPROVED' if action == 'APPROVE' else 'HR_ATTENDANCE_CORRECTION_REJECTED'
        audit_hr_dimension(request, audit_action, record, 'HRAttendanceCorrection', ('status', 'attendance_time_fields') if action == 'APPROVE' else ('status',))
        record = HRAttendanceCorrection.objects.select_related('employee', 'employee__manager', 'employee__manager__user').get(pk=record.pk)
        notify_hr_employee(record.employee, 'Attendance correction reviewed', 'Your attendance correction request was reviewed.', '/hr/attendance')
        return Response(HRAttendanceCorrectionSerializer(record, context={'request': request}).data)


class HRAccessView(APIView):
    permission_classes = [KriyoHRBillingMembership]

    def get(self, request):
        price = KriyoHRPrice.objects.first()
        sub = workspace_hr_subscription(request.tenant)
        return Response({'product': 'kriyohr', 'enabled': subscription_access(sub),
            'subscription': {'status': sub.status, 'billing_cycle': sub.billing_cycle,
                'current_period_end': sub.current_period_end, 'trial_ends_at': sub.trial_ends_at,
                'grace_ends_at': sub.grace_ends_at} if sub else None,
            'price': price_payload(price) if price else None, 'gateway_configured': gateway_configured()})


class HRReimbursementClaimCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HRReimbursementClaim.objects.filter(tenant=request.tenant).select_related(
            'employee', 'employee__manager', 'employee__manager__user',
        ).prefetch_related('receipts')
        if not getattr(request, 'hr_leave_admin', False):
            rows = rows.filter(Q(employee=request.hr_employee) | Q(employee__manager=request.hr_employee))
        status_filter = request.query_params.get('status')
        if status_filter:
            if status_filter not in HRReimbursementClaim.Status.values:
                return Response({'error': 'Invalid reimbursement claim status.'}, status=400)
            rows = rows.filter(status=status_filter)
        return Response(HRReimbursementClaimSerializer(
            rows[:200], many=True, context={'request': request},
        ).data)

    @transaction.atomic
    def post(self, request):
        employee = getattr(request, 'hr_employee', None)
        if not employee:
            return Response({'error': 'Link this Connect identity to an active employee profile before submitting a reimbursement claim.'}, status=409)
        employee = get_object_or_404(
            HREmployee.objects.select_for_update(), tenant=request.tenant,
            pk=employee.pk, status=HREmployee.Status.ACTIVE,
        )
        serializer = HRReimbursementClaimCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        record = serializer.save(tenant=request.tenant, employee=employee)
        audit_hr_dimension(request, 'HR_REIMBURSEMENT_SUBMITTED', record, 'HRReimbursementClaim', ('category', 'expense_date', 'currency'))
        record = HRReimbursementClaim.objects.select_related(
            'employee', 'employee__manager', 'employee__manager__user',
        ).get(pk=record.pk)
        notify_hr_reviewers(request.tenant, record.employee, 'Reimbursement claim needs review', 'An employee submitted a reimbursement claim.', '/hr/reimbursements')
        return Response(HRReimbursementClaimSerializer(record, context={'request': request}).data, status=201)


class HRReimbursementClaimDecision(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def post(self, request, claim_id):
        action = request.data.get('action')
        if action not in {'APPROVE', 'REJECT'}:
            return Response({'error': 'Action must be APPROVE or REJECT.'}, status=400)
        target = get_object_or_404(
            HRReimbursementClaim.objects.only('employee_id'), tenant=request.tenant, pk=claim_id,
        )
        get_object_or_404(HREmployee.objects.select_for_update(), tenant=request.tenant, pk=target.employee_id)
        record = get_object_or_404(HRReimbursementClaim.objects.select_for_update().select_related(
            'employee', 'employee__manager', 'employee__manager__user',
        ), tenant=request.tenant, pk=claim_id)
        if record.status != HRReimbursementClaim.Status.PENDING:
            return Response({'error': 'Only pending reimbursement claims can be decided.'}, status=409)
        is_manager = bool(record.employee.manager_id and record.employee.manager.user_id == request.user.pk)
        if record.employee.user_id == request.user.pk or not (getattr(request, 'hr_leave_admin', False) or is_manager):
            return Response({'error': 'Only the assigned manager, HR, or workspace owner can decide this claim.'}, status=403)
        record.status = HRReimbursementClaim.Status.APPROVED if action == 'APPROVE' else HRReimbursementClaim.Status.REJECTED
        record.decided_by = request.user
        record.decided_at = timezone.now()
        record.save(update_fields=['status', 'decided_by', 'decided_at', 'updated_at'])
        audit_action = 'HR_REIMBURSEMENT_APPROVED' if action == 'APPROVE' else 'HR_REIMBURSEMENT_REJECTED'
        audit_hr_dimension(request, audit_action, record, 'HRReimbursementClaim', ('status',))
        notify_hr_employee(record.employee, 'Reimbursement claim reviewed', 'Your reimbursement claim was reviewed.', '/hr/reimbursements')
        return Response(HRReimbursementClaimSerializer(record, context={'request': request}).data)


class HRReimbursementReceiptCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]
    MAX_RECEIPTS = 5

    def _claim(self, request, claim_id, *, lock=False):
        rows = HRReimbursementClaim.objects.filter(tenant=request.tenant)
        if lock:
            rows = rows.select_for_update()
        if not getattr(request, 'hr_leave_admin', False):
            rows = rows.filter(Q(employee=request.hr_employee) | Q(employee__manager=request.hr_employee))
        return get_object_or_404(rows.select_related('employee', 'employee__manager', 'employee__manager__user'), pk=claim_id)

    def get(self, request, claim_id):
        claim = self._claim(request, claim_id)
        return Response(HRReimbursementReceiptSerializer(claim.receipts.all(), many=True).data)

    @transaction.atomic
    def post(self, request, claim_id):
        claim = self._claim(request, claim_id, lock=True)
        if claim.employee.user_id != request.user.pk:
            return Response({'error': 'Only the employee who submitted this claim can add receipts.'}, status=403)
        if claim.status != HRReimbursementClaim.Status.PENDING:
            return Response({'error': 'Receipts can be added only while a claim is pending review.'}, status=409)
        if claim.receipts.count() >= self.MAX_RECEIPTS:
            return Response({'error': 'A claim can have at most five receipts.'}, status=409)
        serializer = HRReimbursementReceiptUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        upload = serializer.validated_data['file']
        try:
            scan_receipt(upload)
        except ReceiptScannerUnavailable:
            return Response({'error': 'Secure receipt scanning is temporarily unavailable. Try again later.'}, status=503)
        except InfectedReceipt:
            audit_hr_dimension(request, 'HR_REIMBURSEMENT_RECEIPT_REJECTED', claim, 'HRReimbursementClaim', ('receipt_rejected',))
            return Response({'error': 'This receipt could not be accepted.'}, status=400)
        digest = hashlib.sha256()
        for chunk in upload.chunks():
            digest.update(chunk)
        upload.seek(0)
        filename = (upload.name or 'receipt').replace('\\', '/').split('/')[-1]
        filename = ''.join(char for char in filename if char.isprintable() and char not in '\r\n')[:255] or 'receipt'
        receipt = HRReimbursementReceipt.objects.create(
            tenant=request.tenant, claim=claim, file=upload, original_filename=filename,
            media_type=upload.content_type, checksum_sha256=digest.hexdigest(), size_bytes=upload.size,
            uploaded_by=request.user,
        )
        audit_hr_dimension(request, 'HR_REIMBURSEMENT_RECEIPT_UPLOADED', claim, 'HRReimbursementClaim', ('receipt_uploaded',))
        notify_hr_reviewers(request.tenant, claim.employee, 'Reimbursement receipt added', 'An employee added a receipt to a reimbursement claim.', '/hr/reimbursements')
        return Response(HRReimbursementReceiptSerializer(receipt).data, status=201)


class HRReimbursementReceiptDownload(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request, claim_id, receipt_id):
        claim_rows = HRReimbursementClaim.objects.filter(tenant=request.tenant)
        if not getattr(request, 'hr_leave_admin', False):
            claim_rows = claim_rows.filter(Q(employee=request.hr_employee) | Q(employee__manager=request.hr_employee))
        claim = get_object_or_404(claim_rows, pk=claim_id)
        receipt = get_object_or_404(HRReimbursementReceipt, tenant=request.tenant, claim=claim, pk=receipt_id)
        audit_hr_dimension(request, 'HR_REIMBURSEMENT_RECEIPT_DOWNLOADED', claim, 'HRReimbursementClaim', ('receipt_downloaded',))
        response = FileResponse(receipt.file.open('rb'), as_attachment=True, filename=os.path.basename(receipt.original_filename), content_type='application/octet-stream')
        response['X-Content-Type-Options'] = 'nosniff'
        response['Cache-Control'] = 'private, no-store'
        return response


class HRDashboard(APIView):
    """Workspace-scoped HR overview; returns aggregate counts only."""
    permission_classes = [KriyoHREntitlement]

    def get(self, request):
        tenant = request.tenant
        today = timezone.localdate()
        employees = HREmployee.objects.filter(tenant=tenant)
        active_employees = employees.filter(status=HREmployee.Status.ACTIVE).count()
        on_leave_employees = employees.filter(status=HREmployee.Status.ON_LEAVE).count()
        inactive_employees = employees.filter(status=HREmployee.Status.INACTIVE).count()
        department_rows = HRDepartment.objects.filter(tenant=tenant).values_list('id', 'name')
        breakdown = {}
        department_name_keys = {}
        for department_id, department_name in department_rows:
            key = str(department_id)
            breakdown[key] = {'department_id': key, 'department_name': department_name,
                'total_employees': 0, 'active_employees': 0, 'on_leave_employees': 0, 'inactive_employees': 0}
            department_name_keys[department_name.casefold()] = key
        employee_groups = employees.values('department_ref_id', 'department_ref__name', 'department').annotate(
            total=Count('id'),
            active=Count('id', filter=Q(status=HREmployee.Status.ACTIVE)),
            on_leave=Count('id', filter=Q(status=HREmployee.Status.ON_LEAVE)),
            inactive=Count('id', filter=Q(status=HREmployee.Status.INACTIVE)),
        )
        for group in employee_groups:
            name = group['department_ref__name'] or group['department'].strip()
            if group['department_ref_id']:
                key = str(group['department_ref_id'])
            elif name:
                key = department_name_keys.get(name.casefold(), f'label:{name.casefold()}')
            else:
                key = 'unassigned'
                name = 'Unassigned'
            if key not in breakdown:
                breakdown[key] = {'department_id': None, 'department_name': name,
                    'total_employees': 0, 'active_employees': 0, 'on_leave_employees': 0, 'inactive_employees': 0}
            breakdown[key]['total_employees'] += group['total']
            breakdown[key]['active_employees'] += group['active']
            breakdown[key]['on_leave_employees'] += group['on_leave']
            breakdown[key]['inactive_employees'] += group['inactive']
        active_applications = [
            HRJobApplication.Status.APPLIED,
            HRJobApplication.Status.SCREENING,
            HRJobApplication.Status.INTERVIEWING,
            HRJobApplication.Status.OFFERED,
        ]
        return Response({
            'date': today.isoformat(),
            'total_employees': employees.count(),
            'active_employees': active_employees,
            'on_leave_employees': on_leave_employees,
            'inactive_employees': inactive_employees,
            'department_count': len(department_rows),
            'department_breakdown': sorted(breakdown.values(), key=lambda item: item['department_name'].casefold()),
            'attendance_today': {
                'present': HRAttendance.objects.filter(tenant=tenant, attendance_date=today, status=HRAttendance.Status.PRESENT).count(),
                'work_from_home': HRAttendance.objects.filter(tenant=tenant, attendance_date=today, status=HRAttendance.Status.WORK_FROM_HOME).count(),
            },
            'pending_approvals': {
                'leave': HRLeaveRequest.objects.filter(tenant=tenant, status=HRLeaveRequest.Status.PENDING).count(),
                'attendance_corrections': HRAttendanceCorrection.objects.filter(tenant=tenant, status=HRAttendanceCorrection.Status.PENDING).count(),
                'overtime': HROvertimeRequest.objects.filter(tenant=tenant, status=HROvertimeRequest.Status.PENDING).count(),
                'timesheets': HRTimesheet.objects.filter(tenant=tenant, status=HRTimesheet.Status.SUBMITTED).count(),
                'comp_off': HRCompOffRequest.objects.filter(tenant=tenant, status=HRCompOffRequest.Status.PENDING).count(),
                'reimbursements': HRReimbursementClaim.objects.filter(tenant=tenant, status=HRReimbursementClaim.Status.PENDING).count(),
                'loans': HRLoanApplication.objects.filter(tenant=tenant, status=HRLoanApplication.Status.PENDING).count(),
            },
            'recruitment': {
                'open_roles': HRJobPosting.objects.filter(tenant=tenant, status=HRJobPosting.Status.OPEN).count(),
                'active_applications': HRJobApplication.objects.filter(tenant=tenant, status__in=active_applications).count(),
            },
            'onboarding_incomplete': HROnboardingPlan.objects.filter(tenant=tenant).exclude(status=HROnboardingPlan.Status.COMPLETED).count(),
        })


class HRDepartmentCollection(APIView):
    permission_classes = [KriyoHREntitlement]

    def get(self, request):
        rows = HRDepartment.objects.filter(tenant=request.tenant)
        if request.query_params.get('active') == 'true':
            rows = rows.filter(is_active=True)
        return Response(HRDepartmentSerializer(rows, many=True).data)

    @transaction.atomic
    def post(self, request):
        if request.membership.role not in {Membership.Role.OWNER, Membership.Role.HR}:
            return Response({'error': 'HR or workspace owner permission required.'}, status=403)
        serializer = HRDepartmentSerializer(data=request.data, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        try:
            record = serializer.save(tenant=request.tenant)
        except IntegrityError:
            return Response({'error': 'This department already exists in the workspace.'}, status=409)
        audit_hr_dimension(request, 'HR_DEPARTMENT_CREATED', record, 'HRDepartment', serializer.validated_data.keys())
        return Response(HRDepartmentSerializer(record).data, status=201)


class HRDepartmentDetail(APIView):
    permission_classes = [KriyoHREntitlement]

    @transaction.atomic
    def patch(self, request, department_id):
        if request.membership.role not in {Membership.Role.OWNER, Membership.Role.HR}:
            return Response({'error': 'HR or workspace owner permission required.'}, status=403)
        record = get_object_or_404(HRDepartment.objects.select_for_update(), tenant=request.tenant, pk=department_id)
        serializer = HRDepartmentSerializer(record, data=request.data, partial=True, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        try:
            record = serializer.save()
        except IntegrityError:
            return Response({'error': 'This department already exists in the workspace.'}, status=409)
        audit_hr_dimension(request, 'HR_DEPARTMENT_UPDATED', record, 'HRDepartment', serializer.validated_data.keys())
        return Response(HRDepartmentSerializer(record).data)


class HRDesignationCollection(APIView):
    permission_classes = [KriyoHREntitlement]

    def get(self, request):
        rows = HRDesignation.objects.filter(tenant=request.tenant)
        if request.query_params.get('active') == 'true':
            rows = rows.filter(is_active=True)
        return Response(HRDesignationSerializer(rows, many=True).data)

    @transaction.atomic
    def post(self, request):
        if request.membership.role not in {Membership.Role.OWNER, Membership.Role.HR}:
            return Response({'error': 'HR or workspace owner permission required.'}, status=403)
        serializer = HRDesignationSerializer(data=request.data, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        try:
            record = serializer.save(tenant=request.tenant)
        except IntegrityError:
            return Response({'error': 'This designation already exists in the workspace.'}, status=409)
        audit_hr_dimension(request, 'HR_DESIGNATION_CREATED', record, 'HRDesignation', serializer.validated_data.keys())
        return Response(HRDesignationSerializer(record).data, status=201)


class HRDesignationDetail(APIView):
    permission_classes = [KriyoHREntitlement]

    @transaction.atomic
    def patch(self, request, designation_id):
        if request.membership.role not in {Membership.Role.OWNER, Membership.Role.HR}:
            return Response({'error': 'HR or workspace owner permission required.'}, status=403)
        record = get_object_or_404(HRDesignation.objects.select_for_update(), tenant=request.tenant, pk=designation_id)
        serializer = HRDesignationSerializer(record, data=request.data, partial=True, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        try:
            record = serializer.save()
        except IntegrityError:
            return Response({'error': 'This designation already exists in the workspace.'}, status=409)
        audit_hr_dimension(request, 'HR_DESIGNATION_UPDATED', record, 'HRDesignation', serializer.validated_data.keys())
        return Response(HRDesignationSerializer(record).data)


class HRHolidayCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HRHoliday.objects.filter(tenant=request.tenant)
        year = request.query_params.get('year')
        if year:
            try:
                year_number = int(year)
                if year_number < 1900 or year_number > 2200:
                    raise ValueError
            except ValueError:
                return Response({'error': 'Year must be between 1900 and 2200.'}, status=400)
            rows = rows.filter(holiday_date__year=year_number)
        return Response(HRHolidaySerializer(rows[:500], many=True).data)

    @transaction.atomic
    def post(self, request):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR or workspace owner permission required.'}, status=403)
        serializer = HRHolidaySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        record = serializer.save(tenant=request.tenant, created_by=request.user)
        audit_hr_dimension(request, 'HR_HOLIDAY_CREATED', record, 'HRHoliday', serializer.validated_data.keys())
        return Response(HRHolidaySerializer(record).data, status=201)


class HRHolidayDetail(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def delete(self, request, holiday_id):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR or workspace owner permission required.'}, status=403)
        record = get_object_or_404(HRHoliday, tenant=request.tenant, pk=holiday_id)
        audit_hr_dimension(request, 'HR_HOLIDAY_DELETED', record, 'HRHoliday', ('deleted',))
        record.delete()
        return Response(status=204)


class HRGatePassCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HREmployeeGatePass.objects.filter(tenant=request.tenant).select_related('employee')
        if not getattr(request, 'hr_leave_admin', False):
            rows = rows.filter(employee=request.hr_employee)
        elif request.query_params.get('employee_id'):
            rows = rows.filter(employee_id=request.query_params['employee_id'])
        status_value = request.query_params.get('status')
        if status_value:
            if status_value not in HREmployeeGatePass.Status.values:
                return Response({'error': 'Invalid gate pass status.'}, status=400)
            rows = rows.filter(status=status_value)
        return Response(HRGatePassSerializer(rows[:200], many=True).data)

    @transaction.atomic
    def post(self, request):
        serializer = HRGatePassCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if getattr(request, 'hr_leave_admin', False):
            employee_id = serializer.validated_data.get('employee_id')
            if not employee_id:
                return Response({'error': 'Select an employee for this gate pass.'}, status=400)
            employee = get_object_or_404(HREmployee, tenant=request.tenant, pk=employee_id, status=HREmployee.Status.ACTIVE)
        else:
            employee = request.hr_employee
            if serializer.validated_data.get('employee_id') and serializer.validated_data['employee_id'] != employee.pk:
                return Response({'error': 'You can request a gate pass only for yourself.'}, status=403)
        values = dict(serializer.validated_data)
        values.pop('employee_id', None)
        record = HREmployeeGatePass.objects.create(tenant=request.tenant, employee=employee, **values)
        audit_hr_dimension(request, 'HR_GATE_PASS_REQUESTED', record, 'HREmployeeGatePass', ('category', 'exit_time', 'expected_return_time'))
        return Response(HRGatePassSerializer(record).data, status=201)


class HRGatePassDecision(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def post(self, request, gate_pass_id):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR or workspace owner permission required.'}, status=403)
        serializer = HRGatePassDecisionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        record = get_object_or_404(HREmployeeGatePass.objects.select_for_update(), tenant=request.tenant, pk=gate_pass_id)
        if record.status != HREmployeeGatePass.Status.PENDING:
            return Response({'error': 'Only pending gate passes can be decided.'}, status=409)
        record.status = serializer.validated_data['status']
        record.admin_comments = serializer.validated_data['admin_comments'].strip()
        record.approver = request.user
        record.save(update_fields=['status', 'admin_comments', 'approver', 'updated_at'])
        audit_hr_dimension(request, 'HR_GATE_PASS_DECIDED', record, 'HREmployeeGatePass', ('status', 'admin_comments'))
        return Response(HRGatePassSerializer(record).data)


class HRSalaryCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HREmployeeSalary.objects.filter(tenant=request.tenant).select_related('employee')
        employee_id = request.query_params.get('employee_id')
        if not getattr(request, 'hr_leave_admin', False):
            if employee_id and str(request.hr_employee.pk) != employee_id:
                return Response({'error': 'You can access compensation only on your own profile.'}, status=403)
            rows = rows.filter(employee=request.hr_employee)
        elif employee_id:
            rows = rows.filter(employee_id=employee_id)
        if request.query_params.get('history', '').lower() not in {'1', 'true'}:
            today = timezone.localdate()
            rows = rows.filter(effective_from__lte=today).filter(Q(effective_to__isnull=True) | Q(effective_to__gte=today))
        return Response(HRSalaryRevisionSerializer(rows[:200], many=True).data)

    @transaction.atomic
    def post(self, request):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR or workspace owner permission required.'}, status=403)
        serializer = HRSalaryRevisionCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data
        if values['effective_from'] < timezone.localdate():
            return Response({'error': 'Salary revisions cannot be backdated.'}, status=400)
        employee = get_object_or_404(HREmployee.objects.select_for_update(), tenant=request.tenant,
            pk=values['employee_id'], status=HREmployee.Status.ACTIVE)
        revisions = HREmployeeSalary.objects.select_for_update().filter(tenant=request.tenant, employee=employee)
        latest = revisions.order_by('-effective_from').first()
        if latest and values['effective_from'] <= latest.effective_from:
            return Response({'error': 'A salary revision must start after the latest revision.'}, status=409)
        if latest and (latest.effective_to is None or latest.effective_to >= values['effective_from']):
            latest.effective_to = values['effective_from'] - timedelta(days=1)
            latest.save(update_fields=['effective_to'])
        revision = HREmployeeSalary.objects.create(
            tenant=request.tenant, employee=employee, base_salary=values['base_salary'], currency=values['currency'],
            grade=values['grade'], effective_from=values['effective_from'], reason_for_change=values['reason_for_change'],
            created_by=request.user,
        )
        audit_hr_dimension(request, 'HR_SALARY_REVISION_CREATED', revision, 'HREmployeeSalary',
            ('base_salary', 'currency', 'grade', 'effective_from', 'reason_for_change'))
        return Response(HRSalaryRevisionSerializer(revision).data, status=201)


class HRSalaryComponentCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HRSalaryComponent.objects.filter(tenant=request.tenant)
        if not getattr(request, 'hr_leave_admin', False):
            rows = rows.filter(is_active=True)
        return Response(HRSalaryComponentSerializer(rows[:200], many=True).data)

    @transaction.atomic
    def post(self, request):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR or workspace owner permission required.'}, status=403)
        serializer = HRSalaryComponentSerializer(data=request.data, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        try:
            record = serializer.save(tenant=request.tenant, created_by=request.user)
        except IntegrityError:
            return Response({'error': 'A salary component with this name already exists in the workspace.'}, status=409)
        audit_hr_dimension(request, 'HR_SALARY_COMPONENT_CREATED', record, 'HRSalaryComponent', serializer.validated_data.keys())
        return Response(HRSalaryComponentSerializer(record).data, status=201)


class HRSalaryComponentDetail(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def patch(self, request, component_id):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR or workspace owner permission required.'}, status=403)
        record = get_object_or_404(HRSalaryComponent.objects.select_for_update(), tenant=request.tenant, pk=component_id)
        serializer = HRSalaryComponentSerializer(record, data=request.data, partial=True, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        if ('component_type' in serializer.validated_data and serializer.validated_data['component_type'] != record.component_type
                and record.employee_assignments.exists()):
            return Response({'error': 'A component category cannot change after it has been assigned to an employee.'}, status=409)
        try:
            record = serializer.save()
        except IntegrityError:
            return Response({'error': 'A salary component with this name already exists in the workspace.'}, status=409)
        audit_hr_dimension(request, 'HR_SALARY_COMPONENT_UPDATED', record, 'HRSalaryComponent', serializer.validated_data.keys())
        return Response(HRSalaryComponentSerializer(record).data)


class HREmployeeSalaryComponentCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HREmployeeSalaryComponent.objects.filter(tenant=request.tenant).select_related('employee', 'component')
        if not getattr(request, 'hr_leave_admin', False):
            rows = rows.filter(employee=request.hr_employee, is_active=True)
        elif request.query_params.get('employee_id'):
            rows = rows.filter(employee_id=request.query_params['employee_id'])
        if getattr(request, 'hr_leave_admin', False) and request.query_params.get('include_inactive', '').lower() not in {'1', 'true'}:
            rows = rows.filter(is_active=True)
        return Response(HREmployeeSalaryComponentSerializer(rows[:500], many=True).data)

    @transaction.atomic
    def post(self, request):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR or workspace owner permission required.'}, status=403)
        serializer = HREmployeeSalaryComponentWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data
        employee = get_object_or_404(HREmployee.objects.select_for_update(), tenant=request.tenant,
            pk=values.get('employee_id'), status=HREmployee.Status.ACTIVE)
        component = get_object_or_404(HRSalaryComponent.objects.select_for_update(), tenant=request.tenant,
            pk=values['component_id'], is_active=True)
        if values['effective_from'] < timezone.localdate():
            return Response({'error': 'Salary component assignments cannot be backdated.'}, status=400)
        revisions = HREmployeeSalaryComponent.objects.select_for_update().filter(
            tenant=request.tenant, employee=employee, component=component,
        ).order_by('-effective_from')
        latest = revisions.first()
        if latest and values['effective_from'] < latest.effective_from:
            return Response({'error': 'A salary component revision cannot precede the latest assignment.'}, status=409)
        if latest and values['effective_from'] == latest.effective_from:
            latest.amount = values['amount']
            latest.is_fixed = values['is_fixed']
            latest.is_active = True
            latest.effective_to = None
            latest.assigned_by = request.user
            latest.save()
            record, created = latest, False
        else:
            if latest and (latest.effective_to is None or latest.effective_to >= values['effective_from']):
                latest.effective_to = values['effective_from'] - timedelta(days=1)
                latest.is_active = False
                latest.save(update_fields=['effective_to', 'is_active', 'updated_at'])
            record = HREmployeeSalaryComponent.objects.create(
                tenant=request.tenant, employee=employee, component=component, amount=values['amount'],
                is_fixed=values['is_fixed'], effective_from=values['effective_from'], assigned_by=request.user,
            )
            created = True
        action = 'HR_EMPLOYEE_SALARY_COMPONENT_ASSIGNED' if created else 'HR_EMPLOYEE_SALARY_COMPONENT_UPDATED'
        audit_hr_dimension(request, action, record, 'HREmployeeSalaryComponent', ('employee', 'component', 'amount', 'is_fixed'))
        return Response(HREmployeeSalaryComponentSerializer(record).data, status=201 if created else 200)


class HREmployeeSalaryComponentDetail(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def patch(self, request, assignment_id):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR or workspace owner permission required.'}, status=403)
        record = get_object_or_404(HREmployeeSalaryComponent.objects.select_for_update().select_related('employee', 'component'),
            tenant=request.tenant, pk=assignment_id)
        serializer = HREmployeeSalaryComponentUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if serializer.validated_data.get('is_active') is True and not record.is_active:
            return Response({'error': 'Reactivation creates a new effective-dated assignment. Submit a new component assignment instead.'}, status=409)
        if serializer.validated_data.get('is_active') is False and record.is_active:
            record.is_active = False
            record.effective_to = max(timezone.localdate(), record.effective_from)
            record.assigned_by = request.user
            record.save(update_fields=['is_active', 'effective_to', 'assigned_by', 'updated_at'])
        audit_hr_dimension(request, 'HR_EMPLOYEE_SALARY_COMPONENT_UPDATED', record, 'HREmployeeSalaryComponent', serializer.validated_data.keys())
        return Response(HREmployeeSalaryComponentSerializer(record).data)


class HRPayrollWorkweek(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        days = request.tenant.settings.get('hr_working_days', [0, 1, 2, 3, 4])
        return Response({'working_days': days, 'source': 'workspace_setting' if 'hr_working_days' in request.tenant.settings else 'source_default_mon_fri'})

    @transaction.atomic
    def patch(self, request):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR or workspace owner permission required.'}, status=403)
        serializer = HRPayrollWorkweekSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        tenant = type(request.tenant).objects.select_for_update().get(pk=request.tenant.pk)
        settings = dict(tenant.settings or {})
        settings['hr_working_days'] = serializer.validated_data['working_days']
        tenant.settings = settings
        tenant.save(update_fields=['settings'])
        audit_hr_dimension(request, 'HR_PAYROLL_WORKWEEK_UPDATED', tenant, 'HRPayrollPolicy', ('working_days',))
        return Response({'working_days': settings['hr_working_days'], 'source': 'workspace_setting'})


class HRPayrollRunCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR or workspace owner permission required.'}, status=403)
        rows = HRPayrollRun.objects.filter(tenant=request.tenant).order_by('-period_year', '-period_month')[:120]
        audit_hr_dimension(request, 'HR_PAYROLL_DRAFT_LIST_VIEWED', request.tenant, 'HRPayrollRun')
        return Response(HRPayrollRunSerializer(rows, many=True).data)

    @transaction.atomic
    def post(self, request):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR or workspace owner permission required.'}, status=403)
        serializer = HRPayrollRunCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        year, month = serializer.validated_data['period_year'], serializer.validated_data['period_month']
        start = date(year, month, 1)
        end = date(year, month, monthrange(year, month)[1])
        if end >= timezone.localdate():
            return Response({'error': 'Only completed calendar months can be drafted.'}, status=400)
        type(request.tenant).objects.select_for_update().get(pk=request.tenant.pk)
        if HRPayrollRun.objects.filter(tenant=request.tenant, period_year=year, period_month=month).exists():
            return Response({'error': 'A payroll draft already exists for this workspace and month.'}, status=409)

        policy = request.tenant.settings if isinstance(request.tenant.settings, dict) else {}
        working_days = policy.get('hr_working_days', [0, 1, 2, 3, 4])
        if (not isinstance(working_days, list) or not working_days
                or any(not isinstance(day, int) or day < 0 or day > 6 for day in working_days)
                or len(set(working_days)) != len(working_days)):
            return Response({'error': 'Configure a valid workspace workweek before creating payroll.'}, status=409)
        holidays = set(HRHoliday.objects.filter(tenant=request.tenant, holiday_date__gte=start, holiday_date__lte=end).values_list('holiday_date', flat=True))
        workdays = [date.fromordinal(start.toordinal() + index) for index in range((end - start).days + 1)
            if date.fromordinal(start.toordinal() + index).weekday() in working_days
            and date.fromordinal(start.toordinal() + index) not in holidays]
        if not workdays:
            return Response({'error': 'The selected period has no configured working days after holidays.'}, status=409)
        employees = list(HREmployee.objects.select_for_update().filter(
            tenant=request.tenant, status__in=[HREmployee.Status.ACTIVE, HREmployee.Status.ON_LEAVE],
        ).order_by('id'))
        statements = []
        currency = None
        totals = {key: Decimal('0.00') for key in ('base', 'earnings', 'deductions', 'tax', 'net')}
        for employee in employees:
            if employee.joining_date and employee.joining_date > end:
                continue
            salary_rows = list(HREmployeeSalary.objects.select_for_update().filter(
                tenant=request.tenant, employee=employee, effective_from__lte=end,
            ).filter(Q(effective_to__isnull=True) | Q(effective_to__gte=start)).order_by('effective_from'))
            if not salary_rows:
                if employee.joining_date and employee.joining_date > end:
                    continue
                return Response({'error': 'An eligible employee has no salary revision covering any day in this month; no draft was created.'}, status=409)
            assignments = list(HREmployeeSalaryComponent.objects.select_for_update().select_related('component').filter(
                tenant=request.tenant, employee=employee, effective_from__lte=end,
            ).filter(Q(effective_to__isnull=True) | Q(effective_to__gte=start)).order_by('component__name', 'effective_from'))
            component_totals = {key: Decimal('0.00') for key in ('EARNING', 'DEDUCTION', 'TAX')}
            for assignment in assignments:
                component_type = assignment.component.component_type
                if component_type not in component_totals:
                    return Response({'error': 'An assigned component has an unsupported category; no draft was created.'}, status=409)
            attendance = {row.attendance_date: row for row in HRAttendance.objects.filter(
                tenant=request.tenant, employee=employee, attendance_date__gte=start, attendance_date__lte=end,
            )}
            paid_leaves = list(HRLeaveRequest.objects.select_related('leave_type').filter(
                tenant=request.tenant, employee=employee, status=HRLeaveRequest.Status.APPROVED,
                leave_type__is_paid=True, start_date__lte=end, end_date__gte=start,
            ))
            base_unrounded = Decimal('0')
            component_unrounded = {assignment.pk: Decimal('0') for assignment in assignments}
            component_credited = {assignment.pk: Decimal('0') for assignment in assignments}
            eligible_days = attendance_days = paid_leave_days = credited_days = 0
            period_days = Decimal(len(workdays))
            salary_currency = None
            for workday in workdays:
                if employee.joining_date and employee.joining_date > workday:
                    continue
                day_salaries = [row for row in salary_rows if row.effective_from <= workday and (row.effective_to is None or row.effective_to >= workday)]
                if len(day_salaries) > 1:
                    return Response({'error': 'Overlapping salary revisions prevent a reliable draft; no draft was created.'}, status=409)
                if not day_salaries:
                    continue
                salary = day_salaries[0]
                eligible_days += 1
                if salary_currency and salary_currency != salary.currency:
                    return Response({'error': 'An employee changes salary currency during this period; no draft was created.'}, status=409)
                salary_currency = salary.currency
                if currency and currency != salary.currency:
                    return Response({'error': 'Mixed salary currencies require separate payroll runs; no draft was created.'}, status=409)
                currency = salary.currency
                attendance_row = attendance.get(workday)
                attended_credit = Decimal('1') if attendance_row and attendance_row.status in {HRAttendance.Status.PRESENT, HRAttendance.Status.WORK_FROM_HOME} else Decimal('0')
                leave_credit = min(Decimal('1'), sum((Decimal('1') for leave in paid_leaves if leave.start_date <= workday <= leave.end_date), Decimal('0')))
                paid_credit = min(leave_credit, max(Decimal('0'), Decimal('1') - attended_credit))
                day_credit = min(Decimal('1'), attended_credit + leave_credit)
                attendance_days += int(attended_credit)
                paid_leave_days += int(paid_credit)
                credited_days += int(day_credit)
                base_unrounded += salary.base_salary * day_credit / period_days
                day_components = [assignment for assignment in assignments if assignment.effective_from <= workday and (assignment.effective_to is None or assignment.effective_to >= workday)]
                seen_components = set()
                for assignment in day_components:
                    if assignment.component_id in seen_components:
                        return Response({'error': 'Overlapping component revisions prevent a reliable draft; no draft was created.'}, status=409)
                    seen_components.add(assignment.component_id)
                    component_unrounded[assignment.pk] += assignment.amount * day_credit / period_days
                    component_credited[assignment.pk] += day_credit
            if eligible_days == 0:
                return Response({'error': 'No eligible workdays with a salary revision were found; no draft was created.'}, status=409)
            base_salary_amount = base_unrounded.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
            component_lines = []
            for assignment in assignments:
                amount = component_unrounded[assignment.pk].quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
                component_totals[assignment.component.component_type] += amount
                component_lines.append({
                    'name': assignment.component.name, 'type': assignment.component.component_type,
                    'amount': str(amount), 'configured_monthly_amount': str(assignment.amount),
                    'credited_days': str(component_credited[assignment.pk]), 'is_fixed': assignment.is_fixed,
                })
            gross = base_salary_amount + component_totals['EARNING']
            net = gross - component_totals['DEDUCTION'] - component_totals['TAX']
            if net < 0:
                return Response({'error': 'A calculated net amount is negative; no draft was created.'}, status=409)
            totals['base'] += base_salary_amount
            totals['earnings'] += component_totals['EARNING']
            totals['deductions'] += component_totals['DEDUCTION']
            totals['tax'] += component_totals['TAX']
            totals['net'] += net
            statements.append(HRPayrollStatement(
                tenant=request.tenant, employee=employee, employee_code_snapshot=employee.employee_code,
                employee_name_snapshot=f'{employee.first_name} {employee.last_name}'.strip(),
                base_salary=base_salary_amount, gross_earnings=gross,
                total_deductions=component_totals['DEDUCTION'], total_tax=component_totals['TAX'],
                net_pay=net, component_snapshot=component_lines, workdays_in_period=len(workdays),
                eligible_workdays=eligible_days, attendance_days=attendance_days,
                paid_leave_days=paid_leave_days, credited_days=credited_days,
            ))
        if not statements:
            return Response({'error': 'No eligible employees with a full-period salary were found; no draft was created.'}, status=409)

        run = HRPayrollRun.objects.create(
            tenant=request.tenant, period_month=month, period_year=year, currency=currency or 'INR',
            employee_count=len(statements), total_base_salary=totals['base'], total_earnings=totals['earnings'],
            total_deductions=totals['deductions'], total_tax=totals['tax'], total_net_pay=totals['net'],
            created_by=request.user, calculation_basis=f'ATTENDANCE_PAID_LEAVE_PRORATION;WORKDAYS={",".join(str(day) for day in working_days)};HOLIDAYS_EXCLUDED',
        )
        for statement in statements:
            statement.payroll_run = run
        HRPayrollStatement.objects.bulk_create(statements)
        audit_hr_dimension(request, 'HR_PAYROLL_DRAFT_CREATED', run, 'HRPayrollRun', ('period_month', 'period_year', 'employee_count'))
        return Response(HRPayrollRunSerializer(run).data, status=201)


class HRPayrollRunDetail(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request, run_id):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR or workspace owner permission required.'}, status=403)
        run = get_object_or_404(HRPayrollRun.objects.filter(tenant=request.tenant), pk=run_id)
        audit_hr_dimension(request, 'HR_PAYROLL_DRAFT_VIEWED', run, 'HRPayrollRun')
        return Response({**HRPayrollRunSerializer(run).data, 'statements': HRPayrollStatementSerializer(
            run.statements.select_related('employee').all(), many=True,
        ).data})


class HRPayrollStatementCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HRPayrollStatement.objects.filter(tenant=request.tenant).select_related('payroll_run', 'employee')
        if not getattr(request, 'hr_leave_admin', False):
            rows = rows.filter(employee=request.hr_employee)
        elif request.query_params.get('employee_id'):
            rows = rows.filter(employee_id=request.query_params['employee_id'])
        if request.query_params.get('run_id'):
            rows = rows.filter(payroll_run_id=request.query_params['run_id'])
        rows = rows.order_by('-payroll_run__period_year', '-payroll_run__period_month')[:120]
        audit_hr_dimension(request, 'HR_PAYROLL_STATEMENTS_VIEWED', request.tenant, 'HRPayrollStatement')
        return Response(HRPayrollStatementSerializer(rows, many=True).data)


class HROnboardingCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HROnboardingPlan.objects.filter(tenant=request.tenant).select_related('employee', 'owner')
        if not getattr(request, 'hr_leave_admin', False):
            rows = rows.filter(employee=request.hr_employee)
        return Response(HROnboardingPlanSerializer(rows[:200], many=True).data)

    @transaction.atomic
    def post(self, request):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR or workspace owner permission required.'}, status=403)
        serializer = HROnboardingPlanWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = dict(serializer.validated_data)
        employee_id = values.pop('employee_id')
        owner_id = values.pop('owner_id', None)
        employee = get_object_or_404(HREmployee, tenant=request.tenant, pk=employee_id, status=HREmployee.Status.ACTIVE)
        owner = None
        if owner_id:
            membership = Membership.objects.filter(tenant=request.tenant, user_id=owner_id, is_active=True).first()
            if not membership:
                return Response({'error': 'The onboarding owner must be an active member of this workspace.'}, status=400)
            owner = membership.user
        record = HROnboardingPlan.objects.create(tenant=request.tenant, employee=employee, owner=owner, created_by=request.user, **values)
        audit_hr_dimension(request, 'HR_ONBOARDING_PLAN_CREATED', record, 'HROnboardingPlan', ('employee', 'owner', 'probation_end_date', 'checklist', 'status'))
        from .workflow_actions import schedule_hr_event
        schedule_hr_event(request.tenant.pk, 'onboarding_start', record.pk, employee.pk, request.user.pk)
        return Response(HROnboardingPlanSerializer(record).data, status=201)


class HROnboardingPlanDetail(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def patch(self, request, plan_id):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR or workspace owner permission required.'}, status=403)
        record = get_object_or_404(HROnboardingPlan.objects.select_for_update().select_related('employee', 'owner'), tenant=request.tenant, pk=plan_id)
        serializer = HROnboardingPlanWriteSerializer(record, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        values = dict(serializer.validated_data)
        requested_employee_id = values.pop('employee_id', record.employee_id)
        if requested_employee_id != record.employee_id:
            return Response({'error': 'An onboarding plan cannot be reassigned to a different employee.'}, status=400)
        owner_id = values.pop('owner_id', None)
        if 'owner_id' in serializer.validated_data:
            if owner_id:
                membership = Membership.objects.filter(tenant=request.tenant, user_id=owner_id, is_active=True).first()
                if not membership:
                    return Response({'error': 'The onboarding owner must be an active member of this workspace.'}, status=400)
                record.owner = membership.user
            else:
                record.owner = None
        changed_fields = list(values.keys())
        for field, value in values.items():
            setattr(record, field, value)
        if 'owner_id' in serializer.validated_data:
            changed_fields.append('owner')
        record.save()
        audit_hr_dimension(request, 'HR_ONBOARDING_PLAN_UPDATED', record, 'HROnboardingPlan', changed_fields)
        return Response(HROnboardingPlanSerializer(record).data)


class HRLeaveTypeCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HRLeaveType.objects.filter(tenant=request.tenant)
        if not getattr(request, 'hr_leave_admin', False):
            rows = rows.filter(is_active=True)
        return Response(HRLeaveTypeSerializer(rows, many=True).data)

    @transaction.atomic
    def post(self, request):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR administrator or workspace owner permission required.'}, status=403)
        serializer = HRLeaveTypeSerializer(data=request.data, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        try:
            record = serializer.save(tenant=request.tenant)
        except IntegrityError:
            return Response({'error': 'This leave type already exists in the workspace.'}, status=409)
        audit_hr_dimension(request, 'HR_LEAVE_TYPE_CREATED', record, 'HRLeaveType', serializer.validated_data.keys())
        return Response(HRLeaveTypeSerializer(record).data, status=201)


class HRLeaveTypeDetail(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def patch(self, request, leave_type_id):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR administrator or workspace owner permission required.'}, status=403)
        record = get_object_or_404(HRLeaveType.objects.select_for_update(), tenant=request.tenant, pk=leave_type_id)
        serializer = HRLeaveTypeSerializer(record, data=request.data, partial=True, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        try:
            record = serializer.save()
        except IntegrityError:
            return Response({'error': 'This leave type already exists in the workspace.'}, status=409)
        audit_hr_dimension(request, 'HR_LEAVE_TYPE_UPDATED', record, 'HRLeaveType', serializer.validated_data.keys())
        return Response(HRLeaveTypeSerializer(record).data)


class HRLeaveBalanceCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HRLeaveBalance.objects.filter(tenant=request.tenant).select_related('employee', 'leave_type')
        if not getattr(request, 'hr_leave_admin', False):
            rows = rows.filter(employee=request.hr_employee)
        elif request.query_params.get('employee_id'):
            rows = rows.filter(employee_id=request.query_params['employee_id'])
        year = request.query_params.get('year')
        if year:
            try:
                year_value = int(year)
                if year_value < 1900 or year_value > 2200:
                    raise ValueError
            except ValueError:
                return Response({'error': 'Year must be between 1900 and 2200.'}, status=400)
            rows = rows.filter(year=year_value)
        return Response(HRLeaveBalanceSerializer(rows[:500], many=True).data)

    @transaction.atomic
    def put(self, request):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR administrator or workspace owner permission required.'}, status=403)
        serializer = HRLeaveBalanceGrantSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data
        employee = get_object_or_404(
            HREmployee.objects.select_for_update(), tenant=request.tenant, pk=values['employee_id'],
        )
        leave_type = get_object_or_404(HRLeaveType, tenant=request.tenant, pk=values['leave_type_id'])
        balance, _ = HRLeaveBalance.objects.select_for_update().get_or_create(
            tenant=request.tenant, employee=employee, leave_type=leave_type, year=values['year'],
            defaults={'granted_days': Decimal('0'), 'used_days': Decimal('0')},
        )
        if values['granted_days'] < balance.used_days:
            return Response({'error': 'Granted days cannot be lower than leave already used.'}, status=409)
        balance.granted_days = values['granted_days']
        balance.save(update_fields=['granted_days', 'updated_at'])
        audit_hr_dimension(request, 'HR_LEAVE_BALANCE_ALLOCATED', balance, 'HRLeaveBalance', ('granted_days',))
        balance = HRLeaveBalance.objects.select_related('employee', 'leave_type').get(pk=balance.pk)
        return Response(HRLeaveBalanceSerializer(balance).data)


class HRLeaveRequestCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HRLeaveRequest.objects.filter(tenant=request.tenant).select_related(
            'employee', 'employee__manager', 'employee__manager__user', 'employee__user', 'leave_type'
        )
        if not getattr(request, 'hr_leave_admin', False):
            employee = request.hr_employee
            rows = rows.filter(Q(employee=employee) | Q(employee__manager=employee))
        status_filter = request.query_params.get('status')
        if status_filter in HRLeaveRequest.Status.values:
            rows = rows.filter(status=status_filter)
        try:
            page = max(1, int(request.query_params.get('page', '1')))
            page_size = min(100, max(1, int(request.query_params.get('page_size', '50'))))
        except ValueError:
            page, page_size = 1, 50
        count = rows.count()
        rows = rows[(page - 1) * page_size:page * page_size]
        serializer = HRLeaveRequestSerializer(rows, many=True, context={'request': request})
        return Response({'count': count, 'page': page, 'page_size': page_size, 'results': serializer.data})

    @transaction.atomic
    def post(self, request):
        employee = getattr(request, 'hr_employee', None)
        if not employee:
            return Response({'error': 'Link this Connect identity to an active employee profile before requesting leave.'}, status=409)
        employee = get_object_or_404(HREmployee.objects.select_for_update(), tenant=request.tenant, pk=employee.pk, status=HREmployee.Status.ACTIVE)
        serializer = HRLeaveRequestCreateSerializer(data=request.data, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        start_date, end_date = serializer.validated_data['start_date'], serializer.validated_data['end_date']
        overlapping = HRLeaveRequest.objects.filter(employee=employee, status__in=[HRLeaveRequest.Status.PENDING, HRLeaveRequest.Status.APPROVED],
            start_date__lte=end_date, end_date__gte=start_date).exists()
        if overlapping:
            return Response({'error': 'This request overlaps a pending or approved leave request.'}, status=409)
        record = serializer.save(tenant=request.tenant, employee=employee)
        audit_hr_dimension(request, 'HR_LEAVE_REQUEST_CREATED', record, 'HRLeaveRequest', ('leave_type_id', 'start_date', 'end_date'))
        record = HRLeaveRequest.objects.select_related('employee', 'employee__user', 'employee__manager', 'employee__manager__user', 'leave_type').get(pk=record.pk)
        notify_hr_reviewers(request.tenant, record.employee, 'Leave request needs review', 'An employee submitted a leave request.', '/hr/leave')
        from .workflow_actions import schedule_hr_event
        schedule_hr_event(request.tenant.pk, 'leave_request', record.pk, employee.pk, request.user.pk)
        return Response(HRLeaveRequestSerializer(record, context={'request': request}).data, status=201)


class HRLeaveRequestDecision(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def post(self, request, request_id):
        action = request.data.get('action')
        if action not in {'APPROVE', 'REJECT'}:
            return Response({'error': 'Action must be APPROVE or REJECT.'}, status=400)
        record = get_object_or_404(HRLeaveRequest.objects.select_for_update().select_related(
            'employee', 'employee__manager', 'employee__manager__user', 'employee__user', 'leave_type'
        ), tenant=request.tenant, pk=request_id)
        if record.status != HRLeaveRequest.Status.PENDING:
            return Response({'error': 'Only pending leave requests can be decided.'}, status=409)
        is_owner_or_hr = getattr(request, 'hr_leave_admin', False)
        is_manager = bool(record.employee.manager_id and record.employee.manager.user_id == request.user.pk)
        if record.employee.user_id == request.user.pk or not (is_owner_or_hr or is_manager):
            return Response({'error': 'Only the assigned manager, HR, or workspace owner can decide this request.'}, status=403)
        balance = None
        requested_days = (record.end_date - record.start_date).days + 1
        if action == 'APPROVE' and record.leave_type.is_paid and record.leave_type.annual_allowance_days is not None:
            HREmployee.objects.select_for_update().get(pk=record.employee_id, tenant=request.tenant)
            balance, _ = HRLeaveBalance.objects.select_for_update().get_or_create(
                tenant=request.tenant, employee=record.employee, leave_type=record.leave_type, year=record.start_date.year,
                defaults={'granted_days': record.leave_type.annual_allowance_days, 'used_days': 0},
            )
            if balance.granted_days - balance.used_days < requested_days:
                return Response({'error': 'Insufficient paid leave balance.'}, status=409)
            balance.used_days += requested_days
            balance.save(update_fields=['granted_days', 'used_days', 'updated_at'])
        record.status = HRLeaveRequest.Status.APPROVED if action == 'APPROVE' else HRLeaveRequest.Status.REJECTED
        record.decided_by = request.user
        record.decided_at = timezone.now()
        record.deducted_days = requested_days if balance else 0
        record.save(update_fields=['status', 'decided_by', 'decided_at', 'deducted_days', 'updated_at'])
        audit_action = 'HR_LEAVE_REQUEST_APPROVED' if action == 'APPROVE' else 'HR_LEAVE_REQUEST_REJECTED'
        audit_hr_dimension(request, audit_action, record, 'HRLeaveRequest', ('status',))
        notify_hr_employee(record.employee, 'Leave request reviewed', 'Your leave request was reviewed.', '/hr/leave')
        return Response(HRLeaveRequestSerializer(record, context={'request': request}).data)


class HRLeaveRequestCancel(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def post(self, request, request_id):
        record = get_object_or_404(HRLeaveRequest.objects.select_for_update().select_related('employee', 'leave_type'), tenant=request.tenant, pk=request_id)
        if not request.hr_employee or record.employee_id != request.hr_employee.pk:
            return Response({'error': 'You can cancel only your own leave request.'}, status=403)
        if record.status != HRLeaveRequest.Status.PENDING:
            return Response({'error': 'Only pending leave requests can be cancelled.'}, status=409)
        record.status = HRLeaveRequest.Status.CANCELLED
        record.save(update_fields=['status', 'updated_at'])
        audit_hr_dimension(request, 'HR_LEAVE_REQUEST_CANCELLED', record, ('status',))
        return Response(HRLeaveRequestSerializer(record, context={'request': request}).data)


class HRCompOffRequestCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HRCompOffRequest.objects.filter(tenant=request.tenant).select_related(
            'employee', 'employee__manager', 'employee__manager__user',
        )
        if not getattr(request, 'hr_leave_admin', False):
            employee = request.hr_employee
            rows = rows.filter(Q(employee=employee) | Q(employee__manager=employee))
        elif request.query_params.get('employee_id'):
            rows = rows.filter(employee_id=request.query_params['employee_id'])
        status_filter = request.query_params.get('status')
        if status_filter:
            if status_filter not in HRCompOffRequest.Status.values:
                return Response({'error': 'Invalid comp-off request status.'}, status=400)
            rows = rows.filter(status=status_filter)
        try:
            page = max(1, int(request.query_params.get('page', '1')))
            page_size = min(100, max(1, int(request.query_params.get('page_size', '50'))))
        except ValueError:
            page, page_size = 1, 50
        count = rows.count()
        rows = rows[(page - 1) * page_size:page * page_size]
        return Response({'count': count, 'page': page, 'page_size': page_size,
            'results': HRCompOffRequestSerializer(rows, many=True, context={'request': request}).data})

    @transaction.atomic
    def post(self, request):
        employee = getattr(request, 'hr_employee', None)
        if not employee:
            return Response({'error': 'Link this Connect identity to an active employee profile before requesting comp-off.'}, status=409)
        serializer = HRCompOffRequestCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        employee = get_object_or_404(HREmployee.objects.select_for_update(), tenant=request.tenant, pk=employee.pk, status=HREmployee.Status.ACTIVE)
        try:
            with transaction.atomic():
                record = serializer.save(tenant=request.tenant, employee=employee)
        except IntegrityError:
            return Response({'error': 'A pending or approved comp-off request already exists for this worked date.'}, status=409)
        audit_hr_dimension(request, 'HR_COMPOFF_REQUEST_CREATED', record, 'HRCompOffRequest', ('worked_date',))
        record = HRCompOffRequest.objects.select_related('employee', 'employee__manager', 'employee__manager__user').get(pk=record.pk)
        notify_hr_reviewers(request.tenant, record.employee, 'Comp-off request needs review', 'An employee submitted a comp-off request.', '/hr/leave')
        return Response(HRCompOffRequestSerializer(record, context={'request': request}).data, status=201)


class HRCompOffRequestDecision(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def post(self, request, request_id):
        action = request.data.get('action')
        if action not in {'APPROVE', 'REJECT'}:
            return Response({'error': 'Action must be APPROVE or REJECT.'}, status=400)
        record = get_object_or_404(HRCompOffRequest.objects.select_for_update().select_related(
            'employee', 'employee__manager', 'employee__manager__user', 'employee__user',
        ), tenant=request.tenant, pk=request_id)
        if record.status != HRCompOffRequest.Status.PENDING:
            return Response({'error': 'Only pending comp-off requests can be decided.'}, status=409)
        is_manager = bool(record.employee.manager_id and record.employee.manager.user_id == request.user.pk)
        if record.employee.user_id == request.user.pk or not (getattr(request, 'hr_leave_admin', False) or is_manager):
            return Response({'error': 'Only the assigned manager, HR, or workspace owner can decide this comp-off request.'}, status=403)
        record.status = HRCompOffRequest.Status.APPROVED if action == 'APPROVE' else HRCompOffRequest.Status.REJECTED
        record.decided_by = request.user
        record.decided_at = timezone.now()
        record.save(update_fields=['status', 'decided_by', 'decided_at', 'updated_at'])
        audit_action = 'HR_COMPOFF_REQUEST_APPROVED' if action == 'APPROVE' else 'HR_COMPOFF_REQUEST_REJECTED'
        audit_hr_dimension(request, audit_action, record, 'HRCompOffRequest', ('status',))
        notify_hr_employee(record.employee, 'Comp-off request reviewed', 'Your comp-off request was reviewed.', '/hr/leave')
        return Response(HRCompOffRequestSerializer(record, context={'request': request}).data)


class HRCompOffRequestCancel(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def post(self, request, request_id):
        record = get_object_or_404(HRCompOffRequest.objects.select_for_update(), tenant=request.tenant, pk=request_id)
        if not request.hr_employee or record.employee_id != request.hr_employee.pk:
            return Response({'error': 'You can cancel only your own comp-off request.'}, status=403)
        if record.status != HRCompOffRequest.Status.PENDING:
            return Response({'error': 'Only pending comp-off requests can be cancelled.'}, status=409)
        record.status = HRCompOffRequest.Status.CANCELLED
        record.save(update_fields=['status', 'updated_at'])
        audit_hr_dimension(request, 'HR_COMPOFF_REQUEST_CANCELLED', record, 'HRCompOffRequest', ('status',))
        return Response(HRCompOffRequestSerializer(record, context={'request': request}).data)


class HRLoanApplicationCollection(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        rows = HRLoanApplication.objects.filter(tenant=request.tenant).select_related('employee')
        if not getattr(request, 'hr_leave_admin', False):
            rows = rows.filter(employee=request.hr_employee)
        status_filter = request.query_params.get('status')
        if status_filter:
            if status_filter not in HRLoanApplication.Status.values:
                return Response({'error': 'Invalid loan application status.'}, status=400)
            rows = rows.filter(status=status_filter)
        return Response(HRLoanApplicationSerializer(rows[:500], many=True, context={'request': request}).data)

    @transaction.atomic
    def post(self, request):
        employee = getattr(request, 'hr_employee', None)
        if not employee:
            return Response({'error': 'Link this Connect identity to an active employee profile before applying.'}, status=409)
        employee = get_object_or_404(HREmployee.objects.select_for_update(), tenant=request.tenant,
            pk=employee.pk, status=HREmployee.Status.ACTIVE)
        serializer = HRLoanApplicationCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        record = serializer.save(tenant=request.tenant, employee=employee)
        audit_hr_dimension(request, 'HR_LOAN_APPLICATION_SUBMITTED', record, 'HRLoanApplication', ('application_submitted',))
        record = HRLoanApplication.objects.select_related('employee').get(pk=record.pk)
        notify_hr_reviewers(request.tenant, employee, 'Loan application needs review', 'An employee submitted a loan application.', '/hr/loans')
        return Response(HRLoanApplicationSerializer(record, context={'request': request}).data, status=201)


class HRLoanApplicationDecision(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def post(self, request, loan_id):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR administrator or workspace owner permission required.'}, status=403)
        action = request.data.get('action')
        if action not in {'APPROVE', 'REJECT'}:
            return Response({'error': 'Action must be APPROVE or REJECT.'}, status=400)
        record = get_object_or_404(HRLoanApplication.objects.select_for_update().select_related('employee'),
            tenant=request.tenant, pk=loan_id)
        if record.status != HRLoanApplication.Status.PENDING:
            return Response({'error': 'Only pending loan applications can be decided.'}, status=409)
        record.status = HRLoanApplication.Status.APPROVED if action == 'APPROVE' else HRLoanApplication.Status.REJECTED
        record.decided_by = request.user
        record.decided_at = timezone.now()
        record.save(update_fields=['status', 'decided_by', 'decided_at', 'updated_at'])
        audit_action = 'HR_LOAN_APPLICATION_APPROVED' if action == 'APPROVE' else 'HR_LOAN_APPLICATION_REJECTED'
        audit_hr_dimension(request, audit_action, record, 'HRLoanApplication', ('status',))
        notify_hr_employee(record.employee, 'Loan application reviewed', 'Your loan application was reviewed. Finance review and disbursement remain separate.', '/hr/loans')
        return Response(HRLoanApplicationSerializer(record, context={'request': request}).data)


class HRLoanApplicationCancel(APIView):
    permission_classes = [KriyoHRLeaveAccess]

    @transaction.atomic
    def post(self, request, loan_id):
        record = get_object_or_404(HRLoanApplication.objects.select_for_update().select_related('employee'),
            tenant=request.tenant, pk=loan_id)
        if not request.hr_employee or record.employee_id != request.hr_employee.pk:
            return Response({'error': 'You can cancel only your own application.'}, status=403)
        if record.status != HRLoanApplication.Status.PENDING:
            return Response({'error': 'Only pending loan applications can be cancelled.'}, status=409)
        record.status = HRLoanApplication.Status.CANCELLED
        record.save(update_fields=['status', 'updated_at'])
        audit_hr_dimension(request, 'HR_LOAN_APPLICATION_CANCELLED', record, 'HRLoanApplication', ('status',))
        return Response(HRLoanApplicationSerializer(record, context={'request': request}).data)


class HREmployeeCollection(APIView):
    permission_classes = [KriyoHREntitlement]

    def get(self, request):
        rows = HREmployee.objects.filter(tenant=request.tenant).select_related('manager', 'department_ref', 'designation_ref').order_by('last_name', 'first_name')
        status = request.query_params.get('status')
        if status in HREmployee.Status.values:
            rows = rows.filter(status=status)
        search = request.query_params.get('search', '').strip()[:100]
        if search:
            rows = rows.filter(Q(first_name__icontains=search) | Q(last_name__icontains=search) |
                Q(work_email__icontains=search) | Q(employee_code__icontains=search) |
                Q(department__icontains=search) | Q(department_ref__name__icontains=search) |
                Q(designation__icontains=search) | Q(designation_ref__name__icontains=search))
        try:
            page = max(1, int(request.query_params.get('page', '1')))
        except ValueError:
            page = 1
        try:
            page_size = min(100, max(1, int(request.query_params.get('page_size', '50'))))
        except ValueError:
            page_size = 50
        total = rows.count()
        rows = rows[(page - 1) * page_size:page * page_size]
        return Response({'count': total, 'page': page, 'page_size': page_size,
            'results': HREmployeeSerializer(rows, many=True, context={'tenant': request.tenant}).data})

    @transaction.atomic
    def post(self, request):
        if request.membership.role not in {Membership.Role.OWNER, Membership.Role.HR}:
            return Response({'error': 'HR or workspace owner permission required.'}, status=403)
        serializer = HREmployeeSerializer(data=request.data, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        try:
            employee = serializer.save(tenant=request.tenant)
        except IntegrityError:
            return Response({'error': 'Employee code, email, or user account is already linked in this workspace.'}, status=409)
        
        # Auto-create user and send verification email when employee is created
        if employee.status == HREmployee.Status.ACTIVE and not employee.user_id:
            self._create_employee_user_and_send_verification(request, employee)
        
        if employee.status == HREmployee.Status.ACTIVE:
            year = timezone.localdate().year
            leave_types = HRLeaveType.objects.filter(tenant=request.tenant, is_active=True).exclude(annual_allowance_days__isnull=True)
            for leave_type in leave_types:
                HRLeaveBalance.objects.get_or_create(
                    tenant=request.tenant, employee=employee, leave_type=leave_type, year=year,
                    defaults={'granted_days': leave_type.annual_allowance_days, 'used_days': Decimal('0')},
                )
        audit_hr(request, 'HR_EMPLOYEE_CREATED', employee, serializer.validated_data.keys())
        if employee.status == HREmployee.Status.ACTIVE:
            from .workflow_actions import schedule_hr_event
            schedule_hr_event(request.tenant.pk, 'employee_join', employee.pk, employee.pk, request.user.pk)
        return Response(HREmployeeSerializer(employee, context={'tenant': request.tenant}).data, status=201)
    
    def _create_employee_user_and_send_verification(self, request, employee):
        """Invite an employee to create their account password."""
        email = employee.work_email or employee.personal_email
        if not email:
            return
        token = secrets.token_urlsafe(32)
        invitation = Invitation.objects.create(
            tenant=request.tenant,
            email=email,
            role=Membership.Role.EMPLOYEE,
            token_hash=hashlib.sha256(token.encode()).hexdigest(),
            expires_at=timezone.now() + timedelta(days=7),
            invited_by=request.user,
        )
        from admin_console.invitation_delivery import create_invitation_delivery

        create_invitation_delivery(invitation, token)


class HREmployeeDetail(APIView):
    permission_classes = [KriyoHREntitlement]

    def get_object(self, request, employee_id):
        return get_object_or_404(HREmployee.objects.select_related('manager', 'department_ref', 'designation_ref'), tenant=request.tenant, pk=employee_id)

    def get(self, request, employee_id):
        return Response(HREmployeeSerializer(self.get_object(request, employee_id), context={'tenant': request.tenant}).data)

    @transaction.atomic
    def patch(self, request, employee_id):
        if request.membership.role not in {Membership.Role.OWNER, Membership.Role.HR}:
            return Response({'error': 'HR or workspace owner permission required.'}, status=403)
        employee = get_object_or_404(HREmployee.objects.select_for_update().select_related('department_ref', 'designation_ref'), tenant=request.tenant, pk=employee_id)
        serializer = HREmployeeSerializer(employee, data=request.data, partial=True, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)
        try:
            employee = serializer.save()
        except IntegrityError:
            return Response({'error': 'Employee code, email, or user account is already linked in this workspace.'}, status=409)
        audit_hr(request, 'HR_EMPLOYEE_UPDATED', employee, serializer.validated_data.keys())
        return Response(HREmployeeSerializer(employee, context={'tenant': request.tenant}).data)


class HRFeatureAssignmentCollection(APIView):
    """HR admin can assign features/permissions to employees."""
    permission_classes = [KriyoHRLeaveAccess]

    def get(self, request):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR administrator permission required.'}, status=403)
        employee_id = request.query_params.get('employee_id')
        assignments = HRFeatureAssignment.objects.filter(tenant=request.tenant)
        if employee_id:
            assignments = assignments.filter(employee_id=employee_id)
        serializer = HRFeatureAssignmentSerializer(assignments, many=True, context={'tenant': request.tenant})
        return Response({'count': len(serializer.data), 'results': serializer.data})

    @transaction.atomic
    def post(self, request):
        if not getattr(request, 'hr_leave_admin', False):
            return Response({'error': 'HR administrator permission required.'}, status=403)
        employee_id = request.data.get('employee_id')
        features = request.data.get('features')
        if features is None and request.data.get('feature'):
            features = [request.data['feature']]
        if not employee_id or not isinstance(features, list) or not features:
            return Response({'error': 'An employee and at least one feature permission are required.'}, status=400)
        if any(not isinstance(feature, str) for feature in features):
            return Response({'error': 'Select valid HR feature permissions.'}, status=400)
        features = list(dict.fromkeys(features))
        valid_features = dict(HRFeatureAssignment._meta.get_field('feature').choices)
        invalid_features = [feature for feature in features if feature not in valid_features]
        if invalid_features:
            return Response({'error': 'Select valid HR feature permissions.'}, status=400)
        employee = get_object_or_404(HREmployee, tenant=request.tenant, pk=employee_id, status=HREmployee.Status.ACTIVE)
        created, already_assigned = [], []
        for feature in features:
            assignment, was_created = HRFeatureAssignment.objects.get_or_create(
                tenant=request.tenant,
                employee=employee,
                feature=feature,
                defaults={'granted_by': request.user},
            )
            if not was_created and not assignment.is_active:
                assignment.is_active = True
                assignment.granted_by = request.user
                assignment.save(update_fields=['is_active', 'granted_by'])
                was_created = True
            (created if was_created else already_assigned).append(assignment)
        serializer_context = {'tenant': request.tenant}
        return Response({
            'count': len(created) + len(already_assigned),
            'created_count': len(created),
            'already_assigned_count': len(already_assigned),
            'results': HRFeatureAssignmentSerializer(created + already_assigned, many=True, context=serializer_context).data,
        }, status=201 if created else 200)


class HRFeatureAssignmentSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    employee_id = serializers.UUIDField()
    employee_name = serializers.SerializerMethodField()
    feature = serializers.CharField()
    granted_by = serializers.CharField(allow_null=True)
    granted_at = serializers.DateTimeField()

    def get_employee_name(self, instance):
        employee = instance.employee
        return ' '.join(part for part in (
            employee.first_name,
            employee.middle_name,
            employee.last_name,
        ) if part).strip()

    def to_representation(self, instance):
        representation = super().to_representation(instance)
        # Add the display name for the feature
        feature_choices = dict(HRFeatureAssignment._meta.get_field('feature').choices)
        representation['feature_display'] = feature_choices.get(instance.feature, instance.feature)
        return representation
