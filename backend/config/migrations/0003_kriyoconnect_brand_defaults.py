from django.db import migrations, models


def update_legacy_brand_defaults(apps, schema_editor):
    config = apps.get_model("config", "WhiteLabelConfig")
    configs = config.objects.using(schema_editor.connection.alias)
    configs.filter(company_name="KriyoPay").update(company_name="KriyoConnect")
    configs.filter(email_from_name="KriyoPay").update(email_from_name="KriyoConnect")


class Migration(migrations.Migration):
    dependencies = [("config", "0002_whitelabelconfig_domainverification")]

    operations = [
        migrations.AlterField(
            model_name="whitelabelconfig",
            name="company_name",
            field=models.CharField(default="KriyoConnect", max_length=200),
        ),
        migrations.AlterField(
            model_name="whitelabelconfig",
            name="email_from_name",
            field=models.CharField(default="KriyoConnect", max_length=100),
        ),
        migrations.RunPython(update_legacy_brand_defaults, migrations.RunPython.noop),
    ]
