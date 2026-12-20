from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('hr', '0052_rename_hr_hrpayrol_tenant__ec7da6_idx_hr_paycomp_tenant_employee_idx_and_more')]
    operations = [migrations.AddField(
        model_name='hroffboardingplan',
        name='checklist',
        field=models.JSONField(default=list, blank=True),
    )]
