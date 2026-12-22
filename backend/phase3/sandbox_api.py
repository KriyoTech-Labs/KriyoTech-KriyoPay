"""Narrow external transport-order contract for the isolated developer sandbox."""

from django.conf import settings
from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework.exceptions import NotFound
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import Membership
from fleet.models import FleetCustomer
from fleet_billing.models import TransportOrder
from fleet_billing.serializers import TransportOrderSerializer
from tenants.models import Branch, default_branch_for

from .authentication import TenantAPIKeyAuthentication
from .services import queue_webhook_event
from .views import APIKeyScopePermission


def order_payload(order):
    return TransportOrderSerializer(order).data


class SandboxTransportOrders(APIView):
    authentication_classes = [TenantAPIKeyAuthentication]

    def initial(self, request, *args, **kwargs):
        if getattr(settings, 'KRIYOCONNECT_ENVIRONMENT', 'live') != 'sandbox':
            raise NotFound()
        super().initial(request, *args, **kwargs)

    def get_permissions(self):
        self.required_scope = 'transport_orders:write' if self.request.method == 'POST' else 'transport_orders:read'
        return [APIKeyScopePermission()]

    def get(self, request):
        rows = TransportOrder.objects.filter(tenant=request.tenant).select_related('customer', 'branch')
        status_filter = request.query_params.get('status')
        if status_filter:
            rows = rows.filter(status=status_filter)
        return Response({'results': [order_payload(order) for order in rows.order_by('-created_at')[:100]]})

    @transaction.atomic
    def post(self, request):
        if request.membership.role not in {
            Membership.Role.OWNER,
            Membership.Role.FLEET,
            Membership.Role.APPROVER,
        }:
            return Response({'error': 'Fleet edit permission required'}, status=403)
        if request.data.get('status', TransportOrder.Status.OPEN) != TransportOrder.Status.OPEN:
            return Response({'error': 'New sandbox orders must start in OPEN status'}, status=400)
        serializer = TransportOrderSerializer(data=request.data, context={'tenant': request.tenant})
        serializer.is_valid(raise_exception=True)

        if not FleetCustomer.objects.filter(
            tenant=request.tenant, id=serializer.validated_data['customer_id'], status=FleetCustomer.Status.ACTIVE
        ).exists():
            return Response({'error': 'Active customer not found in this workspace'}, status=400)
        branch_id = serializer.validated_data.get('branch_id')
        if branch_id and not Branch.objects.filter(tenant=request.tenant, id=branch_id, active=True).exists():
            return Response({'error': 'Active branch not found in this workspace'}, status=400)

        # Order number is the stable caller reference and makes retries safe.
        existing = TransportOrder.objects.filter(
            tenant=request.tenant, order_number=serializer.validated_data['order_number']
        ).select_related('customer', 'branch').first()
        if existing:
            incoming = dict(serializer.validated_data)
            if not incoming.get('branch_id'):
                incoming['branch_id'] = default_branch_for(request.tenant.id).id
            comparable = {
                'customer_id': existing.customer_id,
                'branch_id': existing.branch_id,
                'origin': existing.origin,
                'destination': existing.destination,
                'origin_latitude': existing.origin_latitude,
                'origin_longitude': existing.origin_longitude,
                'destination_latitude': existing.destination_latitude,
                'destination_longitude': existing.destination_longitude,
                'pickup_due_at': existing.pickup_due_at,
                'delivery_due_at': existing.delivery_due_at,
                'cargo_description': existing.cargo_description,
                'required_vehicle_type': existing.required_vehicle_type,
                'load_quantity': existing.load_quantity,
                'load_unit': existing.load_unit,
                'agreed_amount': existing.agreed_amount,
                'customer_reference': existing.customer_reference,
                'notes': existing.notes,
            }
            if all(value == incoming.get(field) for field, value in comparable.items()):
                return Response(order_payload(existing), status=200)
            return Response({'error': 'order_number already exists with different order details'}, status=409)

        order = serializer.save(tenant=request.tenant, created_by=request.user)
        queue_webhook_event(
            request.tenant,
            'transport_order.created',
            {'order_id': str(order.id), 'order_number': order.order_number, 'status': order.status},
        )
        return Response(order_payload(order), status=201)


class SandboxTransportOrderDetail(SandboxTransportOrders):
    allowed_transitions = {
        TransportOrder.Status.OPEN: {TransportOrder.Status.ASSIGNED, TransportOrder.Status.CANCELLED},
        TransportOrder.Status.ASSIGNED: {TransportOrder.Status.LOADING, TransportOrder.Status.CANCELLED},
        TransportOrder.Status.LOADING: {TransportOrder.Status.IN_TRANSIT, TransportOrder.Status.CANCELLED},
        TransportOrder.Status.IN_TRANSIT: {TransportOrder.Status.DELIVERED, TransportOrder.Status.PARTIALLY_DELIVERED},
        TransportOrder.Status.PARTIALLY_DELIVERED: {TransportOrder.Status.DELIVERED},
    }

    def get_permissions(self):
        self.required_scope = 'transport_orders:write' if self.request.method == 'PATCH' else 'transport_orders:read'
        return [APIKeyScopePermission()]

    def get(self, request, order_id):
        order = get_object_or_404(
            TransportOrder.objects.select_related('customer', 'branch'), tenant=request.tenant, id=order_id
        )
        return Response(order_payload(order))

    @transaction.atomic
    def patch(self, request, order_id):
        if request.membership.role not in {Membership.Role.OWNER, Membership.Role.FLEET, Membership.Role.APPROVER}:
            return Response({'error': 'Fleet edit permission required'}, status=403)
        if set(request.data) != {'status'}:
            return Response({'error': 'Only status can be changed through this sandbox action'}, status=400)

        order = get_object_or_404(
            TransportOrder.objects.select_for_update().select_related('customer', 'branch'),
            tenant=request.tenant,
            id=order_id,
        )
        target = request.data.get('status')
        if not isinstance(target, str) or target not in self.allowed_transitions.get(order.status, set()):
            return Response(
                {'error': 'Unsupported status transition', 'current_status': order.status}, status=409
            )
        order.status = target
        order.save(update_fields=['status', 'updated_at'])
        queue_webhook_event(
            request.tenant,
            'transport_order.status_changed',
            {'order_id': str(order.id), 'order_number': order.order_number, 'status': order.status},
        )
        return Response(order_payload(order))

