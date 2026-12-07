import uuid

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("accounts", "0004_alter_invitation_role_alter_membership_role")]

    operations = [
        migrations.CreateModel(
            name="WorkspaceMFAPolicy",
            fields=[
                ("tenant", models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, primary_key=True, serialize=False, to="tenants.tenant")),
                ("required", models.BooleanField(default=False)),
            ],
        ),
        migrations.CreateModel(
            name="WorkspaceIdentity",
            fields=[
                ("user", models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, primary_key=True, serialize=False, to=settings.AUTH_USER_MODEL)),
                ("generation", models.UUIDField(default=uuid.uuid4)),
                ("totp_secret", models.TextField(blank=True)),
                ("totp_step", models.BigIntegerField(default=-1)),
                ("totp_failures", models.PositiveSmallIntegerField(default=0)),
                ("totp_retry_at", models.DateTimeField(blank=True, null=True)),
            ],
        ),
        migrations.CreateModel(
            name="WorkspacePasskey",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("credential_hash", models.CharField(max_length=64, unique=True)),
                ("credential_id", models.BinaryField()),
                ("public_key", models.BinaryField()),
                ("sign_count", models.PositiveBigIntegerField(default=0)),
                ("label", models.CharField(max_length=80)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("last_used_at", models.DateTimeField(blank=True, null=True)),
                ("identity", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="passkeys", to="accounts.workspaceidentity")),
            ],
        ),
        migrations.CreateModel(
            name="WorkspaceRecoveryCode",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("digest", models.CharField(max_length=64, unique=True)),
                ("used_at", models.DateTimeField(blank=True, null=True)),
                ("identity", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="recovery_codes", to="accounts.workspaceidentity")),
            ],
        ),
        migrations.CreateModel(
            name="WorkspaceAuthChallenge",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("token_hash", models.CharField(max_length=64, unique=True)),
                ("purpose", models.CharField(max_length=24)),
                ("credential_version", models.CharField(blank=True, max_length=32)),
                ("generation", models.UUIDField(null=True)),
                ("browser", models.BooleanField(default=False)),
                ("remember", models.BooleanField(default=False)),
                ("origin", models.CharField(blank=True, max_length=255)),
                ("material", models.TextField(blank=True)),
                ("expires_at", models.DateTimeField(db_index=True)),
                ("used_at", models.DateTimeField(null=True)),
                ("attempts", models.PositiveSmallIntegerField(default=0)),
                ("user", models.ForeignKey(null=True, on_delete=django.db.models.deletion.CASCADE, to=settings.AUTH_USER_MODEL)),
            ],
        ),
    ]
