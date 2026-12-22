from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from tenants.models import Tenant

from .billing import GatewayError, GatewayUnavailable, gateway_configured, razorpay_request, verify_checkout_signature
from .models import AdminAuditLog, AdminStaff, KriyoHRPrice, KriyoHRSubscription, Payment, Subscription
from .permissions import IsAdminStaff


def price_for(price, cycle):
    return {
        Subscription.Cycle.MONTHLY: price.monthly_price,
        Subscription.Cycle.QUARTERLY: price.quarterly_price,
        Subscription.Cycle.SEMI_ANNUAL: price.semi_annual_price,
        Subscription.Cycle.ANNUAL: price.annual_price,
    }.get(cycle)


def catalog_plan(price, plan_code):
    return next((plan for plan in (price.plan_catalog or []) if plan.get('code') == plan_code and plan.get('active')), None)


def price_payload(price):
    return {
        'product': 'kriyohr', 'active': price.active, 'currency': price.currency,
        'revision': price.revision, 'monthly_price': price.monthly_price,
        'quarterly_price': price.quarterly_price, 'semi_annual_price': price.semi_annual_price,
        'annual_price': price.annual_price, 'plans': price.plan_catalog or [],
        'updated_at': price.updated_at.isoformat() if price.updated_at else None,
    }


class KriyoHRPlanInput(serializers.Serializer):
    code = serializers.SlugField(max_length=30)
    name = serializers.CharField(min_length=2, max_length=80)
    description = serializers.CharField(max_length=255, allow_blank=True, required=False, default='')
    max_employees = serializers.IntegerField(min_value=1, max_value=1000000)
    active = serializers.BooleanField(default=True)
    monthly_price = serializers.IntegerField(min_value=0, max_value=999999999999)
    quarterly_price = serializers.IntegerField(min_value=0, max_value=999999999999)
    semi_annual_price = serializers.IntegerField(min_value=0, max_value=999999999999)
    annual_price = serializers.IntegerField(min_value=0, max_value=999999999999)
    included_features = serializers.ListField(child=serializers.SlugField(max_length=60), required=False)
    monthly_base = serializers.IntegerField(min_value=0, max_value=999999999999, required=False)
    included_employees = serializers.IntegerField(min_value=1, max_value=1000000, required=False)
    additional_employee_price = serializers.IntegerField(min_value=0, max_value=999999999999, required=False)

    def validate_included_features(self, value):
        from .models import Feature
        allowed = set(Feature.objects.filter(solution_name='KriyoHR').values_list('key', flat=True))
        unknown = set(value) - allowed
        if unknown:
            raise serializers.ValidationError(f'Unknown KriyoHR feature keys: {", ".join(sorted(unknown))}')
        return value


class KriyoHRPriceInput(serializers.Serializer):
    active = serializers.BooleanField(required=False)
    currency = serializers.ChoiceField(choices=['INR'], required=False)
    monthly_price = serializers.IntegerField(min_value=0, max_value=999999999999, allow_null=True, required=False)
    quarterly_price = serializers.IntegerField(min_value=0, max_value=999999999999, allow_null=True, required=False)
    semi_annual_price = serializers.IntegerField(min_value=0, max_value=999999999999, allow_null=True, required=False)
    annual_price = serializers.IntegerField(min_value=0, max_value=999999999999, allow_null=True, required=False)
    plans = serializers.ListField(child=serializers.JSONField(), min_length=1, max_length=10, required=False)
    reason = serializers.CharField(min_length=8, max_length=500)

    def validate_plans(self, value):
        serializer = KriyoHRPlanInput(data=value, many=True)
        serializer.is_valid(raise_exception=True)
        codes = [plan['code'] for plan in serializer.validated_data]
        if len(set(codes)) != len(codes):
            raise serializers.ValidationError('Plan codes must be unique.')
        return serializer.validated_data


class KriyoHRPricingAdmin(APIView):
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN]

    def get(self, request):
        price = KriyoHRPrice.objects.first()
        if not price:
            return Response({'error': 'KriyoHR pricing catalog has not been initialized.'}, status=503)
        return Response(price_payload(price))

    @transaction.atomic
    def patch(self, request):
        serializer = KriyoHRPriceInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        price = KriyoHRPrice.objects.select_for_update().first()
        before = price_payload(price)
        fields = ('monthly_price', 'quarterly_price', 'semi_annual_price', 'annual_price')
        plans = data.get('plans', price.plan_catalog or [])
        catalog_has_price = any(plan.get('active') and any(plan.get(field, 0) > 0 for field in fields) for plan in plans)
        configured_prices = [data[field] if field in data else getattr(price, field) for field in fields]
        if data.get('active', price.active) and not catalog_has_price and not any(value and value > 0 for value in configured_prices):
            return Response({'error': 'Configure at least one positive billing-cycle price before activating KriyoHR pricing.'}, status=400)
        for field in ('active', 'currency', 'monthly_price', 'quarterly_price', 'semi_annual_price', 'annual_price'):
            if field in data:
                setattr(price, field, data[field])
        if 'plans' in data:
            price.plan_catalog = data['plans']
        price.revision += 1
        price.updated_by = request.user
        price.save()
        after = price_payload(price)
        AdminAuditLog.objects.create(
            actor=request.user, actor_role=request.admin_staff.role, action='KRIYOHR_PRICE_UPDATED',
            object_type='KriyoHRPrice', object_id=str(price.pk), reason=data['reason'],
            metadata={'before': before, 'after': after},
        )
        return Response(after)


class KriyoHRTrialGrantInput(serializers.Serializer):
    trial_days = serializers.IntegerField(min_value=1, max_value=365)
    reason = serializers.CharField(min_length=8, max_length=500)


class KriyoHRTrialGrant(APIView):
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN]

    @transaction.atomic
    def post(self, request, tenant_id):
        tenant = Tenant.objects.select_for_update().filter(pk=tenant_id, is_deleted=False).first()
        if not tenant:
            return Response({'error': 'Company not found.'}, status=404)
        serializer = KriyoHRTrialGrantInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        now = timezone.now()
        from datetime import timedelta
        end = now + timedelta(days=data['trial_days'])
        sub, _ = KriyoHRSubscription.objects.select_for_update().get_or_create(tenant=tenant)
        if sub.status == KriyoHRSubscription.Status.ACTIVE and subscription_access(sub, now):
            return Response({'error': 'An active paid KriyoHR subscription cannot be replaced with a trial grant.'}, status=409)
        previous = {'status': sub.status, 'trial_ends_at': sub.trial_ends_at}
        sub.status = KriyoHRSubscription.Status.TRIAL
        sub.starts_at = now
        sub.trial_ends_at = end
        sub.grace_ends_at = None
        sub.grant_reason = data['reason']
        sub.granted_by = request.user
        sub.save()
        AdminAuditLog.objects.create(
            actor=request.user, actor_role=request.admin_staff.role, action='KRIYOHR_TRIAL_GRANTED',
            tenant=tenant, object_type='KriyoHRSubscription', object_id=str(sub.pk), reason=data['reason'],
            metadata={'previous': previous, 'trial_ends_at': end.isoformat(), 'trial_days': data['trial_days']},
        )
        return Response({'tenant_id': str(tenant.pk), 'status': sub.status, 'trial_ends_at': end}, status=200)


def subscription_access(sub, now=None):
    if not sub:
        return False
    now = now or timezone.now()
    if sub.status == KriyoHRSubscription.Status.ACTIVE:
        return not sub.current_period_end or sub.current_period_end > now
    if sub.status == KriyoHRSubscription.Status.TRIAL:
        return bool(sub.trial_ends_at and sub.trial_ends_at > now)
    if sub.status == KriyoHRSubscription.Status.GRACE_PERIOD:
        return bool(sub.grace_ends_at and sub.grace_ends_at > now)
    return False


def workspace_hr_subscription(tenant):
    return KriyoHRSubscription.objects.filter(tenant=tenant).first()


class WorkspaceKriyoHRCreateOrder(APIView):
    from hr.hr_permissions import KriyoHRBillingMembership
    permission_classes = [KriyoHRBillingMembership]

    @transaction.atomic
    def post(self, request):
        if request.membership.role not in {'OWNER', 'FINANCE'}:
            return Response({'error': 'Workspace owner or finance role required.'}, status=403)
        if not gateway_configured():
            return Response({'error': 'Razorpay is not configured. Checkout is unavailable.'}, status=503)
        cycle = request.data.get('billing_cycle', Subscription.Cycle.MONTHLY)
        if cycle not in Subscription.Cycle.values:
            return Response({'error': 'Select a valid billing cycle.'}, status=400)
        price = KriyoHRPrice.objects.first()
        plan_code = str(request.data.get('plan_code', '')).strip()
        plan = catalog_plan(price, plan_code) if price and plan_code else None
        employees = plan.get('included_employees', 25) if plan else None
        if price and price.plan_catalog and not plan_code:
            return Response({'error': 'Select a KriyoHR plan.'}, status=400)
        cycle_field = {
            Subscription.Cycle.MONTHLY: 'monthly_price', Subscription.Cycle.QUARTERLY: 'quarterly_price',
            Subscription.Cycle.SEMI_ANNUAL: 'semi_annual_price', Subscription.Cycle.ANNUAL: 'annual_price',
        }[cycle]
        amount = (plan.get(cycle_field) if plan else price_for(price, cycle)) if price and price.active and (plan or not price.plan_catalog) else None
        if plan and plan.get('monthly_base') is not None:
            try:
                employees = int(request.data.get('employees', employees))
            except (TypeError, ValueError):
                return Response({'error': 'Employee count must be a whole number.'}, status=400)
            if employees < 1 or employees > plan['max_employees']:
                return Response({'error': f"Employee count must be between 1 and {plan['max_employees']} for this plan."}, status=400)
            months = {Subscription.Cycle.MONTHLY: 1, Subscription.Cycle.QUARTERLY: 3,
                      Subscription.Cycle.SEMI_ANNUAL: 6, Subscription.Cycle.ANNUAL: 12}[cycle]
            monthly = plan['monthly_base'] + max(0, employees - plan.get('included_employees', 25)) * plan.get('additional_employee_price', 0)
            if request.data.get('ai_addon', False):
                monthly += employees * 2000
            amount = monthly * (10 if cycle == Subscription.Cycle.ANNUAL else months)
        if amount is None or amount <= 0:
            return Response({'error': 'This KriyoHR plan and billing cycle is not available for paid checkout.'}, status=409)
        tenant = Tenant.objects.select_for_update().get(pk=request.tenant.pk)
        sub, _ = KriyoHRSubscription.objects.select_for_update().get_or_create(tenant=tenant)
        pending = Payment.objects.filter(tenant=tenant, kriyohr_subscription=sub, billing_cycle=cycle,
            kriyohr_plan_code=plan_code, kriyohr_employee_limit=employees, status=Payment.Status.PENDING).exclude(razorpay_order_id='').order_by('-created_at').first()
        if pending:
            return Response({'payment_id': str(pending.pk), 'order_id': pending.razorpay_order_id, 'amount': pending.amount,
                'currency': pending.currency, 'key_id': settings.RAZORPAY_KEY_ID, 'company_name': tenant.name,
                'plan_code': pending.kriyohr_plan_code, 'plan_name': pending.kriyohr_plan_name}, status=200)
        import secrets
        try:
            order = razorpay_request('POST', '/orders', {
                'amount': amount, 'currency': price.currency, 'receipt': f'KH{secrets.token_hex(18)}',
                'notes': {'tenant_id': str(tenant.pk), 'product': 'kriyohr', 'product_subscription_id': str(sub.pk),
                    'billing_cycle': cycle, 'price_revision': price.revision, 'plan_code': plan_code},
            })
        except GatewayUnavailable:
            return Response({'error': 'Razorpay is not configured.'}, status=503)
        except GatewayError:
            return Response({'error': 'Could not open Razorpay checkout. Retry shortly.'}, status=502)
        if order.get('amount') != amount or order.get('currency') != price.currency or not order.get('id'):
            return Response({'error': 'Razorpay returned an order that does not match the configured price.'}, status=502)
        payment = Payment.objects.create(tenant=tenant, kriyohr_subscription=sub, billing_cycle=cycle,
            kriyohr_plan_code=plan_code, kriyohr_plan_name=plan['name'] if plan else '',
            kriyohr_employee_limit=employees, kriyohr_price_revision=price.revision,
            razorpay_order_id=order['id'], amount=amount, currency=price.currency, payment_method='RAZORPAY')
        sub.billing_cycle = cycle
        sub.currency = price.currency
        sub.price_amount = amount
        sub.price_revision = price.revision
        sub.save(update_fields=['billing_cycle', 'currency', 'price_amount', 'price_revision', 'updated_at'])
        return Response({'payment_id': str(payment.pk), 'order_id': order['id'], 'amount': amount,
            'currency': price.currency, 'key_id': settings.RAZORPAY_KEY_ID, 'company_name': tenant.name,
            'plan_code': plan_code, 'plan_name': plan['name'] if plan else ''}, status=201)


class WorkspaceKriyoHRVerifyPayment(APIView):
    from hr.hr_permissions import KriyoHRBillingMembership
    permission_classes = [KriyoHRBillingMembership]

    def post(self, request):
        if request.membership.role not in {'OWNER', 'FINANCE'}:
            return Response({'error': 'Workspace owner or finance role required.'}, status=403)
        order_id = str(request.data.get('razorpay_order_id', ''))
        payment_id = str(request.data.get('razorpay_payment_id', ''))
        signature = str(request.data.get('razorpay_signature', ''))
        payment = Payment.objects.select_related('kriyohr_subscription').filter(
            tenant=request.tenant, kriyohr_subscription__isnull=False, razorpay_order_id=order_id
        ).first()
        if not payment:
            return Response({'error': 'KriyoHR payment order not found.'}, status=404)
        if payment.status == Payment.Status.PAID:
            return Response({'status': 'PAID', 'product': 'kriyohr'})
        if not verify_checkout_signature(order_id, payment_id, signature):
            return Response({'error': 'Payment signature could not be verified.'}, status=400)
        try:
            remote = razorpay_request('GET', f'/payments/{payment_id}')
        except GatewayUnavailable:
            return Response({'error': 'Razorpay is not configured.'}, status=503)
        except GatewayError:
            return Response({'error': 'Payment remains pending server verification.'}, status=502)
        if remote.get('order_id') != payment.razorpay_order_id or remote.get('amount') != payment.amount or remote.get('currency') != payment.currency or remote.get('status') != 'captured':
            return Response({'error': 'Razorpay has not confirmed this captured payment.'}, status=409)
        payment.razorpay_payment_id = payment_id
        payment.razorpay_signature = signature
        from .billing import activate_paid_subscription
        activate_paid_subscription(payment, {'source': 'kriyohr_verified_checkout', 'payment_id': payment_id, 'order_id': order_id})
        return Response({'status': 'PAID', 'product': 'kriyohr'})

