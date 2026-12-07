"""Explain closeout rules and draft an unsent follow-up from approved workflow text."""

import logging
from urllib.error import URLError

from django.shortcuts import get_object_or_404
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import HasTenantMembership
from admin_console.services import entitlements_for

from .assistant_chat import ChatThrottle
from .ai_services import AIConfig, LLMClient
from .closeout import READ_ROLES, billing_trips, queue_row

logger = logging.getLogger(__name__)

# Only these fixed action texts are passed to the provider. Notes and record values stay local.
NEXT_STEPS = (
    ("Record proof of delivery", "Please attach proof of delivery or record the receiver from the delivery record."),
    ("Proof of delivery was rejected", "Please review the rejected proof of delivery and obtain corrected evidence."),
    ("Submit and approve", "Please submit the trip for the team’s usual review and approval."),
    ("Record how the reported", "Please review the reported shortage or damage and record the outcome."),
    ("Review pending trip expenses", "Please review the outstanding trip expenses."),
    ("Resolve or waive", "Please review the open receipt and budget follow-ups."),
    ("No customer order", "Please confirm the transport order linked to this delivery."),
    ("Record a positive agreed freight", "Please confirm the agreed freight amount or applicable contract."),
    ("Add a customer contract", "Please check which contract covers the billable services."),
    ("Complete delivery", "Please verify and record delivery for the transport order."),
    ("Complete the delivery allocation", "Please verify the completed shipment allocation."),
)


def next_step(reason):
    return next((action for prefix, action in NEXT_STEPS if reason.startswith(prefix)),
                "Please review the billing hold and confirm the correction from the supporting records.")


def billing_evidence(row):
    if row["state"] == "INVOICED":
        return []
    evidence = [{"reason": reason, "next_step": next_step(reason)} for reason in row["blockers"]]
    for shipment in row["shipments"]:
        evidence.extend({"reason": reason, "next_step": next_step(reason), "order_number": shipment["order_number"]}
                        for reason in shipment["blockers"] if reason not in row["blockers"])
    return evidence


def draft_message(tenant, actions):
    template = "Hi team,\n\nCould you help complete the billing review?\n\n" + "\n".join(f"- {action}" for action in actions) + "\n\nThank you."
    config = AIConfig.from_env()
    if config.nvidia_api_key and entitlements_for(tenant)["features"].get("ai_copilot", {}).get("enabled"):
        try:
            result = LLMClient(config).complete_nvidia_chat([
                {"role": "system", "content": "Write a short, polite internal billing follow-up. Use only the supplied next steps. Do not add names, amounts, identifiers, deadlines, or facts. Return only the message body."},
                {"role": "user", "content": "\n".join(actions)},
            ], max_tokens=300)
            if isinstance(result, str) and 0 < len(result.strip()) <= 1500:
                return result.strip(), "nvidia"
        except (URLError, TimeoutError, ValueError, KeyError, IndexError, TypeError):
            logger.info("Using a billing follow-up template after provider failure")
    return template, "template"


class TripBillingAssistant(APIView):
    permission_classes = [HasTenantMembership]

    def get_throttles(self):
        throttles = super().get_throttles()
        if self.request.method == "POST":
            throttles.append(ChatThrottle())
        return throttles

    def snapshot(self, request, trip_id):
        if request.membership.role not in READ_ROLES:
            raise PermissionDenied()
        trip = get_object_or_404(billing_trips(request).select_related("epod").defer("epod__pdf"), pk=trip_id)
        return queue_row(trip)

    def get(self, request, trip_id):
        row = self.snapshot(request, trip_id)
        return Response({"state": row["state"], "evidence": billing_evidence(row)})

    def post(self, request, trip_id):
        row = self.snapshot(request, trip_id)
        if row["state"] == "INVOICED":
            return Response({"error": "This trip has already been invoiced."}, status=409)
        actions = list(dict.fromkeys(item["next_step"] for item in billing_evidence(row)))
        if not actions:
            actions = ["Please review the invoice draft or prepare it in Ready to Bill."]
        message, source = draft_message(request.tenant, actions)
        return Response({"draft": f"Billing follow-up for {row['trip_number']}\n\n{message}", "source": source})
