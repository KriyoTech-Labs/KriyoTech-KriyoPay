"""Cash flow forecasting engine for Accounts Payable.

Uses invoice payment data and contractual terms to forecast cash outflows.
Provides visibility into organizational liabilities for financial planning.

Key Features:
- Total outstanding payables
- Upcoming liabilities by due date
- Vendor-wise outstanding amounts
- Weekly/monthly cash requirements
- Early-payment discount opportunities
- Aging analysis

Never assumes payments are made; only forecasts based on terms and status.
"""

import logging
from collections import defaultdict
from datetime import date, datetime, timedelta
from decimal import Decimal

from django.conf import settings
from django.db.models import Q, Sum, Count, Avg
from django.utils import timezone

from .models import Invoice

logger = logging.getLogger(__name__)


# ── Public API ──────────────────────────────────────────────────────────────

def get_cash_flow_forecast(
    tenant,
    *,
    days_ahead: int = 90,
    include_early_payment: bool = True,
    include_aging: bool = True,
) -> dict:
    """Generate cash flow forecast for a tenant.

    Args:
        tenant: Tenant instance
        days_ahead: Number of days to forecast (default 90)
        include_early_payment: Whether to include early-payment discount analysis
        include_aging: Whether to include aging analysis

    Returns:
        dict with forecast data suitable for API response and frontend charts
    """
    try:
        # Core: unpaid invoices within forecast window
        today = timezone.now().date()
        end_date = today + timedelta(days=days_ahead)

        unpaid_invoices = Invoice.objects.filter(
            tenant=tenant,
            payment_status="UNPAID",
        ).select_related("vendor", "tenant")

        # Filter by due date within forecast window (or no due date = include)
        due_filter = Q(due_date__lte=end_date) | Q(due_date__isnull=True)
        unpaid_invoices = unpaid_invoices.filter(due_filter)

        # Build invoice list with calculated fields
        invoices = []
        total_outstanding = Decimal("0")
        vendor_outstanding = defaultdict(lambda: Decimal("0"))
        weekly_outflow = defaultdict(lambda: Decimal("0"))
        monthly_outflow = defaultdict(lambda: Decimal("0"))
        early_payment_savings = Decimal("0")

        for invoice in unpaid_invoices:
            due = invoice.due_date or today + timedelta(days=30)  # default 30 days if no due date
            days_to_due = (due - today).days
            if days_to_due < 0:
                days_to_due = 0  # already overdue

            # Categorize by period
            if days_to_due == 0:
                period = "overdue"
            elif days_to_due <= 7:
                period = "this_week"
            elif days_to_due <= 30:
                period = "this_month"
            elif days_to_due <= days_ahead:
                period = "future"
            else:
                period = "beyond_forecast"

            invoice_data = {
                "id": str(invoice.pk),
                "invoice_number": invoice.invoice_number,
                "vendor": invoice.vendor.name if invoice.vendor else "Unknown",
                "amount": float(invoice.invoice_total),
                "due_date": due.isoformat() if due else None,
                "days_to_due": days_to_due,
                "period": period,
                "discount_pct": _get_discount_pct(invoice),
                "discount_date": _get_discount_date(invoice),
                "discount_amount": _get_discount_amount(invoice),
                "payment_terms": invoice.payment_terms or "",
            }

            invoices.append(invoice_data)
            total_outstanding += invoice.invoice_total
            vendor_outstanding[invoice.vendor_id if invoice.vendor else 0] += invoice.invoice_total

            # Weekly allocation
            if days_to_due < 30:
                week_idx = min(days_to_due // 7, 7)  # cap at 8 weeks
                weekly_outflow[week_idx] += invoice.invoice_total

            # Monthly allocation
            if days_to_due < 90:
                month_key = today.replace(day=1) + timedelta(days=days_to_due // 30 * 30)
                # Be more precise: assign to the month the due date falls in
                month_key = due.replace(day=1) if due else today.replace(day=1)
                monthly_outflow[month_key] += invoice.invoice_total

            # Early payment discount analysis
            if include_early_payment and invoice.payment_terms:
                discount_info = _analyze_early_payment(invoice, today)
                if discount_info["has_discount"]:
                    early_payment_savings += discount_info["potential_savings"]

        # Sort results
        sorted_weekly = sorted(weekly_outflow.items())
        sorted_monthly = sorted(monthly_outflow.items(), key=lambda x: x[0])

        # Aging breakdown
        aging = _calculate_aging(unpaid_invoices, today) if include_aging else {}

        # Summary KPIs
        total_weeks = max(len(weekly_outflow), 1)
        avg_weekly = total_outstanding / total_weeks if total_outstanding > 0 else Decimal("0")

        forecast = {
            "period_days": days_ahead,
            "generated_at": timezone.now().isoformat(),
            "total_outstanding": float(total_outstanding),
            "total_invoices": unpaid_invoices.count(),
            "avg_weekly_outflow": float(avg_weekly),
            "early_payment_savings": {
                "has_discount": early_payment_savings > 0,
                "potential_savings": float(early_payment_savings),
                "details": _get_early_payment_details(invoices),
            },
            "aging": aging,
            "weekly_outflow": [
                {"week": i, "amount": float(amount)} for i, amount in sorted_weekly
            ],
            "monthly_outflow": [
                {"month": m.strftime("%B %Y"), "amount": float(amount)}
                for m, amount in sorted_monthly
            ],
            "vendor_outstanding": [
                {
                    "vendor_id": vid,
                    "vendor_name": _get_vendor_name(vid, tenant),
                    "amount": float(amt),
                }
                for vid, amt in sorted(vendor_outstanding.items(), key=lambda x: -x[1])
            ],
            "invoices": invoices,
        }

        return forecast

    except Exception as e:
        logger.warning(f"Cash flow forecast generation failed: {e}")
        return _forecast_error(str(e))


def get_vendor_outstanding(vendor, tenant) -> dict:
    """Get outstanding amount for a specific vendor.

    Args:
        vendor: Vendor instance
        tenant: Tenant instance

    Returns:
        dict with outstanding amount, invoice count, aging breakdown
    """
    from invoices.models import Invoice as InvoiceModel

    unpaid = InvoiceModel.objects.filter(
        tenant=tenant,
        vendor=vendor,
        payment_status="UNPAID",
    )

    total = sum(inv.invoice_total for inv in unpaid)
    count = unpaid.count()

    # Simple aging: overdue vs upcoming
    today = timezone.now().date()
    overdue = unpaid.filter(due_date__lt=today).count()
    upcoming = unpaid.filter(due_date__gte=today).count()

    return {
        "vendor_id": str(vendor.pk),
        "vendor_name": vendor.name,
        "outstanding_amount": float(total),
        "invoice_count": count,
        "overdue_count": overdue,
        "upcoming_count": upcoming,
        "aging": {
            "overdue": overdue,
            "upcoming": upcoming,
            "total": count,
        },
    }


# ── Internal Helpers ───────────────────────────────────────────────────────

def _get_discount_pct(invoice) -> Decimal:
    """Extract discount percentage from payment terms."""
    terms = invoice.payment_terms or ""
    # Look for common patterns: 2/10 net 30, 1% 10 net 30, etc.
    import re
    matches = re.findall(r"([0-9]+\.?[0-9]*)%.*?(\d+)\s*d[ae]y", terms, re.IGNORECASE)
    if matches:
        return Decimal(matches[0][0]) / Decimal("100")
    return Decimal("0")


def _get_discount_date(invoice) -> date:
    """Extract discount deadline from payment terms."""
    from datetime import date
    terms = invoice.payment_terms or ""
    # Look for patterns like "2/10 net 30" - discount by day 10
    import re
    matches = re.findall(r"(\d+)\s*d[ae]y", terms, re.IGNORECASE)
    if matches:
        try:
            return timezone.now().date() + timedelta(days=int(matches[0]))
        except (ValueError, OverflowError):
            pass
    return timezone.now().date() + timedelta(days=30)


def _get_discount_amount(invoice) -> Decimal:
    """Calculate potential discount amount."""
    amount = invoice.invoice_total
    pct = _get_discount_pct(invoice)
    return amount * pct


def _analyze_early_payment(invoice, today: date) -> dict:
    """Analyze if early payment saves money via discounts."""
    has_discount = _get_discount_pct(invoice) > 0
    discount_date = _get_discount_date(invoice)

    return {
        "has_discount": has_discount,
        "discount_pct": _get_discount_pct(invoice),
        "discount_date": discount_date,
        "potential_savings": _get_discount_amount(invoice),
        "would_save_if_paid_by": discount_date,
    }


def _get_early_payment_details(invoices) -> list:
    """Get list of invoices with early-payment discount opportunities."""
    details = []
    for inv in invoices:
        if _get_discount_pct(inv) > 0:
            details.append(
                {
                    "invoice_number": inv.get("invoice_number", ""),
                    "amount": inv.get("amount", 0),
                    "discount_pct": float(_get_discount_pct(inv)),
                    "discount_date": inv.get("discount_date", "").isoformat() if inv.get("discount_date") else "",
                    "potential_savings": float(_get_discount_amount(inv)),
                }
            )
    return details


def _calculate_aging(invoices, today: date) -> dict:
    """Calculate invoice aging breakdown."""
    aging = {
        "current": 0,       # not yet due
        "1_30_days": 0,     # due within 30 days
        "31_60_days": 0,    # due 31-60 days
        "61_90_days": 0,    # due 61-90 days
        "over_90_days": 0,  # due more than 90 days
    }

    for inv in invoices:
        due = inv.due_date or today
        if due:
            delta = (today - due).days
            if delta <= 0:
                aging["current"] += 1
            elif delta <= 30:
                aging["1_30_days"] += 1
            elif delta <= 60:
                aging["31_60_days"] += 1
            elif delta <= 90:
                aging["61_90_days"] += 1
            else:
                aging["over_90_days"] += 1

    return aging


def _forecast_error(message: str) -> dict:
    """Return standardized error response for forecast failures."""
    return {
        "period_days": 0,
        "generated_at": timezone.now().isoformat(),
        "total_outstanding": 0.0,
        "total_invoices": 0,
        "avg_weekly_outflow": 0.0,
        "early_payment_savings": {"has_discount": False, "potential_savings": 0.0, "details": []},
        "aging": {"current": 0, "1_30_days": 0, "31_60_days": 0, "61_90_days": 0, "over_90_days": 0},
        "weekly_outflow": [],
        "monthly_outflow": [],
        "vendor_outstanding": [],
        "invoices": [],
        "error": message,
    }


def _get_vendor_name(vendor_id, tenant) -> str:
    """Get vendor name by ID."""
    from invoices.models import Invoice as InvoiceModel

    try:
        inv = InvoiceModel.objects.filter(tenant=tenant, vendor_id=vendor_id).first()
        return inv.vendor.name if inv and inv.vendor else f"Vendor {vendor_id}"
    except Exception:
        return f"Vendor {vendor_id}"