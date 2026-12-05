from collections import defaultdict
from datetime import timedelta
from decimal import Decimal

from django.db import transaction
from django.db.models import Count, Exists, OuterRef, Prefetch, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError
from rest_framework.generics import GenericAPIView
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response

from accounts.models import Membership
from accounts.permissions import HasTenantMembership
from audit.models import AuditLog
from config.branch_scope import scope_to_selected_branch
from fleet_trips.models import FleetDeliveryAttempt

from .models import FleetDriver, FleetDriverSchedule, FleetResourceReservation, FleetTrip, FleetTripStop, FleetVehicle

Attempt = FleetDeliveryAttempt
Stop = FleetTripStop
FAILED = Attempt.Outcome.FAILED
DELIVERED = Attempt.Outcome.DELIVERED
EDIT_ROLES = {Membership.Role.OWNER, Membership.Role.FINANCE, Membership.Role.FLEET, Membership.Role.PURCHASE}
READ_ROLES = {Membership.Role.OWNER, Membership.Role.FINANCE, Membership.Role.FLEET, Membership.Role.APPROVER}


class DeliveryConflict(APIException):
    status_code = 409


class AttemptChange(serializers.Serializer):
    action = serializers.ChoiceField(choices=["fail", "schedule"])
    stop_id = serializers.UUIDField(required=False)
    attempt_number = serializers.IntegerField(min_value=1, required=False)
    attempt_id = serializers.UUIDField(required=False)
    reason = serializers.ChoiceField(choices=Attempt.Reason.choices, required=False)
    note = serializers.CharField(max_length=500, allow_blank=True, default="")
    starts_at = serializers.DateTimeField(required=False)
    ends_at = serializers.DateTimeField(required=False)
    driver_hours_confirmed = serializers.BooleanField(default=False)


def attempts_for(trip, stop=None):
    return Attempt.objects.filter(tenant_id=trip.tenant_id, trip=trip, stop=stop).order_by("-number")


def retry_guard(latest, now):
    if latest and latest.outcome == FAILED:
        if not latest.retry_starts_at:
            raise DeliveryConflict("Schedule redelivery before recording another attempt.")
        if now < latest.retry_starts_at:
            raise DeliveryConflict("The redelivery window has not started.")


def unresolved_attempts(rows):
    newest = Attempt.objects.filter(trip_id=OuterRef("trip_id"), tenant_id=OuterRef("tenant_id"), number__gt=OuterRef("number"))
    same_stop = newest.filter(stop_id=OuterRef("stop_id"))
    direct = newest.filter(stop__isnull=True)
    return rows.filter(outcome=FAILED).filter(
        Q(stop__isnull=True) & ~Exists(direct) | Q(stop__isnull=False) & ~Exists(same_stop)
    )


def unresolved_failure(trip):
    return unresolved_attempts(Attempt.objects.filter(trip=trip, tenant_id=trip.tenant_id)).exists()


def audited(trip, actor, action, attempt, **extra):
    AuditLog.objects.create(tenant_id=trip.tenant_id, branch_id=trip.branch_id, actor=actor,
        action=action, object_type="FleetDeliveryAttempt", object_id=str(attempt.pk),
        metadata={"trip_id": str(trip.pk), "order_id": str(attempt.order_id), "attempt_number": attempt.number,
                  "stop_id": str(attempt.stop_id) if attempt.stop_id else None, **extra})


def delivered(trip, actor, now, stop=None):
    order_id = stop.order_id if stop else trip.transport_order_id
    if not order_id:
        return
    latest = attempts_for(trip, stop).first()
    retry_guard(latest, now)
    attempt = Attempt.objects.create(tenant_id=trip.tenant_id, trip=trip, stop=stop, order_id=order_id,
        number=latest.number + 1 if latest else 1, outcome=DELIVERED, occurred_at=now, recorded_by=actor)
    audited(trip, actor, "FLEET_DELIVERY_SUCCEEDED", attempt)


def earlier_pending(trip, stop):
    return Stop.objects.filter(tenant_id=trip.tenant_id, trip=trip, sequence__lt=stop.sequence,
        status__in=[Stop.Status.PLANNED, Stop.Status.ARRIVED]).exists()


def fail(request, trip, stop, latest, data, now):
    from .customer_notifications import queue_delivery_notice

    reason = data.get("reason")
    if not reason or (reason == Attempt.Reason.OTHER and not data["note"]):
        raise ValidationError("Choose a failure reason and explain it when using Other.")
    expected = data.get("attempt_number")
    if latest and latest.number == expected and latest.outcome == FAILED:
        if latest.reason == reason and latest.note == data["note"]:
            return latest
        raise DeliveryConflict("This attempt already has a recorded outcome. Refresh the trip.")
    number = latest.number + 1 if latest else 1
    if expected != number:
        raise DeliveryConflict("The delivery attempt changed. Refresh the trip.")
    retry_guard(latest, now)
    if stop and stop.status != Stop.Status.ARRIVED:
        raise DeliveryConflict("Record arrival at this delivery stop before marking the attempt failed.")
    if stop:
        stop.status = Stop.Status.FAILED
        stop.save(update_fields=["status"])
    order_id = stop.order_id if stop else trip.transport_order_id
    attempt = Attempt.objects.create(tenant_id=trip.tenant_id, trip=trip, stop=stop, order_id=order_id,
        number=number, reason=reason, note=data["note"], outcome=FAILED, occurred_at=now, recorded_by=request.user)
    trip.eta_refresh_requested_at = now
    trip.save(update_fields=["eta_refresh_requested_at", "updated_at"])
    audited(trip, request.user, "FLEET_DELIVERY_FAILED", attempt, reason=reason, note=data["note"])
    queue_delivery_notice(attempt, "attempt-failed")
    return attempt


def schedule(request, trip, stop, latest, data, now):
    from .customer_notifications import queue_delivery_notice
    from .dispatch_planning import _driver_schedule, _resource_conflict

    if not latest or latest.pk != data.get("attempt_id") or latest.outcome != FAILED:
        raise DeliveryConflict("Select the most recent failed attempt before scheduling redelivery.")
    start, end = data.get("starts_at"), data.get("ends_at")
    if not start or not end or end <= start or end - start > timedelta(days=1):
        raise ValidationError("Choose a redelivery window with a start and an end, up to 24 hours long.")
    if start < now:
        raise ValidationError("The redelivery window must start in the future.")
    if stop and stop.status not in {Stop.Status.FAILED, Stop.Status.PLANNED}:
        raise DeliveryConflict("This delivery is already being attempted.")
    # Recheck current resource availability while holding the same resource locks as dispatch.
    vehicle = FleetVehicle.objects.select_for_update().get(tenant_id=trip.tenant_id, pk=trip.vehicle_id)
    driver = FleetDriver.objects.select_for_update().get(tenant_id=trip.tenant_id, pk=trip.driver_id)
    if vehicle.status != FleetVehicle.Status.ACTIVE or driver.status != FleetDriver.Status.ACTIVE:
        raise DeliveryConflict("The assigned vehicle and driver must be active.")
    reservation = FleetResourceReservation.objects.select_for_update().filter(trip=trip, tenant_id=trip.tenant_id).first()
    checked_start = min(reservation.ends_at, start) if reservation and reservation.released_at is None else start
    conflict = _resource_conflict(request.tenant, vehicle, driver, checked_start, end, excluding_trip=trip.pk)
    available, explanation = _driver_schedule(driver, start, end)
    if conflict:
        raise DeliveryConflict(conflict)
    if available is None and FleetDriverSchedule.objects.filter(
        tenant=request.tenant, driver=driver, active=True, kind=FleetDriverSchedule.Kind.SHIFT,
        starts_at__date__in={timezone.localdate(start), timezone.localdate(end)},
    ).exists():
        raise DeliveryConflict("The recorded driver shift does not cover this redelivery window.")
    if available is False or (available is None and not data["driver_hours_confirmed"]):
        raise DeliveryConflict(explanation)
    if stop and Stop.objects.filter(trip=trip, kind=Stop.Kind.DELIVERY, window_end__gt=start,
        status__in=[Stop.Status.PLANNED, Stop.Status.ARRIVED], attempts__retry_starts_at__isnull=False,
    ).exclude(pk=stop.pk).exists():
        raise DeliveryConflict("Schedule this stop after the other redelivery already on the route.")
    if latest.retry_starts_at == start and latest.retry_ends_at == end:
        return latest
    previous_start, previous_end = latest.retry_starts_at, latest.retry_ends_at
    if stop:
        # Retain the delivery identity and move the retry after the remaining route.
        tail = Stop.objects.filter(trip=trip, tenant_id=trip.tenant_id).order_by("-sequence").first()
        if tail and tail.pk != stop.pk:
            if tail.sequence >= 32767:
                raise DeliveryConflict("This route has no available stop sequence.")
            stop.sequence = tail.sequence + 1
        stop.status, stop.actual_at = Stop.Status.PLANNED, None
        stop.window_start, stop.window_end, stop.planned_at = start, end, start
        stop.save(update_fields=["sequence", "status", "actual_at", "window_start", "window_end", "planned_at"])
    latest.retry_starts_at, latest.retry_ends_at, latest.retry_scheduled_by = start, end, request.user
    latest.retry_revision += 1
    latest.save(update_fields=["retry_starts_at", "retry_ends_at", "retry_scheduled_by", "retry_revision"])
    if reservation and reservation.released_at is None:
        reservation.starts_at = min(reservation.starts_at, start)
        reservation.ends_at = max(reservation.ends_at, end)
        reservation.save(update_fields=["starts_at", "ends_at"])
    else:
        FleetResourceReservation.objects.update_or_create(trip=trip, defaults={
            "tenant": request.tenant, "vehicle": vehicle, "driver": driver, "starts_at": start, "ends_at": end, "released_at": None,
        })
    trip.ends_at = max(trip.ends_at, end) if trip.ends_at else end
    trip.eta_refresh_requested_at = now
    trip.save(update_fields=["ends_at", "eta_refresh_requested_at", "updated_at"])
    audited(trip, request.user, "FLEET_REDELIVERY_SCHEDULED", latest,
        starts_at=start.isoformat(), ends_at=end.isoformat(),
        driver_hours_confirmed=data["driver_hours_confirmed"],
        previous_start=previous_start.isoformat() if previous_start else None,
        previous_end=previous_end.isoformat() if previous_end else None)
    queue_delivery_notice(latest, "redelivery-changed" if previous_start else "redelivery-scheduled")
    return latest


def attempt_data(attempt):
    return {
        "id": str(attempt.pk), "number": attempt.number, "outcome": attempt.outcome, "reason": attempt.reason,
        "reason_label": attempt.get_reason_display(), "note": attempt.note, "occurred_at": attempt.occurred_at,
        "retry_starts_at": attempt.retry_starts_at, "retry_ends_at": attempt.retry_ends_at,
    }


def trip_rows(request):
    return scope_to_selected_branch(FleetTrip.objects.filter(tenant=request.tenant), request)


class FleetDeliveryAttemptChange(GenericAPIView):
    permission_classes = [HasTenantMembership]

    @transaction.atomic
    def post(self, request, trip_id):
        trip = get_object_or_404(trip_rows(request).select_for_update(of=("self",)).select_related("driver"), pk=trip_id)
        assigned_driver = request.membership.role == Membership.Role.DRIVER and trip.driver.user_id == request.user.pk
        if request.membership.role not in EDIT_ROLES and not assigned_driver:
            raise PermissionDenied("Delivery edit permission required.")
        if trip.status != FleetTrip.Status.IN_PROGRESS:
            raise DeliveryConflict("Only deliveries on an in-progress trip can be updated.")
        serializer = AttemptChange(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if data["action"] == "schedule" and request.membership.role not in EDIT_ROLES:
            raise PermissionDenied("A dispatcher must schedule redelivery.")
        stops = Stop.objects.filter(tenant=request.tenant, trip=trip)
        stop = None
        if stop_id := data.get("stop_id"):
            stop = get_object_or_404(stops.select_for_update(of=("self",)), pk=stop_id, kind=Stop.Kind.DELIVERY,
                order__tenant=request.tenant)
        elif stops.exists() or not trip.transport_order_id or trip.transport_order.tenant_id != request.tenant.id:
            raise ValidationError("Select a delivery stop or a trip with a linked transport order.")
        latest = attempts_for(trip, stop).first()
        action = schedule if data["action"] == "schedule" else fail
        return Response(attempt_data(action(request, trip, stop, latest, data, timezone.now())))


def delivery_row(trip, stop, history, next_stop_id, now):
    from .customer_notifications import delivery_notice_status
    order = stop.order if stop else trip.transport_order
    latest = history[0] if history else None
    failed = latest and latest.outcome == FAILED
    completed = stop.status == Stop.Status.COMPLETED if stop else bool(trip.delivery_at)
    retry_at = latest.retry_starts_at if failed else None
    status = "DELIVERED" if completed else "READY"
    actions = []
    if trip.status == FleetTrip.Status.IN_PROGRESS and not completed:
        if failed and not retry_at:
            status, actions = "NEEDS_SCHEDULING", ["schedule"]
        elif stop and stop.status == Stop.Status.SKIPPED:
            status = "SKIPPED"
        else:
            waiting = bool(stop and stop.pk != next_stop_id)
            if stop and stop.status == Stop.Status.ARRIVED:
                status = "ARRIVED"
                actions = ["complete", "fail"]
            else:
                status = "SCHEDULED" if retry_at else "WAITING_FOR_STOP" if waiting else "READY"
                if retry_at:
                    actions.append("schedule")
                if not waiting and (not retry_at or now >= retry_at):
                    actions += ["arrive"] if stop else ["complete", "fail"]
    elif not completed:
        status = "INACTIVE"
    return {
        "stop_id": str(stop.pk) if stop else None, "order_number": order.order_number,
        "address": stop.address if stop else trip.destination or order.destination, "status": status, "actions": actions,
        "planned_at": (stop.planned_at if stop else None) or order.delivery_due_at,
        "first_attempt": history[-1].outcome if history else None,
        "attempts": [{**attempt_data(attempt), "customer_notices": [
            delivery_notice_status(notice) for notice in attempt.visible_customer_notices
        ]} for attempt in history],
    }


class DeliveryPagination(PageNumberPagination):
    page_size = 20


class FleetDeliveryOperations(GenericAPIView):
    permission_classes = [HasTenantMembership]
    pagination_class = DeliveryPagination

    def get(self, request):
        from .models import ShipmentNotice

        if request.membership.role not in READ_ROLES:
            raise PermissionDenied("Delivery operations access required.")
        now = timezone.now()
        trips = trip_rows(request)
        scoped_attempts = Attempt.objects.filter(tenant=request.tenant, trip_id__in=trips.values("pk"))
        recent = scoped_attempts.filter(occurred_at__gte=now - timedelta(days=30), occurred_at__lte=now)
        metrics = recent.aggregate(
            attempted=Count("pk", filter=Q(number=1)),
            first_delivered=Count("pk", filter=Q(number=1, outcome=DELIVERED)),
            redelivered=Count("pk", filter=Q(number__gt=1, outcome=DELIVERED)),
        )
        metrics["first_attempt_rate"] = (str((Decimal(metrics["first_delivered"]) * 100 / metrics["attempted"]).quantize(Decimal("0.1")))
                                         if metrics["attempted"] else None)
        stops = Stop.objects.filter(tenant=request.tenant, order__tenant=request.tenant, kind=Stop.Kind.DELIVERY)
        attempts = scoped_attempts.filter(trip_id=OuterRef("pk"))
        trips = trips.annotate(has_history=Exists(attempts), has_delivery_stops=Exists(stops.filter(trip_id=OuterRef("pk"))))
        trips = trips.filter(Q(has_history=True) | Q(status=FleetTrip.Status.IN_PROGRESS) &
            (Q(has_delivery_stops=True) | Q(transport_order__tenant=request.tenant)))
        view = request.query_params.get("view")
        if view in {"active", "needs-retry"}:
            trips = trips.filter(status=FleetTrip.Status.IN_PROGRESS)
        if view == "needs-retry":
            waiting = unresolved_attempts(Attempt.objects.filter(
                tenant=request.tenant, trip_id=OuterRef("pk"), retry_starts_at__isnull=True))
            trips = trips.filter(Exists(waiting))
        if trip_id := request.query_params.get("trip"):
            trips = trips.filter(pk=serializers.UUIDField().run_validation(trip_id))
        if search := request.query_params.get("search", "").strip()[:100]:
            trips = trips.filter(Q(trip_number__icontains=search) | Q(transport_order__order_number__icontains=search) |
                Exists(stops.filter(trip_id=OuterRef("pk"), order__order_number__icontains=search)))
        trips = trips.select_related("transport_order", "vehicle", "driver").prefetch_related(
            Prefetch("stops", queryset=Stop.objects.filter(tenant=request.tenant, order__tenant=request.tenant).select_related("order")),
            Prefetch("delivery_attempts", queryset=Attempt.objects.filter(tenant=request.tenant).order_by("-number").prefetch_related(
                Prefetch("customer_notices", queryset=ShipmentNotice.objects.filter(link__tenant=request.tenant).order_by("created_at"),
                    to_attr="visible_customer_notices"),
            )),
        ).order_by("-updated_at", "pk")
        output = []
        for trip in self.paginate_queryset(trips):
            grouped = defaultdict(list)
            for attempt in trip.delivery_attempts.all():
                grouped[attempt.stop_id].append(attempt)
            route = list(trip.stops.all())
            next_stop_id = next((stop.pk for stop in route if stop.status in [Stop.Status.PLANNED, Stop.Status.ARRIVED]), None)
            rows = [delivery_row(trip, stop, grouped[stop.pk], next_stop_id, now) for stop in route if stop.kind == Stop.Kind.DELIVERY]
            if not route and trip.transport_order_id and trip.transport_order.tenant_id == request.tenant.id:
                rows.append(delivery_row(trip, None, grouped[None], None, now))
            output.append({"id": str(trip.pk), "trip_number": trip.trip_number, "vehicle": trip.vehicle.registration_number,
                "driver": trip.driver.name, "deliveries": rows})
        response = self.get_paginated_response(output)
        response.data.update({"metrics": metrics,
            "reasons": dict(Attempt.Reason.choices), "writable": request.membership.role in EDIT_ROLES})
        response["Cache-Control"] = "no-store"
        return response
