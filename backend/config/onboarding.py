"""
Self-serve onboarding API endpoints.
Handles workspace creation, plan selection, branch setup, and initial configuration.
"""
import uuid
import logging
import secrets
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from hashlib import sha256
from decimal import Decimal
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.signing import BadSignature
from django.db import transaction
from django.utils import timezone
from django.utils.crypto import constant_time_compare
from rest_framework import serializers, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView

from tenants.models import Tenant, Branch
from accounts.models import User, Membership, BranchMembership
from accounts.browser_sessions import NoStoreAuth, browser_requested
from admin_console.models import Plan, Subscription, PlanFeature, Feature

logger = logging.getLogger(__name__)
ONBOARDING_COOKIE = "kriyo_onboarding"
ONBOARDING_PATH = "/api/v1/onboarding/"


class WorkspaceRegistration(serializers.Serializer):
    company_name = serializers.CharField(max_length=150)
    admin_email = serializers.EmailField(max_length=150)
    admin_name = serializers.CharField(max_length=150)
    admin_password = serializers.CharField(min_length=12, max_length=1024, trim_whitespace=False, write_only=True)


def authorized_onboarding_workspace(request, workspace_key, *, write=False):
    if not isinstance(workspace_key, str) or not 1 <= len(workspace_key) <= 80:
        raise PermissionDenied("This workspace setup session is unavailable.")
    rows = Tenant.objects.filter(workspace_key=workspace_key, is_deleted=False)
    tenant = (rows.select_for_update() if write else rows).first()
    if not tenant or tenant.settings.get("created_via") != "self_serve" or (write and tenant.settings.get("onboarding_completed")):
        raise PermissionDenied("This workspace setup session is unavailable.")
    if request.user.is_authenticated and Membership.objects.filter(
        tenant=tenant, user=request.user, role=Membership.Role.OWNER, is_active=True,
    ).exists():
        return tenant
    try:
        raw = request.get_signed_cookie(ONBOARDING_COOKIE, salt=ONBOARDING_COOKIE, max_age=3600)
    except (KeyError, BadSignature):
        raw = ""
    if (not raw or not constant_time_compare(sha256(raw.encode()).hexdigest(), str(tenant.settings.get("onboarding_token_hash", "")))
            or (write and not browser_requested(request))):
        raise PermissionDenied("This workspace setup session is unavailable.")
    return tenant


class OnboardingThrottle(AnonRateThrottle):
    scope = 'onboarding'
    rate = '10/hour'


class CreateWorkspaceView(NoStoreAuth, APIView):
    """
    Step 1: Create a new workspace (tenant).
    Public endpoint - no authentication required.
    """

    permission_classes = [AllowAny]
    throttle_classes = [OnboardingThrottle]

    def post(self, request):
        if not browser_requested(request):
            raise PermissionDenied("Start workspace setup from KriyoConnect.")
        registration = WorkspaceRegistration(data=request.data)
        registration.is_valid(raise_exception=True)
        data = registration.validated_data
        company_name = data["company_name"]
        admin_email = data["admin_email"].lower()
        admin_name = data["admin_name"]
        admin_password = data["admin_password"]

        try:
            validate_password(admin_password, User(username=admin_email, email=admin_email, first_name=admin_name))
        except ValidationError as exc:
            return Response({"error": " ".join(exc.messages)}, status=400)

        # Check if email already exists
        if User.objects.filter(email=admin_email).exists():
            return Response(
                {"error": "Workspace setup could not be started. Sign in or contact your administrator."},
                status=status.HTTP_409_CONFLICT
            )

        # Generate workspace key from company name
        import re
        base_key = re.sub(r"[^a-z0-9]+", "-", company_name.lower()).strip("-") or f"workspace-{uuid.uuid4().hex[:8]}"
        workspace_key = base_key[:60]
        counter = 1
        while Tenant.objects.filter(workspace_key=workspace_key).exists():
            workspace_key = f'{base_key[: 60 - len(str(counter)) - 1]}-{counter}'
            counter += 1

        raw = secrets.token_urlsafe(32)
        try:
            with transaction.atomic():
                # Create tenant
                tenant = Tenant.objects.create(
                    name=company_name,
                    workspace_key=workspace_key,
                    settings={
                        "onboarding_completed": False,
                        "onboarding_step": 1,
                        "created_via": "self_serve",
                        "onboarding_token_hash": sha256(raw.encode()).hexdigest(),
                    }
                )

                # Create admin user
                user = User.objects.create_user(
                    username=admin_email,
                    email=admin_email,
                    password=admin_password,
                    first_name=admin_name.split()[0] if admin_name else '',
                    last_name=' '.join(admin_name.split()[1:]) if len(admin_name.split()) > 1 else '',
                )

                # Create default branch
                branch = Branch.objects.create(
                    tenant=tenant,
                    name='Main Branch',
                    code='main',
                    is_default=True,
                    active=True,
                )

                # Create membership (OWNER role)
                membership = Membership.objects.create(
                    tenant=tenant,
                    user=user,
                    role=Membership.Role.OWNER,
                    is_active=True,
                    branch_scope_enabled=False,
                )

                # Assign to default branch
                BranchMembership.objects.create(
                    membership=membership,
                    branch=branch,
                    is_active=True,
                )

                # Create trial subscription (default to first active plan)
                plan = Plan.objects.filter(is_active=True, is_public=True).order_by('sort_order').first()
                if plan:
                    trial_days = plan.trial_days or 14
                    Subscription.objects.create(
                        tenant=tenant,
                        plan=plan,
                        status=Subscription.Status.TRIAL,
                        billing_cycle=Subscription.Cycle.MONTHLY,
                        starts_at=timezone.now(),
                        trial_ends_at=timezone.now() + timezone.timedelta(days=trial_days),
                        auto_renew=False,
                    )

                # Update tenant settings
                tenant.settings.update(
                    {
                        'onboarding_step': 2,
                        'admin_user_id': str(user.id),
                        'default_branch_id': str(branch.id),
                    }
                )
                tenant.save(update_fields=['settings'])

                response = Response({
                    "success": True,
                    "workspace_key": tenant.workspace_key,
                    "tenant_id": str(tenant.id),
                    "user_id": str(user.id),
                    "branch_id": str(branch.id),
                    "next_step": "select_plan",
                    "message": "Workspace created successfully. Please select a plan.",
                }, status=status.HTTP_201_CREATED)
                response.set_signed_cookie(ONBOARDING_COOKIE, raw, salt=ONBOARDING_COOKIE,
                                           max_age=3600, path=ONBOARDING_PATH, httponly=True, samesite="Lax",
                                           secure=request.headers.get("Origin", "").startswith("https://"))
                return response

        except Exception:
            logger.error("Workspace setup failed")
            return Response(
                {"error": "Workspace setup could not be started. Please try again."},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class SelectPlanView(NoStoreAuth, APIView):
    """
    Step 2: Select a subscription plan.
    Requires workspace_key from step 1.
    """

    permission_classes = [AllowAny]
    throttle_classes = [OnboardingThrottle]

    def get(self, request):
        """List available public plans."""
        workspace_key = request.query_params.get('workspace_key')
        if not workspace_key:
            return Response({'error': 'workspace_key required'}, status=status.HTTP_400_BAD_REQUEST)

        tenant = authorized_onboarding_workspace(request, workspace_key)

        plans = Plan.objects.filter(is_active=True, is_public=True).order_by('sort_order')
        plans_data = []
        for plan in plans:
            features = PlanFeature.objects.filter(plan=plan, enabled=True).select_related('feature')
            plans_data.append(
                {
                    'id': str(plan.id),
                    'name': plan.name,
                    'slug': plan.slug,
                    'description': plan.description,
                    'monthly_price': plan.monthly_price,
                    'quarterly_price': plan.quarterly_price,
                    'annual_price': plan.annual_price,
                    'currency': plan.currency,
                    'invoice_limit': plan.invoice_limit,
                    'user_limit': plan.user_limit,
                    'storage_limit_mb': plan.storage_limit_mb,
                    'ai_extraction_limit': plan.ai_extraction_limit,
                    'trial_days': plan.trial_days,
                    'features': [
                        {
                            'key': pf.feature.key,
                            'name': pf.feature.name,
                            'description': pf.feature.description,
                            'limit_value': pf.limit_value,
                            'limit_period': pf.limit_period,
                        }
                        for pf in features
                    ],
                }
            )

        return Response(
            {
                'workspace_key': tenant.workspace_key,
                'plans': plans_data,
            }
        )

    @transaction.atomic
    def post(self, request):
        """Select a plan for the workspace."""
        data = request.data if isinstance(request.data, dict) else {}
        workspace_key = data.get("workspace_key")
        plan_id = data.get("plan_id")
        billing_cycle = data.get("billing_cycle", "MONTHLY")

        if not workspace_key or not plan_id:
            return Response({'error': 'workspace_key and plan_id required'}, status=status.HTTP_400_BAD_REQUEST)

        tenant = authorized_onboarding_workspace(request, workspace_key, write=True)
        if billing_cycle not in Subscription.Cycle.values:
            return Response({"error": "Choose a valid billing cycle."}, status=400)
        try:
            plan = Plan.objects.get(id=plan_id, is_active=True, is_public=True)
        except (Plan.DoesNotExist, TypeError, ValidationError):
            return Response(
                {"error": "Workspace or plan not found"},
                status=status.HTTP_404_NOT_FOUND
            )

        # Update or create subscription
        with transaction.atomic():
            subscription = Subscription.objects.filter(tenant=tenant).first()
            trial_days = plan.trial_days or 14

            if subscription:
                subscription.plan = plan
                subscription.billing_cycle = billing_cycle
                subscription.status = Subscription.Status.TRIAL
                subscription.trial_ends_at = timezone.now() + timezone.timedelta(days=trial_days)
                subscription.starts_at = timezone.now()
                subscription.save(
                    update_fields=['plan', 'billing_cycle', 'status', 'trial_ends_at', 'starts_at', 'updated_at']
                )
            else:
                subscription = Subscription.objects.create(
                    tenant=tenant,
                    plan=plan,
                    status=Subscription.Status.TRIAL,
                    billing_cycle=billing_cycle,
                    starts_at=timezone.now(),
                    trial_ends_at=timezone.now() + timezone.timedelta(days=trial_days),
                    auto_renew=False,
                )

            tenant.settings['onboarding_step'] = 3
            tenant.settings['selected_plan_id'] = str(plan.id)
            tenant.settings['billing_cycle'] = billing_cycle
            tenant.save(update_fields=['settings'])

        return Response(
            {
                'success': True,
                'subscription_id': str(subscription.id),
                'plan': plan.name,
                'billing_cycle': billing_cycle,
                'trial_ends_at': subscription.trial_ends_at.isoformat(),
                'next_step': 'configure_branch',
                'message': 'Plan selected. Trial started.',
            }
        )


class ConfigureBranchView(NoStoreAuth, APIView):
    """
    Step 3: Configure branches (optional - can add more branches).
    """

    permission_classes = [AllowAny]
    throttle_classes = [OnboardingThrottle]

    def get(self, request):
        """Get current branches for workspace."""
        workspace_key = request.query_params.get('workspace_key')
        if not workspace_key:
            return Response({'error': 'workspace_key required'}, status=400)

        tenant = authorized_onboarding_workspace(request, workspace_key)

        branches = Branch.objects.filter(tenant=tenant, active=True).values('id', 'name', 'code', 'is_default')
        return Response(
            {
                'workspace_key': tenant.workspace_key,
                'branches': list(branches),
            }
        )

    @transaction.atomic
    def post(self, request):
        """Add a new branch."""
        data = request.data if isinstance(request.data, dict) else {}
        workspace_key = data.get("workspace_key")
        name = data.get("name")
        code = data.get("code")

        if not all([workspace_key, name, code]):
            return Response({'error': 'workspace_key, name, and code required'}, status=400)

        tenant = authorized_onboarding_workspace(request, workspace_key, write=True)
        if not all(isinstance(value, str) for value in (name, code)) or len(name) > 100 or len(code) > 20 or not name.strip() or not code.strip():
            return Response({"error": "Enter a branch name and code."}, status=400)
        name, code = name.strip(), code.strip().lower()

        # Check code uniqueness
        if Branch.objects.filter(tenant=tenant, code=code).exists():
            return Response({'error': 'Branch code already exists'}, status=400)

        branch = Branch.objects.create(
            tenant=tenant,
            name=name,
            code=code.lower(),
            active=True,
            is_default=False,
        )

        return Response(
            {
                'success': True,
                'branch_id': str(branch.id),
                'name': branch.name,
                'code': branch.code,
            },
            status=201,
        )


class CompleteOnboardingView(NoStoreAuth, APIView):
    """
    Step 4: Complete onboarding - optional settings, first invoice upload guide.
    """

    permission_classes = [AllowAny]
    throttle_classes = [OnboardingThrottle]

    @transaction.atomic
    def post(self, request):
        data = request.data if isinstance(request.data, dict) else {}
        workspace_key = data.get("workspace_key")

        if not workspace_key:
            return Response({'error': 'workspace_key required'}, status=400)

        tenant = authorized_onboarding_workspace(request, workspace_key, write=True)
        for field, limit in (("timezone", 64), ("currency", 3), ("gstin", 15), ("address", 500)):
            value = data.get(field)
            if value is not None and (not isinstance(value, str) or len(value) > limit):
                return Response({"error": "Check the workspace settings and try again."}, status=400)
        if data.get("timezone"):
            try:
                ZoneInfo(data["timezone"])
            except (ZoneInfoNotFoundError, ValueError):
                return Response({"error": "Choose a valid time zone."}, status=400)
        if data.get("currency") and (len(data["currency"]) != 3 or not data["currency"].isascii() or not data["currency"].isupper() or not data["currency"].isalpha()):
            return Response({"error": "Choose a valid currency code."}, status=400)

        # Update optional settings
        settings = tenant.settings
        settings["onboarding_completed"] = True
        settings["onboarding_step"] = 5
        settings["completed_at"] = timezone.now().isoformat()
        settings.pop("onboarding_token_hash", None)

        if data.get('timezone'):
            settings['timezone'] = data['timezone']
        if data.get('currency'):
            settings['currency'] = data['currency']
        if data.get('gstin'):
            settings['gstin'] = data['gstin']
        if data.get('address'):
            settings['address'] = data['address']

        tenant.save(update_fields=['settings'])

        # Get admin user for response
        from accounts.models import User

        admin_user_id = settings.get('admin_user_id')
        admin_user = User.objects.filter(id=admin_user_id).first()

        response = Response({
            "success": True,
            "message": "Onboarding completed! Welcome to KriyoConnect.",
            "workspace_key": tenant.workspace_key,
            "admin_email": admin_user.email if admin_user else None,
            "login_url": "/login",
            "next_steps": [
                "Upload your first invoice at /invoices/upload",
                "Invite team members at /users/invite",
                "Configure approval rules at /approval-rules",
                "Set up email intake at /email-intake",
            ],
        })
        response.delete_cookie(ONBOARDING_COOKIE, path=ONBOARDING_PATH, samesite="Lax")
        return response


class OnboardingStatusView(NoStoreAuth, APIView):
    """Get current onboarding status for a workspace."""

    permission_classes = [AllowAny]
    throttle_classes = [OnboardingThrottle]

    def get(self, request):
        workspace_key = request.query_params.get('workspace_key')
        if not workspace_key:
            return Response({'error': 'workspace_key required'}, status=400)

        tenant = authorized_onboarding_workspace(request, workspace_key)

        settings = tenant.settings
        subscription = tenant.admin_subscriptions.first()
        return Response({
            "workspace_key": tenant.workspace_key,
            "company_name": tenant.name,
            "onboarding_completed": settings.get("onboarding_completed", False),
            "onboarding_step": settings.get("onboarding_step", 1),
            "admin_user_id": settings.get("admin_user_id"),
            "default_branch_id": settings.get("default_branch_id"),
            "selected_plan_id": settings.get("selected_plan_id"),
            "billing_cycle": settings.get("billing_cycle"),
            "trial_ends_at": subscription.trial_ends_at.isoformat() if subscription and subscription.trial_ends_at else None,
        })
