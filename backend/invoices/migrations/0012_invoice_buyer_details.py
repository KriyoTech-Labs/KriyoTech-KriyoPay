from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('invoices', '0011_invoiceline_cgst_amount_invoiceline_cgst_rate_and_more'),
    ]

    operations = [
        migrations.AddField(
            model_name='invoice',
            name='supplier_address',
            field=models.TextField(blank=True),
        ),
        migrations.AddField(
            model_name='invoice',
            name='buyer_name',
            field=models.CharField(blank=True, max_length=200),
        ),
        migrations.AddField(
            model_name='invoice',
            name='buyer_gstin',
            field=models.CharField(blank=True, max_length=15),
        ),
        migrations.AddField(
            model_name='invoice',
            name='buyer_address',
            field=models.TextField(blank=True),
        ),
    ]
