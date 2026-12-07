from calendar import monthrange
from datetime import date, timedelta
from decimal import Decimal
from statistics import mean

from django.db.models import Count, F, Q, Sum
from django.db.models.functions import TruncDate, TruncMonth

from ledger.models import AccountType, FiscalPeriod

from .periods import DAY, ReportingWindow


def forecast_weekly_deliveries(rows, last_complete_day):
    """Validate a trailing four-week mean against a last-week baseline."""
    week = timedelta(days=7)
    start = last_complete_day - 12 * week + DAY
    history = ReportingWindow(start, last_complete_day, "day", False)
    daily = history.filter(rows, "delivery_at").order_by().annotate(
        day=TruncDate("delivery_at"),
    ).values("day").annotate(total=Count("pk"))
    totals = [0] * 12
    for row in daily:
        totals[(row["day"] - start).days // 7] += row["total"]
    return delivery_projection(totals, last_complete_day)


def delivery_projection(totals, last_complete_day):
    if len(totals) != 12 or any(value == 0 for value in totals) or sum(totals) < 24:
        return None
    estimates = [mean(totals[index - 4:index]) for index in range(4, 12)]
    errors = [abs(actual - estimate) for actual, estimate in zip(totals[4:], estimates)]
    baseline = [abs(totals[index] - totals[index - 1]) for index in range(4, 12)]
    validation_error = mean(errors)
    if validation_error > mean(baseline):
        return None
    estimate = mean(totals[-4:])
    spread = max(errors)
    return {
        "start": (last_complete_day + DAY).isoformat(),
        "end": (last_complete_day + 7 * DAY).isoformat(),
        "estimate": round(estimate, 1),
        "low": round(max(0, estimate - spread), 1),
        "high": round(estimate + spread, 1),
        "mae": round(validation_error, 1),
        "baseline_mae": round(mean(baseline), 1),
        "validation_weeks": len(errors),
        "history": [{"start": (last_complete_day - DAY * (83 - index * 7)).isoformat(), "actual": value}
                    for index, value in enumerate(totals)],
        "href": "/fleet/trips",
    }


def shift_month(source, change):
    year, month = divmod(source.year * 12 + source.month - 1 + change, 12)
    return date(year, month + 1, 1)


def forecast_closed_ledger(lines, fiscal_periods, last_complete_day):
    next_month = shift_month(last_complete_day, 0)
    if last_complete_day.day == monthrange(last_complete_day.year, last_complete_day.month)[1]:
        next_month = shift_month(last_complete_day, 1)
    months = [shift_month(next_month, index) for index in range(-12, 0)]
    last_day = next_month - DAY
    closed = set(fiscal_periods.filter(
        period_start__in=months, period_end__lte=last_day, closed_at__isnull=False,
        status__in=[FiscalPeriod.Status.CLOSED, FiscalPeriod.Status.LOCKED],
    ).values_list("period_start", "period_end"))
    if any((month, shift_month(month, 1) - DAY) not in closed for month in months):
        return []
    groups = lines.filter(journal_entry__date__range=(months[0], last_day)).order_by().annotate(
        month=TruncMonth("journal_entry__date"),
    ).values("month").annotate(
        revenue=Sum(F("credit") - F("debit"), filter=Q(account__account_type=AccountType.REVENUE)),
        expenses=Sum(F("debit") - F("credit"), filter=Q(account__account_type__in=[AccountType.EXPENSE, AccountType.COGS])),
    )
    by_month = {row["month"]: row for row in groups}
    forecasts = []
    for key, title in [("revenue", "Ledger revenue"), ("expenses", "Ledger expenses")]:
        values = [by_month.get(month, {}).get(key) for month in months]
        if any(value is None or value <= 0 for value in values):
            continue
        errors = [abs(values[index] - mean(values[index - 3:index])) for index in range(3, 12)]
        naive_errors = [abs(values[index] - values[index - 1]) for index in range(3, 12)]
        if mean(errors) > mean(naive_errors):
            continue
        prediction = mean(values[-3:])
        spread = max(errors)
        forecasts.append({
            "id": key, "title": title, "start": next_month.isoformat(), "end": (shift_month(next_month, 1) - DAY).isoformat(),
            "estimate": f"{prediction:.2f}", "low": f"{max(Decimal(0), prediction - spread):.2f}",
            "high": f"{prediction + spread:.2f}", "mae": f"{mean(errors):.2f}",
            "baseline_mae": f"{mean(naive_errors):.2f}", "validation_months": len(errors),
            "href": "/accounting?register=journal",
        })
    return forecasts
