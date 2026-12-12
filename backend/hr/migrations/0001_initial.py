import uuid
from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    initial = True
    dependencies = [
        ('tenants', '0006_productbrandprofile'),
        ('accounts', '0006_membership_hr_role'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]
    operations = [
        migrations.CreateModel(
            name='HREmployee',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('employee_code', models.CharField(blank=True, max_length=40)),
                ('first_name', models.CharField(max_length=100)),
                ('last_name', models.CharField(blank=True, max_length=100)),
                ('work_email', models.EmailField(blank=True, max_length=254)),
                ('phone', models.CharField(blank=True, max_length=32)),
                ('department', models.CharField(blank=True, max_length=120)),
                ('designation', models.CharField(blank=True, max_length=120)),
                ('joining_date', models.DateField(blank=True, null=True)),
                ('status', models.CharField(choices=[('ACTIVE', 'Active'), ('ON_LEAVE', 'On leave'), ('INACTIVE', 'Inactive')], default='ACTIVE', max_length=12)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('manager', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='direct_reports', to='hr.hremployee')),
                ('tenant', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='hr_employees', to='tenants.tenant')),
                ('user', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='hr_employee_profiles', to=settings.AUTH_USER_MODEL)),
            ],
            options={'ordering': ['last_name', 'first_name', 'employee_code']},
        ),
        migrations.AddConstraint('hremployee', models.UniqueConstraint(condition=~models.Q(employee_code=''), fields=('tenant', 'employee_code'), name='uniq_hr_employee_code_per_tenant')),
        migrations.AddConstraint('hremployee', models.UniqueConstraint(condition=~models.Q(work_email=''), fields=('tenant', 'work_email'), name='uniq_hr_employee_email_per_tenant')),
        migrations.AddConstraint('hremployee', models.UniqueConstraint(condition=models.Q(user__isnull=False), fields=('tenant', 'user'), name='uniq_hr_employee_user_per_tenant')),
        migrations.AddIndex('hremployee', models.Index(fields=['tenant', 'status', 'last_name'], name='hr_hremploy_tenant__9acf27_idx')),
    ]
