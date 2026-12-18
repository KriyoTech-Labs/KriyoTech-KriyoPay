from django.db import migrations


FEATURES = (
    ('employee_management', 'Employee management', 'Manage employee profiles, departments, designations, assets, and HR documents.'),
    ('payroll_processing', 'Payroll processing', 'Manage payroll runs, salary components, declarations, and reimbursements.'),
    ('attendance_tracking', 'Attendance & time tracking', 'Manage attendance, shifts, timesheets, and overtime.'),
    ('performance_review', 'Performance & engagement', 'Manage reviews, goals, surveys, training, announcements, grievances, and helpdesk.'),
    ('leave_management', 'Leave & requests', 'Manage leave, comp-off, and employee loan requests.'),
    ('hr_reports', 'HR dashboard & reports', 'View the HR dashboard and summary reporting.'),
    ('onboarding', 'Employee onboarding', 'Manage employee onboarding plans and tasks.'),
    ('offboarding', 'Employee offboarding', 'Manage employee offboarding workflows.'),
    ('compensation_management', 'Compensation management', 'Manage employee compensation and salary structures.'),
    ('employee_self_service', 'Employee self-service', 'Allow employees to use their HR self-service workflows.'),
    ('recruitment_management', 'Recruitment', 'Manage job postings, candidates, interviews, applications, and offers.'),
)


def seed_hr_features(apps, schema_editor):
    Feature = apps.get_model('admin_console', 'Feature')
    for index, (key, name, description) in enumerate(FEATURES):
        Feature.objects.update_or_create(
            key=key,
            defaults={
                'name': name,
                'description': description,
                'solution_name': 'KriyoHR',
                'sort_order': 300 + index,
                'is_active': True,
            },
        )


class Migration(migrations.Migration):
    dependencies = [('admin_console', '0032_payment_kriyohr_price_revision')]
    operations = [migrations.RunPython(seed_hr_features, migrations.RunPython.noop)]
