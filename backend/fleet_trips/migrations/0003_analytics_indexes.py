from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("fleet_trips", "0002_alter_fleettripstop_options")]
    operations = [
        migrations.AddIndex(
            model_name="fleettrip",
            index=models.Index(fields=["tenant", "delivery_at"], name="trip_analytics_delivery_idx"),
        ),
    ]
