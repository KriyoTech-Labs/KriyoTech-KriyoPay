from datetime import timedelta
from decimal import Decimal
import json
from pathlib import PurePath

from django.contrib.auth import get_user_model
from rest_framework import serializers
from django.utils import timezone

from accounts.models import Membership

from .models import HRAttendance, HRAttendanceCorrection, HRCandidate, HRAnnouncement, HRCompOffRequest, HRDepartment, HRDesignation, HREmployee, HREmployeeAsset, HREmployeeDocument, HREmployeeGatePass, HREmployeeGrievance, HREmployeeShiftAssignment, HREmployeeSalary, HREmployeeSalaryComponent, HREmployeeTraining, HRFormTemplate, HRGoal, HRHelpdeskTicket, HRHoliday, HRInterview, HRJobApplication, HRJobOffer, HRJobPosting, HRKPI, HRLeaveBalance, HRLeaveRequest, HRLeaveType, HRLoanApplication, HROnboardingPlan, HRPayrollRun, HRPayrollStatement, HRPerformanceAppraisal, HRReimbursementClaim, HRReimbursementReceipt, HRSalaryComponent, HRShift, HROvertimeRequest, HRTimesheet, HRTrainingCourse, HRCertification, HRSurvey, HRSurveyQuestion, HRSurveyResponse, HRTaxDeclaration


class HRJobPostingSerializer(serializers.ModelSerializer):
    department_id = serializers.PrimaryKeyRelatedField(source='department', queryset=HRDepartment.objects.all(), required=False, allow_null=True)
    department_name = serializers.CharField(source='department.name', read_only=True, allow_null=True)

    class Meta:
        model = HRJobPosting
        fields = ['id', 'title', 'department_id', 'department_name', 'location', 'employment_type', 'description', 'requirements', 'status', 'created_at', 'updated_at']
        read_only_fields = ['id', 'department_name', 'created_at', 'updated_at']

    def validate_title(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError('Job title is required.')
        return value

    def validate(self, attrs):
        department = attrs.get('department')
        if department and department.tenant_id != self.context['tenant'].pk:
            raise serializers.ValidationError({'department_id': 'Select a department from this workspace.'})
        if attrs.get('status') and attrs['status'] not in HRJobPosting.Status.values:
            raise serializers.ValidationError({'status': 'Select DRAFT, OPEN, or CLOSED.'})
        return attrs


class HRCandidateSerializer(serializers.ModelSerializer):
    full_name = serializers.SerializerMethodField()

    class Meta:
        model = HRCandidate
        fields = ['id', 'first_name', 'last_name', 'full_name', 'email', 'phone', 'parsed_skills', 'source', 'created_at', 'updated_at']
        read_only_fields = ['id', 'full_name', 'created_at', 'updated_at']

    def get_full_name(self, obj):
        return f'{obj.first_name} {obj.last_name}'.strip()

    def validate_email(self, value):
        value = value.strip().lower()
        duplicate = HRCandidate.objects.filter(tenant=self.context['tenant'], email__iexact=value)
        if self.instance:
            duplicate = duplicate.exclude(pk=self.instance.pk)
        if duplicate.exists():
            raise serializers.ValidationError('A candidate with this email already exists in this workspace.')
        return value

    def validate_parsed_skills(self, value):
        if not isinstance(value, list) or len(value) > 100 or any(not isinstance(item, str) or len(item) > 80 for item in value):
            raise serializers.ValidationError('Skills must be a list of at most 100 short text values.')
        return [item.strip() for item in value if item.strip()]


class HRResumeParseSerializer(serializers.Serializer):
    resume_text = serializers.CharField(min_length=20, max_length=20000, trim_whitespace=True, write_only=True)


class HRResumeParseResultSerializer(serializers.Serializer):
    parsed_skills = serializers.ListField(child=serializers.CharField(max_length=80), allow_empty=True)
    summary = serializers.CharField(max_length=2000)


class HRJobApplicationCreateSerializer(serializers.ModelSerializer):
    job_id = serializers.PrimaryKeyRelatedField(source='job', queryset=HRJobPosting.objects.all())
    candidate_id = serializers.PrimaryKeyRelatedField(source='candidate', queryset=HRCandidate.objects.all())

    class Meta:
        model = HRJobApplication
        fields = ['job_id', 'candidate_id']

    def validate(self, attrs):
        tenant = self.context['tenant']
        job, candidate = attrs['job'], attrs['candidate']
        if job.tenant_id != tenant.pk or candidate.tenant_id != tenant.pk:
            raise serializers.ValidationError('Select a job and candidate from this workspace.')
        if job.status != HRJobPosting.Status.OPEN:
            raise serializers.ValidationError({'job_id': 'Applications can only be added to an open job.'})
        return attrs


class HRJobApplicationSerializer(serializers.ModelSerializer):
    job_id = serializers.UUIDField(read_only=True)
    job_title = serializers.CharField(source='job.title', read_only=True)
    candidate_id = serializers.UUIDField(read_only=True)
    candidate_name = serializers.SerializerMethodField()
    candidate_email = serializers.EmailField(source='candidate.email', read_only=True)

    class Meta:
        model = HRJobApplication
        fields = ['id', 'job_id', 'job_title', 'candidate_id', 'candidate_name', 'candidate_email', 'status', 'applied_at', 'updated_at']
        read_only_fields = fields

    def get_candidate_name(self, obj):
        return f'{obj.candidate.first_name} {obj.candidate.last_name}'.strip()


class HRJobApplicationStatusSerializer(serializers.ModelSerializer):
    class Meta:
        model = HRJobApplication
        fields = ['status']


class HRJobOfferCreateSerializer(serializers.ModelSerializer):
    application_id = serializers.PrimaryKeyRelatedField(source='application', queryset=HRJobApplication.objects.all())

    class Meta:
        model = HRJobOffer
        fields = ['application_id', 'title', 'salary_amount', 'joining_date', 'notes']

    def validate_application_id(self, application):
        if application.tenant_id != self.context['tenant'].pk:
            raise serializers.ValidationError('Select an application from this workspace.')
        if application.status in {HRJobApplication.Status.HIRED, HRJobApplication.Status.REJECTED}:
            raise serializers.ValidationError('Offers cannot be created for a closed application.')
        return application


class HRJobOfferUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = HRJobOffer
        fields = ['title', 'salary_amount', 'joining_date', 'status', 'notes']

    def validate_status(self, value):
        if self.instance.status in {HRJobOffer.Status.ACCEPTED, HRJobOffer.Status.DECLINED, HRJobOffer.Status.WITHDRAWN} and value != self.instance.status:
            raise serializers.ValidationError('A closed offer cannot be reopened or changed.')
        return value


class HRJobOfferSerializer(serializers.ModelSerializer):
    application_id = serializers.UUIDField(read_only=True)
    candidate_name = serializers.SerializerMethodField()
    candidate_email = serializers.EmailField(source='application.candidate.email', read_only=True)
    job_title = serializers.CharField(source='application.job.title', read_only=True)

    class Meta:
        model = HRJobOffer
        fields = ['id', 'application_id', 'candidate_name', 'candidate_email', 'job_title', 'title', 'salary_amount', 'joining_date', 'status', 'notes', 'created_at', 'updated_at']
        read_only_fields = ['id', 'application_id', 'candidate_name', 'candidate_email', 'job_title', 'created_at', 'updated_at']

    def get_candidate_name(self, obj):
        return f'{obj.application.candidate.first_name} {obj.application.candidate.last_name}'.strip()


class HRInterviewCreateSerializer(serializers.ModelSerializer):
    application_id = serializers.PrimaryKeyRelatedField(source='application', queryset=HRJobApplication.objects.all())
    interviewer_id = serializers.PrimaryKeyRelatedField(source='interviewer', queryset=get_user_model().objects.all(), required=False)

    class Meta:
        model = HRInterview
        fields = ['application_id', 'interviewer_id', 'scheduled_at', 'meeting_link']

    def validate(self, attrs):
        tenant = self.context['tenant']
        application = attrs['application']
        if application.tenant_id != tenant.pk:
            raise serializers.ValidationError({'application_id': 'Select an application from this workspace.'})
        interviewer = attrs.get('interviewer')
        if interviewer and not Membership.objects.filter(user=interviewer, tenant=tenant, is_active=True).exists():
            raise serializers.ValidationError({'interviewer_id': 'Select an active workspace member.'})
        return attrs


class HRInterviewSerializer(serializers.ModelSerializer):
    application_id = serializers.UUIDField(read_only=True)
    candidate_name = serializers.SerializerMethodField()
    job_title = serializers.CharField(source='application.job.title', read_only=True)
    interviewer_id = serializers.UUIDField(read_only=True)

    class Meta:
        model = HRInterview
        fields = ['id', 'application_id', 'candidate_name', 'job_title', 'interviewer_id', 'scheduled_at', 'meeting_link', 'status', 'feedback', 'rating', 'created_at', 'updated_at']
        read_only_fields = ['id', 'application_id', 'candidate_name', 'job_title', 'interviewer_id', 'created_at', 'updated_at']

    def get_candidate_name(self, obj):
        return f'{obj.application.candidate.first_name} {obj.application.candidate.last_name}'.strip()


class HRInterviewUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = HRInterview
        fields = ['status', 'feedback', 'rating']

    def validate_status(self, value):
        if value not in HRInterview.Status.values:
            raise serializers.ValidationError('Select SCHEDULED, COMPLETED, or CANCELLED.')
        return value


class HROvertimeRequestCreateSerializer(serializers.ModelSerializer):
    attendance_id = serializers.PrimaryKeyRelatedField(source='attendance', queryset=HRAttendance.objects.all(), required=False, allow_null=True)

    class Meta:
        model = HROvertimeRequest
        fields = ['attendance_id', 'request_date', 'hours', 'reason']

    def validate_reason(self, value):
        return value.strip()

    def validate_hours(self, value):
        if value <= 0 or value > 24:
            raise serializers.ValidationError('Overtime hours must be greater than 0 and no more than 24.')
        return value

    def validate(self, attrs):
        employee = self.context['employee']
        if attrs['request_date'] > timezone.localdate():
            raise serializers.ValidationError({'request_date': 'Overtime requests must be for today or an earlier date.'})
        attendance = attrs.get('attendance')
        if attendance and (attendance.tenant_id != employee.tenant_id or attendance.employee_id != employee.pk or attendance.attendance_date != attrs['request_date']):
            raise serializers.ValidationError({'attendance_id': 'Select an attendance record for this employee and date in this workspace.'})
        return attrs


class HROvertimeRequestSerializer(serializers.ModelSerializer):
    employee_id = serializers.UUIDField(read_only=True)
    employee_name = serializers.SerializerMethodField()
    attendance_id = serializers.UUIDField(read_only=True)
    decided_by_id = serializers.UUIDField(read_only=True)
    can_decide = serializers.SerializerMethodField()

    class Meta:
        model = HROvertimeRequest
        fields = ['id', 'employee_id', 'employee_name', 'attendance_id', 'request_date', 'hours', 'reason',
                  'status', 'decided_by_id', 'decided_at', 'created_at', 'can_decide']
        read_only_fields = fields

    def get_employee_name(self, obj):
        return f'{obj.employee.first_name} {obj.employee.last_name}'.strip()

    def get_can_decide(self, obj):
        request = self.context.get('request')
        if not request or obj.status != HROvertimeRequest.Status.PENDING or obj.employee.user_id == request.user.pk:
            return False
        return bool(getattr(request, 'hr_leave_admin', False) or (obj.employee.manager_id and obj.employee.manager.user_id == request.user.pk))


class HRTimesheetCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = HRTimesheet
        fields = ['entry_date', 'project_reference', 'task_description', 'hours_worked']

    def validate_entry_date(self, value):
        if value > timezone.localdate():
            raise serializers.ValidationError('Timesheets can only record work completed today or earlier.')
        return value

    def validate_task_description(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError('Describe the work completed.')
        return value

    def validate_project_reference(self, value):
        return value.strip()

    def validate_hours_worked(self, value):
        if value <= 0 or value > 24:
            raise serializers.ValidationError('Hours worked must be greater than 0 and no more than 24.')
        return value


class HRTimesheetSerializer(serializers.ModelSerializer):
    employee_id = serializers.UUIDField(read_only=True)
    employee_name = serializers.SerializerMethodField()
    approver_id = serializers.UUIDField(read_only=True)
    can_decide = serializers.SerializerMethodField()
    can_edit = serializers.SerializerMethodField()
    can_submit = serializers.SerializerMethodField()

    class Meta:
        model = HRTimesheet
        fields = ['id', 'employee_id', 'employee_name', 'entry_date', 'project_reference', 'task_description',
                  'hours_worked', 'status', 'approver_id', 'decided_at', 'created_at', 'updated_at', 'can_decide', 'can_edit', 'can_submit']
        read_only_fields = fields

    def get_employee_name(self, obj):
        return f'{obj.employee.first_name} {obj.employee.last_name}'.strip()

    def get_can_decide(self, obj):
        request = self.context.get('request')
        if not request or obj.status != HRTimesheet.Status.SUBMITTED or obj.employee.user_id == request.user.pk:
            return False
        return bool(getattr(request, 'hr_leave_admin', False) or (obj.employee.manager_id and obj.employee.manager.user_id == request.user.pk))

    def get_can_edit(self, obj):
        request = self.context.get('request')
        return bool(request and obj.status == HRTimesheet.Status.DRAFT and obj.employee.user_id == request.user.pk)

    def get_can_submit(self, obj):
        return self.get_can_edit(obj)


class HRShiftSerializer(serializers.ModelSerializer):
    class Meta:
        model = HRShift
        fields = ['id', 'name', 'start_time', 'end_time', 'grace_period_minutes', 'is_active', 'created_at', 'updated_at']
        read_only_fields = ['id', 'created_at', 'updated_at']

    def validate_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError('Shift name is required.')
        duplicate = HRShift.objects.filter(tenant=self.context['tenant'], name__iexact=value)
        if self.instance:
            duplicate = duplicate.exclude(pk=self.instance.pk)
        if duplicate.exists():
            raise serializers.ValidationError('This shift already exists in the workspace.')
        return value


class HREmployeeShiftAssignmentSerializer(serializers.ModelSerializer):
    employee_name = serializers.SerializerMethodField()
    shift_name = serializers.CharField(source='shift.name', read_only=True)
    employee_code = serializers.CharField(source='employee.employee_code', read_only=True)

    class Meta:
        model = HREmployeeShiftAssignment
        fields = ['id', 'employee_id', 'employee_name', 'employee_code', 'shift_id', 'shift_name', 'start_date', 'end_date', 'is_active', 'created_at']
        read_only_fields = fields

    def get_employee_name(self, obj):
        return f'{obj.employee.first_name} {obj.employee.last_name}'.strip()


class HREmployeeShiftAssignmentCreateSerializer(serializers.Serializer):
    employee_id = serializers.PrimaryKeyRelatedField(queryset=HREmployee.objects.all())
    shift_id = serializers.PrimaryKeyRelatedField(queryset=HRShift.objects.all())
    start_date = serializers.DateField()
    end_date = serializers.DateField(required=False, allow_null=True)

    def validate(self, attrs):
        tenant = self.context['tenant']
        if attrs['employee_id'].tenant_id != tenant.pk or attrs['employee_id'].status != HREmployee.Status.ACTIVE:
            raise serializers.ValidationError({'employee_id': 'Select an active employee from this workspace.'})
        if attrs['shift_id'].tenant_id != tenant.pk or not attrs['shift_id'].is_active:
            raise serializers.ValidationError({'shift_id': 'Select an active shift from this workspace.'})
        if attrs.get('end_date') and attrs['end_date'] < attrs['start_date']:
            raise serializers.ValidationError({'end_date': 'End date must be on or after the start date.'})
        return attrs


class HREmployeeShiftAssignmentUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = HREmployeeShiftAssignment
        fields = ['end_date', 'is_active']

    def validate_end_date(self, value):
        if value and value < self.instance.start_date:
            raise serializers.ValidationError('End date must be on or after the assignment start date.')
        return value


class HRAttendanceSerializer(serializers.ModelSerializer):
    employee_name = serializers.SerializerMethodField()
    employee_code = serializers.CharField(source='employee.employee_code', read_only=True)

    class Meta:
        model = HRAttendance
        fields = ['id', 'employee_id', 'employee_name', 'employee_code', 'attendance_date', 'check_in_at', 'check_out_at', 'status', 'notes']
        read_only_fields = fields

    def get_employee_name(self, obj):
        return f'{obj.employee.first_name} {obj.employee.last_name}'.strip()


class HRAttendanceCorrectionCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = HRAttendanceCorrection
        fields = ['attendance_date', 'requested_check_in', 'requested_check_out', 'reason']

    def validate_reason(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError('A reason is required.')
        return value

    def validate(self, attrs):
        if attrs['attendance_date'] > timezone.localdate():
            raise serializers.ValidationError({'attendance_date': 'Attendance corrections must be for today or an earlier date.'})
        if not attrs.get('requested_check_in') and not attrs.get('requested_check_out'):
            raise serializers.ValidationError('Provide a corrected check-in time, check-out time, or both.')
        check_in, check_out = attrs.get('requested_check_in'), attrs.get('requested_check_out')
        attendance_date = attrs['attendance_date']
        now = timezone.now()
        if check_in and timezone.localtime(check_in).date() != attendance_date:
            raise serializers.ValidationError({'requested_check_in': 'Check-in must fall on the attendance date.'})
        if check_out and timezone.localtime(check_out).date() not in {attendance_date, attendance_date + timedelta(days=1)}:
            raise serializers.ValidationError({'requested_check_out': 'Check-out must fall on the attendance date or the following day for an overnight shift.'})
        if any(value and value > now for value in (check_in, check_out)):
            raise serializers.ValidationError('Correction times cannot be in the future.')
        if check_in and check_out and check_out <= check_in:
            raise serializers.ValidationError({'requested_check_out': 'Check-out must be later than check-in.'})
        employee = self.context['employee']
        existing = HRAttendance.objects.filter(tenant=employee.tenant, employee=employee, attendance_date=attrs['attendance_date']).first()
        if not existing and not check_in:
            raise serializers.ValidationError({'requested_check_in': 'A check-in time is required when no attendance record exists for that date.'})
        if existing:
            final_check_in = check_in or existing.check_in_at
            final_check_out = check_out or existing.check_out_at
            if final_check_in and final_check_out and final_check_out <= final_check_in:
                raise serializers.ValidationError({'requested_check_out': 'Check-out must be later than the resulting check-in time.'})
        return attrs


class HRAttendanceCorrectionSerializer(serializers.ModelSerializer):
    employee_id = serializers.UUIDField(read_only=True)
    employee_name = serializers.SerializerMethodField()
    decided_by_id = serializers.UUIDField(read_only=True)
    can_decide = serializers.SerializerMethodField()

    class Meta:
        model = HRAttendanceCorrection
        fields = ['id', 'employee_id', 'employee_name', 'attendance_date', 'requested_check_in', 'requested_check_out',
                  'reason', 'status', 'decided_by_id', 'decided_at', 'created_at', 'can_decide']
        read_only_fields = fields

    def get_employee_name(self, obj):
        return f'{obj.employee.first_name} {obj.employee.last_name}'.strip()

    def get_can_decide(self, obj):
        request = self.context.get('request')
        if not request or obj.status != HRAttendanceCorrection.Status.PENDING or obj.employee.user_id == request.user.pk:
            return False
        return bool(getattr(request, 'hr_leave_admin', False) or (obj.employee.manager_id and obj.employee.manager.user_id == request.user.pk))


class HRDepartmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = HRDepartment
        fields = ['id', 'name', 'is_active', 'created_at', 'updated_at']
        read_only_fields = ['id', 'created_at', 'updated_at']

    def validate_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError('Department name is required.')
        duplicate = HRDepartment.objects.filter(tenant=self.context['tenant'], name__iexact=value)
        if self.instance:
            duplicate = duplicate.exclude(pk=self.instance.pk)
        if duplicate.exists():
            raise serializers.ValidationError('This department already exists in the workspace.')
        return value


class HRDesignationSerializer(serializers.ModelSerializer):
    class Meta:
        model = HRDesignation
        fields = ['id', 'name', 'is_active', 'created_at', 'updated_at']
        read_only_fields = ['id', 'created_at', 'updated_at']

    def validate_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError('Designation name is required.')
        duplicate = HRDesignation.objects.filter(tenant=self.context['tenant'], name__iexact=value)
        if self.instance:
            duplicate = duplicate.exclude(pk=self.instance.pk)
        if duplicate.exists():
            raise serializers.ValidationError('This designation already exists in the workspace.')
        return value


class HRLeaveTypeSerializer(serializers.ModelSerializer):
    class Meta:
        model = HRLeaveType
        fields = ['id', 'name', 'description', 'is_paid', 'annual_allowance_days', 'monthly_accrual_days', 'carry_forward_limit_days', 'is_active', 'created_at', 'updated_at']
        read_only_fields = ['id', 'created_at', 'updated_at']

    def validate_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError('Leave type name is required.')
        duplicate = HRLeaveType.objects.filter(tenant=self.context['tenant'], name__iexact=value)
        if self.instance:
            duplicate = duplicate.exclude(pk=self.instance.pk)
        if duplicate.exists():
            raise serializers.ValidationError('This leave type already exists in the workspace.')
        return value

    def validate_annual_allowance_days(self, value):
        if value is not None and value < 0:
            raise serializers.ValidationError('Annual leave allowance cannot be negative.')
        return value

    def validate(self, attrs):
        is_paid = attrs.get('is_paid', getattr(self.instance, 'is_paid', True))
        allowance = attrs.get('annual_allowance_days', getattr(self.instance, 'annual_allowance_days', None))
        monthly_accrual = attrs.get('monthly_accrual_days', getattr(self.instance, 'monthly_accrual_days', None))
        carry_limit = attrs.get('carry_forward_limit_days', getattr(self.instance, 'carry_forward_limit_days', None))
        if not is_paid and any(value is not None for value in (allowance, monthly_accrual, carry_limit)):
            raise serializers.ValidationError('Only paid leave can have an allowance, accrual, or carry-forward policy.')
        if monthly_accrual is not None and allowance is not None:
            raise serializers.ValidationError({'annual_allowance_days': 'Choose an annual allowance or monthly accrual policy, not both.'})
        if carry_limit is not None and monthly_accrual is None:
            raise serializers.ValidationError({'carry_forward_limit_days': 'Configure monthly accrual before setting a carry-forward limit.'})
        return attrs


class HRLeaveBalanceSerializer(serializers.ModelSerializer):
    leave_type_name = serializers.CharField(source='leave_type.name', read_only=True)
    is_paid = serializers.BooleanField(source='leave_type.is_paid', read_only=True)
    employee_name = serializers.SerializerMethodField()
    available_days = serializers.SerializerMethodField()

    class Meta:
        model = HRLeaveBalance
        fields = ['id', 'employee', 'employee_name', 'leave_type', 'leave_type_name', 'is_paid', 'year', 'granted_days', 'used_days', 'available_days', 'updated_at']
        read_only_fields = fields

    def get_employee_name(self, obj):
        return f'{obj.employee.first_name} {obj.employee.last_name}'.strip()

    def get_available_days(self, obj):
        return max(obj.granted_days - obj.used_days, 0)


class HRLeaveBalanceGrantSerializer(serializers.Serializer):
    employee_id = serializers.UUIDField()
    leave_type_id = serializers.UUIDField()
    year = serializers.IntegerField(min_value=1900, max_value=2200)
    granted_days = serializers.DecimalField(max_digits=7, decimal_places=2, min_value=Decimal('0'))


class HRHolidaySerializer(serializers.ModelSerializer):
    class Meta:
        model = HRHoliday
        fields = ['id', 'name', 'holiday_date', 'is_public', 'created_at']
        read_only_fields = ['id', 'created_at']

    def validate_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError('Holiday name is required.')
        return value


class HRGatePassCreateSerializer(serializers.ModelSerializer):
    employee_id = serializers.UUIDField(required=False, write_only=True)

    class Meta:
        model = HREmployeeGatePass
        fields = ['employee_id', 'category', 'reason', 'exit_time', 'expected_return_time']

    def validate_category(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError('Gate pass category is required.')
        return value

    def validate(self, attrs):
        start, end = attrs.get('exit_time'), attrs.get('expected_return_time')
        if start and end and end <= start:
            raise serializers.ValidationError({'expected_return_time': 'Return time must be after exit time.'})
        return attrs


class HRGatePassSerializer(serializers.ModelSerializer):
    employee_id = serializers.UUIDField(source='employee.id', read_only=True)
    employee_name = serializers.SerializerMethodField()

    class Meta:
        model = HREmployeeGatePass
        fields = ['id', 'employee_id', 'employee_name', 'category', 'reason', 'exit_time', 'expected_return_time', 'status', 'admin_comments', 'created_at', 'updated_at']
        read_only_fields = fields

    def get_employee_name(self, obj):
        return f'{obj.employee.first_name} {obj.employee.last_name}'.strip()


class HRGatePassDecisionSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=[HREmployeeGatePass.Status.APPROVED, HREmployeeGatePass.Status.REJECTED])
    admin_comments = serializers.CharField(max_length=1000, required=False, allow_blank=True, default='')


class HRSalaryRevisionCreateSerializer(serializers.Serializer):
    employee_id = serializers.UUIDField()
    base_salary = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal('0.01'))
    currency = serializers.RegexField(regex=r'^[A-Z]{3}$', default='INR')
    grade = serializers.CharField(max_length=50, required=False, allow_blank=True, default='')
    effective_from = serializers.DateField()
    reason_for_change = serializers.CharField(max_length=1000, required=False, allow_blank=True, default='')


class HRSalaryRevisionSerializer(serializers.ModelSerializer):
    employee_id = serializers.UUIDField(source='employee.id', read_only=True)
    employee_name = serializers.SerializerMethodField()

    class Meta:
        model = HREmployeeSalary
        fields = ['id', 'employee_id', 'employee_name', 'base_salary', 'currency', 'grade', 'effective_from', 'effective_to', 'created_at']
        read_only_fields = fields

    def get_employee_name(self, obj):
        return f'{obj.employee.first_name} {obj.employee.last_name}'.strip()


class HRSalaryComponentSerializer(serializers.ModelSerializer):
    class Meta:
        model = HRSalaryComponent
        fields = ['id', 'name', 'component_type', 'description', 'is_active', 'created_at', 'updated_at']
        read_only_fields = ['id', 'created_at', 'updated_at']

    def validate_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError('Component name is required.')
        duplicates = HRSalaryComponent.objects.filter(tenant=self.context['tenant'], name__iexact=value)
        if self.instance:
            duplicates = duplicates.exclude(pk=self.instance.pk)
        if duplicates.exists():
            raise serializers.ValidationError('A component with this name already exists in the workspace.')
        return value


class HREmployeeSalaryComponentWriteSerializer(serializers.Serializer):
    employee_id = serializers.UUIDField()
    component_id = serializers.UUIDField()
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal('0.01'))
    is_fixed = serializers.BooleanField(default=True)
    effective_from = serializers.DateField(default=timezone.localdate)


class HREmployeeSalaryComponentSerializer(serializers.ModelSerializer):
    employee_id = serializers.UUIDField(source='employee.id', read_only=True)
    employee_name = serializers.SerializerMethodField()
    component_id = serializers.UUIDField(source='component.id', read_only=True)
    component_name = serializers.CharField(source='component.name', read_only=True)
    component_type = serializers.CharField(source='component.component_type', read_only=True)

    class Meta:
        model = HREmployeeSalaryComponent
        fields = ['id', 'employee_id', 'employee_name', 'component_id', 'component_name', 'component_type', 'amount', 'is_fixed', 'is_active', 'effective_from', 'effective_to', 'created_at', 'updated_at']
        read_only_fields = ['id', 'employee_id', 'employee_name', 'component_name', 'component_type', 'created_at', 'updated_at']

    def get_employee_name(self, obj):
        return f'{obj.employee.first_name} {obj.employee.last_name}'.strip()


class HREmployeeSalaryComponentUpdateSerializer(serializers.Serializer):
    is_active = serializers.BooleanField(required=False)


class HRPayrollRunCreateSerializer(serializers.Serializer):
    period_month = serializers.IntegerField(min_value=1, max_value=12)
    period_year = serializers.IntegerField(min_value=2000, max_value=2200)


class HRPayrollWorkweekSerializer(serializers.Serializer):
    working_days = serializers.ListField(child=serializers.IntegerField(min_value=0, max_value=6), min_length=1, max_length=7)

    def validate_working_days(self, value):
        if len(set(value)) != len(value):
            raise serializers.ValidationError('Each weekday can appear only once.')
        return sorted(value)


class HRPayrollStatementSerializer(serializers.ModelSerializer):
    employee_id = serializers.UUIDField(read_only=True)
    period_month = serializers.IntegerField(source='payroll_run.period_month', read_only=True)
    period_year = serializers.IntegerField(source='payroll_run.period_year', read_only=True)
    currency = serializers.CharField(source='payroll_run.currency', read_only=True)

    class Meta:
        model = HRPayrollStatement
        fields = ['id', 'employee_id', 'employee_code_snapshot', 'employee_name_snapshot', 'period_month', 'period_year', 'currency', 'base_salary', 'gross_earnings', 'total_deductions', 'total_tax', 'net_pay', 'workdays_in_period', 'eligible_workdays', 'attendance_days', 'paid_leave_days', 'credited_days', 'component_snapshot', 'created_at']
        read_only_fields = fields


class HRPayrollRunSerializer(serializers.ModelSerializer):
    class Meta:
        model = HRPayrollRun
        fields = ['id', 'period_month', 'period_year', 'currency', 'status', 'employee_count', 'total_base_salary', 'total_earnings', 'total_deductions', 'total_tax', 'total_net_pay', 'calculation_basis', 'created_at']
        read_only_fields = fields


class HROnboardingTaskSerializer(serializers.Serializer):
    label = serializers.CharField(min_length=1, max_length=200)
    done = serializers.BooleanField(default=False)

    def validate_label(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError('Task label is required.')
        return value


class HROnboardingPlanWriteSerializer(serializers.Serializer):
    employee_id = serializers.UUIDField()
    owner_id = serializers.UUIDField(required=False, allow_null=True)
    probation_end_date = serializers.DateField(required=False, allow_null=True)
    checklist = HROnboardingTaskSerializer(many=True, min_length=1, max_length=50)
    status = serializers.ChoiceField(choices=HROnboardingPlan.Status.choices, default=HROnboardingPlan.Status.INITIATED)

    def validate(self, attrs):
        checklist = attrs.get('checklist', getattr(self.instance, 'checklist', []))
        status = attrs.get('status', getattr(self.instance, 'status', HROnboardingPlan.Status.INITIATED))
        if status == HROnboardingPlan.Status.COMPLETED and any(not task['done'] for task in checklist):
            raise serializers.ValidationError({'checklist': 'Complete all onboarding tasks before completing this plan.'})
        if self.instance and self.instance.status == HROnboardingPlan.Status.COMPLETED and status != HROnboardingPlan.Status.COMPLETED:
            raise serializers.ValidationError({'status': 'Completed onboarding plans cannot be reopened.'})
        return attrs


class HROnboardingPlanSerializer(serializers.ModelSerializer):
    employee_id = serializers.UUIDField(source='employee.id', read_only=True)
    employee_name = serializers.SerializerMethodField()
    owner_id = serializers.UUIDField(read_only=True, allow_null=True)

    class Meta:
        model = HROnboardingPlan
        fields = ['id', 'employee_id', 'employee_name', 'owner_id', 'probation_end_date', 'checklist', 'status', 'created_at', 'updated_at']
        read_only_fields = fields

    def get_employee_name(self, obj):
        return f'{obj.employee.first_name} {obj.employee.last_name}'.strip()


class HRLeaveRequestCreateSerializer(serializers.ModelSerializer):
    leave_type_id = serializers.PrimaryKeyRelatedField(source='leave_type', queryset=HRLeaveType.objects.all())

    class Meta:
        model = HRLeaveRequest
        fields = ['leave_type_id', 'start_date', 'end_date', 'reason']

    def validate(self, attrs):
        leave_type = attrs['leave_type']
        tenant = self.context['tenant']
        if leave_type.tenant_id != tenant.pk or not leave_type.is_active:
            raise serializers.ValidationError({'leave_type_id': 'Select an active leave type from this workspace.'})
        if attrs['start_date'] > attrs['end_date']:
            raise serializers.ValidationError({'end_date': 'End date must be on or after the start date.'})
        if attrs['start_date'].year != attrs['end_date'].year:
            raise serializers.ValidationError({'end_date': 'Leave requests cannot span calendar years until year-split balance handling is configured.'})
        return attrs


class HRLeaveRequestSerializer(serializers.ModelSerializer):
    employee_id = serializers.UUIDField(read_only=True)
    employee_name = serializers.SerializerMethodField()
    leave_type_id = serializers.UUIDField(read_only=True)
    leave_type_name = serializers.CharField(source='leave_type.name', read_only=True)
    can_decide = serializers.SerializerMethodField()
    can_cancel = serializers.SerializerMethodField()
    requested_days = serializers.SerializerMethodField()
    deducted_days = serializers.DecimalField(max_digits=6, decimal_places=2, read_only=True)

    class Meta:
        model = HRLeaveRequest
        fields = ['id', 'employee_id', 'employee_name', 'leave_type_id', 'leave_type_name', 'start_date', 'end_date',
                  'reason', 'status', 'decided_by_id', 'decided_at', 'created_at', 'can_decide', 'can_cancel', 'requested_days', 'deducted_days']
        read_only_fields = fields

    def get_employee_name(self, obj):
        return f'{obj.employee.first_name} {obj.employee.last_name}'.strip()

    def get_can_decide(self, obj):
        request = self.context.get('request')
        if not request or obj.status != HRLeaveRequest.Status.PENDING or obj.employee.user_id == request.user.pk:
            return False
        return bool(getattr(request, 'hr_leave_admin', False) or (obj.employee.manager_id and obj.employee.manager.user_id == request.user.pk))

    def get_can_cancel(self, obj):
        request = self.context.get('request')
        employee = getattr(request, 'hr_employee', None) if request else None
        return bool(employee and obj.employee_id == employee.pk and obj.status == HRLeaveRequest.Status.PENDING)

    def get_requested_days(self, obj):
        return (obj.end_date - obj.start_date).days + 1


class HRCompOffRequestCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = HRCompOffRequest
        fields = ['worked_date', 'reason']

    def validate_worked_date(self, value):
        if value > timezone.localdate():
            raise serializers.ValidationError('Worked date cannot be in the future.')
        return value

    def validate_reason(self, value):
        return value.strip()


class HRCompOffRequestSerializer(serializers.ModelSerializer):
    employee_id = serializers.UUIDField(read_only=True)
    employee_name = serializers.SerializerMethodField()
    decided_by_id = serializers.UUIDField(read_only=True)
    can_decide = serializers.SerializerMethodField()
    can_cancel = serializers.SerializerMethodField()

    class Meta:
        model = HRCompOffRequest
        fields = ['id', 'employee_id', 'employee_name', 'worked_date', 'reason', 'status', 'decided_by_id',
                  'decided_at', 'created_at', 'can_decide', 'can_cancel']
        read_only_fields = fields

    def get_employee_name(self, obj):
        return f'{obj.employee.first_name} {obj.employee.last_name}'.strip()

    def get_can_decide(self, obj):
        request = self.context.get('request')
        if not request or obj.status != HRCompOffRequest.Status.PENDING or obj.employee.user_id == request.user.pk:
            return False
        return bool(getattr(request, 'hr_leave_admin', False) or (obj.employee.manager_id and obj.employee.manager.user_id == request.user.pk))

    def get_can_cancel(self, obj):
        request = self.context.get('request')
        employee = getattr(request, 'hr_employee', None) if request else None
        return bool(employee and obj.employee_id == employee.pk and obj.status == HRCompOffRequest.Status.PENDING)


class HRLoanApplicationCreateSerializer(serializers.ModelSerializer):
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal('0.01'))
    interest_rate = serializers.DecimalField(max_digits=5, decimal_places=2, min_value=Decimal('0'), default=Decimal('0'))
    emi_amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal('0.01'))

    class Meta:
        model = HRLoanApplication
        fields = ['loan_type', 'amount', 'interest_rate', 'emi_amount', 'reason']
        extra_kwargs = {'reason': {'required': False, 'allow_blank': True}}

    def validate_loan_type(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError('Enter the requested loan type.')
        return value

    def validate_reason(self, value):
        return value.strip()


class HRLoanApplicationSerializer(serializers.ModelSerializer):
    employee_id = serializers.UUIDField(read_only=True)
    employee_name = serializers.SerializerMethodField()
    decided_by_id = serializers.UUIDField(read_only=True)
    can_decide = serializers.SerializerMethodField()
    can_cancel = serializers.SerializerMethodField()

    class Meta:
        model = HRLoanApplication
        fields = ['id', 'employee_id', 'employee_name', 'loan_type', 'amount', 'interest_rate', 'emi_amount',
                  'reason', 'status', 'decided_by_id', 'decided_at', 'created_at', 'can_decide', 'can_cancel']
        read_only_fields = fields

    def get_employee_name(self, obj):
        return f'{obj.employee.first_name} {obj.employee.last_name}'.strip()

    def get_can_decide(self, obj):
        request = self.context.get('request')
        return bool(request and getattr(request, 'hr_leave_admin', False) and obj.status == HRLoanApplication.Status.PENDING
                    and obj.employee.user_id != request.user.pk)

    def get_can_cancel(self, obj):
        request = self.context.get('request')
        employee = getattr(request, 'hr_employee', None) if request else None
        return bool(employee and obj.employee_id == employee.pk and obj.status == HRLoanApplication.Status.PENDING)


class HREmployeeSerializer(serializers.ModelSerializer):
    full_name = serializers.SerializerMethodField()
    manager_id = serializers.UUIDField(required=False, allow_null=True, write_only=True)
    manager_name = serializers.SerializerMethodField()
    user_id = serializers.UUIDField(required=False, allow_null=True, write_only=True)
    department = serializers.SerializerMethodField()
    designation = serializers.SerializerMethodField()
    department_id = serializers.PrimaryKeyRelatedField(source='department_ref', queryset=HRDepartment.objects.all(), required=False, allow_null=True)
    designation_id = serializers.PrimaryKeyRelatedField(source='designation_ref', queryset=HRDesignation.objects.all(), required=False, allow_null=True)

    class Meta:
        model = HREmployee
        fields = ['id', 'employee_code', 'first_name', 'last_name', 'full_name', 'work_email', 'phone',
                  'department', 'designation', 'manager_id', 'manager_name', 'joining_date', 'status',
                  'user_id', 'department_id', 'designation_id', 'created_at', 'updated_at']
        read_only_fields = ['id', 'full_name', 'manager_name', 'department', 'designation', 'created_at', 'updated_at']

    def get_full_name(self, obj):
        return f'{obj.first_name} {obj.last_name}'.strip()

    def get_manager_name(self, obj):
        return f'{obj.manager.first_name} {obj.manager.last_name}'.strip() if obj.manager_id else None

    def get_department(self, obj):
        return obj.department_ref.name if obj.department_ref_id else obj.department

    def get_designation(self, obj):
        return obj.designation_ref.name if obj.designation_ref_id else obj.designation

    def validate_employee_code(self, value):
        value = value.strip()
        if value and HREmployee.objects.filter(tenant=self.context['tenant'], employee_code=value).exclude(pk=getattr(self.instance, 'pk', None)).exists():
            raise serializers.ValidationError('This employee code is already used in this workspace.')
        return value

    def validate_work_email(self, value):
        value = value.strip().lower()
        if value and HREmployee.objects.filter(tenant=self.context['tenant'], work_email__iexact=value).exclude(pk=getattr(self.instance, 'pk', None)).exists():
            raise serializers.ValidationError('This work email is already used in this workspace.')
        return value

    def validate(self, attrs):
        tenant = self.context['tenant']
        for field in ('department_ref', 'designation_ref'):
            dimension = attrs.get(field)
            if dimension:
                if dimension.tenant_id != tenant.pk:
                    raise serializers.ValidationError({field.removesuffix('_ref') + '_id': 'Select a value from this workspace.'})
                current = getattr(self.instance, field, None) if self.instance else None
                if not dimension.is_active and dimension != current:
                    raise serializers.ValidationError({field.removesuffix('_ref') + '_id': 'Select an active value.'})
                attrs['department' if field == 'department_ref' else 'designation'] = dimension.name
            elif field in attrs:
                attrs['department' if field == 'department_ref' else 'designation'] = ''
        manager_id = attrs.pop('manager_id', serializers.empty)
        user_id = attrs.pop('user_id', serializers.empty)
        if manager_id is not serializers.empty:
            manager = HREmployee.objects.filter(pk=manager_id, tenant=tenant).first() if manager_id else None
            if manager_id and not manager:
                raise serializers.ValidationError({'manager_id': 'Select a manager from this workspace.'})
            if self.instance and manager and manager.pk == self.instance.pk:
                raise serializers.ValidationError({'manager_id': 'An employee cannot manage themselves.'})
            attrs['manager'] = manager
        if user_id is not serializers.empty:
            user = get_user_model().objects.filter(pk=user_id, memberships__tenant=tenant, memberships__is_active=True).distinct().first() if user_id else None
            if user_id and not user:
                raise serializers.ValidationError({'user_id': 'Select a user who belongs to this workspace.'})
            if user and HREmployee.objects.filter(tenant=tenant, user=user).exclude(pk=getattr(self.instance, 'pk', None)).exists():
                raise serializers.ValidationError({'user_id': 'This account is already linked to an employee.'})
            attrs['user'] = user
        return attrs


class HRTrainingCourseSerializer(serializers.ModelSerializer):
    class Meta:
        model = HRTrainingCourse
        fields = ['id', 'title', 'description', 'instructor', 'duration_hours', 'is_active', 'created_at', 'updated_at']
        read_only_fields = ['id', 'created_at', 'updated_at']

    def validate_title(self, value):
        value = value.strip()
        duplicate = HRTrainingCourse.objects.filter(tenant=self.context['tenant'], title__iexact=value)
        if self.instance:
            duplicate = duplicate.exclude(pk=self.instance.pk)
        if duplicate.exists():
            raise serializers.ValidationError('A course with this title already exists in this workspace.')
        return value


class HRFormTemplateSerializer(serializers.ModelSerializer):
    class Meta:
        model = HRFormTemplate
        fields = ['id', 'name', 'description', 'schema_json', 'is_active', 'created_at', 'updated_at']
        read_only_fields = ['id', 'is_active', 'created_at', 'updated_at']

    def validate_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError('Form name is required.')
        duplicate = HRFormTemplate.objects.filter(tenant=self.context['tenant'], name__iexact=value)
        if self.instance:
            duplicate = duplicate.exclude(pk=self.instance.pk)
        if duplicate.exists():
            raise serializers.ValidationError('A form with this name already exists in this workspace.')
        return value


class HREmployeeAssetCreateSerializer(serializers.ModelSerializer):
    employee_id = serializers.PrimaryKeyRelatedField(source='employee', queryset=HREmployee.objects.all(), required=False, allow_null=True)

    class Meta:
        model = HREmployeeAsset
        fields = ['asset_tag', 'name', 'category', 'serial_number', 'employee_id', 'status', 'notes']

    def validate(self, attrs):
        tenant = self.context['tenant']
        tag = attrs.get('asset_tag', '').strip()
        if HREmployeeAsset.objects.filter(tenant=tenant, asset_tag__iexact=tag).exists():
            raise serializers.ValidationError({'asset_tag': 'This tag is already used in this workspace.'})
        employee = attrs.get('employee')
        if employee and (employee.tenant_id != tenant.pk or employee.status != HREmployee.Status.ACTIVE):
            raise serializers.ValidationError({'employee_id': 'Select an active employee from this workspace.'})
        status_value = attrs.get('status', HREmployeeAsset.Status.AVAILABLE)
        if employee:
            if status_value == HREmployeeAsset.Status.AVAILABLE:
                attrs['status'] = HREmployeeAsset.Status.ASSIGNED
        elif status_value == HREmployeeAsset.Status.ASSIGNED:
            raise serializers.ValidationError({'employee_id': 'Choose an employee before assigning an asset.'})
        return attrs


class HREmployeeAssetUpdateSerializer(serializers.ModelSerializer):
    employee_id = serializers.PrimaryKeyRelatedField(source='employee', queryset=HREmployee.objects.all(), required=False, allow_null=True)

    class Meta:
        model = HREmployeeAsset
        fields = ['asset_tag', 'name', 'category', 'serial_number', 'employee_id', 'status', 'notes']

    def validate_asset_tag(self, value):
        value = value.strip()
        if HREmployeeAsset.objects.filter(tenant=self.context['tenant'], asset_tag__iexact=value).exclude(pk=self.instance.pk).exists():
            raise serializers.ValidationError('This tag is already used in this workspace.')
        return value

    def validate(self, attrs):
        employee = attrs.get('employee', self.instance.employee)
        status_value = attrs.get('status', self.instance.status)
        if employee and (employee.tenant_id != self.context['tenant'].pk or employee.status != HREmployee.Status.ACTIVE):
            raise serializers.ValidationError({'employee_id': 'Select an active employee from this workspace.'})
        explicit_status = attrs.get('status')
        if explicit_status == HREmployeeAsset.Status.AVAILABLE:
            attrs['employee'] = None
        elif status_value == HREmployeeAsset.Status.ASSIGNED and not employee:
            raise serializers.ValidationError({'employee_id': 'Choose an employee before assigning an asset.'})
        elif employee and explicit_status is None:
            if self.instance.employee_id and self.instance.employee_id != employee.pk:
                raise serializers.ValidationError({'employee_id': 'Return this asset before assigning it to another employee.'})
            attrs['status'] = HREmployeeAsset.Status.ASSIGNED
        return attrs


class HREmployeeAssetSerializer(serializers.ModelSerializer):
    employee_id = serializers.UUIDField(read_only=True)
    employee_name = serializers.SerializerMethodField()

    class Meta:
        model = HREmployeeAsset
        fields = ['id', 'asset_tag', 'name', 'category', 'serial_number', 'employee_id', 'employee_name', 'status', 'assigned_on', 'notes', 'created_at', 'updated_at']
        read_only_fields = fields

    def get_employee_name(self, obj):
        return f'{obj.employee.first_name} {obj.employee.last_name}'.strip() if obj.employee_id else None


class HRTaxDeclarationCreateSerializer(serializers.ModelSerializer):
    declared_amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal('0.01'))

    class Meta:
        model = HRTaxDeclaration
        fields = ['financial_year', 'category', 'declared_amount']

    def validate_financial_year(self, value):
        if not 2000 <= value <= 2200:
            raise serializers.ValidationError('Financial year must be between 2000 and 2200.')
        return value

    def validate_category(self, value):
        value = value.strip()
        if len(value) < 2:
            raise serializers.ValidationError('Enter a declaration category.')
        return value


class HRTaxDeclarationUpdateSerializer(HRTaxDeclarationCreateSerializer):
    pass


class HRTaxDeclarationReviewSerializer(serializers.Serializer):
    approve = serializers.BooleanField()
    approved_amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=0, required=False)
    note = serializers.CharField(min_length=2, max_length=1000, trim_whitespace=True)


class HRTaxDeclarationProofUploadSerializer(serializers.Serializer):
    file = serializers.FileField(max_length=255)

    def validate_file(self, upload):
        if upload.size > 10 * 1024 * 1024:
            raise serializers.ValidationError('Proof files must be 10 MB or smaller.')
        allowed = {
            '.pdf': {'application/pdf'},
            '.png': {'image/png'},
            '.jpg': {'image/jpeg'},
            '.jpeg': {'image/jpeg'},
            '.webp': {'image/webp'},
            '.txt': {'text/plain'},
        }
        suffix = PurePath(upload.name or '').suffix.lower()
        if suffix not in allowed or upload.content_type not in allowed[suffix]:
            raise serializers.ValidationError('Use a PDF, JPG, PNG, WEBP, or TXT proof file.')
        return upload


class HRTaxDeclarationSerializer(serializers.ModelSerializer):
    employee_id = serializers.UUIDField(read_only=True)
    employee_name = serializers.SerializerMethodField()
    has_proof = serializers.SerializerMethodField()
    can_edit = serializers.SerializerMethodField()
    can_review = serializers.SerializerMethodField()

    class Meta:
        model = HRTaxDeclaration
        fields = ['id', 'employee_id', 'employee_name', 'financial_year', 'category', 'declared_amount', 'approved_amount', 'has_proof', 'status', 'review_note', 'can_edit', 'can_review', 'created_at', 'updated_at']
        read_only_fields = fields

    def get_employee_name(self, obj):
        return f'{obj.employee.first_name} {obj.employee.last_name}'.strip()

    def get_has_proof(self, obj):
        return bool(obj.proof_file)

    def get_can_edit(self, obj):
        request = self.context.get('request')
        employee = getattr(request, 'hr_employee', None) if request else None
        return bool(employee and obj.employee_id == employee.pk and obj.status in {HRTaxDeclaration.Status.DRAFT, HRTaxDeclaration.Status.REJECTED})

    def get_can_review(self, obj):
        request = self.context.get('request')
        return bool(request and getattr(request, 'hr_leave_admin', False) and obj.status == HRTaxDeclaration.Status.SUBMITTED and obj.employee.user_id != request.user.pk)

    def validate_schema_json(self, value):
        try:
            json.loads(value)
        except (TypeError, ValueError):
            raise serializers.ValidationError('Form schema must be valid JSON.')
        return value


class HREmployeeTrainingSerializer(serializers.ModelSerializer):
    course_id = serializers.UUIDField(read_only=True)
    course_title = serializers.CharField(source='course.title', read_only=True)
    employee_id = serializers.UUIDField(read_only=True)
    employee_name = serializers.SerializerMethodField()

    class Meta:
        model = HREmployeeTraining
        fields = ['id', 'course_id', 'course_title', 'employee_id', 'employee_name', 'status', 'completion_date', 'created_at', 'updated_at']
        read_only_fields = fields

    def get_employee_name(self, obj):
        return f'{obj.employee.first_name} {obj.employee.last_name}'.strip()


class HRTrainingEnrollmentUpdateSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=HREmployeeTraining.Status.choices)
    completion_date = serializers.DateField(required=False, allow_null=True)


class HRPerformanceAppraisalSerializer(serializers.ModelSerializer):
    employee_id = serializers.PrimaryKeyRelatedField(source='employee', queryset=HREmployee.objects.all())
    reviewer_id = serializers.PrimaryKeyRelatedField(source='reviewer', queryset=HREmployee.objects.all(), required=False, allow_null=True)
    employee_name = serializers.SerializerMethodField()
    reviewer_name = serializers.SerializerMethodField()
    rating = serializers.DecimalField(max_digits=3, decimal_places=1, min_value=0, max_value=5, required=False, allow_null=True)

    class Meta:
        model = HRPerformanceAppraisal
        fields = ['id', 'employee_id', 'employee_name', 'reviewer_id', 'reviewer_name', 'review_period', 'status', 'rating', 'goals_achieved', 'areas_for_improvement', 'comments', 'review_date', 'next_review_date', 'created_at', 'updated_at']
        read_only_fields = ['id', 'employee_name', 'reviewer_name', 'created_at', 'updated_at']

    def get_employee_name(self, obj):
        return f'{obj.employee.first_name} {obj.employee.last_name}'.strip()

    def get_reviewer_name(self, obj):
        return f'{obj.reviewer.first_name} {obj.reviewer.last_name}'.strip() if obj.reviewer_id else None

    def validate(self, attrs):
        tenant = self.context['tenant']
        employee = attrs.get('employee', getattr(self.instance, 'employee', None))
        reviewer = attrs.get('reviewer', getattr(self.instance, 'reviewer', None))
        for key, person in (('employee_id', employee), ('reviewer_id', reviewer)):
            if person and (person.tenant_id != tenant.pk or person.status != HREmployee.Status.ACTIVE):
                raise serializers.ValidationError({key: 'Select an active employee in this workspace.'})
        review_date = attrs.get('review_date', getattr(self.instance, 'review_date', None))
        next_review_date = attrs.get('next_review_date', getattr(self.instance, 'next_review_date', None))
        if review_date and next_review_date and next_review_date < review_date:
            raise serializers.ValidationError({'next_review_date': 'Next review date must be on or after the review date.'})
        return attrs


class HRAnnouncementSerializer(serializers.ModelSerializer):
    author_name = serializers.SerializerMethodField()

    class Meta:
        model = HRAnnouncement
        fields = ['id', 'title', 'content', 'author_name', 'priority', 'is_active', 'created_at', 'updated_at']
        read_only_fields = ['id', 'author_name', 'created_at', 'updated_at']

    def get_author_name(self, obj):
        return obj.author.get_full_name() or obj.author.get_username()

    def validate_title(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError('Announcement title is required.')
        return value


class HRHelpdeskTicketCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = HRHelpdeskTicket
        fields = ['subject', 'description', 'category', 'priority']

    def validate_subject(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError('A ticket subject is required.')
        return value


class HRHelpdeskTicketUpdateSerializer(serializers.ModelSerializer):
    assigned_to_id = serializers.PrimaryKeyRelatedField(source='assigned_to', queryset=get_user_model().objects.all(), required=False, allow_null=True)

    class Meta:
        model = HRHelpdeskTicket
        fields = ['status', 'assigned_to_id']

    def validate_assigned_to_id(self, user):
        if user and not Membership.objects.filter(user=user, tenant=self.context['tenant'], is_active=True).exists():
            raise serializers.ValidationError('Assignee must be an active member of this workspace.')
        return user


class HRHelpdeskTicketSerializer(serializers.ModelSerializer):
    employee_id = serializers.UUIDField(read_only=True)
    employee_name = serializers.SerializerMethodField()
    assigned_to_id = serializers.UUIDField(read_only=True)

    class Meta:
        model = HRHelpdeskTicket
        fields = ['id', 'employee_id', 'employee_name', 'subject', 'description', 'category', 'priority', 'status', 'assigned_to_id', 'created_at', 'updated_at']
        read_only_fields = fields

    def get_employee_name(self, obj):
        return f'{obj.employee.first_name} {obj.employee.last_name}'.strip()


class HREmployeeGrievanceCreateSerializer(serializers.ModelSerializer):
    against_employee_id = serializers.PrimaryKeyRelatedField(source='against_employee', queryset=HREmployee.objects.all(), required=False, allow_null=True)

    class Meta:
        model = HREmployeeGrievance
        fields = ['against_employee_id', 'subject', 'description']

    def validate(self, attrs):
        target = attrs.get('against_employee')
        if target and (target.tenant_id != self.context['tenant'].pk or target.status != HREmployee.Status.ACTIVE):
            raise serializers.ValidationError({'against_employee_id': 'Select an active employee in this workspace.'})
        return attrs


class HREmployeeGrievanceUpdateSerializer(serializers.ModelSerializer):
    investigator_id = serializers.PrimaryKeyRelatedField(source='investigator', queryset=HREmployee.objects.all(), required=False, allow_null=True)

    class Meta:
        model = HREmployeeGrievance
        fields = ['status', 'investigator_id', 'investigation_notes', 'meeting_scheduled_at']

    def validate_investigator_id(self, employee):
        if employee and (employee.tenant_id != self.context['tenant'].pk or employee.status != HREmployee.Status.ACTIVE):
            raise serializers.ValidationError('Investigator must be an active employee in this workspace.')
        return employee


class HREmployeeGrievanceSerializer(serializers.ModelSerializer):
    employee_id = serializers.UUIDField(read_only=True)
    employee_name = serializers.SerializerMethodField()
    against_employee_id = serializers.UUIDField(read_only=True, allow_null=True)
    investigator_id = serializers.UUIDField(read_only=True, allow_null=True)
    investigation_notes = serializers.SerializerMethodField()

    class Meta:
        model = HREmployeeGrievance
        fields = ['id', 'employee_id', 'employee_name', 'against_employee_id', 'subject', 'description', 'status', 'investigator_id', 'investigation_notes', 'meeting_scheduled_at', 'created_at', 'updated_at']
        read_only_fields = fields

    def get_employee_name(self, obj):
        return f'{obj.employee.first_name} {obj.employee.last_name}'.strip()

    def get_investigation_notes(self, obj):
        request = self.context.get('request')
        return obj.investigation_notes if request and getattr(request, 'hr_leave_admin', False) else None


class HRGoalSerializer(serializers.ModelSerializer):
    employee_id = serializers.PrimaryKeyRelatedField(source='employee', queryset=HREmployee.objects.all())
    appraisal_id = serializers.PrimaryKeyRelatedField(source='appraisal', queryset=HRPerformanceAppraisal.objects.all(), required=False, allow_null=True)
    employee_name = serializers.SerializerMethodField()
    achievement_percentage = serializers.SerializerMethodField()

    class Meta:
        model = HRGoal
        fields = ['id', 'employee_id', 'employee_name', 'appraisal_id', 'title', 'description', 'status', 'start_date', 'end_date', 'target_value', 'achieved_value', 'achievement_percentage', 'created_at', 'updated_at']
        read_only_fields = ['id', 'employee_name', 'achievement_percentage', 'created_at', 'updated_at']

    def get_employee_name(self, obj):
        return f'{obj.employee.first_name} {obj.employee.last_name}'.strip()

    def get_achievement_percentage(self, obj):
        if not obj.target_value or not obj.achieved_value:
            return 0.0
        return round(min(float(obj.achieved_value) / float(obj.target_value) * 100, 100.0), 2)

    def validate_title(self, value):
        value = value.strip()
        if len(value) < 3:
            raise serializers.ValidationError('Goal title must have at least three characters.')
        return value

    def validate(self, attrs):
        tenant = self.context['tenant']
        employee = attrs.get('employee', getattr(self.instance, 'employee', None))
        appraisal = attrs.get('appraisal', getattr(self.instance, 'appraisal', None))
        if employee and (employee.tenant_id != tenant.pk or employee.status != HREmployee.Status.ACTIVE):
            raise serializers.ValidationError({'employee_id': 'Select an active employee in this workspace.'})
        if appraisal and (appraisal.tenant_id != tenant.pk or appraisal.employee_id != employee.pk):
            raise serializers.ValidationError({'appraisal_id': 'The review must belong to this employee and workspace.'})
        start_date = attrs.get('start_date', getattr(self.instance, 'start_date', None))
        end_date = attrs.get('end_date', getattr(self.instance, 'end_date', None))
        if start_date and end_date and start_date > end_date:
            raise serializers.ValidationError({'end_date': 'End date must be on or after the start date.'})
        for field in ('target_value', 'achieved_value'):
            value = attrs.get(field)
            if value is not None and value < 0:
                raise serializers.ValidationError({field: 'Value cannot be negative.'})
        return attrs


class HRKPISerializer(serializers.ModelSerializer):
    employee_id = serializers.PrimaryKeyRelatedField(source='employee', queryset=HREmployee.objects.all())
    goal_id = serializers.PrimaryKeyRelatedField(source='goal', queryset=HRGoal.objects.all(), required=False, allow_null=True)
    employee_name = serializers.SerializerMethodField()
    achievement_percentage = serializers.SerializerMethodField()

    class Meta:
        model = HRKPI
        fields = ['id', 'employee_id', 'employee_name', 'goal_id', 'title', 'description', 'status', 'target_value', 'achieved_value', 'weightage', 'start_date', 'end_date', 'achievement_percentage', 'created_at', 'updated_at']
        read_only_fields = ['id', 'employee_name', 'achievement_percentage', 'created_at', 'updated_at']

    def get_employee_name(self, obj):
        return f'{obj.employee.first_name} {obj.employee.last_name}'.strip()

    def get_achievement_percentage(self, obj):
        if not obj.target_value:
            return 0.0
        return round(min(float(obj.achieved_value or 0) / float(obj.target_value) * 100, 100.0), 2)

    def validate_title(self, value):
        value = value.strip()
        if len(value) < 3:
            raise serializers.ValidationError('KPI title must have at least three characters.')
        return value

    def validate(self, attrs):
        tenant = self.context['tenant']
        employee = attrs.get('employee', getattr(self.instance, 'employee', None))
        goal = attrs.get('goal', getattr(self.instance, 'goal', None))
        if employee and (employee.tenant_id != tenant.pk or employee.status != HREmployee.Status.ACTIVE):
            raise serializers.ValidationError({'employee_id': 'Select an active employee in this workspace.'})
        if goal and (goal.tenant_id != tenant.pk or goal.employee_id != employee.pk):
            raise serializers.ValidationError({'goal_id': 'The goal must belong to this employee and workspace.'})
        start_date = attrs.get('start_date', getattr(self.instance, 'start_date', None))
        end_date = attrs.get('end_date', getattr(self.instance, 'end_date', None))
        if start_date and end_date and start_date > end_date:
            raise serializers.ValidationError({'end_date': 'End date must be on or after the start date.'})
        for field in ('target_value', 'achieved_value', 'weightage'):
            value = attrs.get(field)
            if value is not None and value < 0:
                raise serializers.ValidationError({field: 'Value cannot be negative.'})
        if attrs.get('target_value', getattr(self.instance, 'target_value', 1)) == 0:
            raise serializers.ValidationError({'target_value': 'Target value must be greater than zero.'})
        if attrs.get('weightage', getattr(self.instance, 'weightage', 0)) > 100:
            raise serializers.ValidationError({'weightage': 'Weightage cannot exceed 100.'})
        return attrs


class HRCertificationSerializer(serializers.ModelSerializer):
    employee_id = serializers.PrimaryKeyRelatedField(source='employee', queryset=HREmployee.objects.all(), required=False)
    employee_name = serializers.SerializerMethodField()
    is_expired = serializers.SerializerMethodField()
    name = serializers.CharField(max_length=200, min_length=3)
    issuing_authority = serializers.CharField(max_length=120, min_length=2)

    class Meta:
        model = HRCertification
        fields = ['id', 'employee_id', 'employee_name', 'verification_id', 'name', 'issuing_authority', 'issue_date', 'expiry_date', 'is_expired', 'created_at', 'updated_at']
        read_only_fields = ['id', 'employee_name', 'verification_id', 'is_expired', 'created_at', 'updated_at']

    def get_employee_name(self, obj):
        return f'{obj.employee.first_name} {obj.employee.last_name}'.strip()

    def get_is_expired(self, obj):
        return bool(obj.expiry_date and obj.expiry_date < timezone.localdate())

    def validate(self, attrs):
        tenant = self.context['tenant']
        employee = attrs.get('employee', getattr(self.instance, 'employee', None))
        if employee and (employee.tenant_id != tenant.pk or employee.status != HREmployee.Status.ACTIVE):
            raise serializers.ValidationError({'employee_id': 'Select an active employee in this workspace.'})
        issue_date = attrs.get('issue_date', getattr(self.instance, 'issue_date', None))
        expiry_date = attrs.get('expiry_date', getattr(self.instance, 'expiry_date', None))
        if expiry_date and issue_date and expiry_date < issue_date:
            raise serializers.ValidationError({'expiry_date': 'Expiry date must be on or after the issue date.'})
        return attrs


class HRSurveyQuestionInputSerializer(serializers.Serializer):
    question_text = serializers.CharField(min_length=3, max_length=500)
    question_type = serializers.ChoiceField(choices=HRSurveyQuestion.QuestionType.choices)
    options = serializers.ListField(child=serializers.CharField(max_length=200), required=False, allow_empty=True, max_length=20)
    is_required = serializers.BooleanField(default=True)

    def validate(self, attrs):
        question_type = attrs['question_type']
        options = [item.strip() for item in attrs.get('options', [])]
        if question_type == HRSurveyQuestion.QuestionType.MULTIPLE_CHOICE:
            if len(options) < 2 or any(not item for item in options) or len(set(options)) != len(options):
                raise serializers.ValidationError({'options': 'Multiple choice questions need at least two distinct non-empty choices.'})
        elif options:
            raise serializers.ValidationError({'options': 'Choices are supported only for multiple choice questions.'})
        attrs['question_text'] = attrs['question_text'].strip()
        attrs['options'] = options
        return attrs


class HRSurveyCreateSerializer(serializers.ModelSerializer):
    questions = HRSurveyQuestionInputSerializer(many=True, min_length=1, max_length=50)

    class Meta:
        model = HRSurvey
        fields = ['title', 'description', 'expires_at', 'questions']

    def validate_title(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError('Survey title is required.')
        return value

    def validate_expires_at(self, value):
        if value and value <= timezone.now():
            raise serializers.ValidationError('Survey expiry must be in the future.')
        return value

    def create(self, validated_data):
        questions = validated_data.pop('questions')
        survey = HRSurvey.objects.create(**validated_data)
        HRSurveyQuestion.objects.bulk_create([
            HRSurveyQuestion(survey=survey, order_index=index, **question)
            for index, question in enumerate(questions)
        ])
        return survey


class HRSurveyQuestionSerializer(serializers.ModelSerializer):
    class Meta:
        model = HRSurveyQuestion
        fields = ['id', 'question_text', 'question_type', 'options', 'is_required', 'order_index']
        read_only_fields = fields


class HRSurveySerializer(serializers.ModelSerializer):
    questions = HRSurveyQuestionSerializer(many=True, read_only=True)
    has_responded = serializers.SerializerMethodField()

    class Meta:
        model = HRSurvey
        fields = ['id', 'title', 'description', 'status', 'expires_at', 'created_at', 'questions', 'has_responded']
        read_only_fields = fields

    def get_has_responded(self, obj):
        request = self.context.get('request')
        employee = getattr(request, 'hr_employee', None) if request else None
        return bool(employee and HRSurveyResponse.objects.filter(tenant=obj.tenant, survey=obj, employee=employee).exists())


class HRSurveyAnswerInputSerializer(serializers.Serializer):
    question_id = serializers.UUIDField()
    answer_text = serializers.CharField(max_length=2000, required=False, allow_blank=True, default='')
    rating_value = serializers.IntegerField(required=False, allow_null=True, min_value=1, max_value=5)


class HRSurveyStatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=[HRSurvey.Status.ACTIVE, HRSurvey.Status.CLOSED])


class HREmployeeDocumentSerializer(serializers.ModelSerializer):
    employee_name = serializers.SerializerMethodField()

    class Meta:
        model = HREmployeeDocument
        fields = ['id', 'employee', 'employee_name', 'document_type', 'original_filename', 'media_type', 'size_bytes', 'created_at']
        read_only_fields = ['id', 'employee_name', 'original_filename', 'media_type', 'size_bytes', 'created_at']

    def get_employee_name(self, obj):
        return f'{obj.employee.first_name} {obj.employee.last_name}'.strip()


class HREmployeeDocumentUploadSerializer(serializers.Serializer):
    employee_id = serializers.UUIDField(required=False)
    document_type = serializers.CharField(min_length=2, max_length=80)
    file = serializers.FileField()

    def validate_document_type(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError('Document type is required.')
        return value

    def validate_file(self, value):
        import os

        allowed = {'.pdf': {'application/pdf'}, '.jpg': {'image/jpeg'}, '.jpeg': {'image/jpeg'},
                   '.png': {'image/png'}, '.webp': {'image/webp'}, '.txt': {'text/plain'}}
        extension = os.path.splitext(value.name)[1].lower()
        if extension not in allowed:
            raise serializers.ValidationError('Allowed file types are PDF, JPG, PNG, WEBP, and TXT.')
        if value.size <= 0 or value.size > 10 * 1024 * 1024:
            raise serializers.ValidationError('File must be between 1 byte and 10 MB.')
        content_type = getattr(value, 'content_type', '') or ''
        if content_type not in allowed[extension]:
            raise serializers.ValidationError('File type does not match its extension.')
        return value


class HRReimbursementClaimCreateSerializer(serializers.ModelSerializer):
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal('0.01'))
    currency = serializers.RegexField(regex=r'^[A-Z]{3}$', max_length=3, default='INR')

    class Meta:
        model = HRReimbursementClaim
        fields = ['category', 'expense_date', 'amount', 'currency', 'description']

    def validate_expense_date(self, value):
        if value > timezone.localdate():
            raise serializers.ValidationError('Expense date cannot be in the future.')
        return value

    def validate_description(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError('Add a short description for this expense.')
        return value


class HRReimbursementClaimSerializer(serializers.ModelSerializer):
    employee_name = serializers.SerializerMethodField()
    can_decide = serializers.SerializerMethodField()
    can_upload_receipt = serializers.SerializerMethodField()
    receipts = serializers.SerializerMethodField()

    class Meta:
        model = HRReimbursementClaim
        fields = ['id', 'employee_id', 'employee_name', 'category', 'expense_date', 'amount', 'currency',
                  'description', 'status', 'decided_at', 'created_at', 'updated_at', 'can_decide',
                  'can_upload_receipt', 'receipts']
        read_only_fields = ['id', 'employee_id', 'employee_name', 'status', 'decided_at', 'created_at',
                            'updated_at', 'can_decide', 'can_upload_receipt', 'receipts']

    def get_employee_name(self, obj):
        return f'{obj.employee.first_name} {obj.employee.last_name}'.strip()

    def get_can_decide(self, obj):
        request = self.context.get('request')
        if not request or obj.status != HRReimbursementClaim.Status.PENDING or obj.employee.user_id == request.user.pk:
            return False
        is_manager = bool(obj.employee.manager_id and obj.employee.manager.user_id == request.user.pk)
        return bool(getattr(request, 'hr_leave_admin', False) or is_manager)

    def get_can_upload_receipt(self, obj):
        request = self.context.get('request')
        return bool(request and obj.status == HRReimbursementClaim.Status.PENDING and obj.employee.user_id == request.user.pk
                    and obj.receipts.count() < 5)

    def get_receipts(self, obj):
        return HRReimbursementReceiptSerializer(obj.receipts.all(), many=True).data


class HRReimbursementReceiptSerializer(serializers.ModelSerializer):
    class Meta:
        model = HRReimbursementReceipt
        fields = ['id', 'original_filename', 'media_type', 'size_bytes', 'created_at']
        read_only_fields = fields


class HRReimbursementReceiptUploadSerializer(serializers.Serializer):
    file = serializers.FileField()

    def validate_file(self, value):
        import os

        allowed = {
            '.pdf': ('application/pdf', lambda head: head.startswith(b'%PDF-')),
            '.jpg': ('image/jpeg', lambda head: head.startswith(b'\xff\xd8\xff')),
            '.jpeg': ('image/jpeg', lambda head: head.startswith(b'\xff\xd8\xff')),
            '.png': ('image/png', lambda head: head.startswith(b'\x89PNG\r\n\x1a\n')),
            '.webp': ('image/webp', lambda head: len(head) >= 12 and head[:4] == b'RIFF' and head[8:12] == b'WEBP'),
        }
        extension = os.path.splitext(value.name)[1].lower()
        if extension not in allowed:
            raise serializers.ValidationError('Allowed receipt types are PDF, JPG, PNG, and WEBP.')
        if value.size <= 0 or value.size > 10 * 1024 * 1024:
            raise serializers.ValidationError('Receipt must be between 1 byte and 10 MB.')
        media_type, matches_signature = allowed[extension]
        if (getattr(value, 'content_type', '') or '').lower() != media_type:
            raise serializers.ValidationError('Receipt media type does not match its extension.')
        head = value.read(16)
        value.seek(0)
        if not matches_signature(head):
            raise serializers.ValidationError('Receipt contents do not match the declared file type.')
        return value
