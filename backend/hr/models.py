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
    is_active = models.BooleanField(default=True, help_text='Whether this payroll component is active and available for use')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']
        indexes = [models.Index(fields=['tenant', 'is_active'], name='hr_dept_tenant_active_idx')]
        constraints = [models.UniqueConstraint(Lower('name'), 'tenant', name='uniq_hr_department_name_tenant_ci')]


class HRDesignation(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_designations')
    name = models.CharField(max_length=120)
    is_active = models.BooleanField(default=True, help_text='Whether this payroll component is active and available for use')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']
        constraints = [models.UniqueConstraint(Lower('name'), 'tenant', name='uniq_hr_designation_name_tenant_ci')]


class HRLeaveType(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_leave_types')
    name = models.CharField(max_length=80, help_text='Leave type name (e.g., Casual, Sick, Annual, Maternity, Paternity)')
    description = models.CharField(max_length=255, blank=True, help_text='Description of the payroll component and its calculation logic')
    is_paid = models.BooleanField(default=True, help_text='Whether this leave type is paid or unpaid')
    annual_allowance_days = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True,
        help_text='Optional annual paid leave allowance. Null means balances are not configured.')
    monthly_accrual_days = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True,
        help_text='Optional leave days accrued per completed month. Null keeps this leave type on manual annual grants.')
    carry_forward_limit_days = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True,
        help_text='Optional maximum unused days carried into the next leave year. Null disables carry-forward.')
    is_active = models.BooleanField(default=True, help_text='Whether this payroll component is active and available for use')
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
    base_salary = models.DecimalField(max_digits=12, decimal_places=2, help_text='Employee base salary for the payroll period')
    currency = models.CharField(max_length=3, default='INR', help_text='Currency code (e.g., INR, USD, EUR)')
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
    description = models.CharField(max_length=255, blank=True, help_text='Description of the payroll component and its calculation logic')
    is_active = models.BooleanField(default=True, help_text='Whether this payroll component is active and available for use')
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='hr_salary_components_created')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['component_type', 'name']
        indexes = [models.Index(fields=['tenant', 'name'], name='hr_salcomp_tenant_name_idx')]
        constraints = [models.UniqueConstraint(Lower('name'), 'tenant', name='uniq_hr_salary_component_tenant_ci')]

    def __str__(self):
        return f'{self.name} ({self.get_component_type_display()})'


class HREmployeeSalaryComponent(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_employee_salary_components')
    employee = models.ForeignKey('HREmployee', on_delete=models.PROTECT, related_name='salary_components')
    component = models.ForeignKey(HRSalaryComponent, on_delete=models.PROTECT, related_name='employee_assignments')
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    is_fixed = models.BooleanField(default=True)
    is_active = models.BooleanField(default=True, help_text='Whether this payroll component is active and available for use')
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

    def __str__(self):
        return f'{self.employee.get_full_name()} - {self.component.name} ({self.get_component_type_display()})'


class HRPayrollRun(models.Model):
    class Status(models.TextChoices):
        DRAFT = 'DRAFT', 'Draft'
        PROCESSING = 'PROCESSING', 'Processing'
        COMPLETED = 'COMPLETED', 'Completed'
        LOCKED = 'LOCKED', 'Locked'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_payroll_runs')
    period_month = models.PositiveSmallIntegerField(help_text='Payment period month (1-12)')
    period_year = models.PositiveSmallIntegerField(help_text='Payment period year (e.g., 2024)')
    currency = models.CharField(max_length=3, default='INR', help_text='Currency code (e.g., INR, USD, EUR)')
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.DRAFT, help_text='Status: DRAFT, PROCESSING, COMPLETED, LOCKED')
    employee_count = models.PositiveIntegerField(default=0, help_text='Number of employees in the payroll run')
    total_base_salary = models.DecimalField(max_digits=16, decimal_places=2, default=0, help_text='Total base salary for the payroll period')
    total_earnings = models.DecimalField(max_digits=16, decimal_places=2, default=0, help_text='Total earnings (allowances, bonuses, etc.) for the payroll period')
    total_deductions = models.DecimalField(max_digits=16, decimal_places=2, default=0, help_text='Total deductions (tax, provident fund, etc.) for the payroll period')
    total_tax = models.DecimalField(max_digits=16, decimal_places=2, default=0, help_text='Total tax amount for the payroll period')
    total_net_pay = models.DecimalField(max_digits=16, decimal_places=2, default=0, help_text='Total net pay (total earnings minus total deductions minus total tax) for the payroll period')
    calculation_basis = models.CharField(max_length=120, default='FULL_MONTH_NO_ATTENDANCE_PRORATION', help_text='Basis for payroll calculation (e.g., FULL_MONTH, ATTENDANCE_BASED, PRORATED)')
    payroll_config_id = models.ForeignKey('HRStatutoryConfiguration', null=True, blank=True, on_delete=models.SET_NULL, help_text='Payroll configuration ID')
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='hr_payroll_runs_created')
    created_at = models.DateTimeField(auto_now_add=True)
    processed_at = models.DateTimeField(null=True, blank=True)
    locked_at = models.DateTimeField(null=True, blank=True)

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
    employee_code_snapshot = models.CharField(max_length=40, blank=True, help_text='Employee code at the time of payroll generation')
    employee_name_snapshot = models.CharField(max_length=201, help_text='Employee name at the time of payroll generation')
    base_salary = models.DecimalField(max_digits=12, decimal_places=2, help_text='Employee base salary for the payroll period')
    gross_earnings = models.DecimalField(max_digits=12, decimal_places=2, help_text='Total gross earnings for the payroll period')
    total_deductions = models.DecimalField(max_digits=12, decimal_places=2, help_text='Total deductions for the payroll period')
    total_tax = models.DecimalField(max_digits=12, decimal_places=2, help_text='Total tax amount for the payroll period')
    net_pay = models.DecimalField(max_digits=12, decimal_places=2, help_text='Total net pay for the payroll period')
    workdays_in_period = models.PositiveSmallIntegerField(default=0, help_text='Number of workdays in the payroll period')
    eligible_workdays = models.PositiveSmallIntegerField(default=0, help_text='Number of eligible workdays in the payroll period')
    attendance_days = models.DecimalField(max_digits=6, decimal_places=2, default=0, help_text='Number of attendance days in the payroll period')
    paid_leave_days = models.DecimalField(max_digits=6, decimal_places=2, default=0, help_text='Number of paid leave days in the payroll period')
    credited_days = models.DecimalField(max_digits=6, decimal_places=2, default=0, help_text='Number of credited days in the payroll period')
    component_snapshot = models.JSONField(default=dict, help_text='JSON snapshot of payroll component breakdown')
    leave_deduction_days = models.DecimalField(max_digits=6, decimal_places=2, default=0, help_text='Number of leave deduction days in the payroll period')
    statutory_deductions = models.JSONField(default=dict, help_text='JSON field for statutory deduction breakdown')
    created_at = models.DateTimeField(auto_now_add=True)
    generated_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['employee_name_snapshot', 'employee_code_snapshot']
        constraints = [models.UniqueConstraint(fields=['tenant', 'payroll_run', 'employee'], name='uniq_hr_payroll_statement_employee')]


class HRStatutoryConfiguration(models.Model):
    """Configurable Indian statutory compliance settings per organization."""
    
    class EPFStatus(models.TextChoices):
        NOT_APPLICABLE = 'NOT_APPLICABLE', 'Not Applicable'
        APPLICABLE = 'APPLICABLE', 'Applicable'
        EXEMPTED = 'EXEMPTED', 'Exempted'
    
    class ESStatus(models.TextChoices):
        NOT_APPLICABLE = 'NOT_APPLICABLE', 'Not Applicable'
        APPLICABLE = 'APPLICABLE', 'Applicable'
    
    class PTStatus(models.TextChoices):
        NOT_APPLICABLE = 'NOT_APPLICABLE', 'Not Applicable'
        APPLICABLE = 'APPLICABLE', 'Applicable'
    
    class TDSType(models.TextChoices):
        NEW_REGIME = 'NEW_REGIME', 'New Regime'
        OLD_REGIME = 'OLD_REGIME', 'Old Regime'
    
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_statutory_configurations')
    
    # EPF (Employee Provident Fund)
    epf_status = models.CharField(
        max_length=20, 
        choices=EPFStatus.choices, 
        default=EPFStatus.NOT_APPLICABLE,
        help_text='EPF applicability status'
    )
    epf_wage_threshold = models.DecimalField(
        max_digits=12, 
        decimal_places=2, 
        default=15000,
        help_text='Wage threshold for EPF applicability (monthly)'
    )
    epf_employee_contribution_rate = models.DecimalField(
        max_digits=5, 
        decimal_places=2, 
        default=12.00,
        help_text='Employee contribution percentage'
    )
    epf_employer_contribution_rate = models.DecimalField(
        max_digits=5, 
        decimal_places=2, 
        default=12.00,
        help_text='Employer contribution percentage'
    )
    epf_voluntary_contribution_allowed = models.BooleanField(default=False)
    
    # ESI (Employee State Insurance)
    es_status = models.CharField(
        max_length=20, 
        choices=ESStatus.choices, 
        default=ESStatus.NOT_APPLICABLE,
        help_text='ESI applicability status'
    )
    es_salary_threshold = models.DecimalField(
        max_digits=12, 
        decimal_places=2, 
        default=21000,
        help_text='Salary threshold for ESI applicability (monthly)'
    )
    es_employee_contribution_rate = models.DecimalField(
        max_digits=5,
        decimal_places=2, 
        default=1.75,
        help_text='Employee contribution percentage'
    )
    es_employer_contribution_rate = models.DecimalField(
        max_digits=5, 
        decimal_places=2, 
        default=4.75,
        help_text='Employer contribution percentage'
    )
    
    # Professional Tax
    pt_status = models.CharField(
        max_length=20, 
        choices=PTStatus.choices, 
        default=PTStatus.NOT_APPLICABLE,
        help_text='Professional Tax applicability status'
    )
    pt_state = models.CharField(max_length=100, blank=True, help_text='State for Professional Tax applicability')
    pt_threshold = models.DecimalField(
        max_digits=12, 
        decimal_places=2, 
        default=15000,
        help_text='Professional Tax threshold (monthly salary)'
    )
    pt_professional_tax_rate = models.DecimalField(
        max_digits=5, 
        decimal_places=2, 
        default=0.00,
        help_text='Professional Tax percentage rate'
    )
    
    # TDS (Tax Deducted at Source)
    tds_type = models.CharField(
        max_length=20, 
        choices=TDSType.choices, 
        default=TDSType.OLD_REGIME,
        help_text='TDS tax regime type'
    )
    tds_base_salary_threshold = models.DecimalField(
        max_digits=12, 
        decimal_places=2, 
        default=15000,
        help_text='Base salary threshold for TDS applicability'
    )
    tds_old_regime_slabs = models.JSONField(
        default=dict,
        help_text='Old regime tax slabs (JSON format)'
    )
    tds_new_regime_slabs = models.JSONField(
        default=dict,
        help_text='New regime tax slabs (JSON format)'
    )
    tds_surcharge_percentage = models.DecimalField(
        max_digits=5, 
        decimal_places=2, 
        default=0.00,
        help_text='TDS surcharge percentage'
    )
    
    # Gratuity
    gratuity_eligibility_years = models.PositiveSmallIntegerField(default=5, help_text='Minimum years for gratuity eligibility')
    gratuity_rate = models.DecimalField(
        max_digits=5, 
        decimal_places=2, 
        default=15.00,
        help_text='Gratuity rate per year of service (in days)'
    )
    
    # Bonus
    bonus_eligibility_months = models.PositiveSmallIntegerField(
        default=12, 
        help_text='Minimum months worked for bonus eligibility'
    )
    bonus_percentage = models.DecimalField(
        max_digits=5,
        decimal_places=2, 
        default=8.33,
        help_text='Bonus percentage of salary'
    )
    
    # Created/Audit
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='hr_statutory_configurations_created')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = 'Statutory Configuration'
        verbose_name_plural = 'Statutory Configurations'
        indexes = [models.Index(fields=['tenant'])]

    def __str__(self):
        return f'Statutory Config - {self.tenant}'


class HRPayrollComponent(models.Model):
    """Individual payroll component with calculation logic."""
    
    class ComponentCategory(models.TextChoices):
        BASIC = 'BASIC', 'Basic Salary'
        HRA = 'HRA', 'House Rent Allowance'
        DA = 'DA', 'Dearness Allowance'
        CONVEYANCE = 'CONVEYANCE', 'Conveyance Allowance'
        MEDICAL = 'MEDICAL', 'Medical Allowance'
        SPECIAL = 'SPECIAL', 'Special Allowance'
        BONUS = 'BONUS', 'Bonus'
        INCENTIVE = 'INCENTIVE', 'Incentive'
        OT = 'OT', 'Overtime'
        OTHER = 'OTHER', 'Other Allowance'
        
        PF = 'PF', 'Provident Fund'
        ESI = 'ESI', 'Employee State Insurance'
        PT = 'PT', 'Professional Tax'
        TDS = 'TDS', 'Tax Deducted at Source'
        LOAN = 'LOAN', 'Loan Deduction'
        ADVANCE = 'ADVANCE', 'Advance Salary'
        LWOP = 'LWOP', 'Leave Without Pay'
        OTHER_DED = 'OTHER_DED', 'Other Deduction'
    
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_payroll_components')
    name = models.CharField(max_length=120, help_text='Payroll component name (e.g., Basic Salary, HRA, Conveyance Allowance)')
    category = models.CharField(max_length=10, choices=ComponentCategory.choices, help_text='Payroll component category (BASIC, HRA, DA, etc.)')
    description = models.CharField(max_length=255, blank=True, help_text='Description of the payroll component and its calculation logic')
    is_active = models.BooleanField(default=True, help_text='Whether this payroll component is active and available for use')
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='hr_payroll_components_created')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['category', 'name']
        indexes = [models.Index(fields=['tenant', 'name'], name='hr_paycomp_tenant_name_idx')]
        constraints = [models.UniqueConstraint(Lower('name'), 'tenant', name='uniq_hr_payroll_component_tenant_ci')]

    def __str__(self):
        return f'{self.name} ({self.get_category_display()})'


class HRPayrollComponentAssignment(models.Model):
    """Employee-specific payroll component assignment with effective dating."""
    
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_payroll_component_assignments')
    employee = models.ForeignKey('HREmployee', on_delete=models.PROTECT, related_name='payroll_component_assignments')
    component = models.ForeignKey(HRPayrollComponent, on_delete=models.PROTECT, related_name='assignments')
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    is_fixed = models.BooleanField(default=True)
    is_percentage = models.BooleanField(default=False, help_text='If True, amount is treated as percentage of basic')
    effective_from = models.DateField(default=timezone.localdate)
    effective_to = models.DateField(null=True, blank=True)
    assigned_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='hr_payroll_component_assignments_created')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-effective_from']
        indexes = [models.Index(fields=['tenant', 'employee'], name='hr_paycomp_tenant_employee_idx')]
        constraints = [
            models.UniqueConstraint(fields=['tenant', 'employee', 'component', 'effective_from'], name='uniq_hr_payroll_component_assignment'),
            models.CheckConstraint(condition=models.Q(amount__gt=0), name='hr_payroll_component_amount_positive'),
            models.CheckConstraint(condition=models.Q(effective_to__isnull=True) | models.Q(effective_to__gte=models.F('effective_from')), name='hr_payroll_component_dates_ordered'),
        ]

    def __str__(self):
        return f'{self.employee.get_full_name()} - {self.component.name}'


class HRPayrollRevision(models.Model):
    """Payroll revision history with effective dating."""
    
    class RevisionStatus(models.TextChoices):
        DRAFT = 'DRAFT', 'Draft'
        APPROVED = 'APPROVED', 'Approved'
        IMPLEMENTED = 'IMPLEMENTED', 'Implemented'
    
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_payroll_revisions')
    employee = models.ForeignKey('HREmployee', on_delete=models.PROTECT, related_name='payroll_revisions')
    base_salary = models.DecimalField(max_digits=12, decimal_places=2, help_text='Employee base salary for the payroll period')
    currency = models.CharField(max_length=3, default='INR', help_text='Currency code (e.g., INR, USD, EUR)')
    effective_from = models.DateField()
    effective_to = models.DateField(null=True, blank=True)
    status = models.CharField(max_length=12, choices=RevisionStatus.choices, default=RevisionStatus.DRAFT)
    reason = models.CharField(max_length=500, blank=True)
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, 
        null=True, 
        blank=True, 
        on_delete=models.SET_NULL,
        related_name='hr_payroll_revisions_approved'
    )
    created_at = models.DateTimeField(auto_now_add=True)
    approved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-effective_from']
        constraints = [
            models.UniqueConstraint(fields=['tenant', 'employee', 'effective_from'], name='uniq_hr_payroll_revision'),
        ]
        indexes = [models.Index(fields=['tenant', 'employee', 'status'])]

    def __str__(self):
        return f'Payroll Revision - {self.employee.get_full_name()} ({self.effective_from})'


class HROnboardingStage(models.Model):
    """Customizable onboarding workflow stages."""

    class StageType(models.TextChoices):
        DOCUMENT_SUBMISSION = 'DOCUMENT_SUBMISSION', 'Document Submission'
        DOCUMENT_VERIFICATION = 'DOCUMENT_VERIFICATION', 'Document Verification'
        IT_ASSET_ALLOCATION = 'IT_ASSET_ALLOCATION', 'IT Asset Allocation'
        DEPARTMENT_ALLOCATION = 'DEPARTMENT_ALLOCATION', 'Department Allocation'
        MANAGER_ASSIGNMENT = 'MANAGER_ASSIGNMENT', 'Manager Assignment'
        EMPLOYEE_ID_GENERATION = 'EMPLOYEE_ID_GENERATION', 'Employee ID Generation'
        JOINING_CONFIRMATION = 'JOINING_CONFIRMATION', 'Joining Confirmation'
        PROBATION_TRACKING = 'PROBATION_TRACKING', 'Probation Tracking'
        POLICY_ACCEPTANCE = 'POLICY_ACCEPTANCE', 'Policy Acceptance'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_onboarding_stages')
    name = models.CharField(max_length=50)
    stage_type = models.CharField(max_length=30, choices=StageType.choices)
    display_order = models.PositiveSmallIntegerField(help_text='Order in the onboarding workflow')
    is_active = models.BooleanField(default=True, help_text='Whether this payroll component is active and available for use')
    description = models.CharField(max_length=200, blank=True)
    estimated_duration_days = models.PositiveSmallIntegerField(default=1, help_text='Estimated days to complete this stage')
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='hr_onboarding_stages_created')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['display_order']
        constraints = [models.UniqueConstraint(Lower('name'), 'tenant', name='uniq_hr_onboarding_stage_name_tenant_ci')]
        indexes = [models.Index(fields=['tenant', 'stage_type', 'display_order'])]

    def __str__(self):
        return f'{self.get_stage_type_display()} - {self.name}'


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


class HROffboardingStage(models.Model):
    """Customizable offboarding workflow stages."""

    class StageType(models.TextChoices):
        RESIGNATION_SUBMISSION = 'RESIGNATION_SUBMISSION', 'Resignation Submission'
        RESIGNATION_APPROVAL = 'RESIGNATION_APPROVAL', 'Resignation Approval'
        NOTICE_PERIOD_TRACKING = 'NOTICE_PERIOD_TRACKING', 'Notice Period Tracking'
        EXIT_INTERVIEW = 'EXIT_INTERVIEW', 'Exit Interview'
        KNOWLEDGE_TRANSFER = 'KNOWLEDGE_TRANSFER', 'Knowledge Transfer'
        ASSET_RETURN = 'ASSET_RETURN', 'Asset Return'
        ACCESS_REVOCATION = 'ACCESS_REVOCATION', 'Access Revocation'
        PENDING_DUES = 'PENDING_DUES', 'Pending Dues & Loan Recovery'
        FULL_AND_FINAL = 'FULL_AND_FINAL', 'Full and Final Settlement'
        EXIT_PROCESSING = 'EXIT_PROCESSING', 'Exit Processing'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_offboarding_stages')
    name = models.CharField(max_length=50)
    stage_type = models.CharField(max_length=30, choices=StageType.choices)
    display_order = models.PositiveSmallIntegerField(help_text='Order in the offboarding workflow')
    is_active = models.BooleanField(default=True, help_text='Whether this payroll component is active and available for use')
    description = models.CharField(max_length=200, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='hr_offboarding_stages_created')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['display_order']
        constraints = [models.UniqueConstraint(Lower('name'), 'tenant', name='uniq_hr_offboarding_stage_name_tenant_ci')]
        indexes = [models.Index(fields=['tenant', 'stage_type', 'display_order'])]

    def __str__(self):
        return f'{self.get_stage_type_display()} - {self.name}'


class HROffboardingPlan(models.Model):
    class Status(models.TextChoices):
        INITIATED = 'INITIATED', 'Initiated'
        IN_PROGRESS = 'IN_PROGRESS', 'In progress'
        ON_HOLD = 'ON_HOLD', 'On hold'
        COMPLETED = 'COMPLETED', 'Completed'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_offboarding_plans')
    employee = models.ForeignKey('HREmployee', on_delete=models.PROTECT, related_name='offboarding_plans')
    resignation_date = models.DateField(null=True, blank=True)
    last_working_day = models.DateField(null=True, blank=True)
    checklist = models.JSONField(default=list, blank=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.INITIATED)
    completed_at = models.DateTimeField(null=True, blank=True)
    exit_interview_notes = models.TextField(blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='hr_offboarding_plans_created')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['tenant', 'employee', 'status'])]

    def __str__(self):
        return f'Offboarding Plan - {self.employee.get_full_name()}'


class HREmployee(models.Model):
    class Status(models.TextChoices):
        ACTIVE = 'ACTIVE', 'Active'
        ON_LEAVE = 'ON_LEAVE', 'On leave'
        INACTIVE = 'INACTIVE', 'Inactive'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_employees')
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
        related_name='hr_employee_profiles', help_text='Django user account associated with this employee'
    )
    employee_code = models.CharField(
        max_length=40, blank=True, help_text='Employee code identifier (format: [A-Z0-9-_/]+)'
    )
    first_name = models.CharField(max_length=100, help_text='Employee first name')
    middle_name = models.CharField(blank=True, max_length=100, verbose_name='Middle Name')
    last_name = models.CharField(max_length=100, blank=True, help_text='Employee last name')
    date_of_birth = models.DateField(blank=True, null=True, verbose_name='Date of Birth', help_text='Employee date of birth (YYYY-MM-DD)')
    gender = models.CharField(blank=True, max_length=20, verbose_name='Gender', help_text='Employee gender')
    marital_status = models.CharField(blank=True, max_length=50, verbose_name='Marital Status', help_text='Employee marital status')
    nationality = models.CharField(blank=True, max_length=100, verbose_name='Nationality', help_text='Employee nationality')
    personal_email = models.EmailField(blank=True, max_length=254, verbose_name='Personal Email', help_text='Employee personal email address')
    work_email = models.EmailField(max_length=254, blank=True, help_text='Employee work email address')
    phone = models.CharField(max_length=32, blank=True, help_text='Work telephone number including country code')
    emergency_contact_name = models.CharField(
        blank=True, max_length=100, verbose_name='Emergency Contact Name',
        help_text='Name of emergency contact person'
    )
    emergency_contact_phone = models.CharField(
        blank=True, max_length=32, verbose_name='Emergency Contact Phone',
        help_text='Emergency contact telephone number'
    )
    present_address = models.CharField(
        blank=True, max_length=255, verbose_name='Present Address',
        help_text='Employee current permanent address'
    )
    permanent_address = models.CharField(
        blank=True, max_length=255, verbose_name='Permanent Address',
        help_text='Employee permanent address'
    )
    job_title = models.CharField(blank=True, max_length=120, verbose_name='Job Title', help_text='Employee job title/position')
    employment_type = models.CharField(
        blank=True, 
        max_length=50, 
        verbose_name='Employment Type',
        choices=[
            ('FULL_TIME', 'Full-time'),
            ('PART_TIME', 'Part-time'),
            ('CONTRACT', 'Contract'),
            ('INTERN', 'Intern'),
            ('TEMPORARY', 'Temporary'),
        ],
        help_text='Type of employment: FULLTIME, CONTRACT, PARTTIME, INTERN'
    )
    work_location = models.CharField(blank=True, max_length=120, verbose_name='Work Location', help_text='Employee work location/office')
    branch = models.CharField(blank=True, max_length=120, verbose_name='Branch', help_text='Branch/location where employee works')
    notice_period_months = models.PositiveSmallIntegerField(
        blank=True, null=True, verbose_name='Notice Period (months)',
        help_text='Notice period in months as per employment contract'
    )
    resignation_date = models.DateField(blank=True, null=True, verbose_name='Resignation Date', help_text='Resignation date (YYYY-MM-DD)')
    last_working_day = models.DateField(blank=True, null=True, verbose_name='Last Working Day', help_text='Last working day (YYYY-MM-DD)')
    bank_name = models.CharField(blank=True, max_length=120, verbose_name='Bank Name', help_text='Employee bank name')
    bank_account_number = models.CharField(blank=True, max_length=50, verbose_name='Account Number', help_text='Employee bank account number')
    ifsc_code = models.CharField(blank=True, max_length=15, verbose_name='IFSC Code', help_text='IFSC code for bank branch')
    pan_number = models.CharField(
        blank=True, 
        max_length=10, 
        verbose_name='PAN',
        help_text='Permanent Account Number (optional, restricted access)'
    )
    uan_number = models.CharField(
        blank=True, 
        max_length=50, 
        verbose_name='UAN',
        help_text='Universal Account Number (optional, restricted access)'
    )
    pf_number = models.CharField(
        blank=True, 
        max_length=50, 
        verbose_name='PF Number',
        help_text='Provident Fund Number (optional, restricted access)'
    )
    esi_number = models.CharField(
        blank=True, 
        max_length=50, 
        verbose_name='ESI Number',
        help_text='Employee State Insurance Number (optional, restricted access)'
    )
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
    start_date = models.DateField(help_text='Leave start date (YYYY-MM-DD)')
    end_date = models.DateField(help_text='Leave end date (YYYY-MM-DD)')
    reason = models.CharField(max_length=1000, blank=True, help_text='Sensitive employee-provided leave context')
    deducted_days = models.DecimalField(max_digits=6, decimal_places=2, default=0, help_text='Number of leave days deducted from balance')
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING, help_text='Status: PENDING, APPROVED, REJECTED, CANCELLED')
    decided_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='hr_leave_decisions', help_text='Who decided on this request')
    decided_at = models.DateTimeField(null=True, blank=True, help_text='When the decision was made')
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
    attendance_date = models.DateField(help_text='Date of attendance record (YYYY-MM-DD)')
    check_in_at = models.DateTimeField(null=True, blank=True, help_text='Check-in time (HH:MM 24-hour format)')
    check_out_at = models.DateTimeField(null=True, blank=True, help_text='Check-out time (HH:MM 24-hour format)')
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PRESENT, help_text='Status: PRESENT, ABSENT, LATE, WORK_FROM_HOME, HALF_DAY')
    notes = models.CharField(max_length=500, blank=True, help_text='Additional notes about the attendance record')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-attendance_date', '-check_in_at']
        constraints = [models.UniqueConstraint(fields=['tenant', 'employee', 'attendance_date'], name='uniq_hr_attendance_per_employee_day')]
        indexes = [models.Index(fields=['tenant', 'attendance_date']), models.Index(fields=['employee', 'attendance_date'])]


class HRShift(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_shifts')
    name = models.CharField(max_length=120, help_text='Shift name/identifier (e.g., MORNING, NIGHT, EVENING)')
    start_time = models.TimeField(help_text='Shift start time (HH:MM 24-hour format)')
    end_time = models.TimeField(help_text='Shift end time (HH:MM 24-hour format)')
    grace_period_minutes = models.PositiveSmallIntegerField(default=0, help_text='Grace period in minutes for late arrival')
    is_active = models.BooleanField(default=True, help_text='Whether this shift is currently active')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']
        indexes = [models.Index(fields=['tenant', 'is_active'], name='hr_shift_tenant_active_idx')]
        constraints = [models.UniqueConstraint(Lower('name'), 'tenant', name='uniq_hr_shift_name_tenant_ci')]


class HRFeatureAssignment(models.Model):
    """Features/permissions assigned to employees by HR admin."""
    
    class FeatureName(models.TextChoices):
        LEAVE_VIEW = 'VIEW_LEAVE', 'View Leave'
        LEAVE_APPROVE = 'APPROVE_LEAVE', 'Approve Leave'
        PAYROLL_VIEW = 'VIEW_PAYROLL', 'View Payroll'
        PERFORMANCE_VIEW = 'VIEW_PERFORMANCE', 'View Performance'
        GOAL_SET = 'SET_GOALS', 'Set Goals'
        KPI_VIEW = 'VIEW_KPIS', 'View KPIs'
        DOCUMENT_UPLOAD = 'UPLOAD_DOCUMENTS', 'Upload Documents'
        REPORT_ACCESS = 'REPORT_ACCESS', 'Report Access'
        HR_SELF_SERVICE = 'HR_SELF_SERVICE', 'HR Self Service'
        REIMBURSEMENT_ACCESS = 'REIMBURSEMENT_ACCESS', 'Reimbursements'
        ATTENDANCE_ACCESS = 'ATTENDANCE_ACCESS', 'Attendance'
        TIMESHEET_ACCESS = 'TIMESHEET_ACCESS', 'Timesheets'
        OVERTIME_ACCESS = 'OVERTIME_ACCESS', 'Overtime Requests'
        HOLIDAY_CALENDAR_ACCESS = 'HOLIDAY_CALENDAR_ACCESS', 'Holiday Calendar'
        ANNOUNCEMENT_ACCESS = 'ANNOUNCEMENT_ACCESS', 'Announcements'
        GATE_PASS_ACCESS = 'GATE_PASS_ACCESS', 'Gate Passes'
    
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_feature_assignments')
    employee = models.ForeignKey('HREmployee', on_delete=models.PROTECT, related_name='feature_assignments')
    feature = models.CharField(max_length=30, choices=FeatureName.choices)
    granted_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='hr_feature_grants')
    granted_at = models.DateTimeField(auto_now_add=True)
    is_active = models.BooleanField(default=True, help_text='Whether this feature assignment is active')

    class Meta:
        ordering = ['-granted_at']
        constraints = [
            models.UniqueConstraint(fields=['tenant', 'employee', 'feature'], name='uniq_hr_feature_assignment'),
        ]
        indexes = [models.Index(fields=['tenant', 'employee', 'feature'])]

    def __str__(self):
        return f'{self.employee.get_full_name()} - {self.get_feature_display()}'


class HREmployeeShiftAssignment(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_shift_assignments')
    employee = models.ForeignKey(HREmployee, on_delete=models.PROTECT, related_name='shift_assignments')
    shift = models.ForeignKey(HRShift, on_delete=models.PROTECT, related_name='assignments')
    start_date = models.DateField()
    end_date = models.DateField(null=True, blank=True)
    is_active = models.BooleanField(default=True, help_text='Whether this payroll component is active and available for use')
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


class HRRecruitmentStage(models.Model):
    """Customizable recruitment pipeline stage."""
    
    class StageType(models.TextChoices):
        APPLIED = 'APPLIED', 'Applied'
        SCREENING = 'SCREENING', 'Screening'
        SHORTLISTED = 'SHORTLISTED', 'Shortlisted'
        INTERVIEW = 'INTERVIEW', 'Interview'
        TECHNICAL_ROUND = 'TECHNICAL_ROUND', 'Technical Round'
        HR_ROUND = 'HR_ROUND', 'HR Round'
        SELECTED = 'SELECTED', 'Selected'
        OFFERED = 'OFFERED', 'Offered'
        HIRED = 'HIRED', 'Hired'
        REJECTED = 'REJECTED', 'Rejected'
    
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_recruitment_stages')
    name = models.CharField(max_length=50)
    stage_type = models.CharField(max_length=20, choices=StageType.choices)
    display_order = models.PositiveSmallIntegerField(help_text='Order in the pipeline')
    is_active = models.BooleanField(default=True, help_text='Whether this payroll component is active and available for use')
    description = models.CharField(max_length=200, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='hr_recruitment_stages_created')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['display_order']
        constraints = [models.UniqueConstraint(Lower('name'), 'tenant', name='uniq_hr_recruitment_stage_name_tenant_ci')]
        indexes = [models.Index(fields=['tenant', 'stage_type', 'display_order'])]

    def __str__(self):
        return f'{self.get_stage_type_display()} - {self.name}'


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

    def __str__(self):
        return self.title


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
        SHORTLISTED = 'SHORTLISTED', 'Shortlisted'
        INTERVIEWING = 'INTERVIEWING', 'Interviewing'
        TECHNICAL_ROUND = 'TECHNICAL_ROUND', 'Technical Round'
        HR_ROUND = 'HR_ROUND', 'HR Round'
        SELECTED = 'SELECTED', 'Selected'
        OFFERED = 'OFFERED', 'Offered'
        HIRED = 'HIRED', 'Hired'
        REJECTED = 'REJECTED', 'Rejected'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_job_applications')
    job = models.ForeignKey(HRJobPosting, on_delete=models.PROTECT, related_name='applications')
    candidate = models.ForeignKey(HRCandidate, on_delete=models.PROTECT, related_name='applications')
    current_stage = models.ForeignKey(
        'HRRecruitmentStage', 
        null=True, 
        blank=True, 
        on_delete=models.SET_NULL, 
        related_name='active_applications'
    )
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.APPLIED)
    applied_at = models.DateTimeField(auto_now_add=True)
    moved_to_stage_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-applied_at']
        constraints = [models.UniqueConstraint(fields=['tenant', 'job', 'candidate'], name='uniq_hr_candidate_per_job')]
        indexes = [models.Index(fields=['tenant', 'status', 'applied_at']), models.Index(fields=['tenant', 'current_stage'])]

    def __str__(self):
        return f'{self.candidate.first_name} {self.candidate.last_name} - {self.job.title}'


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
    is_active = models.BooleanField(default=True, help_text='Whether this payroll component is active and available for use')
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
    is_active = models.BooleanField(default=True, help_text='Whether this payroll component is active and available for use')
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='hr_form_templates_created')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [models.UniqueConstraint(fields=['tenant', 'name'], name='uniq_hr_form_template_name')]
        indexes = [models.Index(fields=['tenant', 'is_active', 'created_at'], name='hr_formt_tenant_idx')]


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
    employee = models.ForeignKey('HREmployee', null=True, blank=True, on_delete=models.PROTECT, related_name='assigned_assets')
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
    employee = models.ForeignKey('HREmployee', on_delete=models.PROTECT, related_name='tax_declarations')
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

    def __str__(self):
        return f'Tax Declaration - {self.employee}'


class HREmployeeTraining(models.Model):
    class Status(models.TextChoices):
        ENROLLED = 'ENROLLED', 'Enrolled'
        IN_PROGRESS = 'IN_PROGRESS', 'In progress'
        COMPLETED = 'COMPLETED', 'Completed'
        CANCELLED = 'CANCELLED', 'Cancelled'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_employee_trainings')
    employee = models.ForeignKey(HREmployee, on_delete=models.PROTECT, related_name='training_enrollments')
    course = models.ForeignKey('HRTrainingCourse', on_delete=models.PROTECT, related_name='enrollments')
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
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.DRAFT, help_text='Status: DRAFT, PROCESSING, COMPLETED, LOCKED')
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
    is_active = models.BooleanField(default=True, help_text='Whether this payroll component is active and available for use')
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
        constraints = [
            models.UniqueConstraint(fields=['response', 'question'], name='uniq_hr_survey_answer_question')
        ]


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
    employee = models.ForeignKey('HREmployee', on_delete=models.PROTECT, related_name='reimbursement_claims')
    category = models.CharField(max_length=12, choices=Category.choices)
    expense_date = models.DateField()
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    currency = models.CharField(max_length=3, default='INR', help_text='Currency code (e.g., INR, USD, EUR)')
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


class HRLeaveEncashment(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_leave_encashments')
    employee = models.ForeignKey(HREmployee, on_delete=models.PROTECT, related_name='leave_encashments')
    year = models.PositiveSmallIntegerField()
    encashable_days = models.DecimalField(max_digits=7, decimal_places=2)
    rate_per_day = models.DecimalField(max_digits=12, decimal_places=2)
    total_amount = models.DecimalField(max_digits=12, decimal_places=2)
    status = models.CharField(max_length=20, default='PENDING')
    approved_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='hr_leave_encashments_approved')
    approved_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-year', '-created_at']
        indexes = [models.Index(fields=['tenant', 'employee', 'year'])]
        constraints = [models.UniqueConstraint(fields=['tenant', 'employee', 'year'], name='uniq_hr_leave_encashment_period')]


class HRShiftSwapRequest(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_shift_swap_requests')
    requested_by = models.ForeignKey(HREmployee, on_delete=models.PROTECT, related_name='hr_shift_swap_requests_created')
    assigned_to = models.ForeignKey(HREmployee, on_delete=models.PROTECT, related_name='hr_shift_swap_requests_assigned')
    shift_assignment = models.ForeignKey('HREmployeeShiftAssignment', on_delete=models.PROTECT, related_name='hr_shift_swap_requests')
    reason = models.CharField(max_length=1000, blank=True)
    status = models.CharField(max_length=12, default='PENDING')
    approved_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='hr_shift_swap_approvals')
    approved_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['tenant', 'status', 'created_at'])]


class HRHalfDayRequest(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='hr_half_day_requests')
    employee = models.ForeignKey(HREmployee, on_delete=models.PROTECT, related_name='hr_half_day_requests_created')
    date = models.DateField()
    half_day_type = models.CharField(max_length=10, choices=[('MORNING', 'Morning'), ('AFTERNOON', 'Afternoon')])
    reason = models.CharField(max_length=1000, blank=True)
    status = models.CharField(max_length=12, default='PENDING')
    approved_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='hr_half_day_approvals')
    approved_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['tenant', 'employee', 'date'])]


# --- Kriyo AI Memory and Agent Infrastructure ---

from django.contrib.contenttypes.models import ContentType
from django.contrib.contenttypes.fields import GenericForeignKey, GenericRelation


class KriyoAIMemory(models.Model):
    """Persistent, permission-scoped memory for Kriyo AI agents.

    Capabilities:
    - Conversation history
    - Employee-specific context
    - Department-specific context
    - Company policy knowledge
    - Previous HR requests
    - Historical decisions
    - Pending tasks
    - Context retrieval
    - Semantic search via vector store
    - Knowledge base management

    Vector search using PostgreSQL with pgvector where appropriate.
    Ensures employee-private information is never exposed to unauthorized users.
    Configurable memory retention and deletion controls.
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='kriyo_ai_memories')
    employee = models.ForeignKey('HREmployee', null=True, blank=True, on_delete=models.SET_NULL, related_name='ai_memories')
    department = models.ForeignKey('HRDepartment', null=True, blank=True, on_delete=models.SET_NULL, related_name='ai_memories')

    # Conversation context
    context_key = models.CharField(max_length=200, help_text='Unique key for the context (e.g., "leave_balance_query")')
    context_data = models.JSONField(default=dict, blank=True, help_text='Serialized context data (employee info, query params, etc.)')
    query_text = models.TextField(blank=True, help_text='Original natural language query')
    intent = models.CharField(max_length=100, blank=True, help_text='Detected intent category')
    entities = models.JSONField(default=dict, blank=True, help_text='Extracted entities (leave types, dates, employee IDs, etc.)')

    # Response and history
    response_summary = models.CharField(max_length=500, blank=True, help_text='Summary of the AI response')
    token_usage = models.PositiveIntegerField(default=0, help_text='Token count for this memory entry')
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField(null=True, blank=True, help_text='Auto-deletion timestamp')

    # Access control
    access_level = models.CharField(max_length=20, default='employee', choices=[
        ('employee', 'Employee'),
        ('manager', 'Department Manager'),
        ('hr_admin', 'HR Administrator'),
        ('platform_admin', 'Platform Super Admin'),
    ])
    is_active = models.BooleanField(default=True, help_text='Whether this memory entry is active')

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['tenant', 'employee', 'context_key']),
            models.Index(fields=['tenant', 'context_key', 'is_active']),
            models.Index(fields=['tenant', 'created_at']),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=['tenant', 'employee', 'context_key'], 
                name='uniq_kriyo_ai_memory_tenant_employee_context',
                condition=models.Q(is_active=True)
            )
        ]

    def __str__(self):
        return f'Kriyo AI Memory - {self.context_key} - {self.employee}'

    def soft_delete(self):
        """Soft delete the memory entry."""
        self.is_active = False
        self.save(update_fields=['is_active'])


class AIAgent(models.Model):
    """Individual AI agent definition.

    Each agent has:
    - Unique identifier
    - Agent name
    - Description
    - Instructions/system prompt
    - Authorized tools
    - Required permissions
    - Supported tasks
    - Execution status
    - Input/output validation
    - Error handling configuration
    - Execution history tracking
    - Audit logging
    - Token usage tracking
    - Configurable model provider
    """
    class TaskChoice(models.TextChoices):
        LEAVE_BALANCE = 'leave_balance', 'Check leave balance'
        APPLY_LEAVE = 'apply_leave', 'Apply for leave'
        VIEW_PAYSLIP = 'view_payslip', 'View payslip'
        REQUEST_LEAVE = 'request_leave', 'Request leave'
        CREATE_TICKET = 'create_ticket', 'Create HR ticket'
        VIEW_POLICY = 'view_policy', 'View company policy'
        CHECK_ATTENDANCE = 'check_attendance', 'Check attendance'

    class ModelProviderChoices(models.TextChoices):
        NVIDIA = 'nvidia', 'NVIDIA/API'
        GEMINI = 'gemini', 'Google Gemini'
        OPENAI = 'openai', 'OpenAI'
        LOCAL = 'local', 'Local/LLama'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='kriyo_ai_agents')
    agent_name = models.CharField(max_length=100, unique=True, help_text='Unique agent name within tenant')
    description = models.CharField(max_length=500, blank=True, help_text='Human-readable description of agent purpose')
    instructions = models.TextField(help_text='System prompt/instructions for the agent')

    # Agent configuration
    model_provider = models.CharField(
        max_length=20, choices=ModelProviderChoices.choices, default=ModelProviderChoices.NVIDIA
    )
    model_name = models.CharField(max_length=200, default='nvidia/nemotron-3-ultra-550b-a55b')
    temperature = models.FloatField(default=0.7)
    max_tokens = models.PositiveIntegerField(default=4000)
    max_steps = models.PositiveIntegerField(default=10)

    # Authorization
    authorized_tools = models.JSONField(default=list, help_text='List of tool names this agent can call')
    required_permissions = models.JSONField(default=list, help_text="Permissions such as hr.leave.view and hr.payroll.view")
    excluded_permissions = models.JSONField(default=list, help_text="Permissions to exclude, such as hr.employee.delete")

    # Execution control
    supported_tasks = models.JSONField(default=list, help_text='Task identifiers this agent can handle')
    execution_status = models.CharField(max_length=20, default='idle', choices=[
        ('idle', 'Idle'),
        ('active', 'Active'),
        ('busy', 'Busy'),
        ('error', 'Error'),
        ('paused', 'Paused'),
    ])
    require_human_approval = models.BooleanField(default=True, help_text='Whether agent decisions need human approval')
    auto_approve = models.BooleanField(default=False, help_text='Whether agent can act without human approval')

    # Input/Output validation
    input_schema = models.JSONField(default=dict, blank=True, help_text='JSON Schema for input validation')
    output_schema = models.JSONField(default=dict, blank=True, help_text='JSON Schema for output validation')

    # Audit and monitoring
    execution_history = models.JSONField(default=dict, blank=True, help_text='JSON string for execution logs')

    # Lifecycle
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='ai_agents_created')

    class Meta:
        ordering = ['agent_name']
        indexes = [
            models.Index(fields=['tenant', 'agent_name']),
            models.Index(fields=['tenant', 'execution_status']),
            models.Index(fields=['tenant', 'model_provider']),
        ]
        constraints = [
            models.UniqueConstraint(fields=['tenant', 'agent_name'], name='uniq_ai_agent_tenant_name'),
        ]

    def __str__(self):
        return f'{self.agent_name} (Tenant: {self.tenant})'


class AgentExecution(models.Model):
    """Execution history for AI agent actions.

    Tracks every AI agent execution for audit, monitoring, and error recovery.
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='kriyo_ai_executions')
    agent = models.ForeignKey(AIAgent, on_delete=models.PROTECT, related_name='executions')
    employee = models.ForeignKey('HREmployee', null=True, blank=True, on_delete=models.SET_NULL, related_name='ai_executions')

    # Execution details
    task_id = models.CharField(max_length=100, help_text='Unique task identifier')
    natural_language_input = models.TextField(help_text='The original user query')
    resolved_task = models.CharField(max_length=100, blank=True, help_text='The task that was executed')

    # Input/Output
    validated_input = models.JSONField(default=dict, blank=True)
    ai_output = models.JSONField(default=dict, blank=True)
    output_validated = models.BooleanField(default=False)

    # Status and monitoring
    status = models.CharField(max_length=20, default='pending', choices=[
        ('pending', 'Pending'),
        ('running', 'Running'),
        ('completed', 'Completed'),
        ('failed', 'Failed'),
        ('cancelled', 'Cancelled'),
    ])
    started_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    execution_time_seconds = models.PositiveIntegerField(null=True, blank=True)

    # Error handling
    error_message = models.TextField(blank=True)
    error_type = models.CharField(max_length=100, blank=True)
    retry_count = models.PositiveIntegerField(default=0)
    max_retries = models.PositiveIntegerField(default=3)

    # Approval tracking
    human_approved = models.BooleanField(default=False)
    requested_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='hr_ai_requests')
    approved_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='hr_ai_approvals')
    approval_id = models.UUIDField(null=True, blank=True)
    approval_timestamp = models.DateTimeField(null=True, blank=True)

    # Token usage
    input_tokens = models.PositiveIntegerField(default=0)
    output_tokens = models.PositiveIntegerField(default=0)
    total_tokens = models.PositiveIntegerField(default=0)

    # Audit
    audit_log_id = models.UUIDField(null=True, blank=True)
    notes = models.TextField(blank=True, help_text='Human notes on execution')

    class Meta:
        ordering = ['-started_at']
        indexes = [
            models.Index(fields=['tenant', 'agent', 'status']),
            models.Index(fields=['tenant', 'employee', 'started_at']),
            models.Index(fields=['tenant', 'status', 'started_at']),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=['tenant', 'agent', 'task_id'], 
                name='uniq_ai_execution_tenant_agent_task',
                condition=models.Q(status='completed')
            )
        ]

    def __str__(self):
        return f'AI Execution - {self.agent.agent_name} - {self.task_id}'


class KnowledgeBase(models.Model):
    """Knowledge base for Kriyo AI - company policies, procedures, FAQs.

    Stores company policies, procedures, FAQs, and regulatory information
    that AI agents can query for accurate responses.
    """
    class ContentTypeChoices(models.TextChoices):
        POLICY = 'policy', 'Company Policy'
        FAQ = 'faq', ' frequently asked questions'
        PROCEDURE = 'procedure', 'Procedure/Workflow'
        REGULATION = 'regulation', 'Regulatory Compliance'
        ANNOUNCEMENT = 'announcement', 'Company Announcement'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='kriyo_ai_knowledge')

    title = models.CharField(max_length=200, help_text='Knowledge base entry title')
    content = models.TextField(help_text='Full text content (will be embedded for semantic search)')
    content_type = models.CharField(max_length=20, choices=ContentTypeChoices.choices, default=ContentTypeChoices.POLICY)

    # Metadata
    version = models.CharField(max_length=20, default='1.0', help_text='Version of this knowledge entry')
    author = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='ai_knowledge_created')
    is_published = models.BooleanField(default=True, help_text='Whether this entry is available to AI agents')

    # Vector embedding reference (pgvector would store this as float[])
    embedding_index = models.CharField(max_length=64, blank=True, help_text='pgvector index name for semantic search')

    # Access control
    audience = models.CharField(max_length=20, default='all', choices=[
        ('all', 'All employees'),
        ('management', 'Management'),
        ('hr', 'HR team'),
        ('department', 'Specific department'),
    ])

    # Lifecycle
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-is_published', 'title']
        indexes = [
            models.Index(fields=['tenant', 'content_type', 'is_active']),
            models.Index(fields=['tenant', 'is_published', 'is_active']),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=['tenant', 'title'], 
                name='uniq_ai_knowledge_tenant_title'
            )
        ]

    def __str__(self):
        return f'KB: {self.title} ({self.get_content_type_display()})'


class AgentTool(models.Model):
    """Tool definitions that AI agents can call.

    Defines the tools (API calls, database queries, file operations, etc.)
    that AI agents are authorized to use, with safety checks and approval workflows.
    """
    class ToolTypeChoices(models.TextChoices):
        API_CALL = 'api_call', 'API Call'
        DATABASE_QUERY = 'db_query', 'Database Query'
        FILE_OPERATION = 'file_op', 'File Operation'
        EMAIL_SEND = 'email_send', 'Send Email'
        SMS_SEND = 'sms_send', 'Send SMS'
        VOICE_CALL = 'voice_call', 'Voice Call'
        CALENDAR = 'calendar', 'Calendar Operations'
        REPORT_GENERATION = 'report_gen', 'Report Generation'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='kriyo_ai_tools')

    tool_name = models.CharField(max_length=100, unique=True, help_text='Unique tool identifier within tenant')
    tool_type = models.CharField(max_length=20, choices=ToolTypeChoices.choices)
    description = models.CharField(max_length=500, help_text='Description of what this tool does')

    # Tool configuration
    endpoint_url = models.URLField(max_length=500, blank=True, help_text='API endpoint for external calls')
    request_schema = models.JSONField(default=dict, help_text='JSON Schema for request validation')
    response_schema = models.JSONField(default=dict, help_text='JSON Schema for response validation')

    # Permissions and access
    required_role = models.CharField(max_length=20, default='hr_admin', help_text='Minimum role required')
    tenant_scoped = models.BooleanField(default=True, help_text='Whether tool respects tenant isolation')

    # Safety
    requires_approval = models.BooleanField(default=False, help_text='Whether this tool requires human approval')
    is_safe = models.BooleanField(default=True, help_text='Whether tool is read-only/safe operation')
    is_active = models.BooleanField(default=True)

    # Lifecycle
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['tool_name']
        indexes = [
            models.Index(fields=['tenant', 'tool_type', 'is_active']),
            models.Index(fields=['tenant', 'is_active']),
        ]
        constraints = [
            models.UniqueConstraint(fields=['tenant', 'tool_name'], name='uniq_ai_tool_tenant_name'),
        ]

    def __str__(self):
        return f'{self.tool_name} ({self.get_tool_type_display()})'


from .integration_models import (KriyoConnectIntegration, KriyoConnectEmployeeSync, KriyoConnectDepartmentSync, KriyoConnectDesignationSync)
from .workflow_engine import (WorkflowDefinition, WorkflowNode, WorkflowConnection, WorkflowInstance, WorkflowExecutionLog, WorkflowEvent)
