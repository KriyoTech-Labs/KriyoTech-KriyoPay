from calendar import monthrange
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta

from django.db.models import DateTimeField
from django.db.models.functions import TruncDate, TruncMonth, TruncWeek
from django.utils import timezone
from rest_framework import serializers

from .dimensions import DIMENSIONS


DAY = timedelta(days=1)


class AnalyticsFilters(serializers.Serializer):
    period = serializers.ChoiceField(choices=[
        "today", "yesterday", "last7", "last30", "last90", "month", "previous_month",
        "quarter", "previous_quarter", "financial_year", "previous_financial_year", "custom",
    ], default="last30")
    start = serializers.DateField(required=False, input_formats=["%Y-%m-%d"])
    end = serializers.DateField(required=False, input_formats=["%Y-%m-%d"])
    compare = serializers.BooleanField(default=True)
    granularity = serializers.ChoiceField(choices=["auto", "day", "week", "month"], default="auto")
    export = serializers.ChoiceField(choices=["csv", "xlsx", "pdf"], required=False)
    dimension = serializers.ChoiceField(choices=DIMENSIONS, required=False, default="")
    value = serializers.CharField(max_length=80, required=False, default="")
    lookup = serializers.CharField(max_length=100, required=False, default="")

    def validate(self, data):
        today = timezone.localdate()
        if (data["value"] or data["lookup"]) and not data["dimension"]:
            raise serializers.ValidationError("Choose a reporting dimension before supplying a value or search.")
        preset = data["period"]
        if preset != "custom" and ("start" in data or "end" in data):
            raise serializers.ValidationError("Choose Custom range to supply start and end dates.")
        start, end = reporting_dates(preset, data, today)
        if not start or not end or start < date(1901, 1, 1) or start > end or end > today or (end - start).days > 365:
            raise serializers.ValidationError("Choose an inclusive range of up to 366 days ending today or earlier.")
        size = (end - start).days + 1
        granularity = data["granularity"]
        if granularity == "auto":
            granularity = "day" if size <= 35 else "week" if size <= 120 else "month"
        data["window"] = ReportingWindow(start, end, granularity, data["compare"])
        return data


def reporting_dates(preset, data, today):
    if preset == "custom":
        return data.get("start"), data.get("end")
    if preset == "yesterday":
        return today - DAY, today - DAY
    durations = {"today": 1, "last7": 7, "last30": 30, "last90": 90}
    if preset in durations:
        return today - DAY * (durations[preset] - 1), today
    if preset == "month":
        return today.replace(day=1), today
    if preset == "previous_month":
        end = today.replace(day=1) - DAY
        return end.replace(day=1), end
    quarter = today.replace(month=1 + 3 * ((today.month - 1) // 3), day=1)
    if preset == "quarter":
        return quarter, today
    if preset == "previous_quarter":
        end = quarter - DAY
        return end.replace(month=end.month - 2, day=1), end
    year_start = date(today.year - (today.month < 4), 4, 1)
    if preset == "financial_year":
        return year_start, today
    return year_start.replace(year=year_start.year - 1), year_start - DAY


@dataclass(frozen=True)
class ReportingWindow:
    start: date
    end: date
    granularity: str
    compare: bool

    @property
    def previous(self):
        return self.start - (self.end - self.start) - DAY, self.start - DAY

    def filter(self, rows, field, previous=False):
        start, end = self.previous if previous else (self.start, self.end)
        model = rows.model
        for relation in field.split("__")[:-1]:
            model = model._meta.get_field(relation).related_model
        if isinstance(model._meta.get_field(field.split("__")[-1]), DateTimeField):
            lower = timezone.make_aware(datetime.combine(start, time.min))
            upper = timezone.make_aware(datetime.combine(end + DAY, time.min))
            return rows.filter(**{f"{field}__gte": lower, f"{field}__lt": upper})
        return rows.filter(**{f"{field}__range": (start, end)})

    def grouping(self, field):
        return {"day": TruncDate, "week": TruncWeek, "month": TruncMonth}[self.granularity](field)

    def bucket(self, day):
        if self.granularity == "month":
            return day.replace(day=1)
        if self.granularity == "week":
            return day - DAY * day.weekday()
        return day

    def days(self):
        day = self.bucket(self.start)
        while day <= self.end:
            yield day
            length = {"day": 1, "week": 7, "month": monthrange(day.year, day.month)[1]}
            day += DAY * length[self.granularity]
