from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("fleet_billing", "0004_transport_order_quotation")]
    operations = [
        migrations.AddIndex(
            model_name="transportinvoice",
            index=models.Index(fields=["tenant", "invoice_date"], name="billing_analytics_date_idx"),
        ),
    ]
