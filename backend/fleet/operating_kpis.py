from datetime import datetime, time, timedelta
from decimal import Decimal
from itertools import groupby

from django.db import transaction
from django.db.models import Case, Count, F, Q, Sum, When
from django.db.models.functions import Abs
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import Membership
from accounts.permissions import HasTenantMembership
from accounts.workspace_access import workspace_is_operational
from audit.models import AuditLog
from config.branch_scope import apply_branch_filter, get_selected_branch
from .models import FleetMaintenanceRecord, FleetOperatingKPITargets, FleetTrip, FleetVehicle, ReturnLoadOffer, TripExpenseLine


METRIC_LABELS = {
    "fuel": "Fuel share",
    "repair": "Trip repair share",
    "downtime": "Recorded breakdown time",
    "empty_trips": "Empty delivery trips",
    "return_bookings": "Return-load booking rate",
}
EDIT_TARGET_ROLES = {Membership.Role.OWNER, Membership.Role.FINANCE}
KPI_ROLES = EDIT_TARGET_ROLES | {Membership.Role.FLEET, Membership.Role.APPROVER}


def target_status(metric, actual, target):
    if target is None:
        return "NO_TARGET"
    if actual is None:
        return "INSUFFICIENT_DATA"
    value, limit = Decimal(actual), Decimal(target)
    if metric == "return_bookings":
        return "BELOW_TARGET" if value < limit else "WITHIN_TARGET"
    return "ABOVE_TARGET" if value > limit else "WITHIN_TARGET"


class TargetUpdate(serializers.Serializer):
    revision = serializers.IntegerField(min_value=0)
    targets = serializers.DictField(child=serializers.DecimalField(
        max_digits=5, decimal_places=2, min_value=Decimal(0), max_value=Decimal(100), allow_null=True,
    ), allow_empty=False)

    def validate_targets(self, targets):
        if set(targets) - METRIC_LABELS.keys():
            raise serializers.ValidationError("Choose a supported fleet metric.")
        return targets


def rounded(value):
    return str(value.quantize(Decimal("0.01")))


def percentage(part, whole):
    return rounded(Decimal(part) * 100 / Decimal(whole)) if whole > 0 else None


def hours(duration):
    return Decimal(duration // timedelta(microseconds=1)) / Decimal(3_600_000_000)


def downtime_hours(records, vehicle_starts, now):
    total = timedelta()
    for vehicle_id, events in groupby(records, key=lambda row: row[0]):
        covered_until = vehicle_starts[vehicle_id]
        for _, breakdown, restored in events:
            start = max(breakdown, covered_until)
            end = min(restored or now, now)
            if end > start:
                total += end - start
                covered_until = end
    return hours(total)


def calculate_operating_kpis(tenant, now, scope):
    today = timezone.localdate(now)
    month_start = today.replace(day=1)
    window_start = timezone.make_aware(datetime.combine(month_start, time.min))
    trips = scope(FleetTrip.objects.filter(tenant=tenant))

    expenses = TripExpenseLine.objects.filter(
        tenant=tenant, trip__in=trips.exclude(status=FleetTrip.Status.CANCELLED),
        status=TripExpenseLine.ReviewStatus.APPROVED, is_estimated=False,
        incurred_at__range=(month_start, today),
    ).annotate(net_amount=Case(
        When(is_refund=True, then=-Abs("amount")), default=F("amount"),
    )).aggregate(
        total=Sum("net_amount", default=Decimal(0)),
        fuel=Sum("net_amount", filter=Q(category=TripExpenseLine.Category.FUEL), default=Decimal(0)),
        repair=Sum("net_amount", filter=Q(category=TripExpenseLine.Category.REPAIR), default=Decimal(0)),
    )

    vehicles = scope(FleetVehicle.objects.filter(
        tenant=tenant, status=FleetVehicle.Status.ACTIVE, created_at__lt=now,
    ))
    vehicle_starts = {
        vehicle_id: max(created_at, window_start)
        for vehicle_id, created_at in vehicles.values_list("pk", "created_at")
    }
    available_hours = hours(sum((now - start for start in vehicle_starts.values()), timedelta()))
    breakdowns = scope(FleetMaintenanceRecord.objects.filter(
        tenant=tenant, vehicle__in=vehicles, breakdown_at__lt=now,
    ).filter(Q(returned_to_service_at__isnull=True) | Q(returned_to_service_at__gt=window_start)))
    events = breakdowns.order_by("vehicle_id", "breakdown_at").values_list(
        "vehicle_id", "breakdown_at", "returned_to_service_at",
    )
    downtime = downtime_hours(events.iterator(chunk_size=1000), vehicle_starts, now)

    load_counts = trips.filter(delivery_at__gte=window_start, delivery_at__lte=now, status__in=(
        FleetTrip.Status.COMPLETED, FleetTrip.Status.SUBMITTED, FleetTrip.Status.APPROVED,
    )).aggregate(
        empty=Count("pk", filter=Q(load_state=FleetTrip.LoadState.EMPTY)),
        loaded=Count("pk", filter=Q(load_state=FleetTrip.LoadState.LOADED)),
    )
    known_loads = load_counts["empty"] + load_counts["loaded"]
    offers = ReturnLoadOffer.objects.filter(
        tenant=tenant, source_trip__in=trips, created_at__range=(window_start, now),
    ).aggregate(
        offered=Count("source_trip", distinct=True),
        booked=Count("source_trip", distinct=True, filter=Q(
            status=ReturnLoadOffer.Status.BOOKED, trip__in=trips.exclude(status=FleetTrip.Status.CANCELLED),
        )),
    )

    return {
        "from": month_start.isoformat(),
        "through": today.isoformat(),
        "as_of": now.isoformat(),
        "percentages": {
            "fuel": percentage(expenses["fuel"], expenses["total"]),
            "repair": percentage(expenses["repair"], expenses["total"]),
            "downtime": percentage(downtime, available_hours),
            "empty_trips": percentage(load_counts["empty"], known_loads),
            "return_bookings": percentage(offers["booked"], offers["offered"]),
        },
        "basis": {
            "trip_cost": rounded(expenses["total"]),
            "fuel_cost": rounded(expenses["fuel"]),
            "repair_cost": rounded(expenses["repair"]),
            "downtime_hours": rounded(downtime),
            "tracked_vehicle_hours": rounded(available_hours),
            "empty_trips": load_counts["empty"],
            "known_load_trips": known_loads,
            "booked_source_trips": offers["booked"],
            "offered_source_trips": offers["offered"],
        },
    }


class FleetOperatingKPIs(APIView):
    permission_classes = [HasTenantMembership]

    def get(self, request):
        role = request.membership.role
        if role not in KPI_ROLES:
            raise PermissionDenied("Fleet operations access required.")
        branch = get_selected_branch(request)
        config = FleetOperatingKPITargets.objects.filter(branch=branch).first() if branch else None
        targets = config.targets if config else {}
        metrics = calculate_operating_kpis(request.tenant, timezone.now(), lambda rows:
            rows.filter(branch=branch) if branch else apply_branch_filter(rows, request))
        return Response({
            **metrics,
            "branch": {"id": str(branch.pk), "name": branch.name} if branch else None,
            "targets": targets,
            "target_revision": config.revision if config else 0,
            "targets_checked_at": config.evaluated_at if config else None,
            "can_edit_targets": bool(branch and role in EDIT_TARGET_ROLES and
                workspace_is_operational(request.tenant, request.subscription)),
            "target_statuses": {key: target_status(key, actual, targets.get(key))
                for key, actual in metrics["percentages"].items()},
        }, headers={"Cache-Control": "no-store"})

    @transaction.atomic
    def patch(self, request):
        if request.membership.role not in EDIT_TARGET_ROLES:
            raise PermissionDenied("Only workspace owners and finance can edit branch KPI targets.")
        branch = get_selected_branch(request)
        if not branch:
            raise ValidationError({"detail": "Choose a branch before saving KPI targets."})
        changes = TargetUpdate(data=request.data)
        changes.is_valid(raise_exception=True)
        config, _ = FleetOperatingKPITargets.objects.select_for_update().get_or_create(branch=branch)
        if config.revision != changes.validated_data["revision"]:
            return Response({"detail": "These branch targets changed. Refresh the targets before saving again."}, status=409)
        previous = dict(config.targets)
        updates = {key: rounded(value) if value is not None else None
            for key, value in changes.validated_data["targets"].items()}
        config.targets = {key: value for key, value in {**previous, **updates}.items() if value is not None}
        if config.targets != previous:
            config.active_breaches = [key for key in config.active_breaches if key in config.targets]
            config.revision += 1
            config.save(update_fields=["targets", "active_breaches", "revision"])
            AuditLog.objects.create(tenant=request.tenant, branch=branch, actor=request.user,
                action="FLEET_KPI_TARGETS_UPDATED", object_type="Branch", object_id=str(branch.pk),
                metadata={"before": previous, "after": config.targets})
        return Response({"targets": config.targets, "target_revision": config.revision},
            headers={"Cache-Control": "no-store"})
