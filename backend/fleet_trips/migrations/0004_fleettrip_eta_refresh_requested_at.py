from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("fleet_trips", "0003_analytics_indexes")]

    operations = [
        migrations.AddField(
            model_name="fleettrip",
            name="eta_refresh_requested_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="fleettrip",
            name="next_stop_eta_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="fleettrip",
            name="next_stop_eta_updated_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
    ]
