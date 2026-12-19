from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from admin_console.models import Feature


HR_FEATURES = (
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


class Command(BaseCommand):
    help = 'Check the KriyoHR feature catalog. Use --repair to restore missing or inactive entries.'

    def add_arguments(self, parser):
        parser.add_argument('--repair', action='store_true', help='Restore catalog entries without changing company overrides or prices.')

    def handle(self, *args, **options):
        keys = [key for key, _, _ in HR_FEATURES]
        if options['repair']:
            with transaction.atomic():
                for index, (key, name, description) in enumerate(HR_FEATURES):
                    feature, _ = Feature.objects.get_or_create(
                        key=key, defaults={'name': name, 'description': description,
                                           'solution_name': 'KriyoHR', 'sort_order': 300 + index, 'is_active': True},
                    )
                    if feature.solution_name != 'KriyoHR' or not feature.is_active:
                        feature.solution_name = 'KriyoHR'
                        feature.is_active = True
                        feature.save(update_fields=['solution_name', 'is_active'])

        active = set(Feature.objects.filter(key__in=keys, is_active=True, solution_name='KriyoHR').values_list('key', flat=True))
        missing = [key for key in keys if key not in active]
        self.stdout.write(f'KriyoHR catalog: {len(active)}/{len(keys)} active')
        if missing:
            raise CommandError('Missing or inactive: ' + ', '.join(missing) + '. Run with --repair to restore.')
        self.stdout.write(self.style.SUCCESS('KriyoHR catalog is complete.'))
