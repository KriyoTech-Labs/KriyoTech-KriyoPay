from django.db import migrations


def register_claims(apps, schema_editor):
    apps.get_model("admin_console", "Feature").objects.using(schema_editor.connection.alias).get_or_create(
        key="healthcare_claims",
        defaults={"name": "Insurance Claims Intelligence", "solution_name": "KriyoHealth",
                  "description": "Coverage, claim preparation, payer receipts and insurer aging"},
    )


class Migration(migrations.Migration):
    dependencies = [("admin_console", "0036_healthcare_feature")]
    operations = [migrations.RunPython(register_claims, migrations.RunPython.noop)]
