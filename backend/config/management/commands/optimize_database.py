"""
Django management command to analyze and optimize the PostgreSQL database.

Usage:
    python manage.py optimize_database --report          # List all tables, sizes, and orphaned tables
    python manage.py optimize_database --analyze         # Run ANALYZE on all tables (updates planner stats)
    python manage.py optimize_database --vacuum          # Run VACUUM ANALYZE on all tables
    python manage.py optimize_database --drop-orphans    # Generate migration SQL to drop orphaned tables (dry-run)
    python manage.py optimize_database --drop-orphans --confirm   # Actually drop orphaned tables

Safety:
    - Never drops Django system tables (django_*, auth_*, etc.)
    - Never drops tables that have corresponding Django models
    - --drop-orphans defaults to dry-run (prints SQL, does not execute)
"""

from django.core.management.base import BaseCommand
from django.db import connection
from django.apps import apps
from django.conf import settings


# Tables that should NEVER be dropped (Django/system/internal)
PROTECTED_TABLE_PREFIXES = (
    "django_",
    "auth_",
    "account_",           # allauth / custom
    "socialaccount_",
    "site_",
    "token_",
    "authtoken_",
    "admin_",
    "contenttype",
    "sessions",
    "migrations",
    "pg_",
    "sql_",
)

# Schemas to ignore
IGNORE_SCHEMAS = ("pg_catalog", "information_schema")


def is_protected_table(table_name: str) -> bool:
    """Return True if the table is a Django/system table that must not be dropped."""
    low = table_name.lower()
    if low.startswith(PROTECTED_TABLE_PREFIXES):
        return True
    # Protect common Django contrib tables even if prefix doesn't match
    protected_exact = {
        "django_migrations",
        "django_content_type",
        "django_session",
        "django_admin_log",
        "auth_user",
        "auth_group",
        "auth_permission",
        "auth_user_groups",
        "auth_user_user_permissions",
        "auth_group_permissions",
        "token_blacklist_outstandingtoken",
        "token_blacklist_blacklistedtoken",
    }
    return low in protected_exact


def get_db_tables(cursor):
    """Return a list of (table_name, schema) for user tables in the public schema."""
    # Use ANY(%s) with a list so psycopg expands it into proper array comparison
    cursor.execute(
        """
        SELECT table_name, table_schema
        FROM information_schema.tables
        WHERE table_type = 'BASE TABLE'
          AND table_schema <> ALL(%s)
        ORDER BY table_name;
        """,
        [list(IGNORE_SCHEMAS)],
    )
    return cursor.fetchall()


def get_django_model_tables():
    """Return a set of table names that correspond to installed Django models."""
    model_tables = set()
    for model in apps.get_models():
        model_tables.add(model._meta.db_table)
    return model_tables


def get_table_sizes(cursor, table_names):
    """Return dict mapping table_name -> (size_bytes, size_pretty)."""
    if not table_names:
        return {}
    # Build a safe identifier list for the query
    quoted = ", ".join(
        "quote_ident(%s)" for _ in table_names
    )
    # Use a temp approach: query pg_class directly for accuracy
    cursor.execute(
        """
        SELECT relname,
               pg_total_relation_size(quote_ident(relname)::regclass) AS total_bytes,
               pg_size_pretty(pg_total_relation_size(quote_ident(relname)::regclass)) AS total_pretty
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE c.relkind = 'r'
          AND n.nspname <> ALL(%s)
          AND relname = ANY(%s)
        ORDER BY total_bytes DESC;
        """,
        [list(IGNORE_SCHEMAS), table_names],
    )
    return {row[0]: (row[1], row[2]) for row in cursor.fetchall()}


class Command(BaseCommand):
    help = "Analyze and optimize the PostgreSQL database (report, analyze, vacuum, drop orphans)."

    def add_arguments(self, parser):
        parser.add_argument(
            "--report",
            action="store_true",
            help="List all tables with sizes and identify orphaned tables (no Django model).",
        )
        parser.add_argument(
            "--analyze",
            action="store_true",
            help="Run ANALYZE on all user tables to update planner statistics.",
        )
        parser.add_argument(
            "--vacuum",
            action="store_true",
            help="Run VACUUM (not VACUUM FULL) on all user tables to reclaim space.",
        )
        parser.add_argument(
            "--drop-orphans",
            action="store_true",
            help="Identify and optionally drop tables without corresponding Django models.",
        )
        parser.add_argument(
            "--confirm",
            action="store_true",
            help="Required with --drop-orphans to actually execute DROP TABLE statements.",
        )

    def handle(self, *args, **options):
        do_report = options["report"]
        do_analyze = options["analyze"]
        do_vacuum = options["vacuum"]
        do_drop_orphans = options["drop_orphans"]
        confirm = options["confirm"]

        if not any([do_report, do_analyze, do_vacuum, do_drop_orphans]):
            do_report = True  # default to report

        with connection.cursor() as cursor:
            # Ensure we are on the default connection
            db_tables = get_db_tables(cursor)
            table_names = [row[0] for row in db_tables]
            model_tables = get_django_model_tables()
            sizes = get_table_sizes(cursor, table_names)

            # ---- REPORT ----
            if do_report:
                self.stdout.write(self.style.HTTP_INFO(f"\n{'='*80}"))
                self.stdout.write(self.style.HTTP_INFO("DATABASE TABLE REPORT"))
                self.stdout.write(self.style.HTTP_INFO(f"{'='*80}"))
                self.stdout.write(f"Total tables in DB: {len(table_names)}")
                self.stdout.write(f"Total Django models: {len(model_tables)}")

                orphaned = []
                known = []
                total_orphan_bytes = 0
                total_known_bytes = 0

                for table_name, schema in db_tables:
                    size_bytes, size_pretty = sizes.get(table_name, (0, "unknown"))
                    if is_protected_table(table_name):
                        continue
                    if table_name in model_tables:
                        known.append((table_name, size_pretty, size_bytes))
                        total_known_bytes += size_bytes
                    else:
                        orphaned.append((table_name, size_pretty, size_bytes))
                        total_orphan_bytes += size_bytes

                self.stdout.write(f"\nTables with Django models: {len(known)}")
                self.stdout.write(f"Orphaned tables (no model): {len(orphaned)}")
                self.stdout.write(
                    f"Estimated size of orphaned tables: "
                    f"{self._format_bytes(total_orphan_bytes)} "
                    f"({self._format_bytes(total_known_bytes)} for known tables)"
                )

                if orphaned:
                    self.stdout.write(self.style.WARNING("\n--- ORPHANED TABLES (candidates for removal) ---"))
                    for table_name, size_pretty, _ in sorted(orphaned, key=lambda x: x[2], reverse=True):
                        self.stdout.write(f"  {table_name:<60} {size_pretty:>10}")

                if do_report and known:
                    self.stdout.write(self.style.SUCCESS("\n--- LARGEST KNOWN TABLES ---"))
                    for table_name, size_pretty, _ in sorted(known, key=lambda x: x[2], reverse=True)[:15]:
                        self.stdout.write(f"  {table_name:<60} {size_pretty:>10}")

            # ---- ANALYZE ----
            if do_analyze:
                self.stdout.write(self.style.HTTP_INFO("\nRunning ANALYZE on all user tables..."))
                for table_name, _ in db_tables:
                    if is_protected_table(table_name):
                        continue
                    try:
                        cursor.execute(f'ANALYZE "{table_name}";')
                        self.stdout.write(f"  ANALYZED {table_name}")
                    except Exception as e:
                        self.stdout.write(self.style.WARNING(f"  SKIP {table_name}: {e}"))
                self.stdout.write(self.style.SUCCESS("ANALYZE complete."))

            # ---- VACUUM ----
            if do_vacuum:
                self.stdout.write(self.style.HTTP_INFO("\nRunning VACUUM on all user tables..."))
                # VACUUM cannot run inside a transaction; set autocommit
                connection.set_autocommit(True)
                try:
                    for table_name, _ in db_tables:
                        if is_protected_table(table_name):
                            continue
                        try:
                            cursor.execute(f'VACUUM "{table_name}";')
                            self.stdout.write(f"  VACUUMED {table_name}")
                        except Exception as e:
                            self.stdout.write(self.style.WARNING(f"  SKIP {table_name}: {e}"))
                finally:
                    connection.set_autocommit(False)
                self.stdout.write(self.style.SUCCESS("VACUUM complete."))

            # ---- DROP ORPHANS ----
            if do_drop_orphans:
                orphaned = []
                for table_name, schema in db_tables:
                    if is_protected_table(table_name):
                        continue
                    if table_name not in model_tables:
                        orphaned.append(table_name)

                if not orphaned:
                    self.stdout.write(self.style.SUCCESS("\nNo orphaned tables found."))
                    return

                self.stdout.write(self.style.HTTP_INFO(f"\n--- ORPHANED TABLES ({len(orphaned)}) ---"))
                for table_name in sorted(orphaned):
                    self.stdout.write(f"  {table_name}")

                if confirm:
                    self.stdout.write(self.style.WARNING("\nDropping orphaned tables..."))
                    connection.set_autocommit(True)
                    try:
                        dropped = 0
                        failed = []
                        for table_name in sorted(orphaned):
                            try:
                                # Drop any dependent objects first via CASCADE
                                cursor.execute(f'DROP TABLE IF EXISTS "{table_name}" CASCADE;')
                                dropped += 1
                                self.stdout.write(f"  DROPPED {table_name}")
                            except Exception as e:
                                failed.append((table_name, str(e)))
                                self.stdout.write(self.style.ERROR(f"  FAILED {table_name}: {e}"))
                    finally:
                        connection.set_autocommit(False)
                    self.stdout.write(
                        self.style.SUCCESS(f"\nDropped {dropped} table(s). {len(failed)} failed.")
                    )
                    if failed:
                        self.stdout.write(self.style.ERROR("Failed tables:"))
                        for table_name, err in failed:
                            self.stdout.write(f"  {table_name}: {err}")
                else:
                    self.stdout.write(
                        self.style.WARNING(
                            "\nDRY-RUN: No tables were dropped. Re-run with --confirm to execute."
                        )
                    )
                    self.stdout.write(
                        "Example: python manage.py optimize_database --drop-orphans --confirm"
                    )

    @staticmethod
    def _format_bytes(num):
        for unit in ["B", "KB", "MB", "GB", "TB"]:
            if abs(num) < 1024.0:
                return f"{num:3.2f} {unit}"
            num /= 1024.0
        return f"{num:.2f} PB"
