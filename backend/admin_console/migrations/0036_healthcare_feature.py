from django.db import migrations


def register_healthcare(apps, schema_editor):
    apps.get_model("admin_console", "Feature").objects.using(schema_editor.connection.alias).get_or_create(
        key="healthcare",
        defaults={"name": "Healthcare", "solution_name": "KriyoHealth", "description": "Healthcare financial and inventory intelligence"},
    )


class Migration(migrations.Migration):
    dependencies = [("admin_console", "0035_seed_crm_features")]
    operations = [migrations.RunPython(register_healthcare, migrations.RunPython.noop)]
