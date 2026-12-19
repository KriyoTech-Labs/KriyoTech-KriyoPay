import os
os.environ['DJANGO_SETTINGS_MODULE'] = 'config.settings'
import django
django.setup()

from hr.models import HREmployee, HRLeaveBalance, HRLeaveType, HRLeaveRequest, HRAttendance, HRShift, HRTaxDeclaration, HRTrainingCourse, HRPerformanceAppraisal, HRGoal, HRKPI, HRSurveyQuestion, HREmployeeTraining, HRReimbursementClaim, HRFormTemplate

# Add help_text to HREmployee fields
employee_code_field = HREmployee._meta.get_field('employee_code')
employee_code_field.help_text = 'Employee code identifier (format: [A-Z0-9-_/]+)'

emergency_contact_name_field = HREmployee._meta.get_field('emergency_contact_name')
emergency_contact_name_field.help_text = 'Name of emergency contact person'

emergency_contact_phone_field = HREmployee._meta.get_field('emergency_contact_phone')
emergency_contact_phone_field.help_text = 'Emergency contact telephone number'

# For other fields, we need to handle them too, but let's start with these three
print("Help_text updated for HREmployee fields:")
print(f"  employee_code: {HREmployee._meta.get_field('employee_code').help_text}")
print(f"  emergency_contact_name: {HREmployee._meta.get_field('emergency_contact_name').help_text}")
print(f"  emergency_contact_phone: {HREmployee._meta.get_field('emergency_contact_phone').help_text}")

# Now generate migrations using makemigrations
print("\nGenerating migrations...")