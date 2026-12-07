import hashlib
import json
from contextlib import ExitStack
from datetime import timedelta
from decimal import Decimal

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import Membership
from accounts.permissions import HasTenantMembership
from audit.models import AuditLog
from config.branch_scope import scope_to_selected_branch
from fleet_trips.models import DriverTripCapture
from fleet_vehicles.models import Incident, IncidentAttachment, IncidentSeverity, IncidentTimeline, IncidentType

from .models import FleetTrip, FleetTripStop, TripExpenseLine
from .pod import read_image
from .serializers import TripExpenseLineSerializer

Kind = DriverTripCapture.Kind


class CaptureInput(serializers.Serializer):
    event_id = serializers.UUIDField()
    kind = serializers.ChoiceField(choices=Kind.choices)
    captured_at = serializers.DateTimeField()
    stop_id = serializers.UUIDField(required=False)
    amount = serializers.DecimalField(max_digits=18, decimal_places=2, min_value=Decimal("0.01"), required=False)
    litres = serializers.DecimalField(max_digits=12, decimal_places=3, min_value=Decimal("0.001"), required=False)
    place = serializers.CharField(max_length=120, required=False)
    paid_by_driver = serializers.BooleanField(default=False)
    incident_type = serializers.ChoiceField(choices=IncidentType.choices, required=False)
    severity = serializers.ChoiceField(choices=IncidentSeverity.choices, required=False)
    description = serializers.CharField(max_length=2000, required=False)

    def validate(self, data):
        required = {
            Kind.FUEL: {"amount", "litres", "place"},
            Kind.TOLL: {"amount", "place"},
            Kind.POD: set(),
            Kind.INCIDENT: {"incident_type", "severity", "description"},
        }[data["kind"]]
        if missing := required - data.keys():
            raise serializers.ValidationError({field: "This field is required." for field in missing})
        if data.get("stop_id") and data["kind"] != Kind.POD:
            raise serializers.ValidationError({"stop_id": "Only delivery photos may reference a stop."})
        return data


def fingerprint(data, uploads):
    digests = []
    for upload in uploads:
        digest = hashlib.sha256()
        for chunk in upload.chunks():
            digest.update(chunk)
        upload.seek(0)
        digests.append(digest.hexdigest())
    return hashlib.sha256(json.dumps({"fields": data, "files": digests}, default=str, sort_keys=True).encode()).hexdigest()


def validate_uploads(kind, uploads):
    minimum = 1 if kind == Kind.POD else 0
    maximum = 1 if kind in {Kind.FUEL, Kind.TOLL} else 5
    if not minimum <= len(uploads) <= maximum:
        raise ValidationError(f"Attach between {minimum} and {maximum} files.")
    for upload in uploads:
        if kind in {Kind.FUEL, Kind.TOLL} and upload.content_type == "application/pdf":
            if upload.size > 5 * 1024 * 1024 or upload.read(5) != b"%PDF-":
                raise ValidationError("Use a valid PDF receipt under 5 MB.")
        else:
            if upload.content_type not in {"image/jpeg", "image/png"}:
                raise ValidationError("Use a JPEG or PNG image.")
            read_image(upload)
        upload.seek(0)


def upload_document(request, upload, cleanup):
    from .views import _fleet_file

    document = _fleet_file(request, upload)
    cleanup.callback(document.file.storage.delete, document.file.name)
    return document


def save_expense(request, capture, data, uploads, cleanup):
    category = TripExpenseLine.Category.FUEL if capture.kind == Kind.FUEL else TripExpenseLine.Category.TOLL
    serializer = TripExpenseLineSerializer(data={
        "category": category, "description": f"{capture.get_kind_display()} · {data['place']}",
        "amount": data["amount"], "quantity_litres": data.get("litres"), "payee": data["place"],
        "incurred_at": timezone.localdate(capture.captured_at), "paid_by_driver": data["paid_by_driver"],
    }, context={"tenant": request.tenant})
    serializer.is_valid(raise_exception=True)
    receipt = upload_document(request, uploads[0], cleanup) if uploads else None
    expense = serializer.save(tenant=request.tenant, trip=capture.trip, receipt=receipt, created_by=request.user)
    if receipt:
        capture.documents.add(receipt)
    return expense.pk


def save_incident(request, capture, data, uploads, cleanup):
    trip = capture.trip
    incident = Incident.objects.create(
        tenant=request.tenant, vehicle_id=trip.vehicle_id, driver_id=trip.driver_id, trip=trip,
        incident_number=f"DRV-{capture.pk.hex.upper()}", incident_type=data["incident_type"], severity=data["severity"],
        description=data["description"], occurred_at=capture.captured_at, reported_by=request.user,
    )
    IncidentTimeline.objects.create(tenant=request.tenant, incident=incident, event_type="REPORTED",
                                    description="Incident reported in the driver app.", created_by=request.user)
    for upload in uploads:
        attachment = IncidentAttachment.objects.create(
            tenant=request.tenant, incident=incident, file=upload, file_type="image", uploaded_by=request.user,
        )
        cleanup.callback(attachment.file.storage.delete, attachment.file.name)
    return incident.pk


def save_delivery_photos(request, capture, uploads, cleanup):
    documents = [upload_document(request, upload, cleanup) for upload in uploads]
    capture.documents.add(*documents)
    trip = capture.trip
    # A stop image belongs to that stop. The trip-level portal must never expose it.
    if not capture.stop_id and not trip.delivery_proof_id:
        trip.delivery_proof = documents[0]
        trip.save(update_fields=["delivery_proof", "updated_at"])
    return documents[0].pk


class DriverTripCaptures(APIView):
    permission_classes = [HasTenantMembership]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request, trip_id):
        if request.membership.role != Membership.Role.DRIVER:
            raise PermissionDenied("Only the assigned driver can submit these records.")
        serializer = CaptureInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        uploads = request.FILES.getlist("files")
        validate_uploads(data["kind"], uploads)
        digest = fingerprint(data, uploads)

        with ExitStack() as cleanup:
            with transaction.atomic():
                trips = scope_to_selected_branch(FleetTrip.objects.filter(tenant=request.tenant, driver__user=request.user), request)
                trip = get_object_or_404(trips.select_for_update(of=("self",)), pk=trip_id)
                existing = trip.driver_captures.filter(event_id=data["event_id"]).first()
                if existing:
                    if existing.fingerprint != digest:
                        return Response({"error": "This submission ID was already used for different data."}, status=409)
                    return Response({"id": str(existing.result_id), "kind": existing.kind})
                if trip.status not in {FleetTrip.Status.IN_PROGRESS, FleetTrip.Status.COMPLETED}:
                    return Response({"error": "Start the trip before submitting records. Submitted trips are locked."}, status=409)
                occurred_at = data["captured_at"]
                if occurred_at > timezone.now() + timedelta(minutes=5):
                    raise ValidationError({"captured_at": "Check the device clock and retry."})
                stop = None
                if data["kind"] == Kind.POD:
                    deliveries = trip.stops.filter(kind=FleetTripStop.Kind.DELIVERY)
                    if data.get("stop_id"):
                        stop = get_object_or_404(deliveries, pk=data["stop_id"], tenant=request.tenant)
                        if stop.status not in {FleetTripStop.Status.ARRIVED, FleetTripStop.Status.COMPLETED}:
                            return Response({"error": "Record arrival before uploading photos for this stop."}, status=409)
                    elif deliveries.exists():
                        raise ValidationError({"stop_id": "Select the delivery stop for these photos."})
                capture = DriverTripCapture.objects.create(
                    trip=trip, stop=stop, event_id=data["event_id"], kind=data["kind"], fingerprint=digest,
                    captured_at=occurred_at, created_by=request.user,
                )
                if capture.kind in {Kind.FUEL, Kind.TOLL}:
                    capture.result_id = save_expense(request, capture, data, uploads, cleanup)
                elif capture.kind == Kind.INCIDENT:
                    capture.result_id = save_incident(request, capture, data, uploads, cleanup)
                else:
                    capture.result_id = save_delivery_photos(request, capture, uploads, cleanup)
                capture.save(update_fields=["result_id"])
                AuditLog.objects.create(tenant=request.tenant, branch=trip.branch, actor=request.user,
                    action=f"DRIVER_{capture.kind}_SYNCED", object_type="DriverTripCapture", object_id=str(capture.pk),
                    metadata={"trip_id": str(trip.pk), "stop_id": str(stop.pk) if stop else None, "attachment_count": len(uploads)})
            cleanup.pop_all()
        return Response({"id": str(capture.result_id), "kind": capture.kind}, status=201)
