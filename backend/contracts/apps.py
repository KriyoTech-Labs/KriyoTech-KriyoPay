from django.apps import AppConfig


class ContractsConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'contracts'

    def ready(self):
        """Import celery tasks when the app is ready."""
        import auto_import_tasks  # noqa: F401