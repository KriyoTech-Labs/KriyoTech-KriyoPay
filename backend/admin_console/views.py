import hashlib
import csv
import secrets
from datetime import timedelta
from itertools import islice
from uuid import UUID
from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Count, Sum, Q, Avg, Max, Min, F, Case, When, IntegerField, Value, OuterRef, Subquery
from django.db.models.functions import Coalesce
from django.core.paginator import Paginator
from django.http import HttpResponse
from django.utils import timezone
from django.utils.dateparse import parse_date, parse_datetime
from django.utils.text import slugify
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from accounts.models import Invitation, Membership
from business_analytics.exports import csv_cell
from tenants.models import Tenant
from .models import AdminAuditLog, AdminStaff, AdminSession, BillingInvoice, CompanyProductAccess, APIKey, APIKeyAudit, Announcement, AnnouncementRead, Coupon, CouponAudit, CouponUsage, FailedLoginAttempt, Feature, FeatureFlag, FeatureFlagAudit, GDPRRequest, InvitationDelivery, KriyoProduct, Notification, NotificationTemplate, Payment, PaymentRefund, Plan, PlanFeature, PlanProductAccess, SecurityAlert, Subscription, TenantFeatureOverride, TenantUsage, WebhookEndpoint, WebhookDelivery, WebhookEndpointAudit
from accounts.permissions import HasTenantMembership
from tenants.models import Tenant

from .billing import (
    GatewayError,
    GatewayUnavailable,
    activate_paid_subscription,
    gateway_configured,
    razorpay_request,
    verify_checkout_signature,
    verify_webhook_signature,
)
from .models import (
    AdminAuditLog,
    AdminStaff,
    BillingInvoice,
    Feature,
    InvitationDelivery,
    Payment,
    PaymentRefund,
    Plan,
    PlanFeature,
    Subscription,
    TenantFeatureOverride,
    TenantUsage,
)
from .permissions import IsAdminStaff
from .product_access import companies_product_access, plan_product_settings, resolve_product_access
from .serializers import AuditSerializer, BillingInvoiceSerializer, FeaturePricingSerializer, FeatureSerializer, PaymentSerializer, PlanSerializer, RefundSerializer, SubscriptionSerializer, TenantSerializer, UsageSerializer
from .services import entitlements_for
from .solution_catalog import RETIRED_FEATURE_KEYS


def audit(request, action, tenant=None, obj=None, reason='', metadata=None):
    return AdminAuditLog.objects.create(
        actor=request.user,
        actor_role=request.admin_staff.role,
        action=action,
        tenant=tenant,
        object_type=obj.__class__.__name__ if obj else '',
        object_id=str(obj.pk) if obj else '',
        reason=reason,
        metadata=metadata or {},
    )


PILOT_STALLED_AFTER_DAYS = 7


def pilot_onboarding_checklists(tenant_ids):
    """Build the company pilot checklist from grouped counts for one or more tenants."""
    from exceptions_app.models import InvoiceException
    from invoices.models import Invoice
    from procurement.models import GRN, PurchaseOrder
    from vendors.models import Vendor

    tenant_ids = list(tenant_ids)
    counts = {tenant_id: {} for tenant_id in tenant_ids}

    def grouped(queryset):
        return {row['tenant_id']: row['total'] for row in queryset.values('tenant_id').annotate(total=Count('pk'))}

    def assign(key, values):
        for tenant_id in tenant_ids:
            counts[tenant_id][key] = values.get(tenant_id, 0)

    accepted_owners = set(Invitation.objects.filter(
        tenant_id__in=tenant_ids, role=Membership.Role.OWNER, accepted_at__isnull=False
    ).values_list('tenant_id', flat=True))
    assign('owner_activated', {tenant_id: 1 for tenant_id in accepted_owners})
    assign('pilot_team', grouped(Membership.objects.filter(
        tenant_id__in=tenant_ids, is_active=True, role__in=[Membership.Role.FINANCE, Membership.Role.APPROVER]
    )))
    assign('approved_vendors', grouped(Vendor.objects.filter(tenant_id__in=tenant_ids, approved=True)))
    assign('purchase_orders', grouped(PurchaseOrder.objects.filter(tenant_id__in=tenant_ids)))
    assign('goods_receipts', grouped(GRN.objects.filter(tenant_id__in=tenant_ids)))
    invoice_counts = Invoice.objects.filter(tenant_id__in=tenant_ids).values('tenant_id').annotate(
        reviewable=Count('pk', filter=Q(status__in=[
            Invoice.Status.REVIEW_REQUIRED, Invoice.Status.MATCHED, Invoice.Status.EXCEPTION,
            Invoice.Status.APPROVAL_PENDING, Invoice.Status.APPROVED, Invoice.Status.REJECTED,
            Invoice.Status.PAYMENT_READY, Invoice.Status.EXPORTED,
        ])),
        decided=Count('pk', filter=Q(status__in=[Invoice.Status.APPROVED, Invoice.Status.REJECTED])),
    )
    by_tenant = {row['tenant_id']: row for row in invoice_counts}
    assign('invoices', {tenant_id: row['reviewable'] for tenant_id, row in by_tenant.items()})
    assign('decided_invoices', {tenant_id: row['decided'] for tenant_id, row in by_tenant.items()})
    assign('exceptions', grouped(InvoiceException.objects.filter(tenant_id__in=tenant_ids)))

    def item(key, label, current, target):
        return {'key': key, 'label': label, 'done': current >= target, 'current': current, 'target': target}

    return {
        tenant_id: [
            item('owner-activated', 'Owner accepted the workspace invitation', values['owner_activated'], 1),
            item('pilot-team', 'Finance or approver user added', values['pilot_team'], 1),
            item('approved-vendor', 'At least one vendor approved', values['approved_vendors'], 1),
            item('purchase-orders', 'Sample purchase orders loaded', values['purchase_orders'], 10),
            item('goods-receipts', 'Sample goods receipts loaded', values['goods_receipts'], 10),
            item('invoices', 'Invoices reached review or matching', values['invoices'], 20),
            item('exceptions', 'Representative exception cases created', values['exceptions'], 6),
            item('invoice-decision', 'At least one invoice approved or rejected', values['decided_invoices'], 1),
        ]
        for tenant_id, values in counts.items()
    }


class AdminMe(APIView):
    permission_classes = [IsAdminStaff]

    def get(self, request):
        from partners.instance import platform_capable
        from partners.services import branding

        return Response(
            {
                'email': request.user.email,
                'name': request.user.get_full_name(),
                'role': request.admin_staff.role,
                'razorpay_configured': gateway_configured(),
                'is_platform': platform_capable(),
                'brand': branding(),
            }
        )


class AdminDashboard(APIView):
    permission_classes = [IsAdminStaff]

    def get(self, request):
        tenants = Tenant.objects.filter(is_deleted=False)
        subscriptions = Subscription.objects.filter(tenant__is_deleted=False)
        current_month = timezone.localdate().replace(day=1)
        paid = Payment.objects.filter(status='PAID', paid_at__date__gte=current_month)
        summary = {
            'companies': tenants.count(),
            'active': subscriptions.filter(status='ACTIVE').count(),
            'trial': subscriptions.filter(status='TRIAL').count(),
            'past_due': subscriptions.filter(status__in=['PAST_DUE', 'GRACE_PERIOD']).count(),
            'suspended': subscriptions.filter(status='SUSPENDED').count(),
            'gateway_configured': gateway_configured(),
            'two_factor_enforced': False,
            'financial_access': request.admin_staff.role
            in {AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN, AdminStaff.Role.BILLING_ADMIN},
        }
        if summary["financial_access"]:
            def monthly_equiv(sub):
                if sub.billing_cycle == "MONTHLY":
                    return sub.plan.monthly_price or 0
                elif sub.billing_cycle == "QUARTERLY":
                    return (sub.plan.quarterly_price or 0) // 3
                elif sub.billing_cycle == "SEMI_ANNUAL":
                    return (sub.plan.semi_annual_price or 0) // 6
                elif sub.billing_cycle == "ANNUAL":
                    return (sub.plan.annual_price or 0) // 12
                return 0
            summary.update({
                "mrr_paise": sum(monthly_equiv(s) for s in subscriptions.filter(status="ACTIVE").select_related("plan")),
                "paid_this_month_paise": paid.aggregate(total=Sum("amount"))["total"] or 0,
                "failed_payments": Payment.objects.filter(status="FAILED").count(),
            })
        return Response(summary)


class CompanyDashboard(APIView):
    """
    Super Admin: Rich company list with metrics, health scores, and quick actions.
    """
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    def get(self, request):
        # Parse query params
        q = request.query_params.get("q", "").strip()
        status_filter = request.query_params.get("status")  # active, trial, past_due, suspended, churned
        plan_filter = request.query_params.get("plan")
        sort_by = request.query_params.get("sort", "-created_at")
        page = int(request.query_params.get("page", 1))
        page_size = min(100, max(1, int(request.query_params.get("page_size", 25))))

        # Base queryset with annotations
        queryset = Tenant.objects.filter(is_deleted=False).select_related(
            "admin_subscriptions__plan"
        ).prefetch_related(
            "memberships__user", "admin_subscriptions", "admin_payments"
        )

        # Search
        if q:
            queryset = queryset.filter(
                Q(name__icontains=q) | Q(workspace_key__icontains=q)
            )

        # Status filter
        if status_filter:
            queryset = queryset.filter(admin_subscriptions__status=status_filter.upper())

        # Plan filter
        if plan_filter:
            queryset = queryset.filter(admin_subscriptions__plan__slug=plan_filter)

        # Sorting
        valid_sorts = {
            "name": "name", "-name": "-name",
            "created": "-created_at", "-created": "created_at",
            "mrr": "-mrr_paise", "-mrr": "mrr_paise",
            "vehicles": "-vehicle_count", "-vehicles": "vehicle_count",
            "health": "-health_score", "-health": "health_score",
        }
        sort_field = valid_sorts.get(sort_by, "-created_at")
        if sort_field in ("-mrr_paise", "mrr_paise", "-health_score", "health_score", "-vehicle_count", "vehicle_count"):
            # These require annotations, handle after annotation
            pass
        else:
            queryset = queryset.order_by(sort_field)

        # Annotate with metrics
        queryset = queryset.annotate(
            # Subscription info
            sub_status=F("admin_subscriptions__status"),
            sub_plan_slug=F("admin_subscriptions__plan__slug"),
            sub_plan_name=F("admin_subscriptions__plan__name"),
            sub_billing_cycle=F("admin_subscriptions__billing_cycle"),
            sub_current_period_end=F("admin_subscriptions__current_period_end"),
            sub_trial_ends_at=F("admin_subscriptions__trial_ends_at"),
            
            # Counts
            member_count=Count("memberships", filter=Q(memberships__is_active=True)),
            vehicle_count=Count("memberships__user__fleet_vehicles", distinct=True),  # adjust based on actual model
            
            # Payment metrics
            total_paid=Sum("admin_payments__amount", filter=Q(admin_payments__status="PAID")),
            failed_payments=Count("admin_payments", filter=Q(admin_payments__status="FAILED")),
            last_payment_date=Max("admin_payments__paid_at", filter=Q(admin_payments__status="PAID")),
            
            # Usage
            current_month=timezone.localdate().replace(day=1),
        ).annotate(
            # Monthly recurring revenue equivalent
            mrr_paise=Case(
                When(admin_subscriptions__billing_cycle="MONTHLY", then=F("admin_subscriptions__plan__monthly_price")),
                When(admin_subscriptions__billing_cycle="QUARTERLY", then=F("admin_subscriptions__plan__quarterly_price") // 3),
                When(admin_subscriptions__billing_cycle="SEMI_ANNUAL", then=F("admin_subscriptions__plan__semi_annual_price") // 6),
                When(admin_subscriptions__billing_cycle="ANNUAL", then=F("admin_subscriptions__plan__annual_price") // 12),
                default=0,
                output_field=IntegerField(),
            ),
            
            # Health score (0-100)
            health_score=Case(
                When(admin_subscriptions__status="ACTIVE", then=Value(70)),
                When(admin_subscriptions__status="TRIAL", then=Value(50)),
                When(admin_subscriptions__status="PAST_DUE", then=Value(30)),
                When(admin_subscriptions__status="GRACE_PERIOD", then=Value(20)),
                When(admin_subscriptions__status="SUSPENDED", then=Value(10)),
                When(admin_subscriptions__status__in=["CANCELLED", "CHURNED"], then=Value(0)),
                default=Value(0),
                output_field=IntegerField(),
            ) + 
            # Bonus for payment history
            Case(
                When(total_paid__gt=0, then=Value(15)),
                default=Value(0),
                output_field=IntegerField(),
            ) +
            # Bonus for active members
            Case(
                When(member_count__gte=3, then=Value(10)),
                When(member_count__gte=1, then=Value(5)),
                default=Value(0),
                output_field=IntegerField(),
            ) -
            # Penalty for failed payments
            Case(
                When(failed_payments__gte=3, then=Value(20)),
                When(failed_payments__gte=1, then=Value(10)),
                default=Value(0),
                output_field=IntegerField(),
            ),
        )

        # Apply sort for annotated fields
        if sort_field in ("-mrr_paise", "mrr_paise"):
            queryset = queryset.order_by("-mrr_paise" if sort_field == "-mrr_paise" else "mrr_paise")
        elif sort_field in ("-health_score", "health_score"):
            queryset = queryset.order_by("-health_score" if sort_field == "-health_score" else "health_score")
        elif sort_field in ("-vehicle_count", "vehicle_count"):
            queryset = queryset.order_by("-vehicle_count" if sort_field == "-vehicle_count" else "vehicle_count")

        # Paginate
        paginator = Paginator(queryset, page_size)
        page_obj = paginator.get_page(page)

        # Serialize
        results = []
        for tenant in page_obj.object_list:
            sub = tenant.admin_subscriptions.first()
            plan = sub.plan if sub else None
            
            # Calculate vehicle count from fleet if available
            vehicle_count = 0
            try:
                from fleet.models import FleetVehicle
                vehicle_count = FleetVehicle.objects.filter(tenant=tenant, is_active=True).count()
            except:
                pass

            results.append({
                "id": str(tenant.id),
                "name": tenant.name,
                "workspace_key": tenant.workspace_key,
                "created_at": tenant.created_at,
                "is_deleted": tenant.is_deleted,
                "settings": tenant.settings,
                "member_count": tenant.member_count,
                "vehicle_count": vehicle_count,
                
                # Subscription
                "subscription": {
                    "id": str(sub.id) if sub else None,
                    "status": sub.status if sub else None,
                    "plan": {
                        "id": str(plan.id) if plan else None,
                        "name": plan.name if plan else None,
                        "slug": plan.slug if plan else None,
                    } if plan else None,
                    "billing_cycle": sub.billing_cycle if sub else None,
                    "current_period_end": sub.current_period_end if sub else None,
                    "trial_ends_at": sub.trial_ends_at if sub else None,
                    "mrr_paise": tenant.mrr_paise,
                },
                
                # Financial
                "total_paid_paise": tenant.total_paid_paise or 0,
                "failed_payments": tenant.failed_payments or 0,
                "last_payment_date": tenant.last_payment_date,
                
                # Health
                "health_score": min(100, max(0, tenant.health_score or 0)),
                "health_label": self._health_label(tenant.health_score or 0),
            })

        return Response({
            "results": results,
            "page": page_obj.number,
            "pages": paginator.num_pages,
            "total": paginator.count,
            "summary": self._get_summary(),
        })

    def _health_label(self, score):
        if score >= 80: return "Excellent"
        if score >= 60: return "Good"
        if score >= 40: return "Fair"
        if score >= 20: return "At Risk"
        return "Critical"

    def _get_summary(self):
        tenants = Tenant.objects.filter(is_deleted=False)
        subs = Subscription.objects.filter(tenant__is_deleted=False)
        current_month = timezone.localdate().replace(day=1)
        
        return {
            "total_companies": tenants.count(),
            "active": subs.filter(status="ACTIVE").count(),
            "trial": subs.filter(status="TRIAL").count(),
            "past_due": subs.filter(status__in=["PAST_DUE", "GRACE_PERIOD"]).count(),
            "suspended": subs.filter(status="SUSPENDED").count(),
            "mrr_paise": sum(
                (s.plan.monthly_price or 0) if s.billing_cycle == "MONTHLY" else
                (s.plan.quarterly_price or 0) // 3 if s.billing_cycle == "QUARTERLY" else
                (s.plan.semi_annual_price or 0) // 6 if s.billing_cycle == "SEMI_ANNUAL" else
                (s.plan.annual_price or 0) // 12
                for s in subs.filter(status="ACTIVE").select_related("plan")
            ),
        }


class CompanyImpersonate(APIView):
    """Generate an impersonation token for a Super Admin to act as a company user."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN]

    @transaction.atomic
    def post(self, request, tenant_id):
        tenant = Tenant.objects.filter(pk=tenant_id, is_deleted=False).first()
        if not tenant:
            return Response({"error": "Company not found."}, status=404)
        
        # Get the company owner
        owner_membership = Membership.objects.filter(tenant=tenant, role=Membership.Role.OWNER, is_active=True).select_related("user").first()
        if not owner_membership:
            return Response({"error": "No active owner found for this company."}, status=404)
        
        owner = owner_membership.user
        
        # Create a short-lived access token for impersonation
        from partners.authentication import CredentialRefreshToken
        refresh = CredentialRefreshToken.for_user(owner)
        refresh["admin_impersonating"] = True
        refresh["impersonated_by"] = str(request.user.id)
        refresh["impersonated_tenant"] = str(tenant.id)
        
        # Audit log
        audit(request, "ADMIN_IMPERSONATION_STARTED", tenant, tenant, 
              reason=f"Super admin {request.user.email} started impersonation", 
              metadata={"impersonated_user": owner.email, "tenant": tenant.name})
        
        return Response({
            "access": str(refresh.access_token),
            "refresh": str(refresh),
            "impersonated_user": owner.email,
            "tenant": tenant.name,
            "expires_in": 3600,  # 1 hour
        })


class CompanyLifecycleChange(APIView):
    """Change company subscription lifecycle status (suspend, extend trial, etc.)"""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    @transaction.atomic
    def post(self, request, tenant_id):
        tenant = Tenant.objects.filter(pk=tenant_id, is_deleted=False).first()
        if not tenant:
            return Response({"error": "Company not found."}, status=404)
        
        status = request.data.get("status")
        reason = request.data.get("reason", "").strip()
        
        valid_statuses = [s for s, _ in Subscription.Status.choices]
        if status not in valid_statuses:
            return Response({"error": f"Invalid status. Must be one of: {', '.join(valid_statuses)}"}, status=400)
        if not reason or len(reason) < 8:
            return Response({"error": "Reason must be at least 8 characters."}, status=400)
        
        sub = Subscription.objects.filter(tenant=tenant).order_by("-created_at").first()
        if not sub:
            return Response({"error": "No subscription exists for this company."}, status=404)
        
        old_status = sub.status
        if old_status == status:
            return Response({"error": f"Subscription is already {status}."}, status=400)
        
        # Prevent invalid transitions
        invalid_transitions = {
            Subscription.Status.CHURNED: [Subscription.Status.ACTIVE, Subscription.Status.TRIAL],
            Subscription.Status.CANCELLED: [Subscription.Status.ACTIVE, Subscription.Status.TRIAL],
        }
        if old_status in invalid_transitions and status in invalid_transitions[old_status]:
            return Response({"error": f"Cannot change from {old_status} to {status}."}, status=400)
        
        sub.status = status
        sub.save(update_fields=["status", "updated_at"])
        
        # Audit log
        audit(request, "COMPANY_LIFECYCLE_CHANGED", tenant, sub, 
              reason=reason[:500], 
              metadata={"from": old_status, "to": status, "changed_by_admin": True})
        
        return Response({
            "success": True,
            "subscription": {
                "id": str(sub.id),
                "status": sub.status,
                "plan": sub.plan.name if sub.plan else None,
            }
        })


class CompanyListCreate(APIView):
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    def get(self, request):
        queryset = Tenant.objects.filter(is_deleted=False).order_by("name", "pk")
        show_products = request.admin_staff.role == AdminStaff.Role.SUPER_ADMIN
        export_csv = request.query_params.get("export") == "csv"
        product = request.query_params.get("product", "")
        if export_csv and not show_products:
            return Response({"error": "Super Admin access is required to export companies."}, status=403)
        if product and not show_products:
            return Response({"error": "Super Admin access is required to filter by product."}, status=403)
        if product and product not in KriyoProduct.values:
            return Response({"error": "Choose a valid Kriyo product."}, status=400)
        latest_subscription = Subscription.objects.filter(tenant_id=OuterRef("pk")).order_by("-created_at", "-pk")
        owner = Membership.objects.filter(tenant_id=OuterRef("pk"), role=Membership.Role.OWNER).order_by("pk")
        owner_invitation = Invitation.objects.filter(
            tenant_id=OuterRef("pk"), role=Membership.Role.OWNER
        ).order_by("-expires_at", "-pk")
        queryset = queryset.annotate(
            product_plan_id=Subquery(latest_subscription.values("plan_id")[:1]),
            company_plan_name=Subquery(latest_subscription.values("plan__name")[:1]),
            company_subscription_status=Subquery(latest_subscription.values("status")[:1]),
            company_owner_email=Subquery(owner.values("user__email")[:1]),
            company_owner_invitation_id=Subquery(owner_invitation.values("pk")[:1]),
            company_owner_invitation_email=Subquery(owner_invitation.values("email")[:1]),
            company_owner_invitation_expires_at=Subquery(owner_invitation.values("expires_at")[:1]),
            company_owner_invitation_accepted_at=Subquery(owner_invitation.values("accepted_at")[:1]),
            company_owner_invitation_delivery_status=Subquery(owner_invitation.values("delivery__status")[:1]),
            company_owner_invitation_error=Subquery(owner_invitation.values("delivery__error_message")[:1]),
        )
        if product:
            company_setting = CompanyProductAccess.objects.filter(tenant_id=OuterRef("pk"), product=product).values("enabled")[:1]
            plan_setting = PlanProductAccess.objects.filter(plan_id=OuterRef("product_plan_id"), product=product).values("enabled")[:1]
            queryset = queryset.alias(product_enabled=Coalesce(Subquery(company_setting), Subquery(plan_setting), Value(True))).filter(product_enabled=True)
        query = request.query_params.get("q")
        if query: queryset = queryset.filter(Q(name__icontains=query) | Q(workspace_key__icontains=query))
        status_filter = request.query_params.get("status", "")
        if status_filter == "NONE":
            queryset = queryset.filter(company_subscription_status__isnull=True)
        elif status_filter:
            if status_filter not in Subscription.Status.values:
                return Response({"error": "Choose a valid subscription status."}, status=400)
            queryset = queryset.filter(company_subscription_status=status_filter)
        plan = request.query_params.get("plan", "")
        if plan:
            try:
                queryset = queryset.filter(product_plan_id=UUID(plan))
            except ValueError:
                return Response({"error": "Choose a valid subscription plan."}, status=400)
        try:
            start, end = (parse_date(request.query_params[key]) if request.query_params.get(key) else None
                          for key in ("created_from", "created_to"))
            if (request.query_params.get("created_from") and not start) or (request.query_params.get("created_to") and not end):
                raise ValueError
        except ValueError:
            return Response({"error": "Enter valid created dates in YYYY-MM-DD format."}, status=400)
        if start and end and start > end:
            return Response({"error": "The start date must be on or before the end date."}, status=400)
        if start:
            queryset = queryset.filter(created_at__date__gte=start)
        if end:
            queryset = queryset.filter(created_at__date__lte=end)
        if export_csv:
            return self.export_companies(queryset)
        try: page_size = min(100, max(1, int(request.query_params.get("page_size", 25))))
        except (TypeError, ValueError): return Response({"error": "page_size must be a number."}, status=400)
        paginator = Paginator(queryset, page_size)
        page = paginator.get_page(request.query_params.get("page", 1)) if paginator.count else None
        companies = list(page.object_list) if page else []
        results = TenantSerializer(companies, many=True).data
        checklists = pilot_onboarding_checklists(company.pk for company in companies) if show_products and companies else {}
        now = timezone.now()
        for company, result in zip(companies, results):
            result["plan_name"] = company.company_plan_name
            invitation_id = company.company_owner_invitation_id
            if invitation_id:
                invitation_expires_at = company.company_owner_invitation_expires_at
                result["owner_invitation"] = {
                    "id": str(invitation_id),
                    "email": company.company_owner_invitation_email,
                    "status": "ACCEPTED" if company.company_owner_invitation_accepted_at else
                    "EXPIRED" if invitation_expires_at <= timezone.now() else
                    company.company_owner_invitation_delivery_status or "NOT_TRACKED",
                    "expires_at": invitation_expires_at,
                    "error_message": company.company_owner_invitation_error or "",
                }
            else:
                result["owner_invitation"] = None
            if show_products:
                checklist = checklists[company.pk]
                completed = sum(item['done'] for item in checklist)
                age_days = max(0, (now - company.created_at).days)
                stalled = completed < len(checklist) and age_days >= PILOT_STALLED_AFTER_DAYS
                result['onboarding_progress'] = {
                    'completed': completed,
                    'total': len(checklist),
                    'percent': round(completed * 100 / len(checklist)),
                    'stalled': stalled,
                    'age_days': age_days,
                }
        if show_products:
            products = companies_product_access({company.pk: company.product_plan_id for company in companies})
            for company, result in zip(companies, results):
                result["products"] = products[company.pk]
        return Response({"results": results, "page": page.number if page else 1, "pages": paginator.num_pages, "total": paginator.count})

    def export_companies(self, queryset):
        response = HttpResponse(content_type="text/csv; charset=utf-8")
        response["Content-Disposition"] = 'attachment; filename="kriyo-companies.csv"'
        response["Cache-Control"] = "private, no-store"
        response.write("\ufeff")
        writer = csv.writer(response)
        writer.writerow(["Company", "Workspace", "Owner email", "Created date", "Subscription status", "Plan", "Enabled Kriyo products"])
        rows = queryset.iterator(chunk_size=250)
        while companies := list(islice(rows, 250)):
            products = companies_product_access({company.pk: company.product_plan_id for company in companies})
            for company in companies:
                enabled = ", ".join(product.label for product in KriyoProduct if products[company.pk][product]["enabled"])
                writer.writerow([csv_cell(value) for value in (
                    company.name, company.workspace_key, company.company_owner_email, timezone.localdate(company.created_at).isoformat(),
                    company.company_subscription_status, company.company_plan_name, enabled,
                )])
        return response

    @transaction.atomic
    def post(self, request):
        data = request.data
        required = ('company_name', 'owner_name', 'owner_email', 'plan_id')
        missing = [key for key in required if not data.get(key)]
        if missing:
            return Response({'error': 'Required fields: ' + ', '.join(missing)}, status=400)
        User = get_user_model()
        email = str(data['owner_email']).strip().lower()
        if User.objects.filter(email__iexact=email).exists():
            return Response({'error': 'Owner email already belongs to an account.'}, status=400)
        plan = Plan.objects.filter(pk=data['plan_id'], is_active=True).first()
        if not plan:
            return Response({'error': 'Select an active plan.'}, status=400)
        billing_cycle = data.get('billing_cycle', Subscription.Cycle.MONTHLY)
        if billing_cycle not in Subscription.Cycle.values:
            return Response({'error': 'Select a valid billing cycle.'}, status=400)
        collect_payment = data.get('collect_payment', False)
        if not isinstance(collect_payment, bool):
            return Response({'error': 'Collect payment must be true or false.'}, status=400)
        if collect_payment:
            from .company_checkout import cycle_price

            if not gateway_configured():
                return Response({'error': 'Configure Razorpay before selecting Collect payment now.'}, status=503)
            if not cycle_price(plan, billing_cycle) or cycle_price(plan, billing_cycle) <= 0:
                return Response({'error': 'Select a plan and billing cycle with a configured price.'}, status=400)
        trial_enabled = data.get('trial_enabled', plan.trial_days > 0)
        if not isinstance(trial_enabled, bool):
            return Response({'error': 'Start with trial must be true or false.'}, status=400)
        starts_trial = trial_enabled and not collect_payment
        if starts_trial and plan.trial_days == 0:
            return Response({'error': 'The selected plan does not offer a trial.'}, status=400)
        base_slug = slugify(data.get('workspace_key') or data['company_name'])[:70] or 'company'
        workspace_key, suffix = base_slug, 2
        while Tenant.objects.filter(workspace_key=workspace_key).exists():
            workspace_key = f'{base_slug[: 70 - len(str(suffix)) - 1]}-{suffix}'
            suffix += 1
        owner_name = str(data['owner_name']).strip()
        owner = User.objects.create(username=email, email=email, first_name=owner_name[:150])
        owner.set_unusable_password()
        owner.save(update_fields=['password'])
        tenant_settings = {
            key: str(data[key]).strip() for key in ('phone', 'gstin', 'industry', 'city', 'state') if data.get(key)
        }
        tenant = Tenant.objects.create(
            name=str(data['company_name'])[:200], workspace_key=workspace_key, settings=tenant_settings
        )
        Membership.objects.create(tenant=tenant, user=owner, role=Membership.Role.OWNER)
        invite_token = secrets.token_urlsafe(32)
        invitation = Invitation.objects.create(
            tenant=tenant,
            email=email,
            role=Membership.Role.OWNER,
            token_hash=hashlib.sha256(invite_token.encode()).hexdigest(),
            expires_at=timezone.now() + timedelta(days=7),
            invited_by=request.user,
        )
        from .invitation_delivery import create_invitation_delivery

        invitation_delivery = create_invitation_delivery(invitation, invite_token)
        status_value = Subscription.Status.TRIAL if starts_trial else Subscription.Status.ONBOARDING
        ends = timezone.now() + timedelta(days=plan.trial_days) if starts_trial else None
        sub = Subscription.objects.create(
            tenant=tenant,
            plan=plan,
            status=status_value,
            billing_cycle=billing_cycle,
            trial_ends_at=ends,
            current_period_end=ends,
        )
        audit(
            request,
            'COMPANY_ONBOARDED',
            tenant,
            tenant,
            reason=str(data.get('notes', ''))[:500],
            metadata={
                'plan': plan.slug,
                'owner_email': email,
                'invitation_id': str(invitation.id),
                'invitation_delivery_status': invitation_delivery.status,
            },
        )
        return Response(
            {
                'company': TenantSerializer(tenant).data,
                'subscription': SubscriptionSerializer(sub).data,
                'owner_invitation': {
                    'id': str(invitation.id),
                    'status': invitation_delivery.status,
                    'email': email,
                    'expires_at': invitation.expires_at,
                },
            },
            status=201,
        )


class CompanyDetail(APIView):
    permission_classes = [IsAdminStaff]

    def get(self, request, tenant_id):
        tenant = Tenant.objects.filter(pk=tenant_id, is_deleted=False).first()
        if not tenant:
            return Response({'error': 'Company not found.'}, status=404)
        memberships = Membership.objects.filter(tenant=tenant).select_related('user')
        invitations = list(Invitation.objects.filter(tenant=tenant).order_by('-expires_at')[:20])
        deliveries = {
            delivery.invitation_id: delivery
            for delivery in InvitationDelivery.objects.filter(invitation__in=invitations)
        }
        pilot_checklist = pilot_onboarding_checklists([tenant.pk])[tenant.pk]
        detail = {"company": TenantSerializer(tenant).data,
            "pilot_checklist": pilot_checklist,
            "users": [{"email": m.user.email, "name": m.user.get_full_name(), "role": m.role, "active": m.is_active} for m in memberships],
            "invitations": [{
                "id": str(invitation.id),
                "email": invitation.email,
                "role": invitation.role,
                "expires_at": invitation.expires_at,
                "accepted_at": invitation.accepted_at,
                "status": "ACCEPTED" if invitation.accepted_at else "EXPIRED" if invitation.expires_at <= timezone.now() else deliveries[invitation.id].status if invitation.id in deliveries else "NOT_TRACKED",
                "error_message": deliveries[invitation.id].error_message if invitation.id in deliveries else "",
            } for invitation in invitations],
            "subscriptions": SubscriptionSerializer(Subscription.objects.filter(tenant=tenant).select_related("plan").order_by("-created_at", "-pk"), many=True).data,
            "entitlements": entitlements_for(tenant, include_products=True),
            "usage": UsageSerializer(TenantUsage.objects.filter(tenant=tenant).order_by("-period_start"), many=True).data}
        if request.admin_staff.role in {AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN, AdminStaff.Role.BILLING_ADMIN, AdminStaff.Role.READ_ONLY}:
            detail["audit"] = AuditSerializer(AdminAuditLog.objects.filter(tenant=tenant)[:30], many=True).data
        if request.admin_staff.role in {AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN, AdminStaff.Role.BILLING_ADMIN}:
            detail["payments"] = PaymentSerializer(Payment.objects.filter(tenant=tenant).order_by("-created_at"), many=True).data
        return Response(detail)

    @transaction.atomic
    def delete(self, request, tenant_id):
        if request.admin_staff.role != AdminStaff.Role.SUPER_ADMIN:
            return Response({'error': 'Only a Super Admin can delete a company.'}, status=403)
        tenant = Tenant.objects.select_for_update().filter(pk=tenant_id, is_deleted=False).first()
        if not tenant:
            return Response({'error': 'Company not found.'}, status=404)
        confirmation = str(request.data.get('confirm_name', '')).strip()
        reason = str(request.data.get('reason', '')).strip()
        if confirmation != tenant.name or len(reason) < 8:
            return Response(
                {'error': 'Type the exact company name and provide a reason of at least 8 characters.'}, status=400
            )
        memberships = Membership.objects.filter(tenant=tenant)
        audit(
            request,
            'COMPANY_DELETED',
            tenant,
            tenant,
            reason=reason[:500],
            metadata={
                'company_name': tenant.name,
                'workspace_key': tenant.workspace_key,
                'membership_count': memberships.count(),
                'retained_data': True,
            },
        )
        memberships.update(is_active=False)
        tenant.is_deleted = True
        tenant.deleted_at = timezone.now()
        tenant.save(update_fields=['is_deleted', 'deleted_at'])
        return Response({'deleted': True, 'retained_data': True})


class CompanyInvitationResend(APIView):
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    @transaction.atomic
    def post(self, request, tenant_id, invitation_id):
        tenant = Tenant.objects.filter(pk=tenant_id, is_deleted=False).first()
        if not tenant:
            return Response({'error': 'Company not found.'}, status=404)
        invitation = Invitation.objects.select_for_update().filter(pk=invitation_id, tenant=tenant).first()
        if not invitation:
            return Response({'error': 'Invitation not found.'}, status=404)
        if invitation.accepted_at:
            return Response({'error': 'This invitation has already been accepted.'}, status=409)

        from .invitation_delivery import reissue_invitation

        delivery = reissue_invitation(invitation)
        audit(
            request,
            'COMPANY_INVITATION_REISSUED',
            tenant,
            invitation,
            metadata={'email': invitation.email, 'delivery_status': delivery.status},
        )
        return Response(
            {
                'id': str(invitation.id),
                'email': invitation.email,
                'expires_at': invitation.expires_at,
                'status': delivery.status,
            }
        )


class AdminPasswordChange(APIView):
    permission_classes = [IsAdminStaff]

    def post(self, request):
        current = request.data.get('current_password', '')
        new_password = request.data.get('new_password', '')
        if not request.user.check_password(current):
            return Response({'error': 'Current password is incorrect.'}, status=400)
        if not isinstance(new_password, str) or len(new_password) < 12:
            return Response({'error': 'New password must be at least 12 characters.'}, status=400)
        from django.contrib.auth.password_validation import validate_password
        from django.core.exceptions import ValidationError

        try:
            validate_password(new_password, user=request.user)
        except ValidationError as exc:
            return Response({'error': ' '.join(exc.messages)}, status=400)
        request.user.set_password(new_password)
        request.user.save(update_fields=['password'])
        audit(request, 'ADMIN_PASSWORD_CHANGED', obj=request.user)
        return Response({'changed': True})


class SuperAdminCreate(APIView):
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN]

    @transaction.atomic
    def post(self, request):
        email = str(request.data.get('email', '')).strip().lower()
        name = str(request.data.get('name', '')).strip()
        password = request.data.get('password', '')
        if not email or '@' not in email or not name:
            return Response({'error': 'A valid email and name are required.'}, status=400)
        if not isinstance(password, str) or len(password) < 12:
            return Response({'error': 'Password must be at least 12 characters.'}, status=400)
        User = get_user_model()
        if User.objects.filter(email__iexact=email).exists():
            return Response({'error': 'An account with this email already exists.'}, status=400)
        from django.contrib.auth.password_validation import validate_password
        from django.core.exceptions import ValidationError

        user = User(username=email, email=email, first_name=name[:150])
        try:
            validate_password(password, user=user)
        except ValidationError as exc:
            return Response({'error': ' '.join(exc.messages)}, status=400)
        user.set_password(password)
        user.save()
        staff = AdminStaff.objects.create(user=user, role=AdminStaff.Role.SUPER_ADMIN)
        audit(request, 'SUPER_ADMIN_CREATED', obj=staff, metadata={'email': email})
        return Response({'created': True, 'email': email, 'role': staff.role}, status=201)


class Plans(APIView):
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN, AdminStaff.Role.BILLING_ADMIN]

    def get(self, request):
        plans = list(Plan.objects.order_by("sort_order", "name"))
        results = PlanSerializer(plans, many=True).data
        if request.admin_staff.role == AdminStaff.Role.SUPER_ADMIN:
            settings = plan_product_settings([plan.pk for plan in plans])
            for plan, result in zip(plans, results):
                result["products"] = resolve_product_access(settings[plan.pk])
        return Response(results)
    def post(self, request):
        serializer = PlanSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=400)
        plan = serializer.save()
        audit(request, 'PLAN_CREATED', obj=plan)
        return Response(serializer.data, status=201)


class PlanFeatures(APIView):
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN, AdminStaff.Role.BILLING_ADMIN]

    def patch(self, request, plan_id):
        plan = Plan.objects.filter(pk=plan_id).first()
        if not plan:
            return Response({'error': 'Plan not found.'}, status=404)
        feature = Feature.objects.filter(key=request.data.get('feature_key'), is_active=True).first()
        if not feature or 'enabled' not in request.data:
            return Response({'error': 'Valid feature_key and enabled are required.'}, status=400)
        row, _ = PlanFeature.objects.update_or_create(
            plan=plan,
            feature=feature,
            defaults={
                'enabled': bool(request.data['enabled']),
                'limit_value': request.data.get('limit_value'),
                'limit_period': str(request.data.get('limit_period', ''))[:20],
            },
        )
        audit(
            request,
            'PLAN_FEATURE_CHANGED',
            obj=row,
            metadata={'feature': feature.key, 'enabled': row.enabled, 'plan': plan.slug},
        )
        return Response(
            {
                'plan_id': str(plan.id),
                'feature_key': feature.key,
                'enabled': row.enabled,
                'limit_value': row.limit_value,
                'limit_period': row.limit_period,
            }
        )


class PlanDetail(APIView):
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN, AdminStaff.Role.BILLING_ADMIN]

    def patch(self, request, plan_id):
        plan = Plan.objects.filter(pk=plan_id).first()
        if not plan:
            return Response({'error': 'Plan not found.'}, status=404)
        serializer = PlanSerializer(plan, data=request.data, partial=True)
        if not serializer.is_valid():
            return Response(serializer.errors, status=400)
        plan = serializer.save()
        audit(request, 'PLAN_UPDATED', obj=plan, metadata={'fields': list(request.data.keys())})
        return Response(serializer.data)


class Features(APIView):
    permission_classes = [IsAdminStaff]

    def get(self, request):
        features = FeatureSerializer(
            Feature.objects.exclude(key__in=RETIRED_FEATURE_KEYS).order_by('sort_order', 'name'), many=True
        ).data
        plan_rows = PlanFeature.objects.exclude(feature__key__in=RETIRED_FEATURE_KEYS).select_related('plan', 'feature')
        return Response(
            {
                'features': features,
                'plan_entitlements': [
                    {
                        'plan_id': row.plan_id,
                        'feature_key': row.feature.key,
                        'enabled': row.enabled,
                        'limit_value': row.limit_value,
                        'limit_period': row.limit_period,
                    }
                    for row in plan_rows
                ],
            }
        )


class FeaturePricing(APIView):
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN]

    @transaction.atomic
    def patch(self, request, feature_key):
        if not isinstance(request.data, dict):
            return Response({'error': 'Send a JSON object.'}, status=400)
        feature = (
            Feature.objects.select_for_update().filter(key=feature_key).exclude(key__in=RETIRED_FEATURE_KEYS).first()
        )
        if feature is None:
            return Response({'error': 'Feature not found.'}, status=404)
        serializer = FeaturePricingSerializer(feature, data=request.data, partial=True)
        if not serializer.is_valid():
            return Response(serializer.errors, status=400)
        if 'reason' not in serializer.validated_data:
            return Response({'error': 'Provide a reason between 8 and 500 characters.'}, status=400)
        before = {field: getattr(feature, field) for field in ('solution_name', 'monthly_price', 'price_basis')}
        reason = serializer.validated_data.pop('reason')
        serializer.save()
        after = {field: getattr(feature, field) for field in before}
        audit(
            request,
            'FEATURE_PRICING_UPDATED',
            obj=feature,
            reason=reason,
            metadata={'feature_key': feature.key, 'before': before, 'after': after},
        )
        return Response(FeatureSerializer(feature).data)


class FeatureFlagListCreate(APIView):
    """List all feature flags or create a new one."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    def get(self, request):
        flags = FeatureFlag.objects.select_related("feature", "created_by").prefetch_related("target_companies").all()
        data = []
        for flag in flags:
            data.append({
                "id": str(flag.id),
                "feature_key": flag.feature.key,
                "feature_name": flag.feature.name,
                "enabled": flag.enabled,
                "rollout_percentage": flag.rollout_percentage,
                "target_plans": flag.target_plans,
                "target_company_count": flag.target_companies.count(),
                "created_by": flag.created_by.email if flag.created_by else None,
                "created_at": flag.created_at,
                "updated_at": flag.updated_at,
            })
        return Response(data)

    @transaction.atomic
    def post(self, request):
        feature_key = request.data.get("feature_key")
        if not feature_key:
            return Response({"error": "feature_key is required."}, status=400)
        feature = Feature.objects.filter(key=feature_key, is_active=True).first()
        if not feature:
            return Response({"error": "Feature not found or inactive."}, status=404)
        if FeatureFlag.objects.filter(feature=feature).exists():
            return Response({"error": "Feature flag already exists for this feature."}, status=400)

        enabled = request.data.get("enabled", False)
        rollout_percentage = request.data.get("rollout_percentage", 0)
        target_plans = request.data.get("target_plans", [])
        target_company_ids = request.data.get("target_company_ids", [])
        reason = request.data.get("reason", "")

        if not isinstance(rollout_percentage, int) or not (0 <= rollout_percentage <= 100):
            return Response({"error": "rollout_percentage must be an integer between 0 and 100."}, status=400)
        if not isinstance(target_plans, list):
            return Response({"error": "target_plans must be a list of plan slugs."}, status=400)
        if not isinstance(target_company_ids, list):
            return Response({"error": "target_company_ids must be a list of company UUIDs."}, status=400)

        flag = FeatureFlag.objects.create(
            feature=feature,
            enabled=enabled,
            rollout_percentage=rollout_percentage,
            target_plans=target_plans,
            created_by=request.user,
        )
        if target_company_ids:
            companies = Tenant.objects.filter(id__in=target_company_ids, is_deleted=False)
            flag.target_companies.set(companies)

        FeatureFlagAudit.objects.create(
            feature_flag=flag,
            changed_by=request.user,
            action="CREATED",
            before={},
            after={
                "enabled": enabled,
                "rollout_percentage": rollout_percentage,
                "target_plans": target_plans,
                "target_company_ids": target_company_ids,
            },
            reason=reason,
        )
        audit(request, "FEATURE_FLAG_CREATED", obj=flag, reason=reason,
            metadata={"feature_key": feature.key, "enabled": enabled, "rollout_percentage": rollout_percentage})
        return Response({"id": str(flag.id), "message": "Feature flag created."}, status=201)


class FeatureFlagDetail(APIView):
    """Get, update, or delete a feature flag."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    def get_object(self, flag_id):
        return FeatureFlag.objects.select_related("feature", "created_by").prefetch_related("target_companies").filter(pk=flag_id).first()

    def get(self, request, flag_id):
        flag = self.get_object(flag_id)
        if not flag:
            return Response({"error": "Feature flag not found."}, status=404)
        return Response({
            "id": str(flag.id),
            "feature_key": flag.feature.key,
            "feature_name": flag.feature.name,
            "feature_description": flag.feature.description,
            "enabled": flag.enabled,
            "rollout_percentage": flag.rollout_percentage,
            "target_plans": flag.target_plans,
            "target_companies": [{"id": str(c.id), "name": c.name} for c in flag.target_companies.all()],
            "created_by": flag.created_by.email if flag.created_by else None,
            "created_at": flag.created_at,
            "updated_at": flag.updated_at,
            "audit_log": [
                {
                    "id": str(a.id),
                    "action": a.action,
                    "changed_by": a.changed_by.email if a.changed_by else None,
                    "before": a.before,
                    "after": a.after,
                    "reason": a.reason,
                    "created_at": a.created_at,
                }
                for a in flag.audit_log.all()
            ],
        })

    @transaction.atomic
    def patch(self, request, flag_id):
        flag = self.get_object(flag_id)
        if not flag:
            return Response({"error": "Feature flag not found."}, status=404)

        before = {
            "enabled": flag.enabled,
            "rollout_percentage": flag.rollout_percentage,
            "target_plans": flag.target_plans,
            "target_company_ids": [str(c.id) for c in flag.target_companies.all()],
        }

        enabled = request.data.get("enabled", flag.enabled)
        rollout_percentage = request.data.get("rollout_percentage", flag.rollout_percentage)
        target_plans = request.data.get("target_plans", flag.target_plans)
        target_company_ids = request.data.get("target_company_ids", [str(c.id) for c in flag.target_companies.all()])
        reason = request.data.get("reason", "")

        if not isinstance(rollout_percentage, int) or not (0 <= rollout_percentage <= 100):
            return Response({"error": "rollout_percentage must be an integer between 0 and 100."}, status=400)
        if not isinstance(target_plans, list):
            return Response({"error": "target_plans must be a list of plan slugs."}, status=400)
        if not isinstance(target_company_ids, list):
            return Response({"error": "target_company_ids must be a list of company UUIDs."}, status=400)

        flag.enabled = enabled
        flag.rollout_percentage = rollout_percentage
        flag.target_plans = target_plans
        flag.save()

        if target_company_ids:
            companies = Tenant.objects.filter(id__in=target_company_ids, is_deleted=False)
            flag.target_companies.set(companies)
        else:
            flag.target_companies.clear()

        after = {
            "enabled": flag.enabled,
            "rollout_percentage": flag.rollout_percentage,
            "target_plans": flag.target_plans,
            "target_company_ids": [str(c.id) for c in flag.target_companies.all()],
        }

        changed = {k: v for k, v in after.items() if before.get(k) != v}
        if changed:
            FeatureFlagAudit.objects.create(
                feature_flag=flag,
                changed_by=request.user,
                action="ROLLOUT_CHANGED" if "rollout_percentage" in changed else "TARGETING_CHANGED" if "target_plans" in changed or "target_company_ids" in changed else "ENABLED" if "enabled" in changed else "UPDATED",
                before=before,
                after=after,
                reason=reason,
            )
            audit(request, "FEATURE_FLAG_UPDATED", obj=flag, reason=reason,
                metadata={"feature_key": flag.feature.key, "before": before, "after": after})

        return Response({"message": "Feature flag updated."})

    @transaction.atomic
    def delete(self, request, flag_id):
        flag = self.get_object(flag_id)
        if not flag:
            return Response({"error": "Feature flag not found."}, status=404)

        before = {
            "enabled": flag.enabled,
            "rollout_percentage": flag.rollout_percentage,
            "target_plans": flag.target_plans,
            "target_company_ids": [str(c.id) for c in flag.target_companies.all()],
        }
        feature_key = flag.feature.key
        flag.delete()

        FeatureFlagAudit.objects.create(
            feature_flag=flag,
            changed_by=request.user,
            action="DELETED",
            before=before,
            after={},
            reason=request.data.get("reason", ""),
        )
        audit(request, "FEATURE_FLAG_DELETED", reason=request.data.get("reason", ""),
            metadata={"feature_key": feature_key, "before": before})
        return Response({"message": "Feature flag deleted."})


class FeatureFlagAuditLog(APIView):
    """Get audit log for a feature flag."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    def get(self, request, flag_id):
        flag = FeatureFlag.objects.filter(pk=flag_id).first()
        if not flag:
            return Response({"error": "Feature flag not found."}, status=404)
        audits = flag.audit_log.select_related("changed_by").all()
        return Response([{
            "id": str(a.id),
            "action": a.action,
            "changed_by": a.changed_by.email if a.changed_by else None,
            "before": a.before,
            "after": a.after,
            "reason": a.reason,
            "created_at": a.created_at,
        } for a in audits])


class WebhookEndpointListCreate(APIView):
    """List all webhook endpoints or create a new one."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    def get(self, request):
        webhooks = WebhookEndpoint.objects.select_related("created_by").all()
        data = []
        for wh in webhooks:
            data.append({
                "id": str(wh.id),
                "name": wh.name,
                "url": wh.url,
                "event_types": wh.event_types,
                "is_active": wh.is_active,
                "is_test_mode": wh.is_test_mode,
                "max_retries": wh.max_retries,
                "retry_backoff_seconds": wh.retry_backoff_seconds,
                "created_by": wh.created_by.email if wh.created_by else None,
                "created_at": wh.created_at,
                "updated_at": wh.updated_at,
                "delivery_stats": {
                    "total": wh.deliveries.count(),
                    "success": wh.deliveries.filter(status=WebhookDelivery.Status.SUCCESS).count(),
                    "failed": wh.deliveries.filter(status=WebhookDelivery.Status.FAILED).count(),
                    "pending": wh.deliveries.filter(status__in=[WebhookDelivery.Status.PENDING, WebhookDelivery.Status.SENT]).count(),
                },
            })
        return Response(data)

    @transaction.atomic
    def post(self, request):
        name = request.data.get("name", "").strip()
        url = request.data.get("url", "").strip()
        event_types = request.data.get("event_types", [])
        secret = request.data.get("secret", "").strip()
        is_test_mode = request.data.get("is_test_mode", False)
        headers = request.data.get("headers", {})
        timeout_seconds = request.data.get("timeout_seconds", 10)
        max_retries = request.data.get("max_retries", 3)
        retry_backoff_seconds = request.data.get("retry_backoff_seconds", 60)
        reason = request.data.get("reason", "")

        if not name or not url:
            return Response({"error": "name and url are required."}, status=400)
        if not secret or len(secret) < 16:
            return Response({"error": "secret must be at least 16 characters."}, status=400)
        if not isinstance(event_types, list):
            return Response({"error": "event_types must be a list."}, status=400)
        if not isinstance(headers, dict):
            return Response({"error": "headers must be an object."}, status=400)

        valid_events = set(WebhookEndpoint.EventType.values)
        invalid = set(event_types) - valid_events
        if invalid:
            return Response({"error": f"Invalid event types: {', '.join(invalid)}"}, status=400)

        webhook = WebhookEndpoint.objects.create(
            name=name,
            url=url,
            event_types=event_types,
            secret=secret,
            is_test_mode=is_test_mode,
            headers=headers,
            timeout_seconds=timeout_seconds,
            max_retries=max_retries,
            retry_backoff_seconds=retry_backoff_seconds,
            created_by=request.user,
        )

        WebhookEndpointAudit.objects.create(
            webhook=webhook,
            changed_by=request.user,
            action="CREATED",
            before={},
            after={
                "name": name,
                "url": url,
                "event_types": event_types,
                "is_active": True,
                "is_test_mode": is_test_mode,
            },
            reason=reason,
        )
        audit(request, "WEBHOOK_CREATED", obj=webhook, reason=reason,
            metadata={"name": name, "url": url, "event_types": event_types})
        return Response({"id": str(webhook.id), "message": "Webhook endpoint created."}, status=201)


class WebhookEndpointDetail(APIView):
    """Get, update, or delete a webhook endpoint."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    def get_object(self, webhook_id):
        return WebhookEndpoint.objects.select_related("created_by").filter(pk=webhook_id).first()

    def get(self, request, webhook_id):
        wh = self.get_object(webhook_id)
        if not wh:
            return Response({"error": "Webhook endpoint not found."}, status=404)
        return Response({
            "id": str(wh.id),
            "name": wh.name,
            "url": wh.url,
            "event_types": wh.event_types,
            "is_active": wh.is_active,
            "is_test_mode": wh.is_test_mode,
            "headers": wh.headers,
            "timeout_seconds": wh.timeout_seconds,
            "max_retries": wh.max_retries,
            "retry_backoff_seconds": wh.retry_backoff_seconds,
            "secret": wh.secret,  # Only shown on detail view
            "created_by": wh.created_by.email if wh.created_by else None,
            "created_at": wh.created_at,
            "updated_at": wh.updated_at,
            "delivery_stats": {
                "total": wh.deliveries.count(),
                "success": wh.deliveries.filter(status=WebhookDelivery.Status.SUCCESS).count(),
                "failed": wh.deliveries.filter(status=WebhookDelivery.Status.FAILED).count(),
                "pending": wh.deliveries.filter(status__in=[WebhookDelivery.Status.PENDING, WebhookDelivery.Status.SENT]).count(),
                "exhausted": wh.deliveries.filter(status=WebhookDelivery.Status.EXHAUSTED).count(),
            },
        })

    @transaction.atomic
    def patch(self, request, webhook_id):
        wh = self.get_object(webhook_id)
        if not wh:
            return Response({"error": "Webhook endpoint not found."}, status=404)

        before = {
            "name": wh.name,
            "url": wh.url,
            "event_types": wh.event_types,
            "is_active": wh.is_active,
            "is_test_mode": wh.is_test_mode,
            "headers": wh.headers,
            "timeout_seconds": wh.timeout_seconds,
            "max_retries": wh.max_retries,
            "retry_backoff_seconds": wh.retry_backoff_seconds,
        }

        # Handle secret rotation separately
        secret = request.data.get("secret")
        if secret is not None:
            if not secret or len(secret) < 16:
                return Response({"error": "secret must be at least 16 characters."}, status=400)
            wh.secret = secret
            WebhookEndpointAudit.objects.create(
                webhook=wh,
                changed_by=request.user,
                action="SECRET_ROTATED",
                before={"secret": "***"},
                after={"secret": "***"},
                reason=request.data.get("reason", "Secret rotated"),
            )

        name = request.data.get("name", wh.name).strip()
        url = request.data.get("url", wh.url).strip()
        event_types = request.data.get("event_types", wh.event_types)
        is_active = request.data.get("is_active", wh.is_active)
        is_test_mode = request.data.get("is_test_mode", wh.is_test_mode)
        headers = request.data.get("headers", wh.headers)
        timeout_seconds = request.data.get("timeout_seconds", wh.timeout_seconds)
        max_retries = request.data.get("max_retries", wh.max_retries)
        retry_backoff_seconds = request.data.get("retry_backoff_seconds", wh.retry_backoff_seconds)
        reason = request.data.get("reason", "")

        if not name or not url:
            return Response({"error": "name and url are required."}, status=400)
        if not isinstance(event_types, list):
            return Response({"error": "event_types must be a list."}, status=400)
        if not isinstance(headers, dict):
            return Response({"error": "headers must be an object."}, status=400)

        valid_events = set(WebhookEndpoint.EventType.values)
        invalid = set(event_types) - valid_events
        if invalid:
            return Response({"error": f"Invalid event types: {', '.join(invalid)}"}, status=400)

        wh.name = name
        wh.url = url
        wh.event_types = event_types
        wh.is_active = is_active
        wh.is_test_mode = is_test_mode
        wh.headers = headers
        wh.timeout_seconds = timeout_seconds
        wh.max_retries = max_retries
        wh.retry_backoff_seconds = retry_backoff_seconds
        wh.save()

        after = {
            "name": wh.name,
            "url": wh.url,
            "event_types": wh.event_types,
            "is_active": wh.is_active,
            "is_test_mode": wh.is_test_mode,
            "headers": wh.headers,
            "timeout_seconds": wh.timeout_seconds,
            "max_retries": wh.max_retries,
            "retry_backoff_seconds": wh.retry_backoff_seconds,
        }

        changed = {k: v for k, v in after.items() if before.get(k) != v}
        if secret is not None:
            changed["secret"] = True

        if changed:
            action = "SECRET_ROTATED" if secret is not None else "UPDATED"
            WebhookEndpointAudit.objects.create(
                webhook=wh,
                changed_by=request.user,
                action=action,
                before=before,
                after=after,
                reason=reason,
            )
            audit(request, "WEBHOOK_UPDATED", obj=wh, reason=reason,
                metadata={"before": before, "after": after})

        return Response({"message": "Webhook endpoint updated."})

    @transaction.atomic
    def delete(self, request, webhook_id):
        wh = self.get_object(webhook_id)
        if not wh:
            return Response({"error": "Webhook endpoint not found."}, status=404)

        before = {
            "name": wh.name,
            "url": wh.url,
            "event_types": wh.event_types,
            "is_active": wh.is_active,
        }
        wh.delete()

        WebhookEndpointAudit.objects.create(
            webhook=wh,
            changed_by=request.user,
            action="DELETED",
            before=before,
            after={},
            reason=request.data.get("reason", ""),
        )
        audit(request, "WEBHOOK_DELETED", reason=request.data.get("reason", ""),
            metadata={"before": before})
        return Response({"message": "Webhook endpoint deleted."})


class WebhookDeliveryList(APIView):
    """List delivery attempts for a webhook endpoint."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    def get(self, request, webhook_id):
        webhook = WebhookEndpoint.objects.filter(pk=webhook_id).first()
        if not webhook:
            return Response({"error": "Webhook endpoint not found."}, status=404)

        page = int(request.query_params.get("page", 1))
        page_size = min(100, max(1, int(request.query_params.get("page_size", 25))))
        status_filter = request.query_params.get("status")

        queryset = webhook.deliveries.all()
        if status_filter:
            queryset = queryset.filter(status=status_filter)

        paginator = Paginator(queryset, page_size)
        page_obj = paginator.get_page(page)

        return Response({
            "results": [{
                "id": str(d.id),
                "event_type": d.event_type,
                "attempt": d.attempt,
                "status": d.status,
                "response_status": d.response_status,
                "error_message": d.error_message,
                "duration_ms": d.duration_ms,
                "requested_at": d.requested_at,
                "completed_at": d.completed_at,
                "next_retry_at": d.next_retry_at,
            } for d in page_obj.object_list],
            "page": page_obj.number,
            "pages": paginator.num_pages,
            "total": paginator.count,
        })


class WebhookEndpointAuditLog(APIView):
    """Get audit log for a webhook endpoint."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    def get(self, request, webhook_id):
        wh = WebhookEndpoint.objects.filter(pk=webhook_id).first()
        if not wh:
            return Response({"error": "Webhook endpoint not found."}, status=404)
        audits = wh.audit_log.select_related("changed_by").all()
        return Response([{
            "id": str(a.id),
            "action": a.action,
            "changed_by": a.changed_by.email if a.changed_by else None,
            "before": a.before,
            "after": a.after,
            "reason": a.reason,
            "created_at": a.created_at,
        } for a in audits])


class WebhookTestSend(APIView):
    """Send a test payload to a webhook endpoint."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    @transaction.atomic
    def post(self, request, webhook_id):
        wh = WebhookEndpoint.objects.filter(pk=webhook_id).first()
        if not wh:
            return Response({"error": "Webhook endpoint not found."}, status=404)
        if not wh.is_active:
            return Response({"error": "Webhook endpoint is not active."}, status=400)

        event_type = request.data.get("event_type", "test")
        if event_type not in WebhookEndpoint.EventType.values:
            return Response({"error": "Invalid event type."}, status=400)

        # Create a test delivery
        payload = {
            "event": event_type,
            "test": True,
            "timestamp": timezone.now().isoformat(),
            "data": request.data.get("payload", {}),
        }
        delivery = WebhookDelivery.objects.create(
            webhook=wh,
            event_type=event_type,
            payload=payload,
            status=WebhookDelivery.Status.PENDING,
        )

        # Fire and forget - actual delivery happens async
        # For now, we'll just return the delivery info
        # In production, you'd call the delivery task here
        from .tasks import deliver_webhook
        deliver_webhook.delay(str(delivery.id))

        return Response({
            "delivery_id": str(delivery.id),
            "status": "queued",
            "message": "Test webhook queued for delivery.",
        })


class APIKeyListCreate(APIView):
    """List all API keys or create a new one."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    def get(self, request):
        keys = APIKey.objects.select_related("created_by").all()
        data = []
        for key in keys:
            data.append({
                "id": str(key.id),
                "name": key.name,
                "key_prefix": key.key_prefix,
                "scopes": key.scopes,
                "rate_limit_per_minute": key.rate_limit_per_minute,
                "ip_allowlist": key.ip_allowlist,
                "expires_at": key.expires_at,
                "last_used_at": key.last_used_at,
                "revoked_at": key.revoked_at,
                "is_active": key.is_active,
                "created_by": key.created_by.email if key.created_by else None,
                "created_at": key.created_at,
                "updated_at": key.updated_at,
            })
        return Response(data)

    @transaction.atomic
    def post(self, request):
        name = request.data.get("name", "").strip()
        scopes = request.data.get("scopes", [])
        rate_limit = request.data.get("rate_limit_per_minute", 60)
        ip_allowlist = request.data.get("ip_allowlist", [])
        expires_at = request.data.get("expires_at")
        reason = request.data.get("reason", "")

        if not name:
            return Response({"error": "name is required."}, status=400)
        if not isinstance(scopes, list) or not scopes:
            return Response({"error": "scopes must be a non-empty list."}, status=400)
        if not isinstance(rate_limit, int) or not (1 <= rate_limit <= 10000):
            return Response({"error": "rate_limit_per_minute must be between 1 and 10000."}, status=400)
        if not isinstance(ip_allowlist, list):
            return Response({"error": "ip_allowlist must be a list."}, status=400)

        valid_scopes = set(APIKey.Scope.values)
        invalid = set(scopes) - valid_scopes
        if invalid:
            return Response({"error": f"Invalid scopes: {', '.join(invalid)}"}, status=400)

        # Generate key: prefix + random secret
        prefix = "kriyo_"
        secret = secrets.token_urlsafe(32)
        full_key = prefix + secret
        key_hash = hashlib.sha256(full_key.encode()).hexdigest()

        key = APIKey.objects.create(
            name=name,
            key_prefix=prefix,
            key_hash=key_hash,
            scopes=scopes,
            rate_limit_per_minute=rate_limit,
            ip_allowlist=ip_allowlist,
            expires_at=parse_datetime(expires_at) if expires_at else None,
            created_by=request.user,
        )

        APIKeyAudit.objects.create(
            api_key=key,
            changed_by=request.user,
            action="CREATED",
            before={},
            after={
                "name": name,
                "scopes": scopes,
                "rate_limit_per_minute": rate_limit,
                "ip_allowlist": ip_allowlist,
                "expires_at": expires_at,
            },
            reason=reason,
        )
        audit(request, "API_KEY_CREATED", obj=key, reason=reason,
            metadata={"name": name, "scopes": scopes, "rate_limit": rate_limit})
        return Response({"id": str(key.id), "key": full_key, "message": "API key created. Store the key securely; it will not be shown again."}, status=201)


class APIKeyDetail(APIView):
    """Get, update, or revoke an API key."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    def get_object(self, key_id):
        return APIKey.objects.select_related("created_by").filter(pk=key_id).first()

    def get(self, request, key_id):
        key = self.get_object(key_id)
        if not key:
            return Response({"error": "API key not found."}, status=404)
        return Response({
            "id": str(key.id),
            "name": key.name,
            "key_prefix": key.key_prefix,
            "scopes": key.scopes,
            "rate_limit_per_minute": key.rate_limit_per_minute,
            "ip_allowlist": key.ip_allowlist,
            "expires_at": key.expires_at,
            "last_used_at": key.last_used_at,
            "revoked_at": key.revoked_at,
            "is_active": key.is_active,
            "created_by": key.created_by.email if key.created_by else None,
            "created_at": key.created_at,
            "updated_at": key.updated_at,
        })

    @transaction.atomic
    def patch(self, request, key_id):
        key = self.get_object(key_id)
        if not key:
            return Response({"error": "API key not found."}, status=404)

        before = {
            "name": key.name,
            "scopes": key.scopes,
            "rate_limit_per_minute": key.rate_limit_per_minute,
            "ip_allowlist": key.ip_allowlist,
            "expires_at": key.expires_at,
        }

        name = request.data.get("name", key.name).strip()
        scopes = request.data.get("scopes", key.scopes)
        rate_limit = request.data.get("rate_limit_per_minute", key.rate_limit_per_minute)
        ip_allowlist = request.data.get("ip_allowlist", key.ip_allowlist)
        expires_at = request.data.get("expires_at", key.expires_at)
        reason = request.data.get("reason", "")

        if not name:
            return Response({"error": "name is required."}, status=400)
        if not isinstance(scopes, list) or not scopes:
            return Response({"error": "scopes must be a non-empty list."}, status=400)
        if not isinstance(rate_limit, int) or not (1 <= rate_limit <= 10000):
            return Response({"error": "rate_limit_per_minute must be between 1 and 10000."}, status=400)
        if not isinstance(ip_allowlist, list):
            return Response({"error": "ip_allowlist must be a list."}, status=400)

        valid_scopes = set(APIKey.Scope.values)
        invalid = set(scopes) - valid_scopes
        if invalid:
            return Response({"error": f"Invalid scopes: {', '.join(invalid)}"}, status=400)

        if expires_at is not None:
            expires_at = parse_datetime(expires_at) if expires_at else None
            if expires_at and expires_at <= timezone.now():
                return Response({"error": "expires_at must be in the future."}, status=400)

        key.name = name
        key.scopes = scopes
        key.rate_limit_per_minute = rate_limit
        key.ip_allowlist = ip_allowlist
        key.expires_at = expires_at
        key.save()

        after = {
            "name": key.name,
            "scopes": key.scopes,
            "rate_limit_per_minute": key.rate_limit_per_minute,
            "ip_allowlist": key.ip_allowlist,
            "expires_at": key.expires_at,
        }

        changed = {k: v for k, v in after.items() if before.get(k) != v}
        if changed:
            APIKeyAudit.objects.create(
                api_key=key,
                changed_by=request.user,
                action="SCOPES_CHANGED" if "scopes" in changed else "RATE_LIMIT_CHANGED" if "rate_limit_per_minute" in changed else "IP_ALLOWLIST_CHANGED" if "ip_allowlist" in changed else "EXPIRATION_CHANGED" if "expires_at" in changed else "UPDATED",
                before=before,
                after=after,
                reason=reason,
            )
            audit(request, "API_KEY_UPDATED", obj=key, reason=reason,
                metadata={"key_name": key.name, "before": before, "after": after})

        return Response({"message": "API key updated."})

    @transaction.atomic
    def delete(self, request, key_id):
        key = self.get_object(key_id)
        if not key:
            return Response({"error": "API key not found."}, status=404)

        before = {
            "name": key.name,
            "scopes": key.scopes,
            "rate_limit_per_minute": key.rate_limit_per_minute,
            "ip_allowlist": key.ip_allowlist,
            "expires_at": key.expires_at,
        }
        key.revoked_at = timezone.now()
        key.save(update_fields=["revoked_at", "updated_at"])

        APIKeyAudit.objects.create(
            api_key=key,
            changed_by=request.user,
            action="REVOKED",
            before=before,
            after={"revoked_at": key.revoked_at},
            reason=request.data.get("reason", "Revoked by admin"),
        )
        audit(request, "API_KEY_REVOKED", reason=request.data.get("reason", "Revoked by admin"),
            metadata={"key_name": key.name, "before": before})
        return Response({"message": "API key revoked."})


class APIKeyRotate(APIView):
    """Rotate an API key (generate new secret)."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    @transaction.atomic
    def post(self, request, key_id):
        key = APIKey.objects.filter(pk=key_id).first()
        if not key:
            return Response({"error": "API key not found."}, status=404)
        if not key.is_active:
            return Response({"error": "Cannot rotate a revoked or expired key."}, status=400)

        secret = secrets.token_urlsafe(32)
        full_key = key.key_prefix + secret
        new_hash = hashlib.sha256(full_key.encode()).hexdigest()

        before = {"key_hash": key.key_hash}
        key.key_hash = new_hash
        key.save(update_fields=["key_hash", "updated_at"])

        APIKeyAudit.objects.create(
            api_key=key,
            changed_by=request.user,
            action="ROTATED",
            before=before,
            after={"key_hash": "***"},
            reason=request.data.get("reason", "Key rotated by admin"),
        )
        audit(request, "API_KEY_ROTATED", obj=key, reason=request.data.get("reason", "Key rotated"),
            metadata={"key_name": key.name})

        full_key = key.key_prefix + secrets.token_urlsafe(32)  # Generate new full key for response
        return Response({
            "key": full_key,
            "message": "API key rotated. Store the new key securely; it will not be shown again.",
        })


class APIKeyAuditLog(APIView):
    """Get audit log for an API key."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    def get(self, request, key_id):
        key = APIKey.objects.filter(pk=key_id).first()
        if not key:
            return Response({"error": "API key not found."}, status=404)
        audits = key.audit_log.select_related("changed_by").all()
        return Response([{
            "id": str(a.id),
            "action": a.action,
            "changed_by": a.changed_by.email if a.changed_by else None,
            "before": a.before,
            "after": a.after,
            "reason": a.reason,
            "created_at": a.created_at,
        } for a in audits])


class CouponListCreate(APIView):
    """List all coupons or create a new one."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN, AdminStaff.Role.BILLING_ADMIN]

    def get(self, request):
        coupons = Coupon.objects.select_related("created_by").prefetch_related("usages").all()
        data = []
        for c in coupons:
            data.append({
                "id": str(c.id),
                "code": c.code,
                "name": c.name,
                "discount_type": c.discount_type,
                "value": c.value,
                "applies_to": c.applies_to,
                "target_plans": c.target_plans,
                "target_tenant_ids": c.target_tenant_ids,
                "max_uses": c.max_uses,
                "max_uses_per_tenant": c.max_uses_per_tenant,
                "valid_from": c.valid_from,
                "valid_until": c.valid_until,
                "min_invoice_amount": c.min_invoice_amount,
                "is_active": c.is_active,
                "usage_count": c.usage_count,
                "created_by": c.created_by.email if c.created_by else None,
                "created_at": c.created_at,
                "updated_at": c.updated_at,
            })
        return Response(data)

    @transaction.atomic
    def post(self, request):
        code = request.data.get("code", "").strip().upper()
        name = request.data.get("name", "").strip()
        discount_type = request.data.get("discount_type")
        value = request.data.get("value")
        applies_to = request.data.get("applies_to", "ALL")
        target_plans = request.data.get("target_plans", [])
        target_tenant_ids = request.data.get("target_tenant_ids", [])
        max_uses = request.data.get("max_uses")
        max_uses_per_tenant = request.data.get("max_uses_per_tenant", 1)
        valid_from = request.data.get("valid_from")
        valid_until = request.data.get("valid_until")
        min_invoice_amount = request.data.get("min_invoice_amount", 0)
        discount_type = request.data.get("discount_type")
        value = request.data.get("value")
        is_active = request.data.get("is_active", True)
        reason = request.data.get("reason", "")

        if not code or not name:
            return Response({"error": "code and name are required."}, status=400)
        if Coupon.objects.filter(code__iexact=code).exists():
            return Response({"error": "Coupon code already exists."}, status=400)
        if discount_type not in Coupon.DiscountType.values:
            return Response({"error": "Invalid discount_type."}, status=400)
        if applies_to not in Coupon.AppliesTo.values:
            return Response({"error": "Invalid applies_to."}, status=400)
        if not isinstance(value, int) or value <= 0:
            return Response({"error": "value must be a positive integer."}, status=400)
        if discount_type == "PERCENTAGE" and value > 100:
            return Response({"error": "Percentage discount cannot exceed 100."}, status=400)
        if not isinstance(target_plans, list):
            return Response({"error": "target_plans must be a list."}, status=400)
        if not isinstance(target_tenant_ids, list):
            return Response({"error": "target_tenant_ids must be a list."}, status=400)
        if not isinstance(max_uses_per_tenant, int) or max_uses_per_tenant <= 0:
            return Response({"error": "max_uses_per_tenant must be a positive integer."}, status=400)
        if max_uses is not None and (not isinstance(max_uses, int) or max_uses <= 0):
            return Response({"error": "max_uses must be a positive integer."}, status=400)
        if min_invoice_amount is not None and (not isinstance(min_invoice_amount, int) or min_invoice_amount < 0):
            return Response({"error": "min_invoice_amount must be a non-negative integer."}, status=400)
        if not reason or len(reason) < 8:
            return Response({"error": "reason must be at least 8 characters."}, status=400)

        valid_from = parse_datetime(valid_from) if valid_from else timezone.now()
        valid_until = parse_datetime(valid_until) if valid_until else None
        if valid_until and valid_until <= valid_from:
            return Response({"error": "valid_until must be after valid_from."}, status=400)

        coupon = Coupon.objects.create(
            code=code,
            name=name,
            discount_type=discount_type,
            value=value,
            applies_to=applies_to,
            target_plans=target_plans,
            target_tenant_ids=target_tenant_ids,
            max_uses=max_uses,
            max_uses_per_tenant=max_uses_per_tenant,
            valid_from=valid_from,
            valid_until=valid_until,
            min_invoice_amount=min_invoice_amount,
            is_active=is_active,
            created_by=request.user,
        )

        CouponAudit.objects.create(
            coupon=coupon,
            changed_by=request.user,
            action="CREATED",
            before={},
            after={
                "code": code,
                "name": name,
                "discount_type": discount_type,
                "value": value,
                "applies_to": applies_to,
                "target_plans": target_plans,
                "target_tenant_ids": target_tenant_ids,
                "max_uses": max_uses,
                "max_uses_per_tenant": max_uses_per_tenant,
                "valid_from": valid_from.isoformat(),
                "valid_until": valid_until.isoformat() if valid_until else None,
                "min_invoice_amount": min_invoice_amount,
                "discount_type": discount_type,
                "value": value,
                "is_active": is_active,
            },
            reason=reason,
        )
        audit(request, "COUPON_CREATED", obj=coupon, reason=reason,
            metadata={"code": code, "discount_type": discount_type, "value": value})
        return Response({"id": str(coupon.id), "message": "Coupon created."}, status=201)


class CouponDetail(APIView):
    """Get, update, or delete a coupon."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN, AdminStaff.Role.BILLING_ADMIN]

    def get_object(self, coupon_id):
        return Coupon.objects.select_related("created_by").filter(pk=coupon_id).first()

    def get(self, request, coupon_id):
        coupon = self.get_object(coupon_id)
        if not coupon:
            return Response({"error": "Coupon not found."}, status=404)
        return Response({
            "id": str(coupon.id),
            "code": coupon.code,
            "name": coupon.name,
            "description": coupon.description,
            "discount_type": coupon.discount_type,
            "value": coupon.value,
            "applies_to": coupon.applies_to,
            "target_plans": coupon.target_plans,
            "target_tenant_ids": coupon.target_tenant_ids,
            "max_uses": coupon.max_uses,
            "max_uses_per_tenant": coupon.max_uses_per_tenant,
            "valid_from": coupon.valid_from,
            "valid_until": coupon.valid_until,
            "min_invoice_amount": coupon.min_invoice_amount,
            "is_active": coupon.is_active,
            "usage_count": coupon.usage_count,
            "created_by": coupon.created_by.email if coupon.created_by else None,
            "created_at": coupon.created_at,
            "updated_at": coupon.updated_at,
        })

    @transaction.atomic
    def patch(self, request, coupon_id):
        coupon = self.get_object(coupon_id)
        if not coupon:
            return Response({"error": "Coupon not found."}, status=404)

        before = {
            "code": coupon.code,
            "name": coupon.name,
            "description": coupon.description,
            "discount_type": coupon.discount_type,
            "value": coupon.value,
            "applies_to": coupon.applies_to,
            "target_plans": coupon.target_plans,
            "target_tenant_ids": coupon.target_tenant_ids,
            "max_uses": coupon.max_uses,
            "max_uses_per_tenant": coupon.max_uses_per_tenant,
            "valid_from": coupon.valid_from,
            "valid_until": coupon.valid_until,
            "min_invoice_amount": coupon.min_invoice_amount,
            "is_active": coupon.is_active,
        }

        code = request.data.get("code", coupon.code).strip().upper()
        name = request.data.get("name", coupon.name).strip()
        description = request.data.get("description", coupon.description)
        discount_type = request.data.get("discount_type", coupon.discount_type)
        value = request.data.get("value", coupon.value)
        applies_to = request.data.get("applies_to", coupon.applies_to)
        target_plans = request.data.get("target_plans", coupon.target_plans)
        target_tenant_ids = request.data.get("target_tenant_ids", coupon.target_tenant_ids)
        max_uses = request.data.get("max_uses", coupon.max_uses)
        max_uses_per_tenant = request.data.get("max_uses_per_tenant", coupon.max_uses_per_tenant)
        valid_from = request.data.get("valid_from", coupon.valid_from)
        valid_until = request.data.get("valid_until", coupon.valid_until)
        min_invoice_amount = request.data.get("min_invoice_amount", coupon.min_invoice_amount)
        discount_type = request.data.get("discount_type", coupon.discount_type)
        value = request.data.get("value", coupon.value)
        is_active = request.data.get("is_active", coupon.is_active)
        reason = request.data.get("reason", "")

        if not code or not name:
            return Response({"error": "code and name are required."}, status=400)
        if code != coupon.code and Coupon.objects.filter(code__iexact=code).exists():
            return Response({"error": "Coupon code already exists."}, status=400)
        if discount_type not in Coupon.DiscountType.values:
            return Response({"error": "Invalid discount_type."}, status=400)
        if "applies_to" in request.data and applies_to not in Coupon.AppliesTo.values:
            return Response({"error": "Invalid applies_to."}, status=400)
        if not isinstance(value, int) or value <= 0:
            return Response({"error": "value must be a positive integer."}, status=400)
        if discount_type == "PERCENTAGE" and value > 100:
            return Response({"error": "Percentage discount cannot exceed 100."}, status=400)
        if not isinstance(request.data.get("target_plans", coupon.target_plans), list):
            return Response({"error": "target_plans must be a list."}, status=400)
        if not isinstance(request.data.get("target_tenant_ids", coupon.target_tenant_ids), list):
            return Response({"error": "target_tenant_ids must be a list."}, status=400)

        valid_from = parse_datetime(valid_from) if valid_from else coupon.valid_from
        valid_until = parse_datetime(request.data.get("valid_until")) if request.data.get("valid_until") else coupon.valid_until
        if valid_until and valid_until <= valid_from:
            return Response({"error": "valid_until must be after valid_from."}, status=400)

        coupon.code = code
        coupon.name = name
        coupon.description = description
        coupon.discount_type = discount_type
        coupon.value = value
        coupon.applies_to = applies_to
        coupon.target_plans = target_plans
        coupon.target_tenant_ids = target_tenant_ids
        coupon.max_uses = max_uses
        coupon.max_uses_per_tenant = max_uses_per_tenant
        coupon.valid_from = valid_from
        coupon.valid_until = valid_until
        coupon.min_invoice_amount = min_invoice_amount
        coupon.discount_type = discount_type
        coupon.value = value
        coupon.is_active = is_active
        coupon.save()

        after = {
            "code": coupon.code,
            "name": coupon.name,
            "description": coupon.description,
            "discount_type": coupon.discount_type,
            "value": coupon.value,
            "applies_to": coupon.applies_to,
            "target_plans": coupon.target_plans,
            "target_tenant_ids": coupon.target_tenant_ids,
            "max_uses": coupon.max_uses,
            "max_uses_per_tenant": coupon.max_uses_per_tenant,
            "valid_from": coupon.valid_from,
            "valid_until": coupon.valid_until,
            "min_invoice_amount": coupon.min_invoice_amount,
            "is_active": coupon.is_active,
        }

        changed = {k: v for k, v in after.items() if before.get(k) != v}
        if changed:
            CouponAudit.objects.create(
                coupon=coupon,
                changed_by=request.user,
                action="UPDATED",
                before=before,
                after=after,
                reason=reason,
            )
            audit(request, "COUPON_UPDATED", obj=coupon, reason=reason,
                metadata={"code": coupon.code, "before": before, "after": after})

        return Response({"message": "Coupon updated."})

    @transaction.atomic
    def delete(self, request, coupon_id):
        coupon = self.get_object(coupon_id)
        if not coupon:
            return Response({"error": "Coupon not found."}, status=404)

        before = {
            "code": coupon.code,
            "name": coupon.name,
            "discount_type": coupon.discount_type,
            "value": coupon.value,
            "is_active": coupon.is_active,
        }
        coupon.delete()

        CouponAudit.objects.create(
            coupon=coupon,
            changed_by=request.user,
            action="DELETED",
            before=before,
            after={},
            reason=request.data.get("reason", ""),
        )
        audit(request, "COUPON_DELETED", reason=request.data.get("reason", ""),
            metadata={"code": coupon.code, "before": before})
        return Response({"message": "Coupon deleted."})


class CouponAuditLog(APIView):
    """Get audit log for a coupon."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN, AdminStaff.Role.BILLING_ADMIN]

    def get(self, request, coupon_id):
        coupon = Coupon.objects.filter(pk=coupon_id).first()
        if not coupon:
            return Response({"error": "Coupon not found."}, status=404)
        audits = coupon.audit_log.select_related("changed_by").all()
        return Response([{
            "id": str(a.id),
            "action": a.action,
            "changed_by": a.changed_by.email if a.changed_by else None,
            "before": a.before,
            "after": a.after,
            "reason": a.reason,
            "created_at": a.created_at,
        } for a in audits])


class CouponValidate(APIView):
    """Validate a coupon code for a tenant/plan/invoice amount."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN, AdminStaff.Role.BILLING_ADMIN]

    def post(self, request):
        code = request.data.get("code", "").strip().upper()
        tenant_id = request.data.get("tenant_id")
        plan_id = request.data.get("plan_id")
        invoice_amount = request.data.get("invoice_amount", 0)

        if not code:
            return Response({"error": "code is required."}, status=400)

        coupon = Coupon.objects.filter(code__iexact=code, is_active=True).first()
        if not coupon:
            return Response({"valid": False, "error": "Invalid or inactive coupon code."}, status=404)

        tenant = None
        if tenant_id:
            tenant = Tenant.objects.filter(pk=tenant_id, is_deleted=False).first()
        plan = None
        if plan_id:
            plan = Plan.objects.filter(pk=plan_id).first()

        if not coupon.is_valid(tenant=tenant, plan=plan, invoice_amount=invoice_amount):
            return Response({"valid": False, "error": "Coupon is not valid for the given context."}, status=400)

        discount_amount = coupon.calculate_discount(invoice_amount)
        return Response({
            "valid": True,
            "coupon": {
                "id": str(coupon.id),
                "code": coupon.code,
                "name": coupon.name,
                "discount_type": coupon.discount_type,
                "value": coupon.value,
            },
            "discount_amount": discount_amount,
        })


# ============================================================
# Communication Center: Announcements & Notifications
# ============================================================

class AnnouncementListCreate(APIView):
    """List all announcements or create a new one."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    def get(self, request):
        announcements = Announcement.objects.select_related("created_by").all()
        data = []
        for a in announcements:
            data.append({
                "id": str(a.id),
                "title": a.title,
                "audience": a.audience,
                "priority": a.priority,
                "is_active": a.is_active,
                "publish_at": a.publish_at,
                "expires_at": a.expires_at,
                "created_by": a.created_by.email if a.created_by else None,
                "created_at": a.created_at,
                "updated_at": a.updated_at,
            })
        return Response(data)

    @transaction.atomic
    def post(self, request):
        title = request.data.get("title", "").strip()
        body = request.data.get("body", "").strip()
        audience = request.data.get("audience", "ALL")
        priority = request.data.get("priority", "INFO")
        target_plans = request.data.get("target_plans", [])
        target_tenant_ids = request.data.get("target_tenant_ids", [])
        is_active = request.data.get("is_active", True)
        publish_at = request.data.get("publish_at")
        expires_at = request.data.get("expires_at")
        action_url = request.data.get("action_url", "")
        action_label = request.data.get("action_label", "")
        reason = request.data.get("reason", "")

        if not title or not body:
            return Response({"error": "title and body are required."}, status=400)
        if audience not in Announcement.Audience.values:
            return Response({"error": "Invalid audience."}, status=400)
        if priority not in Announcement.Priority.values:
            return Response({"error": "Invalid priority."}, status=400)
        if not isinstance(target_plans, list):
            return Response({"error": "target_plans must be a list."}, status=400)
        if not isinstance(target_tenant_ids, list):
            return Response({"error": "target_tenant_ids must be a list."}, status=400)
        if not reason or len(reason) < 8:
            return Response({"error": "reason must be at least 8 characters."}, status=400)

        publish_at = parse_datetime(publish_at) if publish_at else timezone.now()
        expires_at = parse_datetime(expires_at) if expires_at else None
        if expires_at and expires_at <= publish_at:
            return Response({"error": "expires_at must be after publish_at."}, status=400)

        announcement = Announcement.objects.create(
            title=title,
            body=body,
            audience=audience,
            priority=priority,
            target_plans=target_plans,
            target_tenant_ids=target_tenant_ids,
            is_active=is_active,
            publish_at=publish_at,
            expires_at=expires_at,
            action_url=action_url,
            action_label=action_label,
            created_by=request.user,
        )

        audit(request, "ANNOUNCEMENT_CREATED", obj=announcement, reason=reason,
            metadata={"title": title, "audience": audience, "priority": priority})
        return Response({"id": str(announcement.id), "message": "Announcement created."}, status=201)


class AnnouncementDetail(APIView):
    """Get, update, or delete an announcement."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    def get_object(self, announcement_id):
        return Announcement.objects.select_related("created_by").filter(pk=announcement_id).first()

    def get(self, request, announcement_id):
        announcement = self.get_object(announcement_id)
        if not announcement:
            return Response({"error": "Announcement not found."}, status=404)
        return Response({
            "id": str(announcement.id),
            "title": announcement.title,
            "body": announcement.body,
            "audience": announcement.audience,
            "priority": announcement.priority,
            "target_plans": announcement.target_plans,
            "target_tenant_ids": announcement.target_tenant_ids,
            "is_active": announcement.is_active,
            "publish_at": announcement.publish_at,
            "expires_at": announcement.expires_at,
            "action_url": announcement.action_url,
            "action_label": announcement.action_label,
            "created_by": announcement.created_by.email if announcement.created_by else None,
            "created_at": announcement.created_at,
            "updated_at": announcement.updated_at,
            "read_count": announcement.reads.count(),
        })

    @transaction.atomic
    def patch(self, request, announcement_id):
        announcement = self.get_object(announcement_id)
        if not announcement:
            return Response({"error": "Announcement not found."}, status=404)

        before = {
            "title": announcement.title,
            "body": announcement.body,
            "audience": announcement.audience,
            "priority": announcement.priority,
            "target_plans": announcement.target_plans,
            "target_tenant_ids": announcement.target_tenant_ids,
            "is_active": announcement.is_active,
            "publish_at": announcement.publish_at,
            "expires_at": announcement.expires_at,
            "action_url": announcement.action_url,
            "action_label": announcement.action_label,
        }

        title = request.data.get("title", announcement.title).strip()
        body = request.data.get("body", announcement.body)
        audience = request.data.get("audience", announcement.audience)
        priority = request.data.get("priority", announcement.priority)
        target_plans = request.data.get("target_plans", announcement.target_plans)
        target_tenant_ids = request.data.get("target_tenant_ids", announcement.target_tenant_ids)
        is_active = request.data.get("is_active", announcement.is_active)
        publish_at = request.data.get("publish_at", announcement.publish_at)
        expires_at = request.data.get("expires_at", announcement.expires_at)
        action_url = request.data.get("action_url", announcement.action_url)
        action_label = request.data.get("action_label", announcement.action_label)
        reason = request.data.get("reason", "")

        if not title or not body:
            return Response({"error": "title and body are required."}, status=400)
        if audience not in Announcement.Audience.values:
            return Response({"error": "Invalid audience."}, status=400)
        if priority not in Announcement.Priority.values:
            return Response({"error": "Invalid priority."}, status=400)
        if not isinstance(target_plans, list):
            return Response({"error": "target_plans must be a list."}, status=400)
        if not isinstance(target_tenant_ids, list):
            return Response({"error": "target_tenant_ids must be a list."}, status=400)
        if not reason or len(reason) < 8:
            return Response({"error": "reason must be at least 8 characters."}, status=400)

        publish_at = parse_datetime(publish_at) if publish_at else announcement.publish_at
        expires_at = parse_datetime(expires_at) if expires_at else announcement.expires_at
        if expires_at and expires_at <= publish_at:
            return Response({"error": "expires_at must be after publish_at."}, status=400)

        announcement.title = title
        announcement.body = body
        announcement.audience = audience
        announcement.priority = priority
        announcement.target_plans = target_plans
        announcement.target_tenant_ids = target_tenant_ids
        announcement.is_active = is_active
        announcement.publish_at = publish_at
        announcement.expires_at = expires_at
        announcement.action_url = action_url
        announcement.action_label = action_label
        announcement.save()

        after = {
            "title": announcement.title,
            "body": announcement.body,
            "audience": announcement.audience,
            "priority": announcement.priority,
            "target_plans": announcement.target_plans,
            "target_tenant_ids": announcement.target_tenant_ids,
            "is_active": announcement.is_active,
            "publish_at": announcement.publish_at,
            "expires_at": announcement.expires_at,
            "action_url": announcement.action_url,
            "action_label": announcement.action_label,
        }

        changed = {k: v for k, v in after.items() if before.get(k) != v}
        if changed:
            audit(request, "ANNOUNCEMENT_UPDATED", obj=announcement, reason=reason,
                metadata={"before": before, "after": after})

        return Response({"message": "Announcement updated."})

    @transaction.atomic
    def delete(self, request, announcement_id):
        announcement = self.get_object(announcement_id)
        if not announcement:
            return Response({"error": "Announcement not found."}, status=404)

        audit(request, "ANNOUNCEMENT_DELETED", obj=announcement, reason=request.data.get("reason", ""),
            metadata={"title": announcement.title})
        announcement.delete()
        return Response({"message": "Announcement deleted."})


class AnnouncementReadLog(APIView):
    """Get read receipts for an announcement."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    def get(self, request, announcement_id):
        announcement = Announcement.objects.filter(pk=announcement_id).first()
        if not announcement:
            return Response({"error": "Announcement not found."}, status=404)
        reads = announcement.reads.select_related("tenant", "user").all()
        return Response([{
            "id": str(r.id),
            "tenant_name": r.tenant.name,
            "user_email": r.user.email,
            "read_at": r.read_at,
        } for r in reads])


class AnnouncementSend(APIView):
    """Send an announcement to its target audience."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    @transaction.atomic
    def post(self, request, announcement_id):
        announcement = Announcement.objects.filter(pk=announcement_id).first()
        if not announcement:
            return Response({"error": "Announcement not found."}, status=404)
        if not announcement.is_active:
            return Response({"error": "Announcement is not active."}, status=400)

        # Get target tenants
        target_tenants = announcement.get_target_tenants()
        if not target_tenants.exists():
            return Response({"error": "No target companies found for this audience."}, status=400)

        # TODO: Implement actual notification sending (in-app, email, etc.)
        # For now, create in-app notifications
        from .models import Notification
        created = 0
        for tenant in target_tenants:
            for membership in tenant.memberships.filter(is_active=True).select_related("user"):
                Notification.objects.create(
                    tenant=tenant,
                    user=membership.user,
                    type=Notification.Type.FEATURE_UPDATE,
                    priority=Notification.Priority.NORMAL,
                    channel=Notification.Channel.IN_APP,
                    title=announcement.title,
                    body=announcement.body,
                    action_url=announcement.action_url,
                    action_label=announcement.action_label,
                    reference_type="announcement",
                    reference_id=str(announcement.id),
                )
                created += 1

        audit(request, "ANNOUNCEMENT_SENT", obj=announcement, reason=f"Sent to {created} recipients across {target_tenants.count()} companies")
        return Response({"sent_count": created, "message": f"Announcement sent to {created} users."})


class AnnouncementReadLog(APIView):
    """Get read receipts for an announcement."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    def get(self, request, announcement_id):
        announcement = Announcement.objects.filter(pk=announcement_id).first()
        if not announcement:
            return Response({"error": "Announcement not found."}, status=404)
        reads = announcement.reads.select_related("tenant", "user").all()
        return Response([{
            "id": str(r.id),
            "tenant_name": r.tenant.name,
            "user_email": r.user.email,
            "read_at": r.read_at,
        } for r in reads])


class AnnouncementSend(APIView):
    """Send an announcement to its target audience."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    @transaction.atomic
    def post(self, request, announcement_id):
        announcement = Announcement.objects.filter(pk=announcement_id).first()
        if not announcement:
            return Response({"error": "Announcement not found."}, status=404)
        if not announcement.is_active:
            return Response({"error": "Announcement is not active."}, status=400)

        # Get target tenants
        target_tenants = announcement.get_target_tenants()
        if not target_tenants.exists():
            return Response({"error": "No target companies found for this audience."}, status=400)

        # TODO: Implement actual notification sending (in-app, email, etc.)
        # For now, create in-app notifications
        from .models import Notification
        created = 0
        for tenant in target_tenants:
            for membership in tenant.memberships.filter(is_active=True).select_related("user"):
                Notification.objects.create(
                    tenant=tenant,
                    user=membership.user,
                    type=Notification.Type.FEATURE_UPDATE,
                    priority=Notification.Priority.NORMAL,
                    channel=Notification.Channel.IN_APP,
                    title=announcement.title,
                    body=announcement.body,
                    action_url=announcement.action_url,
                    action_label=announcement.action_label,
                    reference_type="announcement",
                    reference_id=str(announcement.id),
                )
                created += 1

        audit(request, "ANNOUNCEMENT_SENT", obj=announcement, reason=f"Sent to {created} recipients across {target_tenants.count()} companies")
        return Response({"sent_count": created, "message": f"Announcement sent to {created} users."})


class AnnouncementReadLog(APIView):
    """Get read receipts for an announcement."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    def get(self, request, announcement_id):
        announcement = Announcement.objects.filter(pk=announcement_id).first()
        if not announcement:
            return Response({"error": "Announcement not found."}, status=404)
        reads = announcement.reads.select_related("tenant", "user").all()
        return Response([{
            "id": str(r.id),
            "tenant_name": r.tenant.name,
            "user_email": r.user.email,
            "read_at": r.read_at,
        } for r in reads])


class AnnouncementSend(APIView):
    """Send an announcement to its target audience."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    @transaction.atomic
    def post(self, request, announcement_id):
        announcement = Announcement.objects.filter(pk=announcement_id).first()
        if not announcement:
            return Response({"error": "Announcement not found."}, status=404)
        if not announcement.is_active:
            return Response({"error": "Announcement is not active."}, status=400)

        # Get target tenants
        target_tenants = announcement.get_target_tenants()
        if not target_tenants.exists():
            return Response({"error": "No target companies found for this audience."}, status=400)

        # TODO: Implement actual notification sending (in-app, email, etc.)
        # For now, create in-app notifications
        from .models import Notification
        created = 0
        for tenant in target_tenants:
            for membership in tenant.memberships.filter(is_active=True).select_related("user"):
                Notification.objects.create(
                    tenant=tenant,
                    user=membership.user,
                    type=Notification.Type.FEATURE_UPDATE,
                    priority=Notification.Priority.NORMAL,
                    channel=Notification.Channel.IN_APP,
                    title=announcement.title,
                    body=announcement.body,
                    action_url=announcement.action_url,
                    action_label=announcement.action_label,
                    reference_type="announcement",
                    reference_id=str(announcement.id),
                )
                created += 1

        audit(request, "ANNOUNCEMENT_SENT", obj=announcement, reason=f"Sent to {created} recipients across {target_tenants.count()} companies")
        return Response({"sent_count": created, "message": f"Announcement sent to {created} users."})


class AnnouncementReadLog(APIView):
    """Get read receipts for an announcement."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    def get(self, request, announcement_id):
        announcement = Announcement.objects.filter(pk=announcement_id).first()
        if not announcement:
            return Response({"error": "Announcement not found."}, status=404)
        reads = announcement.reads.select_related("tenant", "user").all()
        return Response([{
            "id": str(r.id),
            "tenant_name": r.tenant.name,
            "user_email": r.user.email,
            "read_at": r.read_at,
        } for r in reads])


class AnnouncementSend(APIView):
    """Send an announcement to its target audience."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    @transaction.atomic
    def post(self, request, announcement_id):
        announcement = Announcement.objects.filter(pk=announcement_id).first()
        if not announcement:
            return Response({"error": "Announcement not found."}, status=404)
        if not announcement.is_active:
            return Response({"error": "Announcement is not active."}, status=400)

        # Get target tenants
        target_tenants = announcement.get_target_tenants()
        if not target_tenants.exists():
            return Response({"error": "No target companies found for this audience."}, status=400)

        # TODO: Implement actual notification sending (in-app, email, etc.)
        # For now, create in-app notifications
        from .models import Notification
        created = 0
        for tenant in target_tenants:
            for membership in tenant.memberships.filter(is_active=True).select_related("user"):
                Notification.objects.create(
                    tenant=tenant,
                    user=membership.user,
                    type=Notification.Type.FEATURE_UPDATE,
                    priority=Notification.Priority.NORMAL,
                    channel=Notification.Channel.IN_APP,
                    title=announcement.title,
                    body=announcement.body,
                    action_url=announcement.action_url,
                    action_label=announcement.action_label,
                    reference_type="announcement",
                    reference_id=str(announcement.id),
                )
                created += 1

        audit(request, "ANNOUNCEMENT_SENT", obj=announcement, reason=f"Sent to {created} recipients across {target_tenants.count()} companies")
        return Response({"sent_count": created, "message": f"Announcement sent to {created} users."})


class AnnouncementReadLog(APIView):
    """Get read receipts for an announcement."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    def get(self, request, announcement_id):
        announcement = Announcement.objects.filter(pk=announcement_id).first()
        if not announcement:
            return Response({"error": "Announcement not found."}, status=404)
        reads = announcement.reads.select_related("tenant", "user").all()
        return Response([{
            "id": str(r.id),
            "tenant_name": r.tenant.name,
            "user_email": r.user.email,
            "read_at": r.read_at,
        } for r in reads])


class AnnouncementSend(APIView):
    """Send an announcement to its target audience."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    @transaction.atomic
    def post(self, request, announcement_id):
        announcement = Announcement.objects.filter(pk=announcement_id).first()
        if not announcement:
            return Response({"error": "Announcement not found."}, status=404)
        if not announcement.is_active:
            return Response({"error": "Announcement is not active."}, status=400)

        # Get target tenants
        target_tenants = announcement.get_target_tenants()
        if not target_tenants.exists():
            return Response({"error": "No target companies found for this audience."}, status=400)

        # TODO: Implement actual notification sending (in-app, email, etc.)
        # For now, create in-app notifications
        from .models import Notification
        created = 0
        for tenant in target_tenants:
            for membership in tenant.memberships.filter(is_active=True).select_related("user"):
                Notification.objects.create(
                    tenant=tenant,
                    user=membership.user,
                    type=Notification.Type.FEATURE_UPDATE,
                    priority=Notification.Priority.NORMAL,
                    channel=Notification.Channel.IN_APP,
                    title=announcement.title,
                    body=announcement.body,
                    action_url=announcement.action_url,
                    action_label=announcement.action_label,
                    reference_type="announcement",
                    reference_id=str(announcement.id),
                )
                created += 1

        audit(request, "ANNOUNCEMENT_SENT", obj=announcement, reason=f"Sent to {created} recipients across {target_tenants.count()} companies")
        return Response({"sent_count": created, "message": f"Announcement sent to {created} users."})


class AnnouncementReadLog(APIView):
    """Get read receipts for an announcement."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    def get(self, request, announcement_id):
        announcement = Announcement.objects.filter(pk=announcement_id).first()
        if not announcement:
            return Response({"error": "Announcement not found."}, status=404)
        reads = announcement.reads.select_related("tenant", "user").all()
        return Response([{
            "id": str(r.id),
            "tenant_name": r.tenant.name,
            "user_email": r.user.email,
            "read_at": r.read_at,
        } for r in reads])


class AnnouncementSend(APIView):
    """Send an announcement to its target audience."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    @transaction.atomic
    def post(self, request, announcement_id):
        announcement = Announcement.objects.filter(pk=announcement_id).first()
        if not announcement:
            return Response({"error": "Announcement not found."}, status=404)
        if not announcement.is_active:
            return Response({"error": "Announcement is not active."}, status=400)

        # Get target tenants
        target_tenants = announcement.get_target_tenants()
        if not target_tenants.exists():
            return Response({"error": "No target companies found for this audience."}, status=400)

        # TODO: Implement actual notification sending (in-app, email, etc.)
        # For now, create in-app notifications
        from .models import Notification
        created = 0
        for tenant in target_tenants:
            for membership in tenant.memberships.filter(is_active=True).select_related("user"):
                Notification.objects.create(
                    tenant=tenant,
                    user=membership.user,
                    type=Notification.Type.FEATURE_UPDATE,
                    priority=Notification.Priority.NORMAL,
                    channel=Notification.Channel.IN_APP,
                    title=announcement.title,
                    body=announcement.body,
                    action_url=announcement.action_url,
                    action_label=announcement.action_label,
                    reference_type="announcement",
                    reference_id=str(announcement.id),
                )
                created += 1

        audit(request, "ANNOUNCEMENT_SENT", obj=announcement, reason=f"Sent to {created} recipients across {target_tenants.count()} companies")
        return Response({"sent_count": created, "message": f"Announcement sent to {created} users."})


class AnnouncementReadLog(APIView):
    """Get read receipts for an announcement."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    def get(self, request, announcement_id):
        announcement = Announcement.objects.filter(pk=announcement_id).first()
        if not announcement:
            return Response({"error": "Announcement not found."}, status=404)
        reads = announcement.reads.select_related("tenant", "user").all()
        return Response([{
            "id": str(r.id),
            "tenant_name": r.tenant.name,
            "user_email": r.user.email,
            "read_at": r.read_at,
        } for r in reads])


class AnnouncementSend(APIView):
    """Send an announcement to its target audience."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    @transaction.atomic
    def post(self, request, announcement_id):
        announcement = Announcement.objects.filter(pk=announcement_id).first()
        if not announcement:
            return Response({"error": "Announcement not found."}, status=404)
        if not announcement.is_active:
            return Response({"error": "Announcement is not active."}, status=400)

        # Get target tenants
        target_tenants = announcement.get_target_tenants()
        if not target_tenants.exists():
            return Response({"error": "No target companies found for this audience."}, status=400)

        # TODO: Implement actual notification sending (in-app, email, etc.)
        # For now, create in-app notifications
        from .models import Notification
        created = 0
        for tenant in target_tenants:
            for membership in tenant.memberships.filter(is_active=True).select_related("user"):
                Notification.objects.create(
                    tenant=tenant,
                    user=membership.user,
                    type=Notification.Type.FEATURE_UPDATE,
                    priority=Notification.Priority.NORMAL,
                    channel=Notification.Channel.IN_APP,
                    title=announcement.title,
                    body=announcement.body,
                    action_url=announcement.action_url,
                    action_label=announcement.action_label,
                    reference_type="announcement",
                    reference_id=str(announcement.id),
                )
                created += 1

        audit(request, "ANNOUNCEMENT_SENT", obj=announcement, reason=f"Sent to {created} recipients across {target_tenants.count()} companies")
        return Response({"sent_count": created, "message": f"Announcement sent to {created} users."})


class AnnouncementReadLog(APIView):
    """Get read receipts for an announcement."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    def get(self, request, announcement_id):
        announcement = Announcement.objects.filter(pk=announcement_id).first()
        if not announcement:
            return Response({"error": "Announcement not found."}, status=404)
        reads = announcement.reads.select_related("tenant", "user").all()
        return Response([{
            "id": str(r.id),
            "tenant_name": r.tenant.name,
            "user_email": r.user.email,
            "read_at": r.read_at,
        } for r in reads])


class AnnouncementSend(APIView):
    """Send an announcement to its target audience."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    @transaction.atomic
    def post(self, request, announcement_id):
        announcement = Announcement.objects.filter(pk=announcement_id).first()
        if not announcement:
            return Response({"error": "Announcement not found."}, status=404)
        if not announcement.is_active:
            return Response({"error": "Announcement is not active."}, status=400)

        # Get target tenants
        target_tenants = announcement.get_target_tenants()
        if not target_tenants.exists():
            return Response({"error": "No target companies found for this audience."}, status=400)

        # TODO: Implement actual notification sending (in-app, email, etc.)
        # For now, create in-app notifications
        from .models import Notification
        created = 0
        for tenant in target_tenants:
            for membership in tenant.memberships.filter(is_active=True).select_related("user"):
                Notification.objects.create(
                    tenant=tenant,
                    user=membership.user,
                    type=Notification.Type.FEATURE_UPDATE,
                    priority=Notification.Priority.NORMAL,
                    channel=Notification.Channel.IN_APP,
                    title=announcement.title,
                    body=announcement.body,
                    action_url=announcement.action_url,
                    action_label=announcement.action_label,
                    reference_type="announcement",
                    reference_id=str(announcement.id),
                )
                created += 1

        audit(request, "ANNOUNCEMENT_SENT", obj=announcement, reason=f"Sent to {created} recipients across {target_tenants.count()} companies")
        return Response({"sent_count": created, "message": f"Announcement sent to {created} users."})


class AnnouncementReadLog(APIView):
    """Get read receipts for an announcement."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    def get(self, request, announcement_id):
        announcement = Announcement.objects.filter(pk=announcement_id).first()
        if not announcement:
            return Response({"error": "Announcement not found."}, status=404)
        reads = announcement.reads.select_related("tenant", "user").all()
        return Response([{
            "id": str(r.id),
            "tenant_name": r.tenant.name,
            "user_email": r.user.email,
            "read_at": r.read_at,
        } for r in reads])


class AnnouncementSend(APIView):
    """Send an announcement to its target audience."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    @transaction.atomic
    def post(self, request, announcement_id):
        announcement = Announcement.objects.filter(pk=announcement_id).first()
        if not announcement:
            return Response({"error": "Announcement not found."}, status=404)
        if not announcement.is_active:
            return Response({"error": "Announcement is not active."}, status=400)

        # Get target tenants
        target_tenants = announcement.get_target_tenants()
        if not target_tenants.exists():
            return Response({"error": "No target companies found for this audience."}, status=400)

        # TODO: Implement actual notification sending (in-app, email, etc.)
        # For now, create in-app notifications
        from .models import Notification
        created = 0
        for tenant in target_tenants:
            for membership in tenant.memberships.filter(is_active=True).select_related("user"):
                Notification.objects.create(
                    tenant=tenant,
                    user=membership.user,
                    type=Notification.Type.FEATURE_UPDATE,
                    priority=Notification.Priority.NORMAL,
                    channel=Notification.Channel.IN_APP,
                    title=announcement.title,
                    body=announcement.body,
                    action_url=announcement.action_url,
                    action_label=announcement.action_label,
                    reference_type="announcement",
                    reference_id=str(announcement.id),
                )
                created += 1

        audit(request, "ANNOUNCEMENT_SENT", obj=announcement, reason=f"Sent to {created} recipients across {target_tenants.count()} companies")
        return Response({"sent_count": created, "message": f"Announcement sent to {created} users."})


class AnnouncementReadLog(APIView):
    """Get read receipts for an announcement."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    def get(self, request, announcement_id):
        announcement = Announcement.objects.filter(pk=announcement_id).first()
        if not announcement:
            return Response({"error": "Announcement not found."}, status=404)
        reads = announcement.reads.select_related("tenant", "user").all()
        return Response([{
            "id": str(r.id),
            "tenant_name": r.tenant.name,
            "user_email": r.user.email,
            "read_at": r.read_at,
        } for r in reads])


def admin_record_filter(rows, request):
    record = request.query_params.get("record")
    if not record:
        return rows
    try:
        return rows.filter(pk=UUID(record))
    except ValueError:
        return rows.none()


class Subscriptions(APIView):
    permission_classes = [IsAdminStaff]

    def get(self, request):
        rows = Subscription.objects.select_related("tenant", "plan").order_by("-created_at")
        return Response(SubscriptionSerializer(admin_record_filter(rows, request), many=True).data)


class Usage(APIView):
    permission_classes = [IsAdminStaff]

    def get(self, request):
        rows = TenantUsage.objects.select_related('tenant').order_by('-period_start')
        if request.query_params.get('tenant'):
            rows = rows.filter(tenant_id=request.query_params['tenant'])
        return Response(UsageSerializer(rows, many=True).data)


class Payments(APIView):
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN, AdminStaff.Role.BILLING_ADMIN]

    def get(self, request):
        rows = Payment.objects.select_related("tenant").order_by("-created_at")
        return Response({"gateway_configured": gateway_configured(), "results": PaymentSerializer(admin_record_filter(rows, request), many=True).data})


class OfflinePaymentRecord(APIView):
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.BILLING_ADMIN]

    def post(self, request):
        tenant = Tenant.objects.filter(pk=request.data.get('tenant_id')).first()
        if not tenant:
            return Response({'error': 'Company not found.'}, status=404)
        subscription = tenant.admin_subscriptions.select_related('plan').order_by('-created_at').first()
        if not subscription:
            return Response({'error': 'Create a subscription before recording payment.'}, status=409)
        plan = Plan.objects.filter(pk=request.data.get('plan_id') or subscription.plan_id, is_active=True).first()
        cycle = request.data.get('billing_cycle', subscription.billing_cycle)
        reason = str(request.data.get('reason', '')).strip()
        reference = str(request.data.get('reference', '')).strip()
        method = str(request.data.get('payment_method', 'BANK_TRANSFER')).strip().upper()
        try:
            amount = int(request.data.get('amount', 0))
        except (TypeError, ValueError):
            return Response({'error': 'amount must be an integer number of paise.'}, status=400)
        if not plan or cycle not in Subscription.Cycle.values or amount <= 0 or not reason or not reference:
            return Response(
                {
                    'error': 'A valid plan, billing cycle, positive amount in paise, payment reference, and reason are required.'
                },
                status=400,
            )
        if method not in {'BANK_TRANSFER', 'NEFT', 'RTGS', 'IMPS', 'CHEQUE', 'UPI_OFFLINE'}:
            return Response({'error': 'Choose a supported offline payment method.'}, status=400)
        payment = Payment.objects.create(
            tenant=tenant,
            subscription=subscription,
            requested_plan=plan,
            billing_cycle=cycle,
            amount=amount,
            currency=plan.currency,
            status=Payment.Status.PENDING,
            payment_method=method,
            offline_reference=reference[:120],
        )
        activate_paid_subscription(
            payment, {'source': 'admin_offline_payment', 'reference': reference[:120], 'method': method}
        )
        audit(
            request,
            'OFFLINE_PAYMENT_RECORDED',
            tenant,
            payment,
            reason=reason[:500],
            metadata={'amount_paise': amount, 'method': method, 'reference': reference[:120]},
        )
        return Response(PaymentSerializer(payment).data, status=201)


class Refunds(APIView):
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN, AdminStaff.Role.BILLING_ADMIN]

    def get(self, request):
        if request.query_params.get('intents') == '1':
            from .models import RefundIntent

            return Response(
                [
                    {
                        'id': str(row.pk),
                        'tenant_name': row.payment.tenant.name,
                        'payment': str(row.payment_id),
                        'request_key': str(row.request_key),
                        'amount': row.amount,
                        'status': row.status,
                        'reason': row.reason,
                        'created_at': row.created_at,
                        'razorpay_refund_id': row.refund.razorpay_refund_id if row.refund_id else None,
                    }
                    for row in RefundIntent.objects.select_related('payment__tenant', 'refund').order_by('-created_at')[
                        :200
                    ]
                ]
            )
        return Response(
            RefundSerializer(
                PaymentRefund.objects.select_related('tenant', 'payment').order_by('-created_at'), many=True
            ).data
        )


class PaymentRefundCreate(APIView):
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.BILLING_ADMIN]

    def get(self, request, payment_id):
        from .models import RefundIntent

        if not Payment.objects.filter(pk=payment_id).exists():
            return Response({'error': 'Payment not found.'}, status=404)
        return Response(
            {
                'intents': [
                    {
                        'intent_id': str(row.pk),
                        'idempotency_key': str(row.request_key),
                        'amount': row.amount,
                        'requested_amount': row.requested_amount,
                        'reason': row.reason,
                        'status': row.status,
                        'created_at': row.created_at,
                        'razorpay_refund_id': row.refund.razorpay_refund_id if row.refund_id else None,
                    }
                    for row in RefundIntent.objects.filter(payment_id=payment_id)
                    .select_related('refund')
                    .order_by('-created_at')[:100]
                ]
            }
        )

    def post(self, request, payment_id):
        payment = Payment.objects.filter(pk=payment_id).first()
        if not payment:
            return Response({'error': 'Payment not found.'}, status=404)
        if not gateway_configured():
            return Response({'error': 'Razorpay is not configured.'}, status=503)
        from .refunds import execute, reserve

        intent = reserve(
            payment.pk,
            request.user,
            request.data.get('amount'),
            request.data.get('reason'),
            request.data.get('idempotency_key') or request.headers.get('Idempotency-Key'),
        )
        intent = execute(intent, razorpay_request)
        result = RefundSerializer(intent.refund).data if intent.refund_id else {}
        result.update(
            {
                'intent_id': str(intent.pk),
                'idempotency_key': str(intent.request_key),
                'status': intent.status,
                'message': 'Refund outcome is being checked. Retry this same request to check status; do not create another refund.'
                if intent.status in {'UNKNOWN', 'SUBMITTING'}
                else 'Refund status recorded.',
            }
        )
        return Response(result, status=202 if not intent.refund_id else 201)


class TenantBillingSummary(APIView):
    permission_classes = [HasTenantMembership]

    def get(self, request):
        subscription = request.tenant.admin_subscriptions.select_related('plan').order_by('-created_at').first()
        current_period = timezone.localdate().replace(day=1)
        usage = TenantUsage.objects.filter(tenant=request.tenant, period_start=current_period).order_by('metric')
        return Response(
            {
                'subscription': SubscriptionSerializer(subscription).data if subscription else None,
                'plan': PlanSerializer(subscription.plan).data if subscription else None,
                'usage': UsageSerializer(usage, many=True).data,
                'available_plans': PlanSerializer(
                    Plan.objects.filter(is_active=True, is_public=True).order_by('sort_order'), many=True
                ).data,
                'billing_invoices': BillingInvoiceSerializer(
                    BillingInvoice.objects.filter(tenant=request.tenant).order_by('-created_at')[:50], many=True
                ).data,
                'payments': PaymentSerializer(
                    Payment.objects.filter(tenant=request.tenant).order_by('-created_at')[:50], many=True
                ).data,
                'gateway_configured': gateway_configured(),
            }
        )


class RazorpayCreateOrder(APIView):
    permission_classes = [HasTenantMembership]

    def post(self, request):
        if request.membership.role not in (Membership.Role.OWNER, Membership.Role.FINANCE):
            return Response({"error": "Workspace owner or finance role required."}, status=403)
        if not gateway_configured(): return Response({"error": "Razorpay is not configured. Checkout is unavailable."}, status=503)
        subscription = request.tenant.admin_subscriptions.select_related("plan").order_by("-created_at").first()
        if not subscription: return Response({"error": "This workspace does not have a billable subscription."}, status=409)
        plan = Plan.objects.filter(pk=request.data.get("plan_id"), is_active=True, is_public=True).first()
        cycle = request.data.get("billing_cycle", subscription.billing_cycle)
        if not plan or cycle not in Subscription.Cycle.values: return Response({"error": "Select a valid active plan and billing cycle."}, status=400)
        amount = {Subscription.Cycle.MONTHLY: plan.monthly_price, Subscription.Cycle.QUARTERLY: plan.quarterly_price, Subscription.Cycle.SEMI_ANNUAL: plan.semi_annual_price, Subscription.Cycle.ANNUAL: plan.annual_price}[cycle]
        if amount is None or amount <= 0: return Response({"error": "Contact your product billing team for custom pricing."}, status=400)
        pending = Payment.objects.filter(tenant=request.tenant, subscription=subscription, requested_plan=plan, billing_cycle=cycle, status=Payment.Status.PENDING).order_by("-created_at").first()
        if pending:
            return Response(
                {
                    'payment_id': str(pending.id),
                    'order_id': pending.razorpay_order_id,
                    'amount': pending.amount,
                    'currency': pending.currency,
                    'key_id': settings.RAZORPAY_KEY_ID,
                    'company_name': request.tenant.name,
                },
                status=200,
            )
        receipt = f'KP{secrets.token_hex(18)}'[:40]
        try:
            order = razorpay_request(
                'POST',
                '/orders',
                {
                    'amount': amount,
                    'currency': plan.currency,
                    'receipt': receipt,
                    'notes': {
                        'tenant_id': str(request.tenant.id),
                        'subscription_id': str(subscription.id),
                        'plan_id': str(plan.id),
                        'billing_cycle': cycle,
                    },
                },
            )
        except GatewayUnavailable as error:
            return Response({'error': str(error)}, status=503)
        except GatewayError:
            return Response(
                {'error': 'Razorpay order creation failed. Please retry or contact billing support.'}, status=502
            )
        if order.get('amount') != amount or order.get('currency') != plan.currency or not order.get('id'):
            return Response(
                {'error': 'Razorpay returned an order that does not match the requested amount.'}, status=502
            )
        payment = Payment.objects.create(
            tenant=request.tenant,
            subscription=subscription,
            requested_plan=plan,
            billing_cycle=cycle,
            razorpay_order_id=order['id'],
            amount=amount,
            currency=plan.currency,
            status=Payment.Status.PENDING,
        )
        return Response(
            {
                'payment_id': str(payment.id),
                'order_id': order['id'],
                'amount': amount,
                'currency': plan.currency,
                'key_id': settings.RAZORPAY_KEY_ID,
                'company_name': request.tenant.name,
            },
            status=201,
        )


class RazorpayVerifyPayment(APIView):
    permission_classes = [HasTenantMembership]

    def post(self, request):
        if request.membership.role not in (Membership.Role.OWNER, Membership.Role.FINANCE):
            return Response({'error': 'Workspace owner or finance role required.'}, status=403)
        order_id = str(request.data.get('razorpay_order_id', ''))
        payment_id = str(request.data.get('razorpay_payment_id', ''))
        signature = str(request.data.get('razorpay_signature', ''))
        payment = (
            Payment.objects.select_related('subscription', 'requested_plan')
            .filter(tenant=request.tenant, razorpay_order_id=order_id)
            .first()
        )
        if not payment:
            return Response({'error': 'Payment order not found.'}, status=404)
        if payment.status == Payment.Status.PAID:
            return Response({'status': 'PAID', 'subscription': SubscriptionSerializer(payment.subscription).data})
        if not verify_checkout_signature(order_id, payment_id, signature):
            AdminAuditLog.objects.create(
                actor=request.user,
                actor_role='TENANT_' + request.membership.role,
                action='RAZORPAY_SIGNATURE_REJECTED',
                tenant=request.tenant,
                object_type='Payment',
                object_id=str(payment.id),
            )
            return Response({'error': 'Payment signature could not be verified.'}, status=400)
        try:
            remote = razorpay_request('GET', f'/payments/{payment_id}')
        except GatewayUnavailable as error:
            return Response({'error': str(error)}, status=503)
        except GatewayError:
            return Response({'error': 'Could not verify payment status with Razorpay. It remains pending.'}, status=502)
        if (
            remote.get('order_id') != payment.razorpay_order_id
            or remote.get('amount') != payment.amount
            or remote.get('currency') != payment.currency
            or remote.get('status') != 'captured'
        ):
            return Response(
                {'error': 'Razorpay has not confirmed a captured payment for the expected order amount.'}, status=409
            )
        payment.razorpay_payment_id = payment_id
        payment.razorpay_signature = signature
        activate_paid_subscription(
            payment, {'source': 'verified_checkout', 'payment_id': payment_id, 'order_id': order_id}
        )
        return Response({'status': 'PAID', 'subscription': SubscriptionSerializer(payment.subscription).data})


class RazorpayWebhook(APIView):
    authentication_classes = []
    permission_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "razorpay_webhook"
    def post(self, request):
        if not settings.RAZORPAY_WEBHOOK_SECRET:
            return Response({'error': 'Razorpay webhook is not configured.'}, status=503)
        raw = request.body
        signature = request.headers.get('X-Razorpay-Signature', '')
        if not verify_webhook_signature(raw, signature):
            return Response({'error': 'Invalid Razorpay webhook signature.'}, status=400)
        try:
            payload = __import__('json').loads(raw.decode('utf-8'))
        except (ValueError, UnicodeDecodeError):
            return Response({'error': 'Invalid webhook JSON.'}, status=400)
        if not isinstance(payload, dict):
            return Response({'error': 'Webhook payload must be an object.'}, status=400)
        event_type = str(payload.get('event', ''))[:80]
        if event_type not in {'payment.captured', 'payment.failed', 'order.paid', 'refund.processed', 'refund.failed'}:
            return Response({'status': 'ignored'}, status=200)
        from .models import RazorpayWebhookEvent

        event_id = request.headers.get('X-Razorpay-Event-Id') or hashlib.sha256(raw).hexdigest()
        event_id = event_id[:160]
        event, created = RazorpayWebhookEvent.objects.get_or_create(
            event_id=event_id, defaults={'event_type': event_type, 'payload': payload}
        )
        # A verified event ID is immutable. Do not replace a prior event's payload.
        if not created and event.payload != payload:
            return Response({'error': 'Event ID already belongs to a different payload.'}, status=409)
        from .webhook_recovery import publish_event

        published = publish_event(event.id)
        if published is False:
            return Response({'error': 'Event saved; queue recovery is scheduled.'}, status=503)
        return Response(
            {'status': 'accepted' if published else 'already queued or processed'}, status=202 if published else 200
        )


class BillingInvoices(APIView):
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN, AdminStaff.Role.BILLING_ADMIN]

    def get(self, request):
        return Response(
            BillingInvoiceSerializer(
                BillingInvoice.objects.select_related('tenant').order_by('-created_at'), many=True
            ).data
        )


class AuditLogs(APIView):
    permission_classes = [IsAdminStaff]
    allowed_roles = [
        AdminStaff.Role.SUPER_ADMIN,
        AdminStaff.Role.ADMIN,
        AdminStaff.Role.BILLING_ADMIN,
        AdminStaff.Role.READ_ONLY,
    ]

    def get(self, request):
        rows = AdminAuditLog.objects.select_related('actor', 'tenant').all()
        if request.query_params.get('tenant'):
            rows = rows.filter(tenant_id=request.query_params['tenant'])
        return Response(AuditSerializer(rows[:500], many=True).data)


class RazorpayEvents(APIView):
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN, AdminStaff.Role.BILLING_ADMIN]

    def get(self, request):
        from .models import RazorpayWebhookEvent

        events = RazorpayWebhookEvent.objects.all()[:500]
        return Response(
            [
                {
                    'event_id': row.event_id,
                    'event_type': row.event_type,
                    'status': row.status,
                    'attempt_count': row.attempt_count,
                    'error_message': row.error_message,
                    'received_at': row.received_at,
                    'processed_at': row.processed_at,
                }
                for row in events
            ]
        )


class CompanyLifecycle(APIView):
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN, AdminStaff.Role.BILLING_ADMIN]
    valid = {choice for choice, _ in Subscription.Status.choices}

    def post(self, request, tenant_id):
        tenant = Tenant.objects.filter(pk=tenant_id).first()
        if not tenant:
            return Response({'error': 'Company not found.'}, status=404)
        state, reason = request.data.get('status'), str(request.data.get('reason', '')).strip()
        if state not in self.valid or not reason:
            return Response({'error': 'A valid status and reason are required.'}, status=400)
        sub = Subscription.objects.filter(tenant=tenant).order_by('-created_at').first()
        if not sub:
            return Response({'error': 'No subscription exists.'}, status=404)
        old = sub.status
        sub.status = state
        sub.save(update_fields=['status', 'updated_at'])
        audit(
            request, 'COMPANY_LIFECYCLE_CHANGED', tenant, sub, reason=reason[:500], metadata={'from': old, 'to': state}
        )
        return Response(SubscriptionSerializer(sub).data)


class CompanyEntitlements(APIView):
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    def get(self, request, tenant_id):
        tenant = Tenant.objects.filter(pk=tenant_id).first()
        if not tenant: return Response({"error": "Company not found."}, status=404)
        return Response(entitlements_for(tenant, include_products=True))
    def patch(self, request, tenant_id):
        tenant = Tenant.objects.filter(pk=tenant_id).first()
        if not tenant:
            return Response({'error': 'Company not found.'}, status=404)
        feature = Feature.objects.filter(key=request.data.get('feature_key'), is_active=True).first()
        reason = str(request.data.get('reason', '')).strip()
        if not feature or not reason or 'enabled' not in request.data:
            return Response({'error': 'feature_key, enabled, and reason are required.'}, status=400)
        raw_limit = request.data.get('limit_value')
        try:
            limit = int(raw_limit) if raw_limit not in (None, '') else None
        except (TypeError, ValueError):
            return Response({'error': 'limit_value must be a non-negative integer.'}, status=400)
        if limit is not None and limit < 0:
            return Response({'error': 'limit_value must be a non-negative integer.'}, status=400)
        raw_expiry = request.data.get('expires_at') or None
        expiry = parse_datetime(raw_expiry) if isinstance(raw_expiry, str) else raw_expiry
        if raw_expiry and not expiry: return Response({"error": "expires_at must be a valid ISO datetime."}, status=400)
        if expiry and timezone.is_naive(expiry): return Response({"error": "expires_at must include a timezone."}, status=400)
        raw_enabled = request.data["enabled"]
        if isinstance(raw_enabled, bool): enabled = raw_enabled
        elif isinstance(raw_enabled, str) and raw_enabled.lower() in {"true", "false"}: enabled = raw_enabled.lower() == "true"
        else: return Response({"error": "enabled must be a boolean."}, status=400)
        override = TenantFeatureOverride.objects.create(tenant=tenant, feature=feature, enabled=enabled, limit_value=limit, reason=reason[:500], created_by=request.user, expires_at=expiry)
        audit(request, "TENANT_ENTITLEMENT_OVERRIDDEN", tenant, override, reason=reason, metadata={"feature": feature.key, "enabled": override.enabled, "expires_at": str(override.expires_at) if override.expires_at else None})
        return Response(entitlements_for(tenant, include_products=True))


# ============================================================
# Security Dashboard: Failed Logins, Sessions, GDPR, Alerts
# ============================================================

class SecurityDashboard(APIView):
    """High-level security dashboard summary."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN, AdminStaff.Role.SUPPORT, AdminStaff.Role.READ_ONLY]

    def get(self, request):
        from django.db.models import Count, Q
        from django.utils import timezone
        from datetime import timedelta

        now = timezone.now()
        last_24h = now - timedelta(hours=24)
        last_7d = now - timedelta(days=7)

        # Failed login stats
        failed_24h = FailedLoginAttempt.objects.filter(created_at__gte=last_24h).count()
        failed_7d = FailedLoginAttempt.objects.filter(created_at__gte=last_7d).count()
        
        # Top failed emails
        top_failed_emails = list(FailedLoginAttempt.objects.filter(created_at__gte=last_24h)
            .values("email").annotate(count=Count("id")).order_by("-count")[:10])
        
        # Top failed IPs
        top_failed_ips = list(FailedLoginAttempt.objects.filter(created_at__gte=last_24h)
            .values("ip_address").annotate(count=Count("id")).order_by("-count")[:10])

        # Session stats
        active_sessions = AdminSession.objects.filter(is_active=True).count()
        total_sessions_24h = AdminSession.objects.filter(created_at__gte=last_24h).count()
        mfa_verified_sessions = AdminSession.objects.filter(is_active=True, mfa_verified=True).count()
        
        # GDPR requests
        gdpr_pending = GDPRRequest.objects.filter(status=GDPRRequest.Status.PENDING).count()
        gdpr_overdue = GDPRRequest.objects.filter(status=GDPRRequest.Status.PENDING, due_at__lt=timezone.now()).count()
        gdpr_7d = GDPRRequest.objects.filter(created_at__gte=last_7d).count()

        # Security alerts
        alerts_open = SecurityAlert.objects.filter(is_resolved=False).count()
        alerts_critical = SecurityAlert.objects.filter(is_resolved=False, severity=SecurityAlert.Severity.CRITICAL).count()
        alerts_high = SecurityAlert.objects.filter(is_resolved=False, severity=SecurityAlert.Severity.HIGH).count()
        alerts_24h = SecurityAlert.objects.filter(created_at__gte=last_24h).count()

        # Failed login reasons breakdown
        failed_reasons = list(FailedLoginAttempt.objects.filter(created_at__gte=last_24h)
            .values("failure_reason").annotate(count=Count("id")).order_by("-count"))

        return Response({
            "failed_logins": {
                "last_24h": failed_24h,
                "last_7d": failed_7d,
                "top_emails": top_failed_emails,
                "top_ips": top_failed_ips,
                "reasons": failed_reasons,
            },
            "sessions": {
                "active": active_sessions,
                "last_24h": total_sessions_24h,
                "mfa_verified": mfa_verified_sessions,
            },
            "gdpr": {
                "pending": gdpr_pending,
                "overdue": gdpr_overdue,
                "last_7d": gdpr_7d,
            },
            "alerts": {
                "open": alerts_open,
                "critical": alerts_critical,
                "high": alerts_high,
                "last_24h": alerts_24h,
            },
        })


class FailedLoginList(APIView):
    """List failed login attempts with filters."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN, AdminStaff.Role.SUPPORT, AdminStaff.Role.READ_ONLY]

    def get(self, request):
        from django.db.models import Count
        from django.utils import timezone
        from datetime import timedelta

        queryset = FailedLoginAttempt.objects.select_related("staff", "mfa_challenge").all()

        # Filters
        email = request.query_params.get("email")
        if email:
            queryset = queryset.filter(email__icontains=email)
        
        ip = request.query_params.get("ip")
        if ip:
            queryset = queryset.filter(ip_address=ip)
        
        reason = request.query_params.get("reason")
        if reason:
            queryset = queryset.filter(failure_reason=reason)
        
        staff_id = request.query_params.get("staff_id")
        if staff_id:
            queryset = queryset.filter(staff_id=staff_id)

        # Date range
        since = request.query_params.get("since")
        if since:
            queryset = queryset.filter(created_at__gte=parse_datetime(since))
        else:
            # Default last 7 days
            queryset = queryset.filter(created_at__gte=timezone.now() - timedelta(days=7))
        
        until = request.query_params.get("until")
        if until:
            queryset = queryset.filter(created_at__lte=parse_datetime(until))

        # Pagination
        page = int(request.query_params.get("page", 1))
        page_size = min(100, max(1, int(request.query_params.get("page_size", 50))))
        
        from django.core.paginator import Paginator
        paginator = Paginator(queryset.order_by("-created_at"), page_size)
        page_obj = paginator.get_page(page)

        return Response({
            "results": [{
                "id": str(f.id),
                "email": f.email,
                "ip_address": f.ip_address,
                "failure_reason": f.failure_reason,
                "failure_reason_display": f.get_failure_reason_display(),
                "staff_email": f.staff.user.email if f.staff else None,
                "user_agent": f.user_agent,
                "created_at": f.created_at.isoformat(),
            } for f in page_obj.object_list],
            "page": page_obj.number,
            "pages": paginator.num_pages,
            "total": paginator.count,
        })


class AdminSessionList(APIView):
    """List active admin sessions."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN, AdminStaff.Role.SUPPORT]

    def get(self, request):
        queryset = AdminSession.objects.select_related("staff__user").all()

        staff_id = request.query_params.get("staff_id")
        if staff_id:
            queryset = queryset.filter(staff_id=staff_id)
        
        is_active = request.query_params.get("is_active")
        if is_active is not None:
            if is_active.lower() == "true":
                queryset = queryset.filter(revoked_at__isnull=True, expires_at__gt=timezone.now())
            elif is_active.lower() == "false":
                queryset = queryset.filter(Q(revoked_at__isnull=False) | Q(expires_at__lte=timezone.now()))

        mfa_verified = request.query_params.get("mfa_verified")
        if mfa_verified is not None:
            queryset = queryset.filter(mfa_verified=mfa_verified.lower() == "true")

        ip = request.query_params.get("ip")
        if ip:
            queryset = queryset.filter(ip_address=ip)

        page = int(request.query_params.get("page", 1))
        page_size = min(100, max(1, int(request.query_params.get("page_size", 50))))
        
        from django.core.paginator import Paginator
        paginator = Paginator(queryset.order_by("-created_at"), page_size)
        page_obj = paginator.get_page(page)

        return Response({
            "results": [{
                "id": str(s.id),
                "staff_email": s.staff.user.email,
                "staff_name": s.staff.user.get_full_name(),
                "staff_role": s.staff.role,
                "ip_address": s.ip_address,
                "ip_country": s.ip_country,
                "ip_city": s.ip_city,
                "user_agent": s.user_agent[:200] if s.user_agent else "",
                "is_current": s.is_current,
                "mfa_verified": s.mfa_verified,
                "is_active": s.is_active,
                "created_at": s.created_at.isoformat(),
                "last_activity_at": s.last_activity_at.isoformat() if s.last_activity_at else None,
                "expires_at": s.expires_at.isoformat() if s.expires_at else None,
                "revoked_at": s.revoked_at.isoformat() if s.revoked_at else None,
                "revoked_by": s.revoked_by.email if s.revoked_by else None,
            } for s in page_obj.object_list],
            "page": page_obj.number,
            "pages": paginator.num_pages,
            "total": paginator.count,
        })


class AdminSessionRevoke(APIView):
    """Revoke an admin session."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN]

    @transaction.atomic
    def post(self, request, session_id):
        session = AdminSession.objects.filter(pk=session_id).first()
        if not session:
            return Response({"error": "Session not found."}, status=404)
        
        reason = request.data.get("reason", "Revoked by admin")
        session.revoked_at = timezone.now()
        session.revoked_by = request.user
        session.revoked_reason = reason
        session.save(update_fields=["revoked_at", "revoked_by", "revoked_reason", "updated_at"])
        
        # If revoking own session, also sign out
        if session.staff.user == request.user:
            from rest_framework_simplejwt.tokens import RefreshToken
            try:
                refresh_token = request.auth
                if refresh_token:
                    RefreshToken(refresh_token).blacklist()
            except:
                pass
        
        return Response({"message": "Session revoked."})


class GDPRRequestListCreate(APIView):
    """List or create GDPR requests."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN, AdminStaff.Role.SUPPORT]

    def get(self, request):
        queryset = GDPRRequest.objects.select_related("tenant", "requested_by", "assigned_to", "completed_by").all()

        tenant_id = request.query_params.get("tenant_id")
        if tenant_id:
            queryset = queryset.filter(tenant_id=tenant_id)
        
        status = request.query_params.get("status")
        if status:
            queryset = queryset.filter(status=status)
        
        request_type = request.query_params.get("type")
        if request_type:
            queryset = queryset.filter(request_type=request_type)
        
        page = int(request.query_params.get("page", 1))
        page_size = min(100, max(1, int(request.query_params.get("page_size", 50))))
        
        from django.core.paginator import Paginator
        paginator = Paginator(queryset.order_by("-created_at"), page_size)
        page_obj = paginator.get_page(page)

        return Response({
            "results": [{
                "id": str(r.id),
                "tenant_name": r.tenant.name,
                "tenant_id": str(r.tenant.id),
                "request_type": r.request_type,
                "status": r.status,
                "requested_by": r.requested_by.email if r.requested_by else None,
                "assigned_to": r.assigned_to.user.email if r.assigned_to else None,
                "due_at": r.due_at.isoformat() if r.due_at else None,
                "created_at": r.created_at.isoformat(),
                "updated_at": r.updated_at.isoformat(),
                "completed_at": r.completed_at.isoformat() if r.completed_at else None,
            } for r in page_obj.object_list],
            "page": page_obj.number,
            "pages": paginator.num_pages,
            "total": paginator.count,
        })

    @transaction.atomic
    def post(self, request):
        tenant_id = request.data.get("tenant_id")
        request_type = request.data.get("request_type")
        reason = request.data.get("reason", "").strip()
        notes = request.data.get("notes", "").strip()
        assigned_to_id = request.data.get("assigned_to")
        due_at = request.data.get("due_at")

        if not tenant_id or not request_type:
            return Response({"error": "tenant_id and request_type are required."}, status=400)
        
        if request_type not in GDPRRequest.RequestType.values:
            return Response({"error": "Invalid request_type."}, status=400)

        tenant = Tenant.objects.filter(pk=tenant_id, is_deleted=False).first()
        if not tenant:
            return Response({"error": "Company not found."}, status=404)

        assigned_to = None
        if assigned_to_id:
            assigned_to = AdminStaff.objects.filter(pk=assigned_to_id).first()
            if not assigned_to:
                return Response({"error": "Assigned admin not found."}, status=404)

        due_at = parse_datetime(due_at) if due_at else (timezone.now() + timedelta(days=30))

        gdpr_request = GDPRRequest.objects.create(
            tenant=tenant,
            request_type=request_type,
            requested_by=request.user,
            assigned_to=assigned_to,
            reason=reason,
            notes=request.data.get("notes", ""),
            due_at=due_at,
        )

        audit(request, "GDPR_REQUEST_CREATED", obj=gdpr_request, reason=reason,
            metadata={"tenant": tenant.name, "type": request_type})
        return Response({"id": str(gdpr_request.id), "message": "GDPR request created."}, status=201)


class GDPRRequestDetail(APIView):
    """Get, update, or delete a GDPR request."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN, AdminStaff.Role.SUPPORT]

    def get_object(self, request_id):
        return GDPRRequest.objects.select_related("tenant", "requested_by", "assigned_to", "completed_by").filter(pk=request_id).first()

    def get(self, request, request_id):
        req = self.get_object(request_id)
        if not req:
            return Response({"error": "GDPR request not found."}, status=404)
        return Response({
            "id": str(req.id),
            "tenant": {"id": str(req.tenant.id), "name": req.tenant.name},
            "request_type": req.request_type,
            "status": req.status,
            "requested_by": req.requested_by.email if req.requested_by else None,
            "assigned_to": req.assigned_to.user.email if req.assigned_to else None,
            "reason": req.reason,
            "notes": req.notes,
            "data_categories": req.data_categories,
            "created_at": req.created_at.isoformat(),
            "updated_at": req.updated_at.isoformat(),
            "due_at": req.due_at.isoformat() if req.due_at else None,
            "completed_at": req.completed_at.isoformat() if req.completed_at else None,
            "completed_by": req.completed_by.user.email if req.completed_by else None,
        })

    @transaction.atomic
    def patch(self, request, request_id):
        gdpr = self.get_object(request_id)
        if not gdpr:
            return Response({"error": "GDPR request not found."}, status=404)

        status = request.data.get("status")
        if status and status not in GDPRRequest.Status.values:
            return Response({"error": "Invalid status."}, status=400)
        
        assigned_to_id = request.data.get("assigned_to")
        if assigned_to_id:
            assigned_to = AdminStaff.objects.filter(pk=assigned_to_id).first()
            if not assigned_to:
                return Response({"error": "Assigned admin not found."}, status=404)
            gdpr.assigned_to = assigned_to

        if "status" in request.data:
            old_status = gdpr.status
            gdpr.status = status
            if status == GDPRRequest.Status.COMPLETED and old_status != GDPRRequest.Status.COMPLETED:
                gdpr.completed_at = timezone.now()
                gdpr.completed_by = request.user
            elif status == GDPRRequest.Status.CANCELLED:
                gdpr.completed_at = timezone.now()
                gdpr.completed_by = request.user

        if "notes" in request.data:
            gdpr.notes = request.data.get("notes", "")
        
        if "due_at" in request.data:
            gdpr.due_at = parse_datetime(request.data["due_at"]) if request.data["due_at"] else None

        gdpr.save(update_fields=["status", "assigned_to", "notes", "due_at", "completed_at", "completed_by", "updated_at"])

        audit(request, "GDPR_REQUEST_UPDATED", obj=gdpr, reason=request.data.get("reason", ""),
            metadata={"before_status": "pending", "after_status": gdpr.status})
        
        return Response({"message": "GDPR request updated."})


class SecurityAlertListCreate(APIView):
    """List or create security alerts."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN, AdminStaff.Role.SUPPORT]

    def get(self, request):
        queryset = SecurityAlert.objects.select_related("staff", "resolved_by", "acknowledged_by").all()

        severity = request.query_params.get("severity")
        if severity:
            queryset = queryset.filter(severity=severity)
        
        alert_type = request.query_params.get("type")
        if alert_type:
            queryset = queryset.filter(alert_type=alert_type)
        
        is_resolved = request.query_params.get("is_resolved")
        if is_resolved is not None:
            queryset = queryset.filter(is_resolved=is_resolved.lower() == "true")
        
        staff_id = request.query_params.get("staff_id")
        if staff_id:
            queryset = queryset.filter(staff_id=staff_id)

        since = request.query_params.get("since")
        if since:
            queryset = queryset.filter(created_at__gte=parse_datetime(since))

        page = int(request.query_params.get("page", 1))
        page_size = min(100, max(1, int(request.query_params.get("page_size", 50))))
        
        from django.core.paginator import Paginator
        paginator = Paginator(queryset.order_by("-created_at"), page_size)
        page_obj = paginator.get_page(page)

        return Response({
            "results": [{
                "id": str(a.id),
                "alert_type": a.alert_type,
                "severity": a.severity,
                "title": a.title,
                "description": a.description[:200],
                "staff_email": a.staff.user.email if a.staff else None,
                "ip_address": a.ip_address,
                "is_resolved": a.is_resolved,
                "created_at": a.created_at.isoformat(),
                "acknowledged_at": a.acknowledged_at.isoformat() if a.acknowledged_at else None,
                "resolved_at": a.resolved_at.isoformat() if a.resolved_at else None,
            } for a in page_obj.object_list],
            "page": page_obj.number,
            "pages": paginator.num_pages,
            "total": paginator.count,
        })

    @transaction.atomic
    def post(self, request):
        alert_type = request.data.get("alert_type")
        severity = request.data.get("severity", "MEDIUM")
        title = request.data.get("title", "").strip()
        description = request.data.get("description", "").strip()
        staff_id = request.data.get("staff_id")
        ip_address = request.data.get("ip_address")
        user_agent = request.data.get("user_agent")
        metadata = request.data.get("metadata", {})

        if not alert_type or alert_type not in SecurityAlert.Type.values:
            return Response({"error": "Invalid alert_type."}, status=400)
        if severity not in SecurityAlert.Severity.values:
            return Response({"error": "Invalid severity."}, status=400)
        if not title or not description:
            return Response({"error": "title and description are required."}, status=400)

        staff = None
        if staff_id:
            staff = AdminStaff.objects.filter(pk=staff_id).first()
            if not staff:
                return Response({"error": "Staff not found."}, status=404)

        alert = SecurityAlert.objects.create(
            alert_type=alert_type,
            severity=severity,
            title=title,
            description=description,
            staff=staff,
            ip_address=ip_address,
            user_agent=user_agent,
            metadata=request.data.get("metadata", {}),
        )

        audit(request, "SECURITY_ALERT_CREATED", obj=alert, reason=f"Created alert: {title}")
        return Response({"id": str(alert.id), "message": "Security alert created."}, status=201)


class SecurityAlertDetail(APIView):
    """Get, update, or resolve a security alert."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN, AdminStaff.Role.SUPPORT]

    def get_object(self, alert_id):
        return SecurityAlert.objects.select_related("staff", "resolved_by", "acknowledged_by").filter(pk=alert_id).first()

    def get(self, request, alert_id):
        alert = self.get_object(alert_id)
        if not alert:
            return Response({"error": "Security alert not found."}, status=404)
        return Response({
            "id": str(alert.id),
            "alert_type": alert.alert_type,
            "severity": alert.severity,
            "title": alert.title,
            "description": alert.description,
            "staff_email": alert.staff.user.email if alert.staff else None,
            "ip_address": alert.ip_address,
            "user_agent": alert.user_agent,
            "metadata": alert.metadata,
            "is_resolved": alert.is_resolved,
            "resolved_by": alert.resolved_by.user.email if alert.resolved_by else None,
            "resolved_at": alert.resolved_at.isoformat() if alert.resolved_at else None,
            "resolved_notes": alert.resolved_notes,
            "acknowledged_at": alert.acknowledged_at.isoformat() if alert.acknowledged_at else None,
            "acknowledged_by": alert.acknowledged_by.user.email if alert.acknowledged_by else None,
            "created_at": alert.created_at.isoformat(),
            "acknowledged_at": alert.acknowledged_at.isoformat() if alert.acknowledged_at else None,
        })

    @transaction.atomic
    def patch(self, request, alert_id):
        alert = self.get_object(alert_id)
        if not alert:
            return Response({"error": "Security alert not found."}, status=404)

        is_resolved = request.data.get("is_resolved")
        if is_resolved is not None:
            if is_resolved and not alert.is_resolved:
                alert.is_resolved = True
                alert.resolved_by = request.user
                alert.resolved_at = timezone.now()
                alert.resolved_notes = request.data.get("resolved_notes", "")
            elif not is_resolved and alert.is_resolved:
                alert.is_resolved = False
                alert.resolved_by = None
                alert.resolved_at = None
                alert.resolved_notes = ""
            alert.save(update_fields=["is_resolved", "resolved_by", "resolved_at", "resolved_notes", "updated_at"])

        acknowledged = request.data.get("acknowledged")
        if acknowledged and not alert.acknowledged_at:
            alert.acknowledged_at = timezone.now()
            alert.acknowledged_by = request.user
            alert.save(update_fields=["acknowledged_at", "acknowledged_by", "updated_at"])

        resolved_notes = request.data.get("resolved_notes")
        if resolved_notes is not None:
            alert.resolved_notes = resolved_notes
            alert.save(update_fields=["resolved_notes", "updated_at"])

        return Response({"message": "Security alert updated."})


class FailedLoginStats(APIView):
    """Get failed login statistics for dashboard charts."""
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN, AdminStaff.Role.SUPPORT, AdminStaff.Role.READ_ONLY]

    def get(self, request):
        from django.db.models import Count
        from django.utils import timezone
        from datetime import timedelta

        days = int(request.query_params.get("days", 30))
        since = timezone.now() - timedelta(days=days)

        # Daily failed login counts
        daily = FailedLoginAttempt.objects.filter(created_at__gte=since) \
            .extra(select={"date": "date(created_at)"}) \
            .values("date") \
            .annotate(count=Count("id")) \
            .order_by("date")

        # By reason
        by_reason = FailedLoginAttempt.objects.filter(created_at__gte=since) \
            .values("failure_reason") \
            .annotate(count=Count("id")) \
            .order_by("-count")

        # By IP
        by_ip = FailedLoginAttempt.objects.filter(created_at__gte=since) \
            .values("ip_address") \
            .annotate(count=Count("id")) \
            .order_by("-count")[:20]

        # By email
        by_email = FailedLoginAttempt.objects.filter(created_at__gte=since) \
            .values("email") \
            .annotate(count=Count("id")) \
            .order_by("-count")[:20]

        return Response({
            "daily": list(daily),
            "by_reason": list(by_reason),
            "by_ip": list(by_ip),
            "by_email": list(by_email),
        })


def admin_record_filter(rows, request):
    record = request.query_params.get("record")
    if not record:
        return rows
    try:
        return rows.filter(pk=UUID(record))
    except ValueError:
        return rows.none()
