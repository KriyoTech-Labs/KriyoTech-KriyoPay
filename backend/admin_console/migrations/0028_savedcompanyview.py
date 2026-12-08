import uuid

from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ('admin_console', '0027_adminsession_failedloginattempt_gdprrequest_and_more'),
    ]

    operations = [
        migrations.CreateModel(
            name='SavedCompanyView',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('name', models.CharField(max_length=60)),
                ('filters', models.JSONField(default=dict)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('staff', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='saved_company_views', to='admin_console.adminstaff')),
            ],
            options={
                'ordering': ['name', 'created_at'],
            },
        ),
        migrations.AddConstraint(
            model_name='savedcompanyview',
            constraint=models.UniqueConstraint(fields=('staff', 'name'), name='uniq_staff_saved_company_view'),
        ),
    ]
