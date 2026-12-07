from datetime import timedelta
from uuid import UUID

from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import Membership
from accounts.permissions import HasTenantMembership
from config.branch_scope import scope_to_selected_branch
from .models import FleetGpsDevice, FleetVehicle


class FleetFuelMonitoring(APIView):
    permission_classes = [HasTenantMembership]

    def get(self, request):
        if request.membership.role not in {Membership.Role.OWNER, Membership.Role.FINANCE, Membership.Role.FLEET}:
            raise PermissionDenied("Fleet or finance access is required to view live fuel.")
        vehicles = scope_to_selected_branch(FleetVehicle.objects.filter(tenant=request.tenant), request)
        vehicle_id = request.query_params.get("vehicle_id")
        if not vehicle_id:
            return Response({"vehicles": list(vehicles.order_by("registration_number").values(
                "id", "registration_number", "make_model"
            ))})
        try:
            vehicle_id = UUID(vehicle_id)
        except ValueError:
            raise ValidationError({"vehicle_id": "Choose a valid truck."}) from None

        vehicle = get_object_or_404(vehicles, pk=vehicle_id)
        devices = FleetGpsDevice.objects.filter(tenant=request.tenant, vehicle=vehicle, active=True)
        latest = devices.filter(fuel_vehicle_id=vehicle.pk, fuel_captured_at__isnull=False).order_by("-fuel_captured_at", "pk").first()
        now = timezone.now()
        response = {
            "vehicle_id": str(vehicle.pk),
            "registration_number": vehicle.registration_number,
            "checked_at": now.isoformat(),
        }
        if latest is None:
            return Response({**response, "status": "WAITING_FOR_READING" if devices.exists() else "NO_TRACKER",
                "reading": None})
        return Response({
            **response,
            "status": "LIVE" if latest.fuel_captured_at >= now - timedelta(minutes=2) else "STALE",
            "reading": {
                "percent": str(latest.fuel_level_percent) if latest.fuel_level_percent is not None else None,
                "litres": str(latest.fuel_level_litres) if latest.fuel_level_litres is not None else None,
                "captured_at": latest.fuel_captured_at.isoformat(),
                "provider": latest.provider,
            },
        })
