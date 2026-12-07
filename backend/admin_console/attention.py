from datetime import timedelta

from django.core.paginator import Paginator
from django.db.models import F, OuterRef, Subquery
from django.utils import timezone
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import Membership

from .models import AdminStaff, InvitationDelivery, Payment, Subscription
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

        groups = []
        for key in ("past_due", "payments", "trials", "invitations"):
            if key not in queues:
                continue
            queryset, item = queues[key]
            page = Paginator(queryset, 4).get_page(request.query_params.get(f"{key}_page", 1))
            groups.append({"category": key, "total": page.paginator.count, "page": page.number,
                           "pages": page.paginator.num_pages, "items": [item(row) for row in page]})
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
