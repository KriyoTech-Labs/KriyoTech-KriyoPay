import uuid
from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion
import django.utils.timezone


def create_unpriced_hr_catalog(apps, schema_editor):
    apps.get_model('admin_console', 'KriyoHRPrice').objects.get_or_create(pk=uuid.uuid4(), defaults={
        'active': False, 'revision': 1, 'currency': 'INR',
    })


class Migration(migrations.Migration):
    dependencies = [
        ('admin_console', '0029_companynote'),
        ('accounts', '0006_membership_hr_role'),
        ('tenants', '0006_productbrandprofile'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='KriyoHRPrice',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('monthly_price', models.PositiveBigIntegerField(blank=True, help_text='INR paise per month', null=True)),
                ('quarterly_price', models.PositiveBigIntegerField(blank=True, help_text='INR paise for 3 months', null=True)),
                ('semi_annual_price', models.PositiveBigIntegerField(blank=True, help_text='INR paise for 6 months', null=True)),
                ('annual_price', models.PositiveBigIntegerField(blank=True, help_text='INR paise for 12 months', null=True)),
                ('currency', models.CharField(default='INR', max_length=3)),
                ('active', models.BooleanField(default=False)),
                ('revision', models.PositiveIntegerField(default=1)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('updated_by', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, to=settings.AUTH_USER_MODEL)),
            ],
        ),
        migrations.CreateModel(
            name='KriyoHRSubscription',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('status', models.CharField(choices=[('ONBOARDING', 'Awaiting payment'), ('TRIAL', 'Trial'), ('ACTIVE', 'Active'), ('PAST_DUE', 'Past due'), ('GRACE_PERIOD', 'Grace period'), ('SUSPENDED', 'Suspended'), ('CANCELLED', 'Cancelled'), ('EXPIRED', 'Expired')], default='ONBOARDING', max_length=20)),
                ('billing_cycle', models.CharField(choices=[('MONTHLY', 'Monthly'), ('QUARTERLY', 'Quarterly (3 months)'), ('SEMI_ANNUAL', 'Semi-Annual (6 months)'), ('ANNUAL', 'Annual (12 months)')], default='MONTHLY', max_length=12)),
                ('currency', models.CharField(default='INR', max_length=3)),
                ('price_amount', models.PositiveBigIntegerField(blank=True, help_text='Price snapshot in paise', null=True)),
                ('price_revision', models.PositiveIntegerField(blank=True, null=True)),
                ('starts_at', models.DateTimeField(blank=True, null=True)),
                ('current_period_end', models.DateTimeField(blank=True, null=True)),
                ('next_billing_at', models.DateTimeField(blank=True, null=True)),
                ('trial_ends_at', models.DateTimeField(blank=True, null=True)),
                ('grace_ends_at', models.DateTimeField(blank=True, null=True)),
                ('grant_reason', models.CharField(blank=True, max_length=500)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('granted_by', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='kriyohr_grants', to=settings.AUTH_USER_MODEL)),
                ('tenant', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='kriyohr_subscriptions', to='tenants.tenant')),
            ],
            options={'constraints': [models.UniqueConstraint(fields=('tenant',), name='uniq_kriyohr_subscription_per_tenant')]},
        ),
        migrations.AddField(
            model_name='payment', name='kriyohr_subscription',
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='payments', to='admin_console.kriyohrsubscription'),
        ),
        migrations.RunPython(create_unpriced_hr_catalog, migrations.RunPython.noop),
    ]
