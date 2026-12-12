import uuid
from pathlib import PurePath

from django.conf import settings
from django.db import models
from django.db.models.functions import Lower
from django.utils import timezone

from .storage import hr_private_storage


def hr_document_upload_path(instance, filename):
    # Original filenames are stored as metadata only; private object keys are opaque.
    suffix = PurePath(filename).suffix.lower()[:12]
    return f"{instance.tenant_id}/{instance.employee_id}/{uuid.uuid4().hex}{suffix}"


def hr_reimbursement_receipt_upload_path(instance, filename):
    # Receipt names are metadata only; storage keys are private and opaque.
    suffix = PurePath(filename).suffix.lower()[:12]
    return f"{instance.tenant_id}/reimbursements/{instance.claim_id}/{uuid.uuid4().hex}{suffix}"


def hr_tax_declaration_upload_path(instance, filename):
    suffix = PurePath(filename).suffix.lower()[:12]
    return f"{instance.tenant_id}/tax-declarations/{instance.employee_id}/{instance.pk}/{uuid.uuid4().hex}{suffix}"


class HRDepartment(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_departments')
    name = models.CharField(max_length=120)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']
        constraints = [models.UniqueConstraint(Lower('name'), 'tenant', name='uniq_hr_department_name_tenant_ci')]


class HRDesignation(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_designations')
    name = models.CharField(max_length=120)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']
        constraints = [models.UniqueConstraint(Lower('name'), 'tenant', name='uniq_hr_designation_name_tenant_ci')]


class HRLeaveType(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_leave_types')
    name = models.CharField(max_length=80)
    description = models.CharField(max_length=255, blank=True)
    is_paid = models.BooleanField(default=True)
    annual_allowance_days = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True,
        help_text='Optional annual paid leave allowance. Null means balances are not configured.')
    monthly_accrual_days = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True,
        help_text='Optional leave days accrued per completed month. Null keeps this leave type on manual annual grants.')
    carry_forward_limit_days = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True,
        help_text='Optional maximum unused days carried into the next leave year. Null disables carry-forward.')
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']
        constraints = [
            models.UniqueConstraint(Lower('name'), 'tenant', name='uniq_hr_leave_type_tenant_ci'),
            models.CheckConstraint(condition=models.Q(annual_allowance_days__isnull=True) | models.Q(annual_allowance_days__gte=0), name='hr_leave_allowance_nonnegative'),
            models.CheckConstraint(condition=models.Q(monthly_accrual_days__isnull=True) | models.Q(monthly_accrual_days__gte=0), name='hr_leave_accrual_nonnegative'),
            models.CheckConstraint(condition=models.Q(carry_forward_limit_days__isnull=True) | models.Q(carry_forward_limit_days__gte=0), name='hr_leave_carry_forward_nonnegative'),
        ]


class HRLeaveBalance(models.Model):
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_leave_balances')
    employee = models.ForeignKey('HREmployee', on_delete=models.PROTECT, related_name='leave_balances')
    leave_type = models.ForeignKey(HRLeaveType, on_delete=models.PROTECT, related_name='balances')
    year = models.PositiveSmallIntegerField()
    granted_days = models.DecimalField(max_digits=7, decimal_places=2, default=0)
    used_days = models.DecimalField(max_digits=7, decimal_places=2, default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['year', 'leave_type__name']
        constraints = [
            models.UniqueConstraint(fields=['tenant', 'employee', 'leave_type', 'year'], name='uniq_hr_leave_balance_period'),
            models.CheckConstraint(condition=models.Q(granted_days__gte=0), name='hr_leave_balance_granted_nonnegative'),
            models.CheckConstraint(condition=models.Q(used_days__gte=0), name='hr_leave_balance_used_nonnegative'),
        ]
        indexes = [models.Index(fields=['tenant', 'employee', 'year'])]


class HRHoliday(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_holidays')
    name = models.CharField(max_length=120)
    holiday_date = models.DateField()
    is_public = models.BooleanField(default=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='hr_holidays_created')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['holiday_date', 'name']
        indexes = [models.Index(fields=['tenant', 'holiday_date'])]


class HREmployeeGatePass(models.Model):
    class Status(models.TextChoices):
        PENDING = 'PENDING', 'Pending'
        APPROVED = 'APPROVED', 'Approved'
        REJECTED = 'REJECTED', 'Rejected'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_gate_passes')
    employee = models.ForeignKey('HREmployee', on_delete=models.PROTECT, related_name='gate_passes')
    category = models.CharField(max_length=60)
    reason = models.CharField(max_length=1000, blank=True)
    exit_time = models.DateTimeField(null=True, blank=True)
    expected_return_time = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    approver = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT, related_name='hr_gate_passes_approved')
    admin_comments = models.CharField(max_length=1000, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['tenant', 'employee', 'status'])]


class HREmployeeSalary(models.Model):
    """HR employee base compensation revisions, isolated from fleet driver settlements."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_salary_revisions')
    employee = models.ForeignKey('HREmployee', on_delete=models.PROTECT, related_name='salary_revisions')
    base_salary = models.DecimalField(max_digits=12, decimal_places=2)
    currency = models.CharField(max_length=3, default='INR')
    grade = models.CharField(max_length=50, blank=True)
    effective_from = models.DateField()
    effective_to = models.DateField(null=True, blank=True)
    reason_for_change = models.CharField(max_length=1000, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='hr_salary_revisions_created')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-effective_from', '-created_at']
        constraints = [
            models.UniqueConstraint(fields=['tenant', 'employee', 'effective_from'], name='uniq_hr_salary_revision_effective_date'),
            models.CheckConstraint(condition=models.Q(base_salary__gt=0), name='hr_salary_base_positive'),
            models.CheckConstraint(condition=models.Q(effective_to__isnull=True) | models.Q(effective_to__gte=models.F('effective_from')), name='hr_salary_dates_ordered'),
        ]
        indexes = [models.Index(fields=['tenant', 'employee', 'effective_from'])]


class HRSalaryComponent(models.Model):
    class ComponentType(models.TextChoices):
        EARNING = 'EARNING', 'Earning'
        DEDUCTION = 'DEDUCTION', 'Deduction'
        TAX = 'TAX', 'Tax'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_salary_components')
    name = models.CharField(max_length=120)
    component_type = models.CharField(max_length=10, choices=ComponentType.choices)
    description = models.CharField(max_length=255, blank=True)
    is_active = models.BooleanField(default=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='hr_salary_components_created')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['component_type', 'name']
        constraints = [models.UniqueConstraint(Lower('name'), 'tenant', name='uniq_hr_salary_component_tenant_ci')]


class HREmployeeSalaryComponent(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_employee_salary_components')
    employee = models.ForeignKey('HREmployee', on_delete=models.PROTECT, related_name='salary_components')
    component = models.ForeignKey(HRSalaryComponent, on_delete=models.PROTECT, related_name='employee_assignments')
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    is_fixed = models.BooleanField(default=True)
    is_active = models.BooleanField(default=True)
    effective_from = models.DateField(default=timezone.localdate)
    effective_to = models.DateField(null=True, blank=True)
    assigned_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='hr_employee_salary_components_assigned')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['employee__last_name', 'employee__first_name', 'component__name', '-effective_from']
        constraints = [
            models.UniqueConstraint(fields=['tenant', 'employee', 'component', 'effective_from'], name='uniq_hr_employee_salary_component_revision'),
            models.CheckConstraint(condition=models.Q(amount__gt=0), name='hr_salary_component_amount_positive'),
            models.CheckConstraint(condition=models.Q(effective_to__isnull=True) | models.Q(effective_to__gte=models.F('effective_from')), name='hr_salary_component_dates_ordered'),
        ]
        indexes = [models.Index(fields=['tenant', 'employee'])]


class HRPayrollRun(models.Model):
    class Status(models.TextChoices):
        DRAFT = 'DRAFT', 'Draft'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_payroll_runs')
    period_month = models.PositiveSmallIntegerField()
    period_year = models.PositiveSmallIntegerField()
    currency = models.CharField(max_length=3)
    status = models.CharField(max_length=8, choices=Status.choices, default=Status.DRAFT)
    employee_count = models.PositiveIntegerField(default=0)
    total_base_salary = models.DecimalField(max_digits=16, decimal_places=2, default=0)
    total_earnings = models.DecimalField(max_digits=16, decimal_places=2, default=0)
    total_deductions = models.DecimalField(max_digits=16, decimal_places=2, default=0)
    total_tax = models.DecimalField(max_digits=16, decimal_places=2, default=0)
    total_net_pay = models.DecimalField(max_digits=16, decimal_places=2, default=0)
    calculation_basis = models.CharField(max_length=120, default='FULL_MONTH_NO_ATTENDANCE_PRORATION')
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='hr_payroll_runs_created')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-period_year', '-period_month', '-created_at']
        constraints = [
            models.UniqueConstraint(fields=['tenant', 'period_year', 'period_month'], name='uniq_hr_payroll_run_period'),
            models.CheckConstraint(condition=models.Q(period_month__gte=1, period_month__lte=12), name='hr_payroll_month_range'),
            models.CheckConstraint(condition=models.Q(period_year__gte=2000, period_year__lte=2200), name='hr_payroll_year_range'),
        ]


class HRPayrollStatement(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_payroll_statements')
    payroll_run = models.ForeignKey(HRPayrollRun, on_delete=models.PROTECT, related_name='statements')
    employee = models.ForeignKey('HREmployee', on_delete=models.PROTECT, related_name='payroll_statements')
    employee_code_snapshot = models.CharField(max_length=40, blank=True)
    employee_name_snapshot = models.CharField(max_length=201)
    base_salary = models.DecimalField(max_digits=12, decimal_places=2)
    gross_earnings = models.DecimalField(max_digits=12, decimal_places=2)
    total_deductions = models.DecimalField(max_digits=12, decimal_places=2)
    total_tax = models.DecimalField(max_digits=12, decimal_places=2)
    net_pay = models.DecimalField(max_digits=12, decimal_places=2)
    workdays_in_period = models.PositiveSmallIntegerField(default=0)
    eligible_workdays = models.PositiveSmallIntegerField(default=0)
    attendance_days = models.DecimalField(max_digits=6, decimal_places=2, default=0)
    paid_leave_days = models.DecimalField(max_digits=6, decimal_places=2, default=0)
    credited_days = models.DecimalField(max_digits=6, decimal_places=2, default=0)
    component_snapshot = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['employee_name_snapshot', 'employee_code_snapshot']
        constraints = [models.UniqueConstraint(fields=['tenant', 'payroll_run', 'employee'], name='uniq_hr_payroll_statement_employee')]


class HROnboardingPlan(models.Model):
    class Status(models.TextChoices):
        INITIATED = 'INITIATED', 'Initiated'
        IN_PROGRESS = 'IN_PROGRESS', 'In progress'
        ON_HOLD = 'ON_HOLD', 'On hold'
        COMPLETED = 'COMPLETED', 'Completed'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_onboarding_plans')
    employee = models.ForeignKey('HREmployee', on_delete=models.PROTECT, related_name='onboarding_plans')
    probation_end_date = models.DateField(null=True, blank=True)
    checklist = models.JSONField(default=list, blank=True)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='hr_onboarding_plans_owned')
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.INITIATED)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='hr_onboarding_plans_created')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['tenant', 'employee', 'status'])]


class HREmployee(models.Model):
    class Status(models.TextChoices):
        ACTIVE = 'ACTIVE', 'Active'
        ON_LEAVE = 'ON_LEAVE', 'On leave'
        INACTIVE = 'INACTIVE', 'Inactive'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_employees')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='hr_employee_profiles')
    employee_code = models.CharField(max_length=40, blank=True)
    first_name = models.CharField(max_length=100)
    last_name = models.CharField(max_length=100, blank=True)
    work_email = models.EmailField(max_length=254, blank=True)
    phone = models.CharField(max_length=32, blank=True)
    department = models.CharField(max_length=120, blank=True)
    designation = models.CharField(max_length=120, blank=True)
    department_ref = models.ForeignKey(HRDepartment, null=True, blank=True, on_delete=models.SET_NULL, related_name='employees')
    designation_ref = models.ForeignKey(HRDesignation, null=True, blank=True, on_delete=models.SET_NULL, related_name='employees')
    manager = models.ForeignKey('self', null=True, blank=True, on_delete=models.SET_NULL, related_name='direct_reports')
    joining_date = models.DateField(null=True, blank=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.ACTIVE)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['last_name', 'first_name', 'employee_code']
        constraints = [
            models.UniqueConstraint(fields=['tenant', 'employee_code'], condition=~models.Q(employee_code=''), name='uniq_hr_employee_code_per_tenant'),
            models.UniqueConstraint(fields=['tenant', 'work_email'], condition=~models.Q(work_email=''), name='uniq_hr_employee_email_per_tenant'),
            models.UniqueConstraint(fields=['tenant', 'user'], condition=models.Q(user__isnull=False), name='uniq_hr_employee_user_per_tenant'),
        ]
        indexes = [models.Index(fields=['tenant', 'status', 'last_name'])]


class HRLeaveRequest(models.Model):
    class Status(models.TextChoices):
        PENDING = 'PENDING', 'Pending'
        APPROVED = 'APPROVED', 'Approved'
        REJECTED = 'REJECTED', 'Rejected'
        CANCELLED = 'CANCELLED', 'Cancelled'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_leave_requests')
    employee = models.ForeignKey(HREmployee, on_delete=models.PROTECT, related_name='leave_requests')
    leave_type = models.ForeignKey(HRLeaveType, on_delete=models.PROTECT, related_name='requests')
    start_date = models.DateField()
    end_date = models.DateField()
    reason = models.CharField(max_length=1000, blank=True, help_text='Sensitive employee-provided leave context')
    deducted_days = models.DecimalField(max_digits=6, decimal_places=2, default=0)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING)
    decided_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='hr_leave_decisions')
    decided_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['tenant', 'status', 'start_date']),
            models.Index(fields=['employee', 'status', 'start_date']),
        ]
        constraints = [models.CheckConstraint(condition=models.Q(deducted_days__gte=0), name='hr_leave_deduction_nonnegative')]


class HRCompOffRequest(models.Model):
    class Status(models.TextChoices):
        PENDING = 'PENDING', 'Pending'
        APPROVED = 'APPROVED', 'Approved'
        REJECTED = 'REJECTED', 'Rejected'
        CANCELLED = 'CANCELLED', 'Cancelled'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_comp_off_requests')
    employee = models.ForeignKey(HREmployee, on_delete=models.PROTECT, related_name='comp_off_requests')
    worked_date = models.DateField()
    reason = models.CharField(max_length=1000, blank=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING)
    decided_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='hr_comp_off_decisions')
    decided_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [models.UniqueConstraint(
            fields=['tenant', 'employee', 'worked_date'],
            condition=models.Q(status__in=['PENDING', 'APPROVED']),
            name='uniq_hr_comp_off_active_workday',
        )]
        indexes = [models.Index(fields=['tenant', 'status', 'worked_date'])]


class HRLoanApplication(models.Model):
    class Status(models.TextChoices):
        PENDING = 'PENDING', 'Pending review'
        APPROVED = 'APPROVED', 'Approved for finance review'
        REJECTED = 'REJECTED', 'Rejected'
        CANCELLED = 'CANCELLED', 'Cancelled'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_loan_applications')
    employee = models.ForeignKey(HREmployee, on_delete=models.PROTECT, related_name='loan_applications')
    loan_type = models.CharField(max_length=50)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    interest_rate = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    emi_amount = models.DecimalField(max_digits=12, decimal_places=2)
    reason = models.CharField(max_length=1000, blank=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING)
    decided_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='hr_loan_decisions')
    decided_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [
            models.CheckConstraint(condition=models.Q(amount__gt=0), name='hr_loan_amount_positive'),
            models.CheckConstraint(condition=models.Q(interest_rate__gte=0), name='hr_loan_interest_nonnegative'),
            models.CheckConstraint(condition=models.Q(emi_amount__gt=0), name='hr_loan_emi_positive'),
        ]
        indexes = [models.Index(fields=['tenant', 'employee', 'status', 'created_at'])]


class HRAttendance(models.Model):
    class Status(models.TextChoices):
        PRESENT = 'PRESENT', 'Present'
        WORK_FROM_HOME = 'WORK_FROM_HOME', 'Work from home'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_attendance')
    employee = models.ForeignKey(HREmployee, on_delete=models.PROTECT, related_name='attendance_records')
    attendance_date = models.DateField()
    check_in_at = models.DateTimeField(null=True, blank=True)
    check_out_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PRESENT)
    notes = models.CharField(max_length=500, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-attendance_date', '-check_in_at']
        constraints = [models.UniqueConstraint(fields=['tenant', 'employee', 'attendance_date'], name='uniq_hr_attendance_per_employee_day')]
        indexes = [models.Index(fields=['tenant', 'attendance_date']), models.Index(fields=['employee', 'attendance_date'])]


class HRShift(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_shifts')
    name = models.CharField(max_length=120)
    start_time = models.TimeField()
    end_time = models.TimeField()
    grace_period_minutes = models.PositiveSmallIntegerField(default=0)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']
        constraints = [models.UniqueConstraint(Lower('name'), 'tenant', name='uniq_hr_shift_name_tenant_ci')]


class HREmployeeShiftAssignment(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_shift_assignments')
    employee = models.ForeignKey(HREmployee, on_delete=models.PROTECT, related_name='shift_assignments')
    shift = models.ForeignKey(HRShift, on_delete=models.PROTECT, related_name='assignments')
    start_date = models.DateField()
    end_date = models.DateField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-start_date']
        indexes = [models.Index(fields=['tenant', 'employee', 'start_date']), models.Index(fields=['employee', 'is_active', 'start_date'])]


class HRAttendanceCorrection(models.Model):
    class Status(models.TextChoices):
        PENDING = 'PENDING', 'Pending'
        APPROVED = 'APPROVED', 'Approved'
        REJECTED = 'REJECTED', 'Rejected'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_attendance_corrections')
    employee = models.ForeignKey(HREmployee, on_delete=models.PROTECT, related_name='attendance_corrections')
    attendance_date = models.DateField()
    requested_check_in = models.DateTimeField(null=True, blank=True)
    requested_check_out = models.DateTimeField(null=True, blank=True)
    reason = models.CharField(max_length=1000, help_text='Sensitive employee-provided correction context')
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING)
    decided_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='hr_attendance_correction_decisions')
    decided_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [models.UniqueConstraint(fields=['tenant', 'employee', 'attendance_date'], condition=models.Q(status='PENDING'), name='uniq_pending_hr_attendance_correction')]
        indexes = [models.Index(fields=['tenant', 'status', 'attendance_date']), models.Index(fields=['employee', 'status', 'attendance_date'])]


class HRTimesheet(models.Model):
    class Status(models.TextChoices):
        DRAFT = 'DRAFT', 'Draft'
        SUBMITTED = 'SUBMITTED', 'Submitted'
        APPROVED = 'APPROVED', 'Approved'
        REJECTED = 'REJECTED', 'Rejected'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_timesheets')
    employee = models.ForeignKey(HREmployee, on_delete=models.PROTECT, related_name='timesheets')
    entry_date = models.DateField()
    project_reference = models.CharField(max_length=120, blank=True, help_text='Legacy/source project reference; not a Connect project foreign key')
    task_description = models.CharField(max_length=1000)
    hours_worked = models.DecimalField(max_digits=5, decimal_places=2)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.DRAFT)
    approver = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='hr_timesheets_approved')
    decided_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-entry_date', '-created_at']
        indexes = [models.Index(fields=['tenant', 'status', 'entry_date']), models.Index(fields=['employee', 'entry_date', 'status'])]


class HROvertimeRequest(models.Model):
    class Status(models.TextChoices):
        PENDING = 'PENDING', 'Pending'
        APPROVED = 'APPROVED', 'Approved'
        REJECTED = 'REJECTED', 'Rejected'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_overtime_requests')
    employee = models.ForeignKey(HREmployee, on_delete=models.PROTECT, related_name='overtime_requests')
    attendance = models.ForeignKey(HRAttendance, null=True, blank=True, on_delete=models.SET_NULL, related_name='overtime_requests')
    request_date = models.DateField()
    hours = models.DecimalField(max_digits=5, decimal_places=2)
    reason = models.CharField(max_length=1000, blank=True, help_text='Sensitive employee-provided overtime context')
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING)
    decided_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='hr_overtime_decisions')
    decided_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['tenant', 'status', 'request_date']), models.Index(fields=['employee', 'request_date', 'status'])]


class HRJobPosting(models.Model):
    class Status(models.TextChoices):
        DRAFT = 'DRAFT', 'Draft'
        OPEN = 'OPEN', 'Open'
        CLOSED = 'CLOSED', 'Closed'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_job_postings')
    title = models.CharField(max_length=200)
    department = models.ForeignKey(HRDepartment, null=True, blank=True, on_delete=models.SET_NULL, related_name='job_postings')
    location = models.CharField(max_length=100, blank=True)
    employment_type = models.CharField(max_length=50, blank=True)
    description = models.TextField(max_length=4000)
    requirements = models.TextField(max_length=4000, blank=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.DRAFT)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='hr_job_postings_created')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['tenant', 'status', 'created_at'])]


class HRCandidate(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_candidates')
    first_name = models.CharField(max_length=100)
    last_name = models.CharField(max_length=100)
    email = models.EmailField(max_length=254)
    phone = models.CharField(max_length=32, blank=True)
    parsed_skills = models.JSONField(default=list, blank=True)
    source = models.CharField(max_length=100, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [models.UniqueConstraint(fields=['tenant', 'email'], name='uniq_hr_candidate_email_per_tenant')]
        indexes = [models.Index(fields=['tenant', 'created_at'])]


class HRJobApplication(models.Model):
    class Status(models.TextChoices):
        APPLIED = 'APPLIED', 'Applied'
        SCREENING = 'SCREENING', 'Screening'
        INTERVIEWING = 'INTERVIEWING', 'Interviewing'
        OFFERED = 'OFFERED', 'Offered'
        HIRED = 'HIRED', 'Hired'
        REJECTED = 'REJECTED', 'Rejected'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_job_applications')
    job = models.ForeignKey(HRJobPosting, on_delete=models.PROTECT, related_name='applications')
    candidate = models.ForeignKey(HRCandidate, on_delete=models.PROTECT, related_name='applications')
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.APPLIED)
    applied_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-applied_at']
        constraints = [models.UniqueConstraint(fields=['tenant', 'job', 'candidate'], name='uniq_hr_candidate_per_job')]
        indexes = [models.Index(fields=['tenant', 'status', 'applied_at'])]


class HRJobOffer(models.Model):
    """Offer terms for an application; kept separate from employee payroll records."""
    class Status(models.TextChoices):
        DRAFT = 'DRAFT', 'Draft'
        SENT = 'SENT', 'Sent'
        ACCEPTED = 'ACCEPTED', 'Accepted'
        DECLINED = 'DECLINED', 'Declined'
        WITHDRAWN = 'WITHDRAWN', 'Withdrawn'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_job_offers')
    application = models.OneToOneField(HRJobApplication, on_delete=models.PROTECT, related_name='offer')
    title = models.CharField(max_length=200)
    salary_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    joining_date = models.DateField(null=True, blank=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.DRAFT)
    notes = models.TextField(max_length=2000, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='hr_job_offers_created')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['tenant', 'status', 'created_at'])]


class HRInterview(models.Model):
    class Status(models.TextChoices):
        SCHEDULED = 'SCHEDULED', 'Scheduled'
        COMPLETED = 'COMPLETED', 'Completed'
        CANCELLED = 'CANCELLED', 'Cancelled'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_interviews')
    application = models.ForeignKey(HRJobApplication, on_delete=models.CASCADE, related_name='interviews')
    interviewer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='hr_interviews')
    scheduled_at = models.DateTimeField()
    meeting_link = models.URLField(max_length=500, blank=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.SCHEDULED)
    feedback = models.TextField(max_length=2000, blank=True)
    rating = models.PositiveSmallIntegerField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['scheduled_at']
        indexes = [models.Index(fields=['tenant', 'status', 'scheduled_at'])]


class HRTrainingCourse(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_training_courses')
    title = models.CharField(max_length=200)
    description = models.CharField(max_length=1000, blank=True)
    instructor = models.CharField(max_length=120, blank=True)
    duration_hours = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)
    is_active = models.BooleanField(default=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='hr_training_courses_created')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['title']
        indexes = [models.Index(fields=['tenant', 'is_active', 'title'])]


class HRFormTemplate(models.Model):
    """Tenant-owned HR form definition. Submission storage is a separate reviewed slice."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_form_templates')
    name = models.CharField(max_length=120)
    description = models.CharField(max_length=1000, blank=True)
    schema_json = models.CharField(max_length=5000)
    is_active = models.BooleanField(default=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='hr_form_templates_created')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [models.UniqueConstraint(fields=['tenant', 'name'], name='uniq_hr_form_template_name')]
        indexes = [models.Index(fields=['tenant', 'is_active', 'created_at'])]


class HREmployeeAsset(models.Model):
    class Status(models.TextChoices):
        AVAILABLE = 'AVAILABLE', 'Available'
        ASSIGNED = 'ASSIGNED', 'Assigned'
        REPAIR = 'REPAIR', 'Repair'
        RETIRED = 'RETIRED', 'Retired'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_employee_assets')
    asset_tag = models.CharField(max_length=100)
    name = models.CharField(max_length=200)
    category = models.CharField(max_length=100)
    serial_number = models.CharField(max_length=120, blank=True)
    employee = models.ForeignKey(HREmployee, null=True, blank=True, on_delete=models.PROTECT, related_name='assigned_assets')
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.AVAILABLE)
    assigned_on = models.DateTimeField(null=True, blank=True)
    notes = models.CharField(max_length=2000, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='hr_employee_assets_created')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [models.UniqueConstraint(fields=['tenant', 'asset_tag'], name='uniq_hr_asset_tag_per_tenant')]
        indexes = [models.Index(fields=['tenant', 'status', 'created_at'])]


class HRTaxDeclaration(models.Model):
    class Status(models.TextChoices):
        DRAFT = 'DRAFT', 'Draft'
        SUBMITTED = 'SUBMITTED', 'Submitted'
        APPROVED = 'APPROVED', 'Approved'
        REJECTED = 'REJECTED', 'Rejected'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_tax_declarations')
    employee = models.ForeignKey(HREmployee, on_delete=models.PROTECT, related_name='tax_declarations')
    financial_year = models.PositiveSmallIntegerField()
    category = models.CharField(max_length=120)
    declared_amount = models.DecimalField(max_digits=12, decimal_places=2)
    approved_amount = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    proof_file = models.FileField(storage=hr_private_storage, upload_to=hr_tax_declaration_upload_path, max_length=300, null=True, blank=True)
    proof_original_filename = models.CharField(max_length=255, blank=True)
    proof_media_type = models.CharField(max_length=100, blank=True)
    proof_checksum_sha256 = models.CharField(max_length=64, blank=True)
    proof_size_bytes = models.PositiveIntegerField(null=True, blank=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.DRAFT)
    review_note = models.CharField(max_length=1000, blank=True)
    reviewer = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='hr_tax_declarations_reviewed')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [
            models.CheckConstraint(condition=models.Q(declared_amount__gt=0), name='hr_tax_decl_amount_positive'),
            models.CheckConstraint(condition=models.Q(approved_amount__isnull=True) | models.Q(approved_amount__gte=0), name='hr_tax_approved_amount_nonnegative'),
        ]
        indexes = [models.Index(fields=['tenant', 'financial_year', 'status']), models.Index(fields=['tenant', 'employee', 'financial_year'])]


class HREmployeeTraining(models.Model):
    class Status(models.TextChoices):
        ENROLLED = 'ENROLLED', 'Enrolled'
        IN_PROGRESS = 'IN_PROGRESS', 'In progress'
        COMPLETED = 'COMPLETED', 'Completed'
        CANCELLED = 'CANCELLED', 'Cancelled'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_employee_trainings')
    employee = models.ForeignKey(HREmployee, on_delete=models.PROTECT, related_name='training_enrollments')
    course = models.ForeignKey(HRTrainingCourse, on_delete=models.PROTECT, related_name='enrollments')
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.ENROLLED)
    completion_date = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [models.UniqueConstraint(fields=['tenant', 'employee', 'course'], name='uniq_hr_employee_training_course')]
        indexes = [models.Index(fields=['tenant', 'status', 'created_at']), models.Index(fields=['employee', 'status'])]


class HRPerformanceAppraisal(models.Model):
    class Status(models.TextChoices):
        DRAFT = 'DRAFT', 'Draft'
        SUBMITTED = 'SUBMITTED', 'Submitted'
        COMPLETED = 'COMPLETED', 'Completed'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_performance_appraisals')
    employee = models.ForeignKey(HREmployee, on_delete=models.PROTECT, related_name='performance_appraisals')
    reviewer = models.ForeignKey(HREmployee, null=True, blank=True, on_delete=models.PROTECT, related_name='performance_reviews_given')
    review_period = models.CharField(max_length=100)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.DRAFT)
    review_date = models.DateField(null=True, blank=True)
    rating = models.DecimalField(max_digits=3, decimal_places=1, null=True, blank=True)
    goals_achieved = models.CharField(max_length=2000, blank=True)
    areas_for_improvement = models.CharField(max_length=2000, blank=True)
    comments = models.CharField(max_length=2000, blank=True)
    next_review_date = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['tenant', 'employee', 'status']), models.Index(fields=['reviewer', 'status'])]


class HRAnnouncement(models.Model):
    class Priority(models.TextChoices):
        LOW = 'LOW', 'Low'
        NORMAL = 'NORMAL', 'Normal'
        HIGH = 'HIGH', 'High'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_announcements')
    title = models.CharField(max_length=200)
    content = models.CharField(max_length=2000)
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='hr_announcements')
    priority = models.CharField(max_length=8, choices=Priority.choices, default=Priority.NORMAL)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['tenant', 'is_active', 'priority', 'created_at'])]


class HRHelpdeskTicket(models.Model):
    class Status(models.TextChoices):
        OPEN = 'OPEN', 'Open'
        IN_PROGRESS = 'IN_PROGRESS', 'In progress'
        RESOLVED = 'RESOLVED', 'Resolved'
        CLOSED = 'CLOSED', 'Closed'

    class Priority(models.TextChoices):
        LOW = 'LOW', 'Low'
        MEDIUM = 'MEDIUM', 'Medium'
        HIGH = 'HIGH', 'High'
        CRITICAL = 'CRITICAL', 'Critical'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_helpdesk_tickets')
    employee = models.ForeignKey(HREmployee, on_delete=models.PROTECT, related_name='helpdesk_tickets')
    subject = models.CharField(max_length=200)
    description = models.CharField(max_length=2000)
    category = models.CharField(max_length=60, default='General')
    priority = models.CharField(max_length=10, choices=Priority.choices, default=Priority.MEDIUM)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.OPEN)
    assigned_to = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='hr_helpdesk_tickets_assigned')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['tenant', 'status', 'created_at']), models.Index(fields=['employee', 'status'])]


class HREmployeeGrievance(models.Model):
    class Status(models.TextChoices):
        SUBMITTED = 'SUBMITTED', 'Submitted'
        INVESTIGATING = 'INVESTIGATING', 'Investigating'
        RESOLVED = 'RESOLVED', 'Resolved'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_employee_grievances')
    employee = models.ForeignKey(HREmployee, on_delete=models.PROTECT, related_name='grievances_filed')
    against_employee = models.ForeignKey(HREmployee, null=True, blank=True, on_delete=models.PROTECT, related_name='grievances_reported_against')
    subject = models.CharField(max_length=200)
    description = models.CharField(max_length=2000)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.SUBMITTED)
    investigator = models.ForeignKey(HREmployee, null=True, blank=True, on_delete=models.PROTECT, related_name='grievances_investigated')
    investigation_notes = models.CharField(max_length=2000, blank=True)
    meeting_scheduled_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['tenant', 'status', 'created_at']), models.Index(fields=['employee', 'status'])]


class HRGoal(models.Model):
    class Status(models.TextChoices):
        ACTIVE = 'ACTIVE', 'Active'
        PAUSED = 'PAUSED', 'Paused'
        COMPLETED = 'COMPLETED', 'Completed'
        CANCELLED = 'CANCELLED', 'Cancelled'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_goals')
    employee = models.ForeignKey(HREmployee, on_delete=models.PROTECT, related_name='goals')
    appraisal = models.ForeignKey(HRPerformanceAppraisal, null=True, blank=True, on_delete=models.SET_NULL, related_name='goals')
    title = models.CharField(max_length=200)
    description = models.CharField(max_length=1000, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE)
    start_date = models.DateField()
    end_date = models.DateField()
    target_value = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    achieved_value = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['tenant', 'employee', 'status'])]


class HRKPI(models.Model):
    class Status(models.TextChoices):
        ACTIVE = 'ACTIVE', 'Active'
        PAUSED = 'PAUSED', 'Paused'
        COMPLETED = 'COMPLETED', 'Completed'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_kpis')
    employee = models.ForeignKey(HREmployee, on_delete=models.PROTECT, related_name='kpis')
    goal = models.ForeignKey(HRGoal, null=True, blank=True, on_delete=models.SET_NULL, related_name='kpis')
    title = models.CharField(max_length=200)
    description = models.CharField(max_length=1000, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE)
    target_value = models.DecimalField(max_digits=10, decimal_places=2)
    achieved_value = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    weightage = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    start_date = models.DateField()
    end_date = models.DateField()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['tenant', 'employee', 'status'])]


class HRCertification(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_certifications')
    employee = models.ForeignKey(HREmployee, on_delete=models.PROTECT, related_name='certifications')
    verification_id = models.CharField(max_length=20, unique=True, db_index=True)
    name = models.CharField(max_length=200)
    issuing_authority = models.CharField(max_length=120)
    issue_date = models.DateField()
    expiry_date = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-issue_date', '-created_at']
        indexes = [models.Index(fields=['tenant', 'employee', 'issue_date'])]


class HRSurvey(models.Model):
    class Status(models.TextChoices):
        DRAFT = 'DRAFT', 'Draft'
        ACTIVE = 'ACTIVE', 'Active'
        CLOSED = 'CLOSED', 'Closed'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_surveys')
    title = models.CharField(max_length=200)
    description = models.CharField(max_length=1000, blank=True)
    status = models.CharField(max_length=8, choices=Status.choices, default=Status.DRAFT)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='hr_surveys_created')
    expires_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['tenant', 'status', 'expires_at'])]


class HRSurveyQuestion(models.Model):
    class QuestionType(models.TextChoices):
        RATING = 'RATING', 'Rating'
        TEXT = 'TEXT', 'Text'
        MULTIPLE_CHOICE = 'MULTIPLE_CHOICE', 'Multiple choice'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    survey = models.ForeignKey(HRSurvey, on_delete=models.CASCADE, related_name='questions')
    question_text = models.CharField(max_length=500)
    question_type = models.CharField(max_length=20, choices=QuestionType.choices)
    options = models.JSONField(default=list, blank=True)
    is_required = models.BooleanField(default=True)
    order_index = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ['order_index', 'id']
        constraints = [models.UniqueConstraint(fields=['survey', 'order_index'], name='uniq_hr_survey_question_order')]


class HRSurveyResponse(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_survey_responses')
    survey = models.ForeignKey(HRSurvey, on_delete=models.CASCADE, related_name='responses')
    employee = models.ForeignKey(HREmployee, on_delete=models.PROTECT, related_name='survey_responses')
    submitted_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-submitted_at']
        constraints = [models.UniqueConstraint(fields=['tenant', 'survey', 'employee'], name='uniq_hr_survey_response_employee')]
        indexes = [models.Index(fields=['tenant', 'survey', 'submitted_at'])]


class HRSurveyAnswer(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    response = models.ForeignKey(HRSurveyResponse, on_delete=models.CASCADE, related_name='answers')
    question = models.ForeignKey(HRSurveyQuestion, on_delete=models.PROTECT, related_name='answers')
    answer_text = models.CharField(max_length=2000, blank=True)
    rating_value = models.PositiveSmallIntegerField(null=True, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['response', 'question'], name='uniq_hr_survey_answer_question')]


class HRReimbursementClaim(models.Model):
    class Category(models.TextChoices):
        TRAVEL = 'TRAVEL', 'Travel'
        MEALS = 'MEALS', 'Meals'
        LODGING = 'LODGING', 'Lodging'
        SUPPLIES = 'SUPPLIES', 'Supplies'
        OTHER = 'OTHER', 'Other'

    class Status(models.TextChoices):
        PENDING = 'PENDING', 'Pending review'
        APPROVED = 'APPROVED', 'Approved'
        REJECTED = 'REJECTED', 'Rejected'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_reimbursement_claims')
    employee = models.ForeignKey(HREmployee, on_delete=models.PROTECT, related_name='reimbursement_claims')
    category = models.CharField(max_length=12, choices=Category.choices)
    expense_date = models.DateField()
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    currency = models.CharField(max_length=3, default='INR')
    description = models.CharField(max_length=2000)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    decided_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='hr_reimbursement_decisions')
    decided_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [models.CheckConstraint(condition=models.Q(amount__gt=0), name='hr_reimbursement_amount_positive')]
        indexes = [models.Index(fields=['tenant', 'status', 'created_at']), models.Index(fields=['tenant', 'employee', 'status'])]


class HRReimbursementReceipt(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_reimbursement_receipts')
    claim = models.ForeignKey(HRReimbursementClaim, on_delete=models.CASCADE, related_name='receipts')
    file = models.FileField(storage=hr_private_storage, upload_to=hr_reimbursement_receipt_upload_path, max_length=300)
    original_filename = models.CharField(max_length=255)
    media_type = models.CharField(max_length=100)
    checksum_sha256 = models.CharField(max_length=64)
    size_bytes = models.PositiveIntegerField()
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='hr_reimbursement_receipts_uploaded')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at', 'id']
        indexes = [models.Index(fields=['tenant', 'claim', 'created_at'])]


class HREmployeeDocument(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_documents')
    employee = models.ForeignKey(HREmployee, on_delete=models.PROTECT, related_name='documents')
    document_type = models.CharField(max_length=80)
    file = models.FileField(storage=hr_private_storage, upload_to=hr_document_upload_path)
    original_filename = models.CharField(max_length=255)
    media_type = models.CharField(max_length=100)
    checksum_sha256 = models.CharField(max_length=64)
    size_bytes = models.PositiveIntegerField()
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='hr_documents_uploaded')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['tenant', 'employee', 'created_at'])]

