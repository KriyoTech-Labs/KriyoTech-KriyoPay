"""Signals for invoice reconciliation auto-creation.

Automatically creates UnifiedReconciliation records when invoices are saved.
"""

from django.db.models import signals
from django.dispatch import receiver

from invoices.models import Invoice, UnifiedReconciliation


@receiver(signals.post_save, sender=Invoice)
def create_unified_reconciliation(sender, instance, created, **kwargs):
    """Create UnifiedReconciliation record when an invoice is saved.
    
    Creates an internal reconciliation record if one doesn't already exist.
    """
    if created:
        # Only create for new invoices if not already created
        if not hasattr(instance, '_unified_reconciliation_created'):
            # Use a flag to avoid infinite recursion
            instance._unified_reconciliation_created = True
            try:
                UnifiedReconciliation.objects.create(
                    tenant=instance.tenant,
                    invoice=instance,
                    reconciliation_type=UnifiedReconciliation.ReconciliationType.INTERNAL,
                )
            except Exception:
                pass  # Silently fail if creation fails
            # Clean up the flag
            del instance._unified_reconciliation_created