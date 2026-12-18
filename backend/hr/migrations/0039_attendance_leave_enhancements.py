from django.db import migrations, models
import django.db.models.deletion
from django.conf import settings
import uuid


class Migration(migrations.Migration):

    dependencies = [
        ('hr', '0038_hremployee_enhanced_profile'),
    ]

    operations = [
        # HRAttendance enhancements - add late/early tracking fields
        migrations.AddField(
            model_name='hrattendance',
            name='check_in_late_minutes',
            field=models.PositiveSmallIntegerField(default=0, verbose_name='Late Check-in (minutes)'),
        ),
        migrations.AddField(
            model_name='hrattendance',
            name='check_out_early_minutes',
            field=models.PositiveSmallIntegerField(default=0, verbose_name='Early Check-out (minutes)'),
        ),
        migrations.AddField(
            model_name='hrattendance',
            name='break_start',
            field=models.DateTimeField(null=True, blank=True, verbose_name='Break Start'),
        ),
        migrations.AddField(
            model_name='hrattendance',
            name='break_end',
            field=models.DateTimeField(null=True, blank=True, verbose_name='Break End'),
        ),
        migrations.AddField(
            model_name='hrattendance',
            name='work_from_home',
            field=models.BooleanField(default=False, verbose_name='Work From Home'),
        ),
        # HRAttendanceCorrection enhancements
        migrations.AddField(
            model_name='hrattendancecorrection',
            name='is_half_day',
            field=models.BooleanField(default=False, verbose_name='Is Half Day'),
        ),
        # HRShift enhancements - add shift type and weekly off
        migrations.AddField(
            model_name='hrshift',
            name='shift_type',
            field=models.CharField(
                blank=True, 
                max_length=20, 
                verbose_name='Shift Type',
                choices=[
                    ('MORNING', 'Morning'),
                    ('EVENING', 'Evening'),
                    ('NIGHT', 'Night'),
                    ('ROTATIONAL', 'Rotational'),
                    ('FLEXIBLE', 'Flexible'),
                    ('GENERAL', 'General'),
                ]
            ),
        ),
        migrations.AddField(
            model_name='hrshift',
            name='weekly_off_day',
            field=models.PositiveSmallIntegerField(default=0, verbose_name='Weekly Off Day (0=Sunday)'),
        ),
        # HRLeaveType enhancements - add more leave types
        migrations.AddField(
            model_name='hrleavetype',
            name='code',
            field=models.CharField(
                blank=True, 
                max_length=10, 
                verbose_name='Code',
                help_text='Short code for the leave type (e.g., CL, SL, EL, ML, PL)'
            ),
        ),
        migrations.AddField(
            model_name='hrleavetype',
            name='max_consecutive_days',
            field=models.PositiveSmallIntegerField(default=0, null=True, blank=True, verbose_name='Max Consecutive Days'),
        ),
        migrations.AddField(
            model_name='hrleavetype',
            name='requires_medical_certificate',
            field=models.BooleanField(default=False, verbose_name='Requires Medical Certificate'),
        ),
        migrations.AddField(
            model_name='hrleavetype',
            name='is_half_day_enabled',
            field=models.BooleanField(default=False, verbose_name='Allows Half Day'),
        ),
        # HRLeaveBalance enhancements - add half-day tracking
        migrations.AddField(
            model_name='hrleavebalance',
            name='half_day_used',
            field=models.DecimalField(
                default=0, 
                max_digits=7, 
                decimal_places=2, 
                verbose_name='Half Days Used'
            ),
        ),
        # HRLeaveRequest enhancements - add half-day flag
        migrations.AddField(
            model_name='hrleaverequest',
            name='is_half_day',
            field=models.BooleanField(default=False, verbose_name='Is Half Day'),
        ),
        migrations.AddField(
            model_name='hrleaverequest',
            name='half_day_type',
            field=models.CharField(
                blank=True, 
                max_length=20, 
                verbose_name='Half Day Type',
                choices=[
                    ('MORNING', 'Morning'),
                    ('AFTERNOON', 'Afternoon'),
                ]
            ),
        ),
        # New model: HRLeaveEncashment for leave encashment tracking
        migrations.CreateModel(
            name='HRLeaveEncashment',
            fields=[
                ('id', models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)),
                ('tenant', models.ForeignKey(on_delete=models.CASCADE, related_name='hr_leave_encashments', to='tenants.Tenant')),
                ('employee', models.ForeignKey(on_delete=models.PROTECT, related_name='leave_encashments', to='hr.HREmployee')),
                ('year', models.PositiveSmallIntegerField()),
                ('encashable_days', models.DecimalField(max_digits=7, decimal_places=2)),
                ('rate_per_day', models.DecimalField(max_digits=12, decimal_places=2)),
                ('total_amount', models.DecimalField(max_digits=12, decimal_places=2)),
                ('status', models.CharField(max_length=20, default='PENDING')),
                ('approved_by', models.ForeignKey(null=True, blank=True, on_delete=models.SET_NULL, related_name='hr_leave_encashments_approved', to=settings.AUTH_USER_MODEL)),
                ('approved_at', models.DateTimeField(null=True, blank=True)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
            ],
            options={
                'ordering': ['-year', '-created_at'],
                'indexes': [models.Index(fields=['tenant', 'employee', 'year'], name='hr_leave_encashment_tenant_employee_year_idx')],
                'constraints': [
                    models.UniqueConstraint(fields=['tenant', 'employee', 'year'], name='uniq_hr_leave_encashment_period'),
                ],
            },
        ),
        # New model: HRShiftSwapRequest for shift swap management
        migrations.CreateModel(
            name='HRShiftSwapRequest',
            fields=[
                ('id', models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)),
                ('tenant', models.ForeignKey(on_delete=models.CASCADE, related_name='hr_shift_swap_requests', to='tenants.Tenant')),
                ('requested_by', models.ForeignKey(on_delete=models.PROTECT, related_name='hr_shift_swap_requests_created', to='hr.HREmployee')),
                ('assigned_to', models.ForeignKey(on_delete=models.PROTECT, related_name='hr_shift_swap_requests_assigned', to='hr.HREmployee')),
                ('shift_assignment', models.ForeignKey(on_delete=models.PROTECT, related_name='hr_shift_swap_requests', to='hr.HREmployeeShiftAssignment')),
                ('reason', models.CharField(max_length=1000, blank=True)),
                ('status', models.CharField(max_length=12, default='PENDING')),
                ('approved_by', models.ForeignKey(null=True, blank=True, on_delete=models.SET_NULL, related_name='hr_shift_swap_approvals', to=settings.AUTH_USER_MODEL)),
                ('approved_at', models.DateTimeField(null=True, blank=True)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
            ],
            options={
                'ordering': ['-created_at'],
                'indexes': [models.Index(fields=['tenant', 'status', 'created_at'], name='hr_shift_swap_tenant_status_created_idx')],
            },
        ),
        # New model: HRHalfDayRequest for half-day leave requests
        migrations.CreateModel(
            name='HRHalfDayRequest',
            fields=[
                ('id', models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)),
                ('tenant', models.ForeignKey(on_delete=models.CASCADE, related_name='hr_half_day_requests', to='tenants.Tenant')),
                ('employee', models.ForeignKey(on_delete=models.PROTECT, related_name='hr_half_day_requests_created', to='hr.HREmployee')),
                ('date', models.DateField()),
                ('half_day_type', models.CharField(max_length=10, choices=[('MORNING', 'Morning'), ('AFTERNOON', 'Afternoon')])),
                ('reason', models.CharField(max_length=1000, blank=True)),
                ('status', models.CharField(max_length=12, default='PENDING')),
                ('approved_by', models.ForeignKey(null=True, blank=True, on_delete=models.SET_NULL, related_name='hr_half_day_approvals', to=settings.AUTH_USER_MODEL)),
                ('approved_at', models.DateTimeField(null=True, blank=True)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
            ],
            options={
                'ordering': ['-created_at'],
                'indexes': [models.Index(fields=['tenant', 'employee', 'date'], name='hr_half_day_tenant_employee_date_idx')],
            },
        ),
    ]
