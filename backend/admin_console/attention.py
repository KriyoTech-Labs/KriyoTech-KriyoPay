from datetime import timedelta

from django.core.paginator import Paginator
from django.db.models import F, OuterRef, Subquery
from django.utils import timezone
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import Membership
from tenants.models import Tenant

from .models import AdminStaff, BillingInvoice, CompanyNote, InvitationDelivery, Payment, Subscription
from .permissions import IsAdminStaff


class AdminAttention(APIView):
    permission_classes = [IsAdminStaff]

    def get(self, request):
        now = timezone.now()
        latest = Subscription.objects.filter(tenant_id=OuterRef("tenant_id")).order_by("-created_at", "-pk").values("pk")[:1]
        subscriptions = Subscription.objects.filter(tenant__is_deleted=False, pk=Subquery(latest)).select_related("tenant", "plan")
        queues = {
            "past_due": (subscriptions.filter(status__in=[Subscription.Status.PAST_DUE, Subscription.Status.GRACE_PERIOD])
                         .order_by(F("next_billing_at").asc(nulls_last=True), "pk"), self.subscription_item),
            "trials": (subscriptions.filter(status=Subscription.Status.TRIAL, trial_ends_at__gt=now, trial_ends_at__lte=now + timedelta(days=7))
                       .order_by("trial_ends_at", "pk"), self.subscription_item),
        }
        role = request.admin_staff.role
        if role in {AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN, AdminStaff.Role.BILLING_ADMIN}:
            queues["payments"] = (Payment.objects.filter(tenant__is_deleted=False, status=Payment.Status.FAILED)
                                  .select_related("tenant").order_by("-created_at", "-pk"), self.payment_item)
        if role in {AdminStaff.Role.SUPER_ADMIN, AdminStaff.Role.ADMIN}:
            queues["invitations"] = (InvitationDelivery.objects.filter(
                status=InvitationDelivery.Status.FAILED, invitation__role=Membership.Role.OWNER,
                invitation__accepted_at__isnull=True, invitation__tenant__is_deleted=False,
            ).select_related("invitation__tenant").order_by("-updated_at", "-pk"), self.invitation_item)

        if role == AdminStaff.Role.SUPER_ADMIN:
            queues["overdue_invoices"] = (
                BillingInvoice.objects.filter(
                    tenant__is_deleted=False, status=BillingInvoice.Status.OVERDUE,
                ).select_related("tenant").order_by("due_date", "created_at", "pk"),
                self.invoice_item,
            )
            queues["follow_ups"] = (
                CompanyNote.objects.filter(
                    tenant__is_deleted=False, completed_at__isnull=True,
                    follow_up_date__lte=timezone.localdate(),
                ).select_related("tenant").order_by("follow_up_date", "created_at", "pk"),
                self.follow_up_item,
            )
            stalled_items = []
            stalled_tenants = list(
                Tenant.objects.filter(is_deleted=False, created_at__lte=now - timedelta(days=7))
                .order_by("created_at", "pk").only("pk", "name", "created_at")
            )
            if stalled_tenants:
                from .views import pilot_onboarding_checklists

                checklists = pilot_onboarding_checklists(tenant.pk for tenant in stalled_tenants)
                for tenant in stalled_tenants:
                    checklist = checklists[tenant.pk]
                    complete = sum(item["done"] for item in checklist)
                    if complete < len(checklist):
                        stalled_items.append({
                            "id": str(tenant.pk), "company": tenant.name,
                            "detail": f"{complete}/{len(checklist)} onboarding steps complete",
                            "date": tenant.created_at,
                            "href": f"/admin-console/companies/{tenant.pk}#pilot-checklist",
                        })
            queues["stalled"] = (stalled_items, None)

        groups = []
        for key in ("past_due", "overdue_invoices", "payments", "trials", "invitations", "follow_ups", "stalled"):
            if key not in queues:
                continue
            queryset, item = queues[key]
            page = Paginator(queryset, 4).get_page(request.query_params.get(f"{key}_page", 1))
            groups.append({"category": key, "total": page.paginator.count, "page": page.number,
                           "pages": page.paginator.num_pages,
                           "items": [item(row) for row in page] if item else list(page.object_list)})
        return Response({"groups": groups}, headers={"Cache-Control": "private, no-store"})

    @staticmethod
    def subscription_item(subscription):
        return {"id": subscription.pk, "company": subscription.tenant.name, "detail": subscription.plan.name,
                "status": subscription.get_status_display(),
                "date": subscription.trial_ends_at if subscription.status == Subscription.Status.TRIAL else subscription.next_billing_at,
                "href": f"/admin-console/subscriptions?record={subscription.pk}"}

    @staticmethod
    def payment_item(payment):
        return {"id": payment.pk, "company": payment.tenant.name, "amount": payment.amount, "currency": payment.currency,
                "date": payment.created_at, "href": f"/admin-console/payments?record={payment.pk}"}

    @staticmethod
    def invitation_item(delivery):
        invitation = delivery.invitation
        return {"id": invitation.pk, "company": invitation.tenant.name, "detail": invitation.email,
                "date": delivery.updated_at, "href": f"/admin-console/companies/{invitation.tenant_id}#invitation-{invitation.pk}"}

    @staticmethod
    def invoice_item(invoice):
        return {"id": str(invoice.pk), "company": invoice.tenant.name, "detail": invoice.invoice_number,
                "date": invoice.due_date, "href": f"/admin-console/companies/{invoice.tenant_id}"}

    @staticmethod
    def follow_up_item(note):
        return {"id": str(note.pk), "company": note.tenant.name, "detail": "Follow-up reminder is overdue",
                "date": note.follow_up_date, "href": f"/admin-console/companies/{note.tenant_id}#company-notes"}
