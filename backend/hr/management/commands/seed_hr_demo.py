"""Populate the reserved synthetic demo workspace with HR examples."""
import uuid
from datetime import datetime, time, timedelta
from decimal import Decimal

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from accounts.models import Membership
from hr import models as hr


class Command(BaseCommand):
    help = "Add synthetic HR examples to the kriyo-demo owner workspace."

    @transaction.atomic
    def handle(self, *args, **options):
        memberships = list(Membership.objects.select_related('tenant', 'user').filter(
            user__email__iexact='owner@kriyopay.demo', role='OWNER', is_active=True,
            tenant__workspace_key='kriyo-demo', tenant__is_deleted=False,
        ))
        if len(memberships) != 1:
            raise CommandError('Expected one active demo owner membership.')
        owner = memberships[0].user
        tenant = memberships[0].tenant
        if not (tenant.settings or {}).get('synthetic_data') or not (tenant.settings or {}).get('demo_workspace'):
            raise CommandError('The workspace must be marked as synthetic demo data.')

        created = {}

        def record(model, key, **values):
            pk = uuid.uuid5(uuid.NAMESPACE_URL, f'kriyo-hr-demo/{tenant.pk}/{model.__name__}/{key}')
            obj, is_new = model.objects.get_or_create(pk=pk, tenant=tenant, defaults=values)
            if is_new:
                created[model.__name__] = created.get(model.__name__, 0) + 1
            return obj

        today = timezone.localdate()
        departments = {}
        for name in ['People Operations', 'Engineering', 'Finance', 'Operations', 'Sales']:
            departments[name] = record(hr.HRDepartment, name, name=f'Demo {name}')
        roles = ['HR Manager', 'Software Engineer', 'Finance Analyst', 'Operations Lead', 'Sales Executive']
        designations = [record(hr.HRDesignation, role, name=f'Demo {role}') for role in roles]
        names = [
            ('Demo', 'Owner', 0), ('Aarav', 'Mehta', 1), ('Diya', 'Shah', 2),
            ('Kabir', 'Rao', 3), ('Meera', 'Kapoor', 4), ('Rohan', 'Sen', 1),
            ('Ananya', 'Iyer', 0), ('Vivek', 'Nair', 3), ('Priya', 'Das', 2),
            ('Neha', 'Joshi', 4), ('Aditya', 'Bose', 1), ('Tara', 'Reddy', 3),
        ]
        dept_names = list(departments)
        employees = []
        for i, (first, last, role) in enumerate(names):
            dept = departments[dept_names[role]]
            employee = record(
                hr.HREmployee, f'employee-{i}', employee_code=f'DEMO-HR-{i+1:03}',
                first_name=first, last_name=last, user=owner if i == 0 else None,
                work_email='owner@kriyopay.demo' if i == 0 else f'hr-demo-{i+1:03}@example.invalid',
                department=dept.name, department_ref=dept, designation=designations[role].name,
                designation_ref=designations[role], job_title=roles[role], employment_type='FULL_TIME',
                work_location='Demo Mumbai Office', joining_date=today - timedelta(days=90 + i * 30),
                status='ACTIVE', manager=employees[0] if employees else None,
            )
            employees.append(employee)

        leave_types = [
            record(hr.HRLeaveType, name, name=f'Demo {name}', annual_allowance_days=days, is_paid=paid)
            for name, days, paid in [('Annual Leave', 18, True), ('Sick Leave', 12, True), ('Unpaid Leave', 0, False)]
        ]
        shift = record(hr.HRShift, 'general', name='Demo General Shift', start_time=time(9), end_time=time(18), grace_period_minutes=15)
        for i, employee in enumerate(employees):
            record(hr.HREmployeeShiftAssignment, f'shift-{i}', employee=employee, shift=shift,
                   start_date=employee.joining_date)
            for leave_type, days in zip(leave_types[:2], [18, 12]):
                hr.HRLeaveBalance.objects.get_or_create(
                    tenant=tenant, employee=employee, leave_type=leave_type, year=today.year,
                    defaults={'granted_days': days, 'used_days': 0},
                )
            day = today - timedelta(days=1)
            count = 0
            while count < 10:
                if day.weekday() < 5:
                    status = 'WORK_FROM_HOME' if (i + count) % 7 == 0 else 'PRESENT'
                    record(hr.HRAttendance, f'attendance-{i}-{count}', employee=employee, attendance_date=day,
                           check_in_at=timezone.make_aware(datetime.combine(day, time(9, 5))),
                           check_out_at=timezone.make_aware(datetime.combine(day, time(18))),
                           status=status, notes='Synthetic demo attendance')
                    count += 1
                day -= timedelta(days=1)
            now = timezone.now()
            record(hr.HRAttendance, f'today-{today}-{i}', employee=employee, attendance_date=today,
                   check_in_at=now - timedelta(hours=9 if i % 3 == 0 else 2),
                   check_out_at=now - timedelta(hours=1) if i % 3 == 0 else None,
                   status='WORK_FROM_HOME' if i % 4 == 0 else 'PRESENT', notes='Synthetic demo attendance')
            record(hr.HREmployeeSalary, f'salary-{i}', employee=employee,
                   base_salary=Decimal(45000 + i * 3500), effective_from=employee.joining_date,
                   reason_for_change='Synthetic demo compensation', created_by=owner)
            if i < 6:
                start = today + timedelta(days=7 + i * 3)
                record(hr.HRLeaveRequest, f'leave-{i}', employee=employee, leave_type=leave_types[i % 2],
                       start_date=start, end_date=start, reason='Synthetic demo leave request',
                       status='PENDING' if i % 2 == 0 else 'APPROVED',
                       decided_by=None if i % 2 == 0 else owner)
            if i < 3:
                record(hr.HRGoal, f'goal-{i}', employee=employee, title='Demo quarterly development goal',
                       description='Complete the sample skills plan.', start_date=today - timedelta(days=30),
                       end_date=today + timedelta(days=60), target_value=100, achieved_value=40)
                record(hr.HRReimbursementClaim, f'claim-{i}', employee=employee, category='TRAVEL',
                       expense_date=today - timedelta(days=3 + i), amount=Decimal(750 + 250 * i),
                       description='Synthetic local travel expense', status='PENDING')
            if i < 4:
                record(hr.HREmployeeAsset, f'asset-{i}', employee=employee, asset_tag=f'DEMO-LAP-{i+1:03}',
                       name='Demo Laptop', category='IT', status='ASSIGNED')

        course = record(hr.HRTrainingCourse, 'course', title='Demo Workplace Essentials',
                        description='Sample onboarding training', duration_hours=4, created_by=owner)
        for i, employee in enumerate(employees[:4]):
            record(hr.HREmployeeTraining, f'training-{i}', employee=employee, course=course,
                   status='COMPLETED' if i < 2 else 'ENROLLED',
                   completion_date=today - timedelta(days=5) if i < 2 else None)
        record(hr.HRAnnouncement, 'announcement', title='Demo HR welcome',
               content='Welcome to the synthetic HR workspace. Sample records are for demonstration only.', author=owner)
        record(hr.HROnboardingPlan, 'onboarding', employee=employees[-1], created_by=owner, owner=owner,
               status='INITIATED', probation_end_date=today + timedelta(days=60), checklist=[])
        job = record(hr.HRJobPosting, 'engineering-job', title='Demo Software Engineer',
                     department=departments['Engineering'], location='Demo Mumbai Office',
                     employment_type='FULL_TIME', description='Synthetic engineering vacancy.',
                     status='OPEN', created_by=owner)
        for i, (first, last) in enumerate([('Riya', 'Patel'), ('Arjun', 'Menon'), ('Ishita', 'Verma')]):
            candidate = record(hr.HRCandidate, f'candidate-{i}', first_name=first, last_name=last,
                               email=f'candidate-{i+1}@example.invalid', source='Synthetic demo')
            record(hr.HRJobApplication, f'application-{i}', job=job, candidate=candidate,
                   status=['APPLIED', 'SCREENING', 'SHORTLISTED'][i])

        previous = today.replace(day=1) - timedelta(days=1)
        if not hr.HRPayrollRun.objects.filter(tenant=tenant, period_year=previous.year, period_month=previous.month).exists():
            total = sum(Decimal(45000 + i * 3500) for i in range(len(employees)))
            run = record(hr.HRPayrollRun, 'historical-payroll', period_year=previous.year, period_month=previous.month,
                         status='COMPLETED', employee_count=len(employees), total_base_salary=total,
                         total_earnings=total, total_net_pay=total, created_by=owner,
                         calculation_basis='SYNTHETIC_DEMO', processed_at=timezone.now())
            for i, employee in enumerate(employees):
                salary = Decimal(45000 + i * 3500)
                record(hr.HRPayrollStatement, f'payslip-{i}', payroll_run=run, employee=employee,
                       employee_code_snapshot=employee.employee_code,
                       employee_name_snapshot=f'{employee.first_name} {employee.last_name}',
                       base_salary=salary, gross_earnings=salary, total_deductions=0, total_tax=0,
                       net_pay=salary, generated_at=timezone.now())
        self.stdout.write(self.style.SUCCESS(f'HR demo seed completed for {tenant.workspace_key}.'))
        for model, count in sorted(created.items()):
            self.stdout.write(f'{model}: {count} created')
