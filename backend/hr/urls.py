"""
URL patterns for the employee self-service portal.
"""

from django.urls import path
from hr.views import (
    employee_dashboard,
    leave_request_list,
    leave_request_create,
    payslip_download,
    profile_update,
    view_payslips,
)

app_name = 'hr_self_service'

urlpatterns = [
    # Dashboard
    path('', employee_dashboard, name='dashboard'),
    
    # Leave requests
    path('leave-requests/', leave_request_list, name='leave_request_list'),
    path('leave-requests/create/', leave_request_create, name='leave_request_create'),
    
    # Payslips
    path('payslips/', view_payslips, name='payslips_list'),
    path('payslips/<int:payroll_id>/', payslip_download, name='payslip_download'),
    
    # Profile
    path('profile/update/', profile_update, name='profile_update'),
]