import os
os.environ['DJANGO_SETTINGS_MODULE'] = 'config.settings'
import django
django.setup()

from hr.models import HRPayrollRun, HRPayrollStatement

# Check HRPayrollRun fields
print("HRPayrollRun help_text check:")
fields = ['period_month', 'period_year', 'currency', 'status', 'employee_count',
          'total_base_salary', 'total_earnings', 'total_deductions', 'total_tax', 
          'total_net_pay', 'calculation_basis', 'payroll_config_id']
for f in fields:
    field = HRPayrollRun._meta.get_field(f)
    ht = field.help_text
    if ht:
        print('  YES ' + f + ': ' + ht)
    else:
        print('  NOOO ' + f)

print()

# Check HRPayrollStatement fields
print("HRPayrollStatement help_text check:")
from hr.models import HRPayrollStatement
fields = ['employee_code_snapshot', 'employee_name_snapshot', 'base_salary', 
          'gross_earnings', 'total_deductions', 'total_tax', 'net_pay',
          'workdays_in_period', 'eligible_workdays', 'attendance_days',
          'paid_leave_days', 'credited_days', 'component_snapshot',
          'leave_deduction_days', 'statutory_deductions']
for f in fields:
    field = HRPayrollStatement._meta.get_field(f)
    ht = field.help_text
    if ht:
        print('  YES ' + f + ': ' + ht)
    else:
        print('  NOOO ' + f)
