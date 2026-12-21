from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('hr', '0062_hrfeatureassignment'),
    ]

    operations = [
        migrations.AlterField(
            model_name='hrfeatureassignment',
            name='feature',
            field=models.CharField(max_length=30, choices=[
                ('VIEW_LEAVE', 'View Leave'),
                ('APPROVE_LEAVE', 'Approve Leave'),
                ('VIEW_PAYROLL', 'View Payroll'),
                ('VIEW_PERFORMANCE', 'View Performance'),
                ('SET_GOALS', 'Set Goals'),
                ('VIEW_KPIS', 'View KPIs'),
                ('UPLOAD_DOCUMENTS', 'Upload Documents'),
                ('REPORT_ACCESS', 'Report Access'),
                ('HR_SELF_SERVICE', 'HR Self Service'),
                ('REIMBURSEMENT_ACCESS', 'Reimbursements'),
                ('ATTENDANCE_ACCESS', 'Attendance'),
                ('TIMESHEET_ACCESS', 'Timesheets'),
                ('OVERTIME_ACCESS', 'Overtime Requests'),
                ('HOLIDAY_CALENDAR_ACCESS', 'Holiday Calendar'),
                ('ANNOUNCEMENT_ACCESS', 'Announcements'),
                ('GATE_PASS_ACCESS', 'Gate Passes'),
            ]),
        ),
    ]
