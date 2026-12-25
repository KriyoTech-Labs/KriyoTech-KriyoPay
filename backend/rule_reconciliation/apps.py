from django.apps import AppConfig


class RuleReconciliationConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'rule_reconciliation'
    verbose_name = 'Rule-Based Invoice Reconciliation'

    def ready(self):
        # Import strategy modules so they self-register with the document
        # registry. Safe: strategies only register themselves; they do not
        # touch the database at import time.
        from rule_reconciliation.strategies import (  # noqa: F401
            freight_invoice,
            fuel_bill,
            maintenance_invoice,
            supplier_invoice,
        )
