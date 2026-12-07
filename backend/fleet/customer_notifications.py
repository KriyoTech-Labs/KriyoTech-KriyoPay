import hashlib
import hmac
import json
import os
import re
from datetime import timedelta
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from uuid import UUID

from django.conf import settings
from django.core.mail import get_connection, send_mail
from django.db import transaction
from django.db.models import Exists, OuterRef
from django.http import HttpResponse
from django.utils import timezone
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.permissions import AllowAny
from rest_framework.throttling import ScopedRateThrottle
from accounts.permissions import HasTenantMembership
from django.db.models import Exists, OuterRef, Q
from config.branch_scope import scope_to_selected_branch
from .models import ShipmentAccessLink,ShipmentNotice,FleetExceptionCase,TripDeliveryProof

DELIVERY_EVENTS = {
    "attempt-failed": "Delivery attempt failed",
    "redelivery-scheduled": "Redelivery window scheduled",
    "redelivery-changed": "Redelivery window changed",
}


def delivery_notice_status(notice):
    event = notice.event_key.partition(":")[0]
    return {"id": str(notice.pk), "event": event, "label": DELIVERY_EVENTS.get(event, "Shipment update"),
            "channel": notice.channel, "status": notice.status, "updated_at": notice.updated_at}


def queue_delivery_notice(attempt, event):
    """Persist notices in the same transaction as the delivery outcome."""
    from accounts.workspace_access import workspace_is_operational
    from .access import fleet_enabled

    if not workspace_is_operational(attempt.tenant) or not fleet_enabled(attempt.tenant, "fleet_notifications"):
        return
    now = timezone.now()
    scheduled = event != "attempt-failed"
    key = f"{event}:{attempt.pk}:{attempt.retry_revision}" if scheduled else f"{event}:{attempt.pk}"
    if scheduled:
        ShipmentNotice.objects.filter(delivery_attempt=attempt, status="PENDING", event_key__startswith="redelivery-").exclude(
            event_key=key).update(status="CANCELLED", last_error="Superseded by the updated redelivery window.", updated_at=now)
        zone = timezone.get_default_timezone()
        start = timezone.localtime(attempt.retry_starts_at, zone)
        end = timezone.localtime(attempt.retry_ends_at, zone)
        window = f"{start:%d %b %Y, %H:%M} to {end:%d %b %Y, %H:%M %Z}"
        status = DELIVERY_EVENTS[event]
    else:
        window = "A separate update will follow if redelivery is scheduled."
        status = "Delivery attempt unsuccessful"
        if attempt.reason != "OTHER":
            status += f" ({attempt.get_reason_display()})"
    recipients = ShipmentAccessLink.objects.filter(
        tenant_id=attempt.tenant_id, trip_id=attempt.trip_id, trip__tenant_id=attempt.tenant_id,
        revoked_at__isnull=True, expires_at__gt=now, consent_note__gt="",
    ).filter(Q(order_id=attempt.order_id) |
             Q(order__isnull=True, trip__transport_order_id=attempt.order_id)).order_by("-created_at", "pk")
    for link in recipients:
        for channel, recipient in (("EMAIL", link.notify_email), ("WHATSAPP", link.notify_phone)):
            if not recipient:
                continue
            delivery_key = hashlib.sha256(f"{attempt.tenant_id}:{attempt.trip_id}:{recipient.casefold()}:{key}:{channel}".encode()).hexdigest()
            ShipmentNotice.objects.get_or_create(delivery_key=delivery_key, defaults={
                "link": link, "delivery_attempt": attempt, "event_key": key, "channel": channel, "next_attempt_at": now,
                "payload": {"recipient": recipient, "order_number": attempt.order.order_number, "status": status,
                            "eta": window, "order_id": str(attempt.order_id),
                            "retry_revision": attempt.retry_revision if scheduled else None},
            })


def stale_delivery_notice(notice):
    if not notice.delivery_attempt_id:
        return notice.event_key.partition(":")[0] in DELIVERY_EVENTS
    attempt = notice.delivery_attempt
    link = notice.link
    if attempt.tenant_id != link.tenant_id or attempt.trip_id != link.trip_id or attempt.order_id != (link.order_id or link.trip.transport_order_id):
        return True
    if not notice.event_key.startswith("redelivery-"):
        return False
    if notice.payload.get("retry_revision") != attempt.retry_revision:
        return True
    return attempt.trip.delivery_attempts.filter(
        tenant_id=attempt.tenant_id, stop_id=attempt.stop_id, number__gt=attempt.number,
    ).exists()


def provider_status():
    whatsapp_keys = [
        'WHATSAPP_ACCESS_TOKEN',
        'WHATSAPP_PHONE_NUMBER_ID',
        'WHATSAPP_GRAPH_VERSION',
        'WHATSAPP_SHIPMENT_TEMPLATE',
    ]
    return {
        'email_configured': bool(getattr(settings, 'EMAIL_HOST', '') and 'smtp' in settings.EMAIL_BACKEND),
        'whatsapp_configured': all(os.environ.get(key) for key in whatsapp_keys),
        'google_routes_configured': bool(os.environ.get('GOOGLE_MAPS_ROUTES_API_KEY')),
        'whatsapp_template_parameters': ['order number', 'shipment status', 'estimated arrival'],
        'notice': 'Accepted means submitted to the provider; it does not confirm delivery to the recipient.',
    }


def queue_customer_notices(trip_id=None):
    from accounts.workspace_access import workspace_is_operational
    count=0;now=timezone.now()
    links=ShipmentAccessLink.objects.filter(revoked_at__isnull=True,expires_at__gt=now,tenant__is_deleted=False).select_related("tenant","trip__transport_order","order")
    if trip_id is not None:
        links = links.filter(trip_id=trip_id)
    links = links.annotate(has_pod=Exists(TripDeliveryProof.objects.filter(trip_id=OuterRef('trip_id'))))
    for link in links:
        if not workspace_is_operational(link.tenant) or not fleet_enabled(link.tenant, "fleet_notifications"):continue
        trip=link.trip;order=link.order or trip.transport_order
        if not order or order.tenant_id != link.tenant_id or not link.consent_note:continue
        events=[(f"status:{order.status}",order.status)]
        if not link.order_id and order.delivery_due_at and trip.predicted_arrival_at and trip.predicted_arrival_at>order.delivery_due_at and not trip.delivery_at:
            events.append((f"delay:{now.date()}","DELIVERY_DELAY_RISK"))
        for key,status in events:
            for channel,recipient in (("EMAIL",link.notify_email),("WHATSAPP",link.notify_phone)):
                if recipient:
                    pod_notice = not link.order_id and channel == "EMAIL" and status == "DELIVERED" and trip.delivery_at and link.has_pod
                    event_key = "delivery:pod-pdf" if pod_notice else key
                    identity = f"{event_key}:order:{order.pk}" if link.order_id and order.pk != trip.transport_order_id else event_key
                    delivery_key=hashlib.sha256(f"{link.tenant_id}:{trip.id}:{recipient.casefold()}:{identity}:{channel}".encode()).hexdigest()
                    _,created=ShipmentNotice.objects.get_or_create(delivery_key=delivery_key,
                        defaults={"link":link,"event_key":event_key,"channel":channel,"payload":{"recipient":recipient,"order_number":order.order_number,"status":status,
                            "eta":trip.predicted_arrival_at.isoformat() if trip.predicted_arrival_at and not link.order_id else "Not yet available"}})
                    count+=int(created)
    return count


def send_notice(notice):
    p = notice.payload
    if notice.channel == 'EMAIL':
        if not provider_status()['email_configured']:
            return 'FAILED', 'SMTP email is not configured.', ''
        try:
            subject = f"Shipment {p['order_number']} update"
            message = f"Status: {p['status']}\nEstimated arrival: {p['eta']}\nContact your transporter for shipment queries."
            if notice.delivery_attempt_id:
                label = DELIVERY_EVENTS[notice.event_key.partition(":")[0]]
                subject = f"Shipment {p['order_number']} — {label}"
                details = f"New redelivery window: {p['eta']}" if notice.event_key.startswith("redelivery-") else p["eta"]
                message = f"Shipment {p['order_number']}\n\n{p['status']}.\n{details}\n\nContact your transporter for shipment queries."
            if notice.event_key == "delivery:pod-pdf":
                from partners.services import frontend_link

                from .shipment_portal import delivery_notice_token

                url = frontend_link(f'/portal/shipment/{delivery_notice_token(notice.link)}')
                subject = f'Shipment {p["order_number"]} delivered'
                message = f'Your shipment has been delivered. Open your private tracking link to download the proof of delivery PDF:\n\n{url}'
            sent = send_mail(
                subject,
                message,
                settings.DEFAULT_FROM_EMAIL,
                [p['recipient']],
                fail_silently=False,
                connection=get_connection(timeout=15),
            )
            return ('ACCEPTED', '', '') if sent else ('FAILED', 'Email backend did not accept the message.', '')
        except Exception:
            return 'UNKNOWN', 'Email send result is uncertain; check your mail provider before retrying.', ''
    if not provider_status()['whatsapp_configured']:
        return 'FAILED', 'WhatsApp Business credentials and approved template are not configured.', ''
    version = os.environ['WHATSAPP_GRAPH_VERSION']
    phone_id = os.environ['WHATSAPP_PHONE_NUMBER_ID']
    if not re.fullmatch(r'v\d+\.\d+', version) or not phone_id.isdigit():
        return 'FAILED', 'WhatsApp API version or sender ID is invalid.', ''
    payload = {
        'messaging_product': 'whatsapp',
        'to': p['recipient'].lstrip('+'),
        'type': 'template',
        'template': {
            'name': os.environ['WHATSAPP_SHIPMENT_TEMPLATE'],
            'language': {'code': os.environ.get('WHATSAPP_TEMPLATE_LANGUAGE', 'en_US')},
            'components': [
                {
                    'type': 'body',
                    'parameters': [{'type': 'text', 'text': str(p[key])} for key in ['order_number', 'status', 'eta']],
                }
            ],
        },
    }
    request = Request(
        f'https://graph.facebook.com/{version}/{phone_id}/messages',
        data=json.dumps(payload).encode(),
        method='POST',
        headers={'Content-Type': 'application/json', 'Authorization': f'Bearer {os.environ["WHATSAPP_ACCESS_TOKEN"]}'},
    )
    try:
        with urlopen(request, timeout=15) as response:
            result = json.loads(response.read())
        reference = str(result.get('messages', [{}])[0].get('id', ''))
        return (
            ('ACCEPTED', '', reference) if reference else ('UNKNOWN', 'WhatsApp response had no message reference.', '')
        )
    except HTTPError as error:
        if error.code == 429:
            return 'PENDING', 'Provider rate limit; retry scheduled.', ''
        return (
            (
                'FAILED',
                f'WhatsApp rejected the request (HTTP {error.code}). Check template and account configuration.',
                '',
            )
            if error.code < 500
            else ('UNKNOWN', 'WhatsApp send result is uncertain; check provider logs.', '')
        )
    except (URLError, OSError, ValueError, KeyError, IndexError):
        return 'UNKNOWN', 'WhatsApp send result is uncertain; check provider logs before retrying.', ''


def recover_stale_notices(*, delivery_only=False, notice_id=None):
    cutoff=timezone.now()-timedelta(minutes=5)
    rows = ShipmentNotice.objects.filter(status="PROCESSING", updated_at__lt=cutoff)
    if delivery_only:
        rows = rows.filter(delivery_attempt__isnull=False)
    if notice_id is not None:
        rows = rows.filter(pk=notice_id)
    ids = list(rows.values_list("id", flat=True)[:100])
    recovered=0
    from audit.models import AuditLog

    for notice_id in ids:
        with transaction.atomic():
            row=ShipmentNotice.objects.select_for_update(of=("self",)).select_related("link__trip").get(id=notice_id)
            if row.status!="PROCESSING" or row.updated_at>=cutoff:continue
            row.status="UNKNOWN";row.last_error="Worker interrupted; check provider logs before retrying.";row.save(update_fields=["status","last_error","updated_at"])
            AuditLog.objects.create(tenant_id=row.link.tenant_id,branch_id=row.link.trip.branch_id,action="CUSTOMER_NOTICE_WORKER_INTERRUPTED",object_type="ShipmentNotice",object_id=str(row.id),metadata={"status":"UNKNOWN"})
            FleetExceptionCase.objects.get_or_create(tenant_id=row.link.tenant_id,source_key=f"customer-notice:{row.id}",defaults={"category":"CUSTOMER_NOTIFICATION_FAILURE","evidence":{"notice_id":str(row.id),"message":row.last_error},"due_at":timezone.now()+timedelta(hours=1)})
            recovered+=1
    return recovered


def process_notices(notice_id=None):
    from accounts.workspace_access import workspace_is_operational

    from .access import fleet_enabled

    now = timezone.now()
    # A worker interrupted after sending must never blindly resend the same message.
    recover_stale_notices(notice_id=notice_id)
    pending=ShipmentNotice.objects.filter(status="PENDING",next_attempt_at__lte=now).order_by("created_at")
    if notice_id is not None:pending=pending.filter(id=notice_id)
    ids=list(pending.values_list("id",flat=True)[:100])
    processed=0
    for notice_id in ids:
        with transaction.atomic():
            notice=ShipmentNotice.objects.select_for_update(of=("self",)).select_related(
                "link__tenant", "link__trip", "delivery_attempt__trip").get(id=notice_id)
            if notice.status!="PENDING":continue
            recipient=notice.link.notify_email if notice.channel=="EMAIL" else notice.link.notify_phone
            if not workspace_is_operational(notice.link.tenant) or not fleet_enabled(notice.link.tenant, "fleet_notifications") or notice.link.revoked_at or notice.link.expires_at<=now or not notice.link.consent_note or not recipient or recipient!=notice.payload["recipient"] or stale_delivery_notice(notice):
                notice.status="CANCELLED";notice.save(update_fields=["status","updated_at"]);continue
            notice.status="PROCESSING";notice.attempts+=1;notice.save(update_fields=["status","attempts","updated_at"])
        status,error,reference=send_notice(notice)
        if status=="PENDING" and notice.attempts>=5:status="FAILED";error="Provider rate limit persisted after five attempts. Review before retrying."
        notice.status=status;notice.last_error=error;notice.provider_reference=reference[:200];notice.next_attempt_at=timezone.now()+timedelta(minutes=min(60,2**notice.attempts));notice.save()
        from audit.models import AuditLog
        AuditLog.objects.create(tenant_id=notice.link.tenant_id,branch_id=notice.link.trip.branch_id,action="CUSTOMER_NOTICE_ATTEMPT",object_type="ShipmentNotice",object_id=str(notice.id),
            metadata={"channel":notice.channel,"attempt":notice.attempts,"status":status,"error":error,"provider_reference":reference[:200]})
        if status in {"FAILED","UNKNOWN"}:
            FleetExceptionCase.objects.get_or_create(tenant_id=notice.link.tenant_id,source_key=f"customer-notice:{notice.id}",defaults={"category":"CUSTOMER_NOTIFICATION_FAILURE",
                "evidence":{"message":error,"notice_id":str(notice.id),"channel":notice.channel},"due_at":timezone.now()+timedelta(hours=1)})
        processed+=1
    return processed


class CustomerNotificationStatus(APIView):
    permission_classes=[HasTenantMembership]
    def get(self,request):
        if request.membership.role not in {"OWNER","FINANCE","FLEET","APPROVER"}:return Response({"error":"Fleet review access required."},status=403)
        rows = scope_to_selected_branch(ShipmentNotice.objects.filter(link__tenant=request.tenant, link__trip__tenant=request.tenant),
                                        request, branch_field="link__trip__branch").select_related("link__trip")
        rows = rows.order_by("-created_at")[:200]
        notices = [
            {
                'id': str(row.id),
                'channel': row.channel,
                'status': row.status,
                'event': row.event_key,
                'attempts': row.attempts,
                'last_error': row.last_error,
                'provider_reference': row.provider_reference,
                'trip_number': row.link.trip.trip_number,
                'order_number': (row.payload or {}).get('order_number', ''),
                'updated_at': row.updated_at.isoformat(),
            }
            for row in rows
        ]
        return Response({**provider_status(), 'notices': notices})

    def post(self, request):

        from .views import audit

        if request.membership.role not in {'OWNER', 'FINANCE', 'FLEET'}:
            return Response({'error': 'Fleet edit access required.'}, status=403)
        try:
            notice_id = UUID(str(request.data.get('notice_id')))
        except (ValueError, TypeError):
            return Response({'error': 'Choose a valid failed notice.'}, status=400)
        reason = str(request.data.get('reason', '')).strip()[:500]
        with transaction.atomic():
            rows = scope_to_selected_branch(ShipmentNotice.objects.filter(link__tenant=request.tenant, link__trip__tenant=request.tenant),
                                            request, branch_field="link__trip__branch")
            row = rows.select_for_update(of=("self",)).filter(id=notice_id).first()
            if not row:return Response({"error":"Notice not found."},status=404)
            if row.status not in {"FAILED","UNKNOWN"} or not reason or request.data.get("provider_checked") is not True:
                return Response({"error":"Check provider logs, confirm it was not sent, and provide a retry reason."},status=409)
            if stale_delivery_notice(row):
                return Response({"error": "This notice was superseded by a later delivery update."}, status=409)
            row.status="PENDING";row.next_attempt_at=timezone.now();row.save(update_fields=["status","next_attempt_at","updated_at"])
            audit(request,"CUSTOMER_NOTICE_RETRY_AUTHORIZED",row,{"reason":reason})
        return Response({"status":"PENDING"})


class WhatsAppDeliveryWebhook(APIView):
    authentication_classes=[]
    permission_classes=[AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "whatsapp_webhook"
    def get(self,request):
        configured=os.environ.get("WHATSAPP_WEBHOOK_VERIFY_TOKEN","")
        supplied=request.query_params.get("hub.verify_token","")
        if configured and request.query_params.get("hub.mode")=="subscribe" and hmac.compare_digest(configured,supplied):
            return HttpResponse(request.query_params.get("hub.challenge",""),content_type="text/plain")
        return Response({"error":"Verification failed."},status=403)
    def post(self,request):
        secret=os.environ.get("WHATSAPP_APP_SECRET","")
        body=request.body
        if len(body)>1024*1024:return Response({"error":"Payload too large."},status=413)
        signature=request.headers.get("X-Hub-Signature-256","")
        expected="sha256="+hmac.new(secret.encode(),body,hashlib.sha256).hexdigest()
        if not secret or not hmac.compare_digest(signature,expected):return Response({"error":"Invalid signature."},status=403)
        try:data=json.loads(body)
        except (ValueError,UnicodeDecodeError):return Response({"error":"Invalid JSON."},status=400)
        if not isinstance(data,dict):return Response({"error":"Invalid webhook envelope."},status=400)
        from audit.models import AuditLog

        ranks = {'ACCEPTED': 0, 'SENT': 1, 'DELIVERED': 2, 'READ': 3}
        for entry in data.get('entry', []) or []:
            if not isinstance(entry, dict):
                continue
            for change in entry.get('changes', []) or []:
                if not isinstance(change, dict) or not isinstance(change.get('value'), dict):
                    continue
                for event in change.get('value', {}).get('statuses', []) or []:
                    if not isinstance(event, dict):
                        continue
                    reference = str(event.get('id', ''))
                    state = str(event.get('status', '')).upper()
                    if not reference or state not in {'SENT', 'DELIVERED', 'READ', 'FAILED'}:
                        continue
                    with transaction.atomic():
                        row=ShipmentNotice.objects.select_for_update(of=("self",)).select_related("link__trip").filter(channel="WHATSAPP",provider_reference=reference).first()
                        if not row or row.status==state:continue
                        if row.status in {"DELIVERED","READ"} and (state=="FAILED" or ranks.get(state,0)<ranks[row.status]):continue
                        if state!="FAILED" and ranks.get(state,0)<ranks.get(row.status,0):continue
                        before=row.status;row.status=state
                        if state=="FAILED":row.last_error="WhatsApp reported delivery failure. Check the message reference with the provider."
                        elif state in {"DELIVERED","READ"}:row.last_error=""
                        row.save(update_fields=["status","last_error","updated_at"])
                        AuditLog.objects.create(tenant_id=row.link.tenant_id,branch_id=row.link.trip.branch_id,action="WHATSAPP_DELIVERY_UPDATED",object_type="ShipmentNotice",object_id=str(row.id),metadata={"previous_status":before,"status":state,"provider_reference":reference})
                        if state=="FAILED":
                            FleetExceptionCase.objects.get_or_create(tenant_id=row.link.tenant_id,source_key=f"customer-delivery:{row.id}",defaults={"category":"CUSTOMER_NOTIFICATION_FAILURE","evidence":{"notice_id":str(row.id),"message":row.last_error},"due_at":timezone.now()+timedelta(hours=1)})
        return Response({"received":True})
