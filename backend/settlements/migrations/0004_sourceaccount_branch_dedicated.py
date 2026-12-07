from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("settlements", "0003_add_branch_to_operational_models")]

    operations = [
        migrations.AddField(
            model_name="sourceaccount",
            name="branch_dedicated",
            field=models.BooleanField(default=False),
        ),
        migrations.AddConstraint(
            model_name="sourceaccount",
            constraint=models.CheckConstraint(
                condition=models.Q(branch_dedicated=False) | models.Q(
                    scope="TENANT", kind="BANK", branch__isnull=False),
                name="dedicated_bank_account_has_branch",
            ),
        ),
    ]
