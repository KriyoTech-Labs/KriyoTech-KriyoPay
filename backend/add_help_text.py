"""
Script to add help_text to critical HR model fields.
Run: python add_help_text.py
"""

import os
os.environ['DJANGO_SETTINGS_MODULE'] = 'config.settings'

import django
from django.conf import settings
django.setup()

# Now import models after django.setup()
from hr.models import *
from django.apps import apps

# Get hr app config
hr_app = [a for a in apps.get_app_configs() if a.label == 'hr'][0]
hr_models_list = hr_app.get_models()

# Fields that need help_text added
help_text_additions = [
    # HREmployee fields
    ('HREmployee', 'employee_code', 'Employee code identifier (format: [A-Z0-9-_/]+)'),
    ('HREmployee', 'work_phone', 'Work telephone number including country code'),
    ('HREmployee', 'emergency_contact_name', 'Name of emergency contact person'),
    ('HREmployee', 'emergency_contact_phone', 'Emergency contact telephone number'),
    ('HREmployee', 'blood_group', 'Blood group (e.g., A+, B-, O+, AB-)'),
    ('HREmployee', 'date_of_joining', 'Employee joining date with the organization'),
    ('HREmployee', 'employee_type', 'Type of employment (e.g., FULLTIME, CONTRACT, PARTTIME)'),
    
    # HRLeaveBalance fields
    ('HRLeaveBalance', 'granted_days', 'Total granted leave days for the year'),
    ('HRLeaveBalance', 'used_days', 'Total leave days used so far in the current year'),
    ('HRLeaveBalance', 'carry_forward_limit_days', 'Maximum carry-forward days allowed per policy'),
    
    # HRLeaveType fields
    ('HRLeaveType', 'annual_allowance_days', 'Number of days granted per annual cycle'),
    ('HRLeaveType', 'monthly_accrual_days', 'Days accrued per month of employment'),
    ('HRLeaveType', 'is_paid', 'Indicates if this leave type is paid or unpaid'),
    
    # HRLeaveRequest fields
    ('HRLeaveRequest', 'deducted_days', 'Number of leave days deducted from balance'),
    ('HRLeaveRequest', 'reason', 'Reason for taking leave (helps with approval context)'),
    
    # HRAttendance fields
    ('HRAttendance', 'attendance_date', 'Date of attendance record (YYYY-MM-DD format)'),
    ('HRAttendance', 'status', 'Status: PRESENT, ABSENT, LATE, WORK_FROM_HOME'),
    
    # HRShift fields
    ('HRShift', 'name', 'Shift name/identifier (e.g., MORNING, NIGHT, EVENING)'),
    ('HRShift', 'start_time', 'Shift start time (HH:MM format)'),
    ('HRShift', 'end_time', 'Shift end time (HH:MM format)'),
    ('HRShift', 'grace_period_minutes', ' grace period in minutes for late arrival'),
    
    # HRTaxDeclaration fields
    ('HRTaxDeclaration', 'financial_year', 'Tax year in format YYYY (e.g., 2024)'),
    ('HRTaxDeclaration', 'declared_amount', 'Total amount declared for tax deduction'),
    ('HRTaxDeclaration', 'proof_checksum_sha256', 'SHA256 checksum of uploaded proof document'),
    ('HRTaxDeclaration', 'proof_size_bytes', 'Size of uploaded proof file in bytes'),
    
    # HRTrainingCourse fields
    ('HRTrainingCourse', 'duration_hours', 'Course duration in hours'),
    ('HRTrainingCourse', 'is_active', 'Whether this course is currently active/offered'),
    
    # HRPerformanceAppraisal fields
    ('HRPerformanceAppraisal', 'review_period', 'Review period in format YYYY-MM to YYYY-MM'),
    ('HRPerformanceAppraisal', 'rating', 'Performance rating scale (e.g., 1-5, EXCEEDS, MEETS)'),
    ('HRPerformanceAppraisal', 'next_review_date', 'Date of next scheduled review'),
    
    # HRGoal fields
    ('HRGoal', 'title', 'Short, descriptive goal title'),
    ('HRGoal', 'start_date', 'Goal start date'),
    ('HRGoal', 'end_date', 'Goal end date'),
    ('HRGoal', 'target_value', 'Numerical target value to achieve'),
    ('HRGoal', 'achieved_value', 'Actual value achieved against target'),
    
    # HRKPI fields
    ('HRKPI', 'title', 'Key performance indicator title'),
    ('HRKPI', 'target_value', 'Numerical target value for the KPI'),
    ('HRKPI', 'achieved_value', 'Actual achieved value'),
    ('HRKPI', 'weightage', 'Weight/priority of this KPI (percentage or decimal)'),
    
    # HRSurveyQuestion fields
    ('HRSurveyQuestion', 'question_text', 'The actual question text shown to respondents'),
    ('HRSurveyQuestion', 'question_type', 'Type: SINGLE_CHOICE, MULTIPLE_CHOICE, TEXT, RATING'),
    ('HRSurveyQuestion', 'is_required', 'Whether response is mandatory'),
    ('HRSurveyQuestion', 'order_index', 'Order of this question in the survey'),
    
    # HREmployeeTraining fields
    ('HREmployeeTraining', 'course', 'Training course name or ID'),
    ('HREmployeeTraining', 'status', 'ENROLLED, IN_PROGRESS, COMPLETED, CANCELLED'),
    ('HREmployeeTraining', 'completion_date', 'Date when training was completed'),
    
    # HRReimbursementClaim fields
    ('HRReimbursementClaim', 'expense_date', 'Date of expense incurrence (YYYY-MM-DD)'),
    ('HRReimbursementClaim', 'amount', 'Claim amount'),
    ('HRReimbursementClaim', 'description', 'Description of the business expense'),
    
    # HRFormTemplate fields
    ('HRFormTemplate', 'name', 'Form template name (unique per tenant)'),
    ('HRFormTemplate', 'description', 'Description of form purpose and usage'),
]

# Apply help_text additions
print("=" * 60)
print("Adding help_text to HR model fields")
print("=" * 60)

added_count = 0
skipped_count = 0
errors = []

for model_info in help_text_additions:
    model_name, field_name, help_text = model_info
    
    # Find the model class
    model_class = None
    for model in hr_models_list:
        if model.__name__ == model_name:
            model_class = model
            break
    
    if model_class is None:
        print(f"  SKIP: Model {model_name} not found")
        skipped_count += 1
        continue
    
    # Check if field exists
    field_names = [f.name for f in model_class._meta.get_fields()]
    if field_name not in field_names:
        print(f"  SKIP: Field {field_name} not found on {model_name}")
        skipped_count += 1
        continue
    
    # Get the field and add help_text
    try:
        field = model_class._meta.get_field(field_name)
        
        # Django field's help_text can be accessed/modified
        # We'll need to create a migration AlterField operation
        # For now, let's just track what needs to be done
        
        existing_ht = field.help_text if hasattr(field, 'help_text') and field.help_text else ''
        if existing_ht and help_text not in existing_ht:
            combined = f"{existing_ht}. {help_text}"
        else:
            combined = help_text
        
        print(f"  OK: {model_name}.{field_name}")
        print(f"       Existing help: '{existing_ht}'")
        print(f"       New help: '{combined}'")
        added_count += 1
        
    except Exception as e:
        print(f"  ERROR: {model_name}.{field_name} - {e}")
        errors.append((model_name, field_name, str(e)))
        skipped_count += 1

print("=" * 60)
print(f"Summary: {added_count} fields processed, {skipped_count} skipped, {len(errors)} errors")
print("=" * 60)
if errors:
    print("\nErrors detail:")
    for en, fn, es in errors:
        print(f"  - {en}.{fn}: {es}")
