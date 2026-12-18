import json
from datetime import date, datetime
from decimal import Decimal, ROUND_HALF_UP
from django.utils import timezone


def calculate_payroll_for_employee(employee, period_month, period_year, config=None):
    """
    Calculate payroll for a single employee for a given period.
    
    Returns a dict with:
    - base_salary
    - gross_earnings
    - total_deductions
    - total_tax
    - net_pay
    - workdays_in_period
    - eligible_workdays
    - attendance_days
    - paid_leave_days
    - credited_days
    - component_snapshot (dict of component amounts)
    - leave_deduction_days
    - statutory_deductions (dict of EPF, ESI, PT, TDS)
    """
    
    # Get the pay period
    period_start = date(period_year, period_month, 1)
    if period_month == 12:
        period_end = date(period_year + 1, 1, 1) - timedelta(days=1)
    else:
        period_end = date(period_year, period_month + 1, 1) - timedelta(days=1)
    
    # Get statutory configuration
    if config is None:
        from backend.hr.models import HRStatutoryConfiguration
        config = HRStatutoryConfiguration.objects.filter(tenant=employee.tenant).first() or \
                  HRStatutoryConfiguration.objects.filter()  # default empty config
    
    # Default config if none exists
    if not config:
        config = type('Config', (), {
            'epf_status': 'NOT_APPLICABLE',
            'epf_wage_threshold': Decimal('15000'),
            'epf_employee_contribution_rate': Decimal('12.00'),
            'epf_employer_contribution_rate': Decimal('12.00'),
            'es_status': 'NOT_APPLICABLE',
            'es_salary_threshold': Decimal('21000'),
            'es_employee_contribution_rate': Decimal('1.75'),
            'es_employer_contribution_rate': Decimal('4.75'),
            'pt_status': 'NOT_APPLICABLE',
            'pt_threshold': Decimal('15000'),
            'pt_professional_tax_rate': Decimal('0.00'),
            'tds_type': 'OLD_REGIME',
            'tds_base_salary_threshold': Decimal('15000'),
            'tds_old_regime_slabs': {},
            'tds_new_regime_slabs': {},
            'tds_surcharge_percentage': Decimal('0.00'),
            'gratuity_eligibility_years': 5,
            'gratuity_rate': Decimal('15.00'),
            'bonus_eligibility_months': 12,
            'bonus_percentage': Decimal('8.33'),
            'currency': 'INR',
        })()
    
    # Get salary components for this employee
    components = HRPayrollComponentAssignment.objects.filter(
        tenant=employee.tenant,
        employee=employee,
        is_active=True
    ).select_related('component')
    
    # Organize components by category
    earnings = Decimal('0.00')
    deductions = Decimal('0.00')
    component_snapshot = {}
    
    for assignment in components:
        comp_name = assignment.component.name
        amount = assignment.amount
        
        # If percentage-based, calculate from base
        if assignment.is_percentage and assignment.component.category == HRPayrollComponent.ComponentCategory.BASIC:
            # Get basic salary component
            basic_assignment = HRPayrollComponentAssignment.objects.filter(
                tenant=employee.tenant,
                employee=employee,
                component__category=HRPayrollComponent.ComponentCategory.BASIC,
                is_active=True
            ).first()
            if basic_assignment:
                base_salary = basic_assignment.amount
                amount = round(base_salary * (amount / Decimal('100')), 2)
        
        component_snapshot[comp_name] = float(amount)
        
        if assignment.component.category in [
            HRPayrollComponent.ComponentCategory.EARNING,
            HRPayrollComponent.ComponentCategory.BASIC,
            HRPayrollComponent.ComponentCategory.HRA,
            HRPayrollComponent.ComponentCategory.DA,
            HRPayrollComponent.ComponentCategory.CONVEYANCE,
            HRPayrollComponent.ComponentCategory.MEDICAL,
            HRPayrollComponent.ComponentCategory.SPECIAL,
            HRPayrollComponent.ComponentCategory.BONUS,
            HRPayrollComponent.ComponentCategory.INCENTIVE,
            HRPayrollComponent.ComponentCategory.OT,
        ]:
            earnings += amount
        else:
            deductions += amount
    
    # Get base salary (usually the BASIC component)
    basic_assignment = HRPayrollComponentAssignment.objects.filter(
        tenant=employee.tenant,
        employee=employee,
        component__category=HRPayrollComponent.ComponentCategory.BASIC,
        is_active=True
    ).first()
    
    base_salary = basic_assignment.amount if basic_assignment else Decimal('0.00')
    
    # Calculate attendance and leave deduction
    from backend.hr.models import HRAttendance, HRLeaveRequest
    
    attendance_days = HRAttendance.objects.filter(
        tenant=employee.tenant,
        employee=employee,
        attendance_date__gte=period_start,
        attendance_date__lte=period_end,
        status=HRAttendance.Status.PRESENT
    ).count()
    
    # Count WO days (weekly off - assuming Sunday is day 0)
    from datetime import timedelta
    total_days_in_period = (period_end - period_start).days + 1
    weekly_off_days = 0
    current_date = period_start
    while current_date <= period_end:
        if current_date.weekday() == 6:  # Sunday
            weekly_off_days += 1
        current_date += timedelta(days=1)
    
    # Get leave requests for the period
    leave_requests = HRLeaveRequest.objects.filter(
        tenant=employee.tenant,
        employee=employee,
        status=HRLeaveRequest.Status.APPROVED,
        start_date__lte=period_end,
        end_date__gte=period_start,
    )
    
    total_leave_days = Decimal('0.00')
    paid_leave_days = Decimal('0.00')
    
    for lr in leave_requests:
        # Calculate overlapping days
        overlap_start = max(lr.start_date, period_start)
        overlap_end = min(lr.end_date, period_end)
        if overlap_start <= overlap_end:
            days = (overlap_end - overlap_start).days + 1
            total_leave_days += Decimal(str(days))
            # Check if leave type is paid
            lr_leave_type = lr.leave_type
            if lr_leave_type and lr_leave_type.is_paid:
                paid_leave_days += Decimal(str(days))
    
    # Calculate leave deduction from salary
    leave_deduction_days = total_leave_days  # Days to deduct
    
    # Calculate eligible workdays (total days - weekly off - leave days)
    eligible_workdays = Decimal(str(total_days_in_period)) - Decimal(str(weekly_off_days)) - leave_deduction_days
    
    # Gross earnings (already calculated from components)
    gross_earnings = earnings
    
    # Calculate deductions
    total_deductions = deductions  # From components
    
    # statutory deductions
    statutory_deductions = {
        'epf': Decimal('0.00'),
        'esi': Decimal('0.00'),
        'pt': Decimal('0.00'),
        'tds': Decimal('0.00'),
    }
    
    # EPF Calculation
    if config.epf_status == 'APPLICABLE' and base_salary > config.epf_wage_threshold:
        epf_employee_contrib = round(base_salary * (config.epf_employee_contribution_rate / Decimal('100')), 2)
        epf_employer_contrib = round(base_salary * (config.epf_employer_contribution_rate / Decimal('100')), 2)
        statutory_deductions['epf'] = epf_employee_contrib
        # Employer contribution is not deducted from employee salary
    
    # ESI Calculation
    if config.es_status == 'APPLICABLE' and base_salary < config.es_salary_threshold:
        es_employee_contrib = round(base_salary * (config.es_employee_contribution_rate / Decimal('100')), 2)
        statutory_deductions['esi'] = es_employee_contrib
    
    # Professional Tax Calculation
    if config.pt_status == 'APPLICABLE':
        taxable_salary = base_salary - statutory_deductions['epf'] - statutory_deductions['esi']
        if config.pt_professional_tax_rate > 0:
            pt_amount = round(taxable_salary * (config.pt_professional_tax_rate / Decimal('100')), 2)
        else:
            # Slab-based calculation (simplified)
            if taxable_salary > 21000:
                pt_amount = Decimal('200.00')  # Example slab
            elif taxable_salary > 15000:
                pt_amount = Decimal('100.00')  # Example slab
            else:
                pt_amount = Decimal('0.00')
        statutory_deductions['pt'] = pt_amount
    
    # TDS Calculation
    if config.tds_type == 'OLD_REGIME':
        taxable_salary = base_salary - statutory_deductions['epf'] - statutory_deductions['esi'] - statutory_deductions['pt']
        # Simplified old regime slab calculation
        tax = Decimal('0.00')
        slabs = config.tds_old_regime_slabs or {
            '2.5': 0,  # up to 2.5L tax-free
            '5': 0.05,  # 2.5L-5L
            '10': 0.10,  # 5L-10L
            '15': 0.15,  # 10L-15L
        }
        # Very simplified: if taxable > 5L, apply 5% on amount above 2.5L
        if taxable_salary > Decimal('250000'):
            tax = round((taxable_salary - Decimal('250000')) * Decimal('0.05'), 2)
        # Add surcharge
        if tax > Decimal('1000000'):
            tax = round(tax * (Decimal('1.00') + config.tds_surcharge_percentage / Decimal('100')), 2)
        statutory_deductions['tds'] = tax
    
    elif config.tds_type == 'NEW_REGIME':
        taxable_salary = base_salary - statutory_deductions['epf'] - statutory_deductions['esi'] - statutory_deductions['pt']
        # New regime slabs (simplified)
        tax = Decimal('0.00')
        new_slabs = config.tds_new_regime_slabs or {
            '3': 0,    # up to 3L tax-free
            '6': 0.05,  # 3L-6L
            '9': 0.10,  # 6L-9L
            '12': 0.15,  # 9L-12L
            '15': 0.20,  # 12L-15L
            'above': 0.30,  # above 15L
        }
        # Simplified new regime calculation
        if taxable_salary <= Decimal('300000'):
            tax = Decimal('0.00')
        elif taxable_salary <= Decimal('600000'):
            tax = round((taxable_salary - Decimal('300000')) * Decimal('0.05'), 2)
        elif taxable_salary <= Decimal('900000'):
            tax = round(Decimal('15000') + (taxable_salary - Decimal('600000')) * Decimal('0.10'), 2)
        elif taxable_salary <= Decimal('1200000'):
            tax = round(Decimal('45000') + (taxable_salary - Decimal('900000')) * Decimal('0.15'), 2)
        elif taxable_salary <= Decimal('1500000'):
            tax = round(Decimal('90000') + (taxable_salary - Decimal('1200000')) * Decimal('0.20'), 2)
        else:
            tax = round(Decimal('150000') + (taxable_salary - Decimal('1500000')) * Decimal('0.30'), 2)
        
        # Add surcharge
        if tax > Decimal('1000000'):
            tax = round(tax * (Decimal('1.00') + config.tds_surcharge_percentage / Decimal('100')), 2)
        
        statutory_deductions['tds'] = tax
    
    # Calculate net pay
    total_deductions = deductions + sum(statutory_deductions.values())
    net_pay = gross_earnings - total_deductions
    
    # Round all values to 2 decimal places
    gross_earnings = gross_earnings.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
    total_deductions = total_deductions.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
    total_tax = sum(statutory_deductions.values()).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
    net_pay = net_pay.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
    base_salary = base_salary.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
    epf_employee_contrib = statutory_deductions.get('epf', Decimal('0.00')).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
    esi_employee_contrib = statutory_deductions.get('esi', Decimal('0.00')).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
    pt_amount = statutory_deductions.get('pt', Decimal('0.00')).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
    tds_amount = statutory_deductions.get('tds', Decimal('0.00')).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
    
    workdays_in_period = total_days_in_period - weekly_off_days  # Approximate
    eligible_workdays = eligible_workdays.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
    
    return {
        'base_salary': base_salary,
        'gross_earnings': gross_earnings,
        'total_deductions': total_deductions,
        'total_tax': total_tax,
        'net_pay': net_pay,
        'workdays_in_period': workdays_in_period,
        'eligible_workdays': eligible_workdays,
        'attendance_days': attendance_days,
        'paid_leave_days': paid_leave_days.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP),
        'component_snapshot': component_snapshot,
        'leave_deduction_days': leave_deduction_days.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP),
        'statutory_deductions': {
            'epf': epf_employee_contrib,
            'esi': esi_employee_contrib,
            'pt': pt_amount,
            'tds': tds_amount,
        },
    }