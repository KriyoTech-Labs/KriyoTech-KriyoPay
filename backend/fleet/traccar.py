"""Receive JSON position forwarding from a trusted Traccar server."""

import hashlib
import hmac
import json
import os
from decimal import Decimal, InvalidOperation

from django.utils import timezone
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from .gps_providers import MAX_BODY_BYTES, ingest_provider_event


class FleetTraccarPositions(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "gps_webhook"

    def post(self, request):
        secret = os.environ.get('FLEET_TRACCAR_FORWARD_SECRET', '').encode()
        if len(secret) < 32:
            return Response({'error': 'Traccar forwarding is not configured.'}, status=503)
        supplied_secret = request.headers.get('X-Traccar-Secret', '').encode()
        if not hmac.compare_digest(secret, supplied_secret):
            return Response({'error': 'Traccar forwarding secret is invalid.'}, status=401)

        body = request.body
        if len(body) > MAX_BODY_BYTES:
            return Response({'error': 'Traccar position exceeds the maximum payload size.'}, status=413)

        try:
            forwarded = json.loads(body)
            device_id = forwarded['device']['uniqueId']
            position = forwarded['position']
            valid = position['valid']
            if not isinstance(valid, bool):
                raise ValueError
            if not valid or position.get('outdated') is True:
                return Response({'accepted': False, 'reason': 'No new valid GPS fix.'})

            captured_at = position["fixTime"]
            latitude = position["latitude"]
            longitude = position["longitude"]
            attributes = position.get("attributes", {})
            # Traccar can forward a fix before assigning it a database position ID.
            fix_key = json.dumps([captured_at, latitude, longitude], separators=(',', ':'))
            event = {
                "provider": "TRACCAR",
                "device_id": device_id,
                "event_id": hashlib.sha256(fix_key.encode()).hexdigest(),
                "captured_at": captured_at,
                "latitude": latitude,
                "longitude": longitude,
                "accuracy_m": position.get("accuracy"),
                "heading_degrees": position.get("course"),
                "ignition_on": attributes.get("ignition"),
            }
            for source, target, maximum in (
                ("fuelLevel", "fuel_level_percent", 100), ("fuel", "fuel_level_litres", 10_000),
            ):
                try:
                    reading = Decimal(str(attributes.get(source)))
                except InvalidOperation:
                    continue
                if reading.is_finite() and 0 <= reading <= maximum:
                    event[target] = reading
            if position.get("speed") is not None:
                event["speed_kmh"] = Decimal(str(position["speed"])) * Decimal("1.852")
        except (KeyError, ValueError, TypeError, AttributeError, ArithmeticError):
            return Response({'error': 'Traccar position fields are invalid or incomplete.'}, status=400)

        return ingest_provider_event(event, timezone.now())
