"""Revenue Analytics API endpoints for Super Admin dashboard."""
from datetime import timedelta
from decimal import Decimal
from django.db import models
from django.db.models import Count, Sum, Q, F, Case, When, IntegerField, Avg
from django.utils import timezone
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated

from accounts.models import Membership
from tenants.models import Tenant
from .models import AdminStaff, Payment, Subscription, Plan, BillingInvoice, AdminAuditLog
from .permissions import IsAdminStaff


class IsSuperAdmin(IsAdminStaff):
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN]


def monthly_equiv(sub):
    """Convert subscription to monthly equivalent revenue in paise."""
    if not sub.plan:
        return 0
    if sub.billing_cycle == "MONTHLY":
        return sub.plan.monthly_price or 0
    elif sub.billing_cycle == "QUARTERLY":
        return (sub.plan.quarterly_price or 0) // 3
    elif sub.billing_cycle == "SEMI_ANNUAL":
        return (sub.plan.semi_annual_price or 0) // 6
    elif sub.billing_cycle == "ANNUAL":
        return (sub.plan.annual_price or 0) // 12
    return 0


class RevenueOverview(APIView):
    """High-level revenue metrics for dashboard header."""
    permission_classes = [IsSuperAdmin]

    def get(self, request):
        now = timezone.now()
        current_month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        last_month_start = (current_month_start - timedelta(days=1)).replace(day=1)
        last_month_end = current_month_start - timedelta(seconds=1)

        # Active subscriptions
        active_subs = Subscription.objects.filter(
            tenant__is_deleted=False,
            status="ACTIVE"
        ).select_related("plan", "tenant")

        # Current MRR
        mrr = sum(monthly_equiv(s) for s in active_subs)
        arr = mrr * 12

        # This month's cash collected
        this_month_paid = Payment.objects.filter(
            status="PAID",
            paid_at__gte=current_month_start
        ).aggregate(total=Sum("amount"))["total"] or 0

        # Last month's cash collected
        last_month_paid = Payment.objects.filter(
            status="PAID",
            paid_at__gte=last_month_start,
            paid_at__lte=last_month_end
        ).aggregate(total=Sum("amount"))["total"] or 0

        # New MRR this month (new subscriptions)
        new_subs_this_month = active_subs.filter(created_at__gte=current_month_start)
        new_mrr = sum(monthly_equiv(s) for s in new_subs_this_month)

        # Churned MRR this month
        churned_subs = Subscription.objects.filter(
            tenant__is_deleted=False,
            status__in=["CANCELLED", "CHURNED"],
            updated_at__gte=current_month_start
        ).select_related("plan")
        churned_mrr = sum(monthly_equiv(s) for s in churned_subs)

        # Expansion MRR (upgrades)
        expansion_mrr = 0  # Would need plan change tracking

        # Active companies
        active_companies = Tenant.objects.filter(
            is_deleted=False,
            admin_subscriptions__status="ACTIVE"
        ).distinct().count()

        # Trial companies
        trial_companies = Tenant.objects.filter(
            is_deleted=False,
            admin_subscriptions__status="TRIAL"
        ).distinct().count()

        # Past due
        past_due_companies = Tenant.objects.filter(
            is_deleted=False,
            admin_subscriptions__status__in=["PAST_DUE", "GRACE_PERIOD"]
        ).distinct().count()

        # Average revenue per company (ARPC)
        arpc = mrr // active_companies if active_companies > 0 else 0

        return Response({
            "mrr_paise": mrr,
            "arr_paise": arr,
            "this_month_cash_paise": this_month_paid,
            "last_month_cash_paise": last_month_paid,
            "cash_growth_pct": round(((this_month_paid - last_month_paid) / last_month_paid * 100) if last_month_paid > 0 else 0, 1),
            "new_mrr_paise": new_mrr,
            "churned_mrr_paise": churned_mrr,
            "expansion_mrr_paise": expansion_mrr,
            "net_new_mrr_paise": new_mrr - churned_mrr + expansion_mrr,
            "active_companies": active_companies,
            "trial_companies": trial_companies,
            "past_due_companies": past_due_companies,
            "arpc_paise": arpc,
            "nrr_pct": round(((mrr + expansion_mrr - churned_mrr) / (mrr + churned_mrr) * 100) if (mrr + churned_mrr) > 0 else 100, 1),
        })


class MRRTrend(APIView):
    """Monthly MRR trend for charting."""
    permission_classes = [IsSuperAdmin]

    def get(self, request):
        months = int(request.query_params.get("months", 12))
        now = timezone.now()
        
        data = []
        for i in range(months):
            month_start = (now.replace(day=1) - timedelta(days=30 * i)).replace(day=1)
            month_end = (month_start + timedelta(days=32)).replace(day=1) - timedelta(seconds=1)
            
            # Active subscriptions at end of month
            subs = Subscription.objects.filter(
                tenant__is_deleted=False,
                status="ACTIVE",
                created_at__lte=month_end
            ).exclude(
                status__in=["CANCELLED", "CHURNED"],
                updated_at__lte=month_end
            ).select_related("plan")
            
            mrr = sum(monthly_equiv(s) for s in subs)
            
            # New MRR in this month
            new_subs = subs.filter(created_at__gte=month_start, created_at__lte=month_end)
            new_mrr = sum(monthly_equiv(s) for s in new_subs)
            
            # Churned in this month
            churned = Subscription.objects.filter(
                tenant__is_deleted=False,
                status__in=["CANCELLED", "CHURNED"],
                updated_at__gte=month_start,
                updated_at__lte=month_end
            ).select_related("plan")
            churned_mrr = sum(monthly_equiv(s) for s in churned)
            
            data.append({
                "month": month_start.strftime("%Y-%m"),
                "mrr_paise": mrr,
                "new_mrr_paise": new_mrr,
                "churned_mrr_paise": churned_mrr,
                "net_new_mrr_paise": new_mrr - churned_mrr,
            })
        
        return Response(list(reversed(data)))


class ChurnAnalysis(APIView):
    """Churn rate and cohort analysis."""
    permission_classes = [IsSuperAdmin]

    def get(self, request):
        months = int(request.query_params.get("months", 6))
        now = timezone.now()
        
        # Monthly churn rate
        monthly_churn = []
        for i in range(months):
            month_start = (now.replace(day=1) - timedelta(days=30 * i)).replace(day=1)
            month_end = (month_start + timedelta(days=32)).replace(day=1) - timedelta(seconds=1)
            
            # Companies at start of month
            start_companies = Tenant.objects.filter(
                is_deleted=False,
                admin_subscriptions__status="ACTIVE",
                admin_subscriptions__created_at__lt=month_start
            ).distinct().count()
            
            # Churned during month
            churned = Subscription.objects.filter(
                tenant__is_deleted=False,
                status__in=["CANCELLED", "CHURNED"],
                updated_at__gte=month_start,
                updated_at__lte=month_end
            ).select_related("tenant").count()
            
            churn_rate = (churned / start_companies * 100) if start_companies > 0 else 0
            
            monthly_churn.append({
                "month": month_start.strftime("%Y-%m"),
                "start_companies": start_companies,
                "churned": churned,
                "churn_rate_pct": round(churn_rate, 2),
            })
        
        # Cohort retention (simplified - by signup month)
        cohorts = []
        for i in range(6):
            cohort_start = (now.replace(day=1) - timedelta(days=30 * (i + 1))).replace(day=1)
            cohort_end = (cohort_start + timedelta(days=32)).replace(day=1) - timedelta(seconds=1)
            
            cohort_companies = Tenant.objects.filter(
                is_deleted=False,
                created_at__gte=cohort_start,
                created_at__lte=cohort_end
            ).count()
            
            # How many still active after N months
            active_after_1m = Tenant.objects.filter(
                is_deleted=False,
                created_at__gte=cohort_start,
                created_at__lte=cohort_end,
                admin_subscriptions__status="ACTIVE"
            ).distinct().count()
            
            retention = (active_after_1m / cohort_companies * 100) if cohort_companies > 0 else 0
            
            cohorts.append({
                "cohort_month": cohort_start.strftime("%Y-%m"),
                "total_companies": cohort_companies,
                "active_after_1m": active_after_1m,
                "retention_pct": round(retention, 1),
            })
        
        return Response({
            "monthly_churn": list(reversed(monthly_churn)),
            "cohorts": list(reversed(cohorts)),
        })


class ExpansionRevenue(APIView):
    """Expansion revenue from upgrades, vehicle growth, add-ons."""
    permission_classes = [IsSuperAdmin]

    def get(self, request):
        months = int(request.query_params.get("months", 6))
        now = timezone.now()
        
        # Plan upgrades (would need audit log tracking)
        # For now, show vehicle growth revenue potential
        
        # Vehicle growth per company
        from fleet.models import FleetVehicle
        
        vehicle_growth = []
        for i in range(months):
            month_start = (now.replace(day=1) - timedelta(days=30 * i)).replace(day=1)
            month_end = (month_start + timedelta(days=32)).replace(day=1) - timedelta(seconds=1)
            
            # Vehicles added this month
            vehicles_added = FleetVehicle.objects.filter(
                tenant__is_deleted=False,
                created_at__gte=month_start,
                created_at__lte=month_end,
                is_active=True
            ).count()
            
            # Estimate revenue (average ₹199/vehicle/mo for fleet_tracking)
            estimated_mrr = vehicles_added * 19900
            
            vehicle_growth.append({
                "month": month_start.strftime("%Y-%m"),
                "vehicles_added": vehicles_added,
                "estimated_mrr_paise": estimated_mrr,
            })
        
        return Response({
            "vehicle_growth": list(reversed(vehicle_growth)),
            "total_vehicles": FleetVehicle.objects.filter(tenant__is_deleted=False, is_active=True).count(),
        })


class PlanDistribution(APIView):
    """Revenue breakdown by plan."""
    permission_classes = [IsSuperAdmin]

    def get(self, request):
        active_subs = Subscription.objects.filter(
            tenant__is_deleted=False,
            status="ACTIVE"
        ).select_related("plan")
        
        plan_stats = {}
        for sub in active_subs:
            if not sub.plan:
                continue
            plan_name = sub.plan.name
            mrr = monthly_equiv(sub)
            
            if plan_name not in plan_stats:
                plan_stats[plan_name] = {"companies": 0, "mrr_paise": 0}
            plan_stats[plan_name]["companies"] += 1
            plan_stats[plan_name]["mrr_paise"] += mrr
        
        # Billing cycle distribution
        cycle_stats = {}
        for sub in active_subs:
            cycle = sub.billing_cycle
            mrr = monthly_equiv(sub)
            if cycle not in cycle_stats:
                cycle_stats[cycle] = {"companies": 0, "mrr_paise": 0}
            cycle_stats[cycle]["companies"] += 1
            cycle_stats[cycle]["mrr_paise"] += mrr
        
        return Response({
            "by_plan": plan_stats,
            "by_billing_cycle": cycle_stats,
        })


class TopCompanies(APIView):
    """Top companies by revenue, vehicles, health."""
    permission_classes = [IsSuperAdmin]

    def get(self, request):
        limit = int(request.query_params.get("limit", 20))
        
        # Top by MRR
        active_subs = Subscription.objects.filter(
            tenant__is_deleted=False,
            status="ACTIVE"
        ).select_related("plan", "tenant").order_by("-created_at")[:500]
        
        companies = []
        for sub in active_subs:
            if not sub.plan or not sub.tenant:
                continue
            mrr = monthly_equiv(sub)
            
            # Vehicle count
            vehicle_count = 0
            try:
                from fleet.models import FleetVehicle
                vehicle_count = FleetVehicle.objects.filter(tenant=sub.tenant, is_active=True).count()
            except:
                pass
            
            companies.append({
                "id": str(sub.tenant.id),
                "name": sub.tenant.name,
                "workspace_key": sub.tenant.workspace_key,
                "plan": sub.plan.name,
                "mrr_paise": mrr,
                "vehicles": vehicle_count,
                "billing_cycle": sub.billing_cycle,
            })
        
        # Sort by MRR
        companies.sort(key=lambda x: x["mrr_paise"], reverse=True)
        
        return Response({
            "top_by_mrr": companies[:limit],
            "total_active": len(companies),
        })


class PaymentHealth(APIView):
    """Payment success rates, failed payments, dunning."""
    permission_classes = [IsSuperAdmin]

    def get(self, request):
        months = int(request.query_params.get("months", 6))
        now = timezone.now()
        
        monthly = []
        for i in range(months):
            month_start = (now.replace(day=1) - timedelta(days=30 * i)).replace(day=1)
            month_end = (month_start + timedelta(days=32)).replace(day=1) - timedelta(seconds=1)
            
            payments = Payment.objects.filter(
                created_at__gte=month_start,
                created_at__lte=month_end
            )
            
            total = payments.count()
            paid = payments.filter(status="PAID").count()
            failed = payments.filter(status="FAILED").count()
            pending = payments.filter(status="PENDING").count()
            
            success_rate = (paid / total * 100) if total > 0 else 0
            
            monthly.append({
                "month": month_start.strftime("%Y-%m"),
                "total": total,
                "paid": paid,
                "failed": failed,
                "pending": pending,
                "success_rate_pct": round(success_rate, 1),
            })
        
        # Dunning stats
        overdue_invoices = BillingInvoice.objects.filter(
            status__in=["ISSUED", "PAYMENT_PENDING", "OVERDUE"],
            due_date__lt=timezone.now().date()
        ).count()
        
        return Response({
            "monthly": list(reversed(monthly)),
            "overdue_invoices": overdue_invoices,
        })