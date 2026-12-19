"""
Employee Self-Service Portal Views.
Provides employees with self-service functionality for leave, payslips, and profile management.
"""

from django.shortcuts import render, get_object_or_404, redirect
from django.contrib.auth.decorators import login_required
from django.contrib import messages
from django.db.models import Q, Count, Sum, Avg
from datetime import datetime, timedelta

from hr.models import (
    HREmployee, HRLeaveBalance, HRLeaveType, HRLeaveRequest,
    HRAttendance, HRPayrollRun, HRPayrollStatement, HRPayrollComponent
)


@login_required
def employee_dashboard(request):
    """
    Employee dashboard showing overview of entitlements and recent activity.
    """
    employee = request.user.hr_employee_profile  # Assuming user HR relation
    
    # Leave balances
    leave_balances = HRLeaveBalance.objects.filter(
        employee=employee
    ).select_related('leave_type', 'year')
    
    # Recent leave requests
    leave_requests = HRLeaveRequest.objects.filter(
        employee=employee
    ).order_by('-created_at')[:10]
    
    # Recent attendance
    recent_attendance = HRAttendance.objects.filter(
        employee=employee
    ).order_by('-attendance_date')[:10]
    
    # Recent payroll statements
    payroll_statements = HRPayrollStatement.objects.filter(
        employee=employee
    ).order_by('-payroll_run__period_year', '-payroll_run__period_month')[:6]
    
    context = {
        'employee': employee,
        'leave_balances': leave_balances,
        'leave_requests': leave_requests,
        'recent_attendance': recent_attendance,
        'payroll_statements': payroll_statements,
    }
    
    return render(request, 'hr/employee_dashboard.html', context)


@login_required
def leave_request_list(request):
    """
    List of employee's leave requests.
    """
    employee = request.user.hr_employee_profile
    
    leave_requests = HRLeaveRequest.objects.filter(
        employee=employee
    ).order_by('-created_at')
    
    context = {
        'leave_requests': leave_requests,
    }
    
    return render(request, 'hr/leave_request_list.html', context)


@login_required
def leave_request_create(request):
    """
    Create a new leave request.
    """
    from hr.forms import HRLeaveRequestForm  # Assuming form exists
    
    employee = request.user.hr_employee_profile
    
    if request.method == 'POST':
        form = HRLeaveRequestForm(request.POST)
        if form.is_valid():
            leave_request = form.save(commit=False)
            leave_request.employee = employee
            leave_request.save()
            messages.success(request, 'Leave request submitted successfully.')
            return redirect('employee_leave_request_list')
    else:
        form = HRLeaveRequestForm()
    
    context = {
        'form': form,
    }
    
    return render(request, 'hr/leave_request_form.html', context)


@login_required
def payslip_download(request, payroll_id):
    """
    Download payslip for a specific payroll period.
    """
    employee = request.user.hr_employee_profile
    payroll_statement = get_object_or_404(
        HRPayrollStatement,
        employee=employee,
        payroll_run__period_id=payroll_id
    )
    
    # In a real implementation, this would serve the PDF file
    # For now, just show the payslip details
    context = {
        'payslip': payroll_statement,
    }
    
    return render(request, 'hr/payslip_download.html', context)


@login_required
def profile_update(request):
    """
    Employee profile update view.
    """
    employee = request.user.hr_employee_profile
    
    if request.method == 'POST':
        # Update employee fields
        employee.first_name = request.POST.get('first_name', employee.first_name)
        employee.last_name = request.POST.get('last_name', employee.last_name)
        employee.bank_name = request.POST.get('bank_name', employee.bank_name)
        employee.bank_account_number = request.POST.get('bank_account_number', employee.bank_account_number)
        employee.save()
        messages.success(request, 'Profile updated successfully.')
        return redirect('employee_dashboard')
    
    context = {
        'employee': employee,
    }
    
    return render(request, 'hr/profile_update.html', context)


@login_required
def view_payslips(request):
    """
    List of employee's payslips.
    """
    employee = request.user.hr_employee_profile
    
    payroll_statements = HRPayrollStatement.objects.filter(
        employee=employee
    ).order_by('-payroll_run__period_year', '-payroll_run__period_month')
    
    context = {
        'payroll_statements': payroll_statements,
    }
    
    return render(request, 'hr/payslip_list.html', context)