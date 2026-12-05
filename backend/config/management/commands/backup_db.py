"""
Management command to create database backups.
Supports PostgreSQL pg_dump, encryption, and cloud storage upload.
"""
import os
import subprocess
import gzip
import shutil
from datetime import datetime
from django.core.management.base import BaseCommand, CommandError
from django.conf import settings
from django.db import connections


class Command(BaseCommand):
    help = "Create a database backup using pg_dump"

    def add_arguments(self, parser):
        parser.add_argument(
            "--output-dir",
            default="/tmp/kriyopay_backups",
            help="Directory to store backup files",
        )
        parser.add_argument(
            "--compress",
            action="store_true",
            default=True,
            help="Compress backup with gzip",
        )
        parser.add_argument(
            "--upload-to-s3",
            action="store_true",
            help="Upload backup to S3 (requires AWS CLI configured)",
        )
        parser.add_argument(
            "--s3-bucket",
            help="S3 bucket name for upload",
        )
        parser.add_argument(
            "--s3-prefix",
            default="kriyopay/backups/",
            help="S3 key prefix",
        )
        parser.add_argument(
            "--retention-days",
            type=int,
            default=30,
            help="Delete local backups older than this many days",
        )
        parser.add_argument(
            "--encrypt",
            action="store_true",
            default=False,
            help="Encrypt backup with age (requires age binary)",
        )
        parser.add_argument(
            "--encrypt-passphrase",
            default=None,
            help="Passphrase for encryption (or use BACKUP_ENCRYPTION_PASSPHRASE env)",
        )
        parser.add_argument(
            "--encrypt-recipient",
            default=None,
            help="Age recipient public key for public-key encryption (optional)",
        )

    def handle(self, *args, **options):
        output_dir = options["output_dir"]
        compress = options["compress"]
        upload_to_s3 = options["upload_to_s3"]
        s3_bucket = options["s3_bucket"]
        s3_prefix = options["s3_prefix"]
        retention_days = options["retention_days"]
        encrypt = options["encrypt"]
        encrypt_passphrase = options["encrypt_passphrase"] or os.environ.get("BACKUP_ENCRYPTION_PASSPHRASE")
        encrypt_recipient = options["encrypt_recipient"]

        if encrypt and not encrypt_passphrase and not encrypt_recipient:
            raise CommandError(
                "Encryption requested but no passphrase provided. "
                "Use --encrypt-passphrase or set BACKUP_ENCRYPTION_PASSPHRASE env, "
                "or provide --encrypt-recipient for public-key encryption."
            )

        os.makedirs(output_dir, exist_ok=True)

        db_settings = settings.DATABASES["default"]
        db_name = db_settings["NAME"]
        db_user = db_settings["USER"]
        db_host = db_settings["HOST"]
        db_port = db_settings["PORT"]
        db_password = db_settings["PASSWORD"]

        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        filename = f"kriyopay_{db_name}_{timestamp}.sql"
        if compress:
            filename += ".gz"
        if encrypt:
            filename += ".age"
        filepath = os.path.join(output_dir, filename)

        self.stdout.write(f"Creating backup: {filepath}")

        # Build pg_dump command
        env = os.environ.copy()
        env["PGPASSWORD"] = db_password

        # Output to temp file first (pg_dump custom format)
        import tempfile
        with tempfile.NamedTemporaryFile(suffix=".dump", delete=False) as tmp:
            temp_path = tmp.name

        cmd = [
            "pg_dump",
            "-h", db_host,
            "-p", str(db_port),
            "-U", db_user,
            "-d", db_name,
            "--no-owner",
            "--no-privileges",
            "--clean",
            "--if-exists",
            "-Fc",
            "-f", temp_path,
        ]

        try:
            result = subprocess.run(cmd, env=env, capture_output=True, text=True, check=True)
            
            current_path = temp_path
            
            # Compress if requested
            if compress:
                compressed_path = temp_path + ".gz"
                with open(current_path, "rb") as f_in:
                    with gzip.open(compressed_path, "wb") as f_out:
                        shutil.copyfileobj(f_in, f_out)
                os.unlink(current_path)
                current_path = compressed_path
                self.stdout.write(f"  Compressed")
            
            # Encrypt if requested
            if encrypt:
                encrypted_path = current_path + ".age"
                
                import shutil
                age_cmd = shutil.which("age")
                if not age_cmd:
                    raise CommandError("age binary not found. Install age for encryption: https://github.com/FiloSottile/age")
                
                if encrypt_recipient:
                    cmd = [age_cmd, "-r", encrypt_recipient, "-o", encrypted_path, current_path]
                    env_enc = os.environ.copy()
                else:
                    if not encrypt_passphrase:
                        raise CommandError("Passphrase required for symmetric encryption")
                    cmd = [age_cmd, "-p", "-o", encrypted_path, current_path]
                    env_enc = os.environ.copy()
                    env_enc["AGE_PASSPHRASE"] = encrypt_passphrase
                
                result = subprocess.run(cmd, env=env_enc, check=True, capture_output=True, text=True)
                self.stdout.write(f"  Encrypted")
                os.unlink(current_path)
                current_path = encrypted_path
            
            # Move final file to destination
            shutil.move(current_path, filepath)
            
            self.stdout.write(self.style.SUCCESS(f"Backup created: {filepath} ({os.path.getsize(filepath)} bytes)"))

            # Upload to S3 if requested
            if upload_to_s3 and s3_bucket:
                self._upload_to_s3(filepath, s3_bucket, s3_prefix)

            # Clean old backups
            self._cleanup_old_backups(output_dir, retention_days)

        except subprocess.CalledProcessError as e:
            self.stderr.write(f"Backup failed: {e.stderr.decode() if e.stderr else str(e)}")
            if os.path.exists(filepath):
                os.remove(filepath)
            return 1

        return 0

    def _upload_to_s3(self, filepath, bucket, prefix):
        """Upload backup to S3 using AWS CLI."""
        filename = os.path.basename(filepath)
        s3_key = f"{prefix}{filename}"

        self.stdout.write(f"Uploading to s3://{bucket}/{s3_key}...")

        cmd = ["aws", "s3", "cp", filepath, f"s3://{bucket}/{s3_key}"]
        result = subprocess.run(cmd, capture_output=True, text=True)

        if result.returncode != 0:
            self.stderr.write(f"S3 upload failed: {result.stderr}")
        else:
            self.stdout.write(self.style.SUCCESS(f"Uploaded to s3://{bucket}/{s3_key}"))

    def _cleanup_old_backups(self, output_dir, retention_days):
        """Delete local backup files older than retention_days."""
        import time
        cutoff = time.time() - (retention_days * 86400)
        deleted = 0

        for filename in os.listdir(output_dir):
            filepath = os.path.join(output_dir, filename)
            if os.path.isfile(filepath) and os.path.getmtime(filepath) < cutoff:
                os.remove(filepath)
                deleted += 1

        if deleted:
            self.stdout.write(f"Cleaned up {deleted} old backup(s) older than {retention_days} days")