from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("ledger", "0001_initial")]
    operations = [
        migrations.AddIndex(
            model_name="journalentry",
            index=models.Index(fields=["tenant", "date", "status"], name="ledger_analytics_date_idx"),
        ),
    ]
