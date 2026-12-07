import logging
import os
from functools import partial
from time import monotonic, sleep

from django.core.management.base import BaseCommand
from django.db import DatabaseError, close_old_connections

from admin_console.system_health import collect_checks, probe_api, record_observation


logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = "Record System Health incidents independently of the API and Celery workers."

    def add_arguments(self, parser):
        parser.add_argument("--once", action="store_true", help="Check services once and exit.")
        parser.add_argument("--api-url", default=os.getenv("SYSTEM_HEALTH_API_URL", "http://127.0.0.1:8002/api/v1/health/live"))

    def handle(self, *args, **options):
        api_check = partial(probe_api, options["api_url"], os.getenv("SYSTEM_HEALTH_API_HOST"))
        while True:
            started = monotonic()
            close_old_connections()
            for check in collect_checks(api_check):
                try:
                    record_observation(check["key"], check["status"], check["checked_at"])
                except DatabaseError:
                    if options["once"]:
                        raise
                    logger.exception("Could not record the %s health observation", check["key"])
                    break
            if options["once"]:
                return
            sleep(max(1, 60 - (monotonic() - started)))
