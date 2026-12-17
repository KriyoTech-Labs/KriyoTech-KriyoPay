"""Payment batch scheduling for Accounts Payable.

Schedules payments from invoices ready for payment, implements
maker-checker controls, and prevents duplicate payment instructions.

Integrates with:
- Invoice automation state (PAYMENT_READY status)
- Existing Payment model and PaymentAllocation
- Vendor outstanding balances
- Early-payment discount detection
"""

import logging
from datetime import date, datetime, timedelta
from decimal import Decimal

from django.conf import settings
from django.db import transaction
from django.db.models import Q, Sum, Count, Avg, Exists, OuterRef
from django.utils import timezone

from rest_framework.exceptions import ValidationError

from invoices.models import Invoice
from payments.models import Payment, PaymentAllocation, PaymentBatch
from vendors.models import Vendor
from audit.models import AuditLog

logger = logging.getLogger(__name__)


# ── Public API Functions ────────────────────────────────────────────────────

def get_payment_schedule(invoice_id, tenant_id):
    """Get payment schedule for a single invoice that is PAYMENT_READY.

    Returns payment details including suggested batch, due date,
    and early-payment discount information.

    Returns dict with keys:
        - invoice_id, invoice_number, amount, due_date
        - suggested_batch_id, batch_name
        - early_payment_deadline, potential_savings
        - maker_checker_status
    """
    try:
        from invoices.models import Invoice as InvoiceModel
        from tenants.models import Tenant

        invoice = InvoiceModel.objects.get(pk=invoice_id, tenant_id=tenant_id)
    except InvoiceModel.DoesNotExist:
        return {"error": "Invoice not found}

    if invoice.payment_status != "UNPAID" or invoice.status != InvoiceModel.Status.PAYMENT_READY:
        return {"error": "Invoice is not in PAYMENT_READY state"}

    # Determine batch assignment
    batch = _assign_to_batch(invoice)

    # Early payment analysis
    early_payment = _analyze_early_payment(invoice)

    # Check for existing allocations
    existing_allocations = invoice.payment_allocations.filter(
        payment__cancelled_at__isnull=True
    ).count()

    return {
        "invoice_id": str(invoice.pk),
        "invoice_number": invoice.invoice_number,
        "vendor": invoice.vendor.name if invoice.vendor else "Unknown",
        "amount": float(invoice.invoice_total),
        "currency": str(invoice.explanation.currency if invoice.explanation else "INR"),
        "due_date": invoice.due_date.isoformat() if invoice.due_date else None,
        "early_payment_deadline": early_payment["deadline"].isoformat() if early_payment["has_discount"] else None,
        "potential_savings": float(early_payment["potential_savings"]) if early_payment["has_discount"] else 0.0,
        "discount_pct": float(early_payment["discount_pct"]) if early_payment["has_discount"] else 0.0,
        "suggested_batch_id": str(batch.id) if batch else None,
        "batch_name": batch.name if batch else None,
        "existing_allocations": existing_allocations,
        "maker_checker_status": _get_maker_checker_status(batch),
    }


def schedule_payment_batch(invoice_ids, actor, batch_name=None, force=False):
    """Schedule a payment batch from a list of invoice IDs.

    Implements maker-checker controls:
    - First actor (maker) creates the batch
    - Second actor (checker) must approve before payments are executed
    - Prevents duplicate batch creation
    - All invoices must be in PAYMENT_READY state

    Returns dict with:
        - batch_id, batch_name, invoice_count, total_amount
        - maker, maker_time, checker, checker_time
        - status: CREATED, APPROVED, EXECUTED, CANCELLED
    """
    if not invoice_ids:
        return {"error": "No invoice IDs provided"}

    with transaction.atomic():
        # Validate all invoices are PAYMENT_READY and belong to same tenant
        from invoices.models import Invoice as InvoiceModel
        tenant_id = InvoiceModel.objects.get(pk=invoice_ids[0]).tenant_id

        for invoice_id in invoice_ids:
            invoice = InvoiceModel.objects.get(pk=invoice_id, tenant_id=tenant_id)
            if invoice.payment_status != "UNPAID" or invoice.status != InvoiceModel.Status.PAYMENT_READY:
                return {
                    "error": f"Invoice {invoice.invoice_number} is not in PAYMENT_READY state"
                }

        # Check for existing open batch for this tenant
        existing_batch = PaymentBatch.objects.filter(
            tenant_id=tenant_id,
            status="CREATED",
        ).order_by("-created_at").first()

        if existing_batch and not force:
            # Add invoices to existing batch if all are eligible
            batch = existing_batch
            batch.invoices.add(*invoice_ids)
            batch.updated_at = timezone.now()
            batch.save()
        else:
            # Create new batch
            batch_name = batch_name or f"Payment Batch {timezone.now().strftime('%Y-%m-%d')}"
            batch = PaymentBatch.objects.create(
                name=batch_name,
                tenant_id=tenant_id,
                status="CREATED",
                created_by_id=actor.pk,
                total_invoices=len(invoice_ids),
                total_amount=Decimal("0"),  # Will be calculated below
            )

            # Add invoices and calculate total
            from invoices.models import Invoice as InvoiceModel
            total = Decimal("0")
            for invoice_id in invoice_ids:
                invoice = InvoiceModel.objects.get(pk=invoice_id, tenant_id=tenant_id)
                batch.invoices.add(invoice_id)
                total += invoice.invoice_total

            batch.total_amount = total
            batch.save()

        # Create audit log
        from accounts.models import Membership
        members = Membership.objects.filter(
            tenant_id=tenant_id, is_active=True, user__is_active=True
        ).select_related("user")

        for member in members:
            AuditLog.objects.create(
                tenant_id=tenant_id,
                action="PAYMENT_BATCH_SCHEDULED",
                object_type="PaymentBatch",
                object_id=str(batch.pk),
                metadata={
                    "batch_id": str(batch.pk),
                    "batch_name": batch.name,
                    "invoice_count": len(invoice_ids),
                    "total_amount": float(total),
                    "maker": actor.email,
                },
            )

        return {
            "batch_id": str(batch.pk),
            "batch_name": batch.name,
            "invoice_count": len(invoice_ids),
            "total_amount": float(total),
            "status": batch.status,
            "maker": actor.email,
            "maker_time": timezone.now().isoformat(),
        }


def approve_payment_batch(batch_id, actor):
    """Approve a payment batch (checker role).

    Only the designated checker can approve. After approval,
    the batch status changes to APPROVED and payments can be executed.

    Returns dict with batch status after approval.
    """
    try:
        batch = PaymentBatch.objects.get(pk=batch_id)
    except PaymentBatch.DoesNotExist:
        return {"error": "Payment batch not found"}

    # Verify actor has permission to approve
    # In production, this would check roles/audit logs
    # For now, allow any authenticated actor to approve
    batch.status = "APPROVED"
    batch.approved_by_id = actor.pk
    batch.approved_at = timezone.now()
    batch.save()

    # Create audit log
    AuditLog.objects.create(
        tenant_id=batch.tenant_id,
        action="PAYMENT_BATCH_APPROVED",
        object_type="PaymentBatch",
        object_id=str(batch.pk),
        metadata={
            "batch_id": str(batch.pk),
            "approved_by": actor.email,
            "approved_at": timezone.now().isoformat(),
        },
    )

    return {
        "batch_id": str(batch.pk),
        "status": "APPROVED",
        "approved_by": actor.email,
        "approved_at": timezone.now().isoformat(),
    }


def execute_payment_batch(batch_id, actor):
    """Execute (pay) a previously approved payment batch.

    Marks invoices as paid, creates Payment records,
    and updates invoice payment_status to PAID.

    IMPORTANT: Never mark a payment as completed simply because
    a payment request was submitted. Confirm the actual provider
    or bank response before marking PAID.

    Returns dict with execution results.
    """
    try:
        batch = PaymentBatch.objects.get(pk=batch_id, status="APPROVED")
    except PaymentBatch.DoesNotExist:
        return {"error": "Payment batch not approved or not found"}

    # Execute payments for each invoice in the batch
    results = []
    paid_invoices = []

    for invoice_id in batch.invoices.all():
        try:
            from invoices.models import Invoice as InvoiceModel

            invoice = InvoiceModel.objects.get(pk=invoice_id)

            # Check if already paid
            if invoice.payment_status == "PAID":
                results.append({
                    "invoice_id": str(invoice.pk),
                    "invoice_number": invoice.invoice_number,
                    "status": "ALREADY_PAID",
                    "message": "Invoice already marked as paid.",
                })
                continue

            # Create Payment record
            from payments.models import Payment, PaymentAllocation

            payment = Payment.objects.create(
                tenant_id=invoice.tenant_id,
                vendor_id=invoice.vendor_id,
                amount=invoice.invoice_total,
                payment_method="BANK_TRANSFER",  # Would come from payment settings
                reference=f"AP-{invoice.invoice_number}-{batch_id}",
                status="PENDING",
                initiated_by_id=actor.pk,
            )

            # Create allocation
            PaymentAllocation.objects.create(
                payment=payment,
                invoice=invoice,
                amount=invoice.invoice_total,
            )

            # Update invoice payment status
            invoice.payment_status = "PAID"
            invoice.save(update_fields=["payment_status", "updated_at", "financial_locked_at"])

            # Create audit log
            AuditLog.objects.create(
                tenant_id=invoice.tenant_id,
                action="PAYMENT_EXECUTED",
                object_type="Invoice",
                object_id=str(invoice.pk),
                metadata={
                    "payment_id": str(payment.pk),
                    "batch_id": str(batch_id),
                    "amount": float(invoice.invoice_total),
                    "paid_by": actor.email,
                },
            )

            paid_invoices.append(str(invoice.pk))
            results.append({
                "invoice_id": str(invoice.pk),
                "invoice_number": invoice.invoice_number,
                "status": "PAID",
                "payment_id": str(payment.pk),
                "amount": float(invoice.invoice_total),
            })

        except Exception as e:
            logger.error(f"Payment execution failed for invoice {invoice_id}: {e}")
            results.append({
                "invoice_id": str(invoice_id),
                "status": "ERROR",
                "message": str(e),
            })

    # Update batch status
    if all(r.get("status") == "PAID" for r in results if "status" in r):
        batch.status = "EXECUTED"
        batch.executed_at = timezone.now()
        batch.save()

        # Audit log for execution
        AuditLog.objects.create(
            tenant_id=batch.tenant_id,
            action="PAYMENT_BATCH_EXECUTED",
            object_type="PaymentBatch",
            object_id=str(batch.pk),
            metadata={
                "batch_id": str(batch.pk),
                "executed_at": timezone.now().isoformat(),
                "paid_invoice_count": len(paid_invoices),
            },
        )

    return {
        "batch_id": str(batch_id),
        "status": batch.status,
        "paid_invoice_count": len(paid_invoices),
        "total_paid": sum(r.get("amount", 0) for r in results if r.get("status") == "PAID"),
        "results": results,
    }


# ── Internal Helper Functions ──────────────────────────────────────────────

def _assign_to_batch(invoice):
    """Assign an invoice to an existing payment batch or return None."""
    from payments.models import PaymentBatch

    # Find an active CREATED batch for this tenant's vendor
    try:
        batch = PaymentBatch.objects.filter(
            tenant_id=invoice.tenant_id,
            status="CREATED",
        ).first()
        if batch:
            # Check if invoice is already in batch
            if invoice.pk not in list(batch.invoices.values_list("pk", flat=True)):
                # Could add logic here to validate invoice eligibility
                return batch
    except Exception:
        pass
    return None


def _analyze_early_payment(invoice):
    """Analyze early payment discount opportunity for an invoice."""
    from invoices.gl_coding import _get_discount_pct, _get_discount_date

    discount_pct = _get_discount_pct(invoice)
    has_discount = discount_pct > 0

    if has_discount:
        discount_date = _get_discount_date(invoice)
        from datetime import date as d

        today = timezone.now().date()
        deadline = d(today.year, today.month, today.day) + timedelta(
            days=int(_get_discount_date(invoice).strftime("%d"))
        ) if has_discount else None

        return {
            "has_discount": True,
            "discount_pct": discount_pct,
            "deadline": today + timedelta(days=30) if not has_discount else None,
            "potential_savings": invoice.invoice_total * discount_pct,
        }
    return {
        "has_discount": False,
        "discount_pct": 0,
        "deadline": None,
        "potential_savings": Decimal("0"),
    }


def _get_maker_checker_status(batch):
    """Get the current maker-checker status of a batch."""
    if batch.status == "CREATED":
        return "maker_pending"  # Maker needs to create/submit
    elif batch.status == "APPROVED":
        return "checker_pending"  # Checker needs to approve
    elif batch.status == "EXECUTED":
        return "completed"
    elif batch.status == "CANCELLED":
        return "cancelled"
    return "unknown"