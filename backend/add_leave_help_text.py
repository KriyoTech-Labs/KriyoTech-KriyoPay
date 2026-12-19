"""
Add help_text to HRLeaveType and other HR model fields.
Following the proven pattern from Phase 1 & 2.
"""

import os
os.environ['DJANGO_SETTINGS_MODULE'] = 'config.settings'
import django
from django.conf import settings
django.setup()

from hr.models import *
from django.apps import apps

# Get hr app config
hr_app = [a for a in apps.get_app_configs() if a.label == 'hr'][0]
hr_models_list = hr_app.get_models()

# Fields needing help_text - focused on HRLeaveType and other key models
help_text_additions = [
    # HRLeaveType fields (all fields)
    ('HRLeaveType', 'name', 'Leave type name (e.g., Casual, Sick, Annual, Maternity, Paternity)'),
    ('HRLeaveType', 'description', 'Description of the leave type and usage rules'),
    ('HRLeaveType', 'is_paid', 'Whether this leave type is paid or unpaid'),
    ('HRLeaveType', 'annual_allowance_days', 'Number of days granted per annual cycle'),
    ('HRLeaveType', 'monthly_accrual_days', 'Days accrued per month of employment'),
    ('HRLeaveType', 'carry_forward_limit_days', 'Maximum carry-forward days allowed per company policy'),
    
    # HRLeaveRequest fields
    ('HRLeaveRequest', 'leave_type', 'Type of leave being requested'),
    ('HRLeaveRequest', 'start_date', 'Leave start date (YYYY-MM-DD format)'),
    ('HRLeaveRequest', 'end_date', 'Leave end date (YYYY-MM-DD format)'),
    ('HRLeaveRequest', 'status', 'Status: PENDING, APPROVED, REJECTED, CANCELLED'),
    ('HRLeaveRequest', 'deducted_days', 'Number of leave days deducted from balance'),
    ('HRLeaveRequest', 'reason', 'Reason for taking leave (helps with approval context)'),
    ('HRLeaveRequest', 'decided_by', 'Who decided on this request'),
    ('HRLeaveRequest', 'decided_at', 'When the decision was made'),
    
    # HRAttendance fields
    ('HRAttendance', 'attendance_date', 'Date of attendance record (YYYY-MM-DD)'),
    ('HRAttendance', 'status', 'Status: PRESENT, ABSENT, LATE, WORK_FROM_HOME, HALF_DAY'),
    ('HRAttendance', 'check_in_at', 'Check-in time (HH:MM 24-hour format)'),
    ('HRAttendance', 'check_out_at', 'Check-out time (HH:MM 24-hour format)'),
    ('HRAttendance', 'notes', 'Additional notes about the attendance record'),
    
    # HRShift fields
    ('HRShift', 'name', 'Shift name/identifier (e.g., MORNING, NIGHT, EVENING)'),
    ('HRShift', 'start_time', 'Shift start time (HH:MM 24-hour format)'),
    ('HRShift', 'end_time', 'Shift end time (HH:MM 24-hour format)'),
    ('HRShift', 'grace_period_minutes', 'Grace period in minutes for late arrival'),
    ('HRShift', 'is_active', 'Whether this shift is currently active'),
    ('HRShift', 'description', 'Description of shift pattern and responsibilities'),
]

# Group by model
from collections import defaultdict
model_fields = defaultdict(list)
for model_name, field_name, help_text in help_text_additions:
    model_fields[model_name].append((field_name, help_text))

# Process each model
print("=" * 70)
print("Adding help_text to HR Leave & Attendance models")
print("=" * 70)

total_added = 0
total_skipped = 0
total_errors = 0
migration_count = 0

for model_name, fields in model_fields.items():
    # Find the model class
    model_class = None
    for model in hr_models_list:
        if model.__name__ == model_name:
            model_class = model
            break
    
    if model_class is None:
        print(f"WARNING: Model {model_name} not found, skipping")
        total_skipped += len(fields)
        continue
    
    added_for_model = 0
    skipped_for_model = 0
    errors_for_model = 0
    
    for field_name, help_text in fields:
        # Check if field exists
        field_names = [f.name for f in model_class._meta.get_fields()]
        if field_name not in field_names:
            print(f"  SKIP: {model_name}.{field_name} not found")
            skipped_for_model += 1
            total_skipped += 1
            continue
        
        try:
            field = model_class._meta.get_field(field_name)
            existing_ht = field.help_text if field.help_text else ''
            if existing_ht and help_text not in existing_ht:
                combined_help = f"{existing_ht}. {help_text}"
            else:
                combined_help = help_text
            
            # Set help_text in memory
            field.help_text = combined_help
            print(f"  OK: {model_name}.{field_name}")
            added_for_model += 1
            total_added += 1
            
        except Exception as e:
            print(f"  ERROR: {model_name}.{field_name} - {e}")
            errors_for_model += 1
            total_errors += 1
    
    if added_for_model > 0:
        print(f"  Model {model_name}: {added_for_model} help_text additions")
        migration_count += 1

print("=" * 70)
print(f"Summary: {total_added} fields processed, {total_skipped} skipped, {total_errors} errors")
print(f"Models with changes: {migration_count}")
print("=" * 70)
print()
print("To apply help_text changes, run:")
print("  python manage.py makemigrations hr")
print("  python manage.py migrate hr")
