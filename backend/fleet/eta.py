from dataclasses import dataclass
from datetime import datetime, timedelta

from django.db.models import Exists, OuterRef, Prefetch, Subquery
from fleet_trips.models import FleetDeliveryAttempt

from .models import FleetTripLocation, FleetTripStop


GPS_FRESHNESS = timedelta(minutes=2)
ROAD_ETA_FRESHNESS = timedelta(minutes=10)


def pending_stops():
    retries = FleetDeliveryAttempt.objects.filter(stop_id=OuterRef("pk"), retry_starts_at__isnull=False)
    return FleetTripStop.objects.filter(status__in=(
        FleetTripStop.Status.PLANNED, FleetTripStop.Status.ARRIVED,
    )).annotate(is_redelivery=Exists(retries)).select_related("order").order_by("sequence")


def with_eta_inputs(trips):
    attempt = FleetDeliveryAttempt.objects.filter(trip_id=OuterRef("pk"), stop__isnull=True).order_by("-number")
    return trips.select_related("tenant", "transport_order", "latest_phone_location").annotate(
        has_eta_stops=Exists(FleetTripStop.objects.filter(trip_id=OuterRef("pk"))),
        direct_delivery_outcome=Subquery(attempt.values("outcome")[:1]),
        direct_retry_start=Subquery(attempt.values("retry_starts_at")[:1]),
        direct_retry_end=Subquery(attempt.values("retry_ends_at")[:1]),
    ).prefetch_related(Prefetch("stops", queryset=pending_stops(), to_attr="pending_eta_stops"))


@dataclass(frozen=True)
class DeliveryTarget:
    address: str
    due_at: datetime | None
    stop_id: str | None = None
    arrived_at: datetime | None = None
    waypoints: tuple = ()
    retry_starts_at: datetime | None = None


def delivery_target(trip):
    stops = getattr(trip, "pending_eta_stops", None)
    if stops is None:
        stops = pending_stops().filter(trip=trip)
    waypoints = []
    for stop in stops:
        address = stop.address.strip()
        if stop.kind == FleetTripStop.Kind.DELIVERY:
            due = stop.window_end if stop.is_redelivery else stop.order.delivery_due_at or stop.window_end
            return DeliveryTarget(address, due, str(stop.pk),
                stop.actual_at if stop.status == FleetTripStop.Status.ARRIVED else None, tuple(waypoints),
                stop.window_start if stop.is_redelivery else None)
        if stop.status == FleetTripStop.Status.PLANNED:
            waypoints.append(address)
    has_stops = getattr(trip, "has_eta_stops", None)
    if trip.delivery_at or (trip.stops.exists() if has_stops is None else has_stops):
        return None
    order = trip.transport_order
    if hasattr(trip, "direct_delivery_outcome"):
        failed = trip.direct_delivery_outcome == FleetDeliveryAttempt.Outcome.FAILED
        start, end = trip.direct_retry_start, trip.direct_retry_end
    else:
        latest = FleetDeliveryAttempt.objects.filter(trip=trip, stop__isnull=True).order_by("-number").first() if order else None
        failed = latest and latest.outcome == FleetDeliveryAttempt.Outcome.FAILED
        start, end = (latest.retry_starts_at, latest.retry_ends_at) if latest else (None, None)
    if failed and not start:
        return None
    due = end if failed else order.delivery_due_at if order else None
    return DeliveryTarget(trip.destination or (order.destination if order else ""), due, retry_starts_at=start if failed else None)


@dataclass(frozen=True)
class DeliveryTiming:
    target: DeliveryTarget | None
    arrival: datetime | None = None
    method: str | None = None
    updated_at: datetime | None = None
    sample_count: int = 0

    def risk_status(self, now):
        if not self.target or not self.target.due_at:
            return None
        if self.target.arrived_at is None and now > self.target.due_at:
            return "OVERDUE"
        if self.arrival and self.arrival > self.target.due_at:
            return "ARRIVED_LATE" if self.target.arrived_at else "AT_RISK"
        return None

    def warning(self, now):
        status = self.risk_status(now)
        if status == "OVERDUE":
            return "The delivery deadline has passed and arrival has not been recorded."
        if status == "ARRIVED_LATE":
            return "Arrival at the delivery stop was recorded after its deadline."
        if status == "AT_RISK":
            delay = max(1, int((self.arrival - self.target.due_at).total_seconds() // 60))
            source = "Google Maps traffic estimate" if self.method == "GOOGLE_TRAFFIC" else "historical route estimate"
            return f"The {source} projects arrival about {delay} minute(s) after the delivery deadline."
        return None


def delivery_timing(trip, now, baselines):
    from .views import normalize_location
    target = delivery_target(trip)
    if not target:
        return DeliveryTiming(None)
    if target.arrived_at:
        return DeliveryTiming(target, target.arrived_at, "RECORDED_ARRIVAL", target.arrived_at)
    try:
        location = trip.latest_phone_location
    except FleetTripLocation.DoesNotExist:
        location = None
    if target.stop_id:
        road_eta, road_updated = trip.next_stop_eta_at, trip.next_stop_eta_updated_at
    elif trip.eta_source == "GOOGLE_TRAFFIC":
        road_eta, road_updated = trip.predicted_arrival_at, trip.route_refreshed_at
    else:
        road_eta = road_updated = None
    if (road_eta and road_updated and now - road_updated < ROAD_ETA_FRESHNESS
            and (not trip.eta_refresh_requested_at or trip.eta_refresh_requested_at <= road_updated)
            and location and now - location.captured_at <= GPS_FRESHNESS
            and trip.tenant.settings.get("fleet_controls", {}).get("route_eta_enabled", False)):
        return DeliveryTiming(target, max(now, road_eta, target.retry_starts_at or now), "GOOGLE_TRAFFIC", road_updated)
    # Use a historical lane only when it covers the current target and no pickup remains.
    destination = trip.destination or (trip.transport_order.destination if trip.transport_order_id else "")
    if target.retry_starts_at or target.stop_id and (target.waypoints or normalize_location(target.address) != normalize_location(destination)):
        return DeliveryTiming(target)
    origin = trip.origin or (trip.transport_order.origin if trip.transport_order_id else "")
    baseline = baselines.get((normalize_location(origin), normalize_location(target.address)))
    departure = trip.loaded_at or trip.pickup_at or trip.starts_at
    if baseline and departure:
        arrival = max(now, departure + timedelta(seconds=baseline["median_seconds"]))
        return DeliveryTiming(target, arrival, "HISTORICAL_ROUTE_MEDIAN", departure, baseline["sample_count"])
    return DeliveryTiming(target)
