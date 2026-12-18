from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ('hr', '0037_hrleavetype_carry_forward_limit_days_and_more'),
    ]

    operations = [
        migrations.AddField(
            model_name='hremployee',
            name='middle_name',
            field=models.CharField(blank=True, max_length=100, verbose_name='Middle Name'),
        ),
        migrations.AddField(
            model_name='hremployee',
            name='date_of_birth',
            field=models.DateField(blank=True, null=True, verbose_name='Date of Birth'),
        ),
        migrations.AddField(
            model_name='hremployee',
            name='gender',
            field=models.CharField(blank=True, max_length=20, verbose_name='Gender'),
        ),
        migrations.AddField(
            model_name='hremployee',
            name='marital_status',
            field=models.CharField(blank=True, max_length=50, verbose_name='Marital Status'),
        ),
        migrations.AddField(
            model_name='hremployee',
            name='nationality',
            field=models.CharField(blank=True, max_length=100, verbose_name='Nationality'),
        ),
        migrations.AddField(
            model_name='hremployee',
            name='personal_email',
            field=models.EmailField(blank=True, max_length=254, verbose_name='Personal Email'),
        ),
        migrations.AddField(
            model_name='hremployee',
            name='emergency_contact_name',
            field=models.CharField(blank=True, max_length=100, verbose_name='Emergency Contact Name'),
        ),
        migrations.AddField(
            model_name='hremployee',
            name='emergency_contact_phone',
            field=models.CharField(blank=True, max_length=32, verbose_name='Emergency Contact Phone'),
        ),
        migrations.AddField(
            model_name='hremployee',
            name='present_address',
            field=models.CharField(blank=True, max_length=255, verbose_name='Present Address'),
        ),
        migrations.AddField(
            model_name='hremployee',
            name='permanent_address',
            field=models.CharField(blank=True, max_length=255, verbose_name='Permanent Address'),
        ),
        migrations.AddField(
            model_name='hremployee',
            name='job_title',
            field=models.CharField(blank=True, max_length=120, verbose_name='Job Title'),
        ),
        migrations.AddField(
            model_name='hremployee',
            name='employment_type',
            field=models.CharField(
                blank=True, 
                max_length=50, 
                verbose_name='Employment Type',
                choices=[
                    ('FULL_TIME', 'Full-time'),
                    ('PART_TIME', 'Part-time'),
                    ('CONTRACT', 'Contract'),
                    ('INTERN', 'Intern'),
                    ('TEMPORARY', 'Temporary'),
                ]
            ),
        ),
        migrations.AddField(
            model_name='hremployee',
            name='work_location',
            field=models.CharField(blank=True, max_length=120, verbose_name='Work Location'),
        ),
        migrations.AddField(
            model_name='hremployee',
            name='branch',
            field=models.CharField(blank=True, max_length=120, verbose_name='Branch'),
        ),
        migrations.AddField(
            model_name='hremployee',
            name='notice_period_months',
            field=models.PositiveSmallIntegerField(blank=True, null=True, verbose_name='Notice Period (months)'),
        ),
        migrations.AddField(
            model_name='hremployee',
            name='resignation_date',
            field=models.DateField(blank=True, null=True, verbose_name='Resignation Date'),
        ),
        migrations.AddField(
            model_name='hremployee',
            name='last_working_day',
            field=models.DateField(blank=True, null=True, verbose_name='Last Working Day'),
        ),
        migrations.AddField(
            model_name='hremployee',
            name='bank_name',
            field=models.CharField(blank=True, max_length=120, verbose_name='Bank Name'),
        ),
        migrations.AddField(
            model_name='hremployee',
            name='bank_account_number',
            field=models.CharField(blank=True, max_length=50, verbose_name='Account Number'),
        ),
        migrations.AddField(
            model_name='hremployee',
            name='ifsc_code',
            field=models.CharField(blank=True, max_length=15, verbose_name='IFSC Code'),
        ),
        migrations.AddField(
            model_name='hremployee',
            name='pan_number',
            field=models.CharField(
                blank=True, 
                max_length=10, 
                verbose_name='PAN',
                help_text='Permanent Account Number (optional, restricted access)'
            ),
        ),
        migrations.AddField(
            model_name='hremployee',
            name='uan_number',
            field=models.CharField(
                blank=True, 
                max_length=50, 
                verbose_name='UAN',
                help_text='Universal Account Number (optional, restricted access)'
            ),
        ),
        migrations.AddField(
            model_name='hremployee',
            name='pf_number',
            field=models.CharField(
                blank=True, 
                max_length=50, 
                verbose_name='PF Number',
                help_text='Provident Fund Number (optional, restricted access)'
            ),
        ),
        migrations.AddField(
            model_name='hremployee',
            name='esi_number',
            field=models.CharField(
                blank=True, 
                max_length=50, 
                verbose_name='ESI Number',
                help_text='Employee State Insurance Number (optional, restricted access)'
            ),
        ),
    ]
