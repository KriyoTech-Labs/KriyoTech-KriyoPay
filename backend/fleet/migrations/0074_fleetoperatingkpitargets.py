import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("fleet", "0073_move_fleet_models"),
        ("tenants", "0006_productbrandprofile"),
    ]

    operations = [
        migrations.CreateModel(
            name="FleetOperatingKPITargets",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("targets", models.JSONField(blank=True, default=dict)),
                ("active_breaches", models.JSONField(blank=True, default=list)),
                ("evaluation_month", models.DateField(blank=True, null=True)),
                ("evaluated_at", models.DateTimeField(blank=True, null=True)),
                ("revision", models.PositiveIntegerField(default=0)),
                ("branch", models.OneToOneField(on_delete=django.db.models.deletion.CASCADE,
                    related_name="operating_kpi_targets", to="tenants.branch")),
            ],
        ),
    ]
