from django.contrib.auth.tokens import default_token_generator
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_encode
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.browser_sessions import NoStoreAuth
from accounts.models import Membership
from tenants.models import Tenant

from .models import AdminStaff
from .permissions import IsAdminStaff
from .views import audit


def _tenant_and_membership(tenant_id, membership_id, *, lock=False):
    tenants = Tenant.objects.select_for_update() if lock else Tenant.objects
    tenant = get_object_or_404(tenants, pk=tenant_id, is_deleted=False)
    memberships = Membership.objects.select_related('user')
    if lock:
        memberships = memberships.select_for_update()
    return tenant, get_object_or_404(memberships, pk=membership_id, tenant=tenant)


class CompanyMemberAccess(NoStoreAuth, APIView):
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN]

    @transaction.atomic
    def patch(self, request, tenant_id, membership_id):
        tenant, member = _tenant_and_membership(tenant_id, membership_id, lock=True)
        role = request.data.get('role', member.role)
        active = request.data.get('active', member.is_active)
        reason = str(request.data.get('reason', '')).strip()
        if role not in Membership.Role.values or type(active) is not bool or len(reason) < 8:
            return Response({'error': 'Choose a valid role and access state, and provide a reason of at least 8 characters.'}, status=400)
        if member.role == Membership.Role.OWNER and (role != member.role or not active):
            remaining = Membership.objects.filter(tenant=tenant, role=Membership.Role.OWNER, is_active=True).exclude(pk=member.pk).count()
            if not remaining:
                return Response({'error': 'Transfer ownership before removing the last active owner.'}, status=409)
        before = {'role': member.role, 'active': member.is_active}
        member.role, member.is_active = role, active
        member.save(update_fields=['role', 'is_active'])
        audit(request, 'COMPANY_MEMBER_ACCESS_UPDATED', tenant, member, reason=reason[:500], metadata={
            'member_email': member.user.email, 'before': before, 'after': {'role': role, 'active': active},
        })
        return Response({'id': str(member.pk), 'role': member.role, 'active': member.is_active})


class CompanyOwnershipTransfer(NoStoreAuth, APIView):
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN]

    @transaction.atomic
    def post(self, request, tenant_id):
        tenant = get_object_or_404(Tenant.objects.select_for_update(), pk=tenant_id, is_deleted=False)
        membership_id = request.data.get('membership_id')
        reason = str(request.data.get('reason', '')).strip()
        if len(reason) < 8:
            return Response({'error': 'Provide a reason of at least 8 characters.'}, status=400)
        members = list(Membership.objects.select_for_update().filter(tenant=tenant, is_active=True).select_related('user').order_by('pk'))
        new_owner = next((item for item in members if str(item.pk) == str(membership_id)), None)
        if not new_owner:
            return Response({'error': 'Choose an active member of this company.'}, status=400)
        previous = [item for item in members if item.role == Membership.Role.OWNER and item.pk != new_owner.pk]
        if new_owner.role == Membership.Role.OWNER and not previous:
            return Response({'error': 'This member is already the owner.'}, status=409)
        for owner in previous:
            owner.role = Membership.Role.FINANCE
            owner.save(update_fields=['role'])
        new_owner.role = Membership.Role.OWNER
        new_owner.save(update_fields=['role'])
        audit(request, 'COMPANY_OWNERSHIP_TRANSFERRED', tenant, new_owner, reason=reason[:500], metadata={
            'new_owner_email': new_owner.user.email,
            'previous_owner_emails': [owner.user.email for owner in previous],
        })
        return Response({'owner': new_owner.user.email, 'previous_owners_demoted': len(previous)})


class CompanyMemberRecovery(NoStoreAuth, APIView):
    permission_classes = [IsAdminStaff]
    allowed_roles = [AdminStaff.Role.SUPER_ADMIN]

    @transaction.atomic
    def post(self, request, tenant_id, membership_id):
        tenant, member = _tenant_and_membership(tenant_id, membership_id, lock=True)
        reason = str(request.data.get('reason', '')).strip()
        if len(reason) < 8:
            return Response({'error': 'Provide a reason of at least 8 characters.'}, status=400)
        if not member.is_active or not member.user.is_active:
            return Response({'error': 'Restore member access before requesting account recovery.'}, status=409)
        user = member.user
        uid = urlsafe_base64_encode(force_bytes(user.pk))
        token = default_token_generator.make_token(user)
        from partners.services import frontend_secret_link, branding
        from django.conf import settings
        from django.core.mail import send_mail
        product = branding()['product_name']
        reset_url = frontend_secret_link('/reset-password', {'uid': uid, 'token': token})
        try:
            send_mail(
                f'Reset your {product} password',
                f'A password reset was requested for your {product} account.\n\nOpen this one-time link within 24 hours to choose a new password:\n{reset_url}\n\nIf you did not request this, you can ignore this email.',
                settings.DEFAULT_FROM_EMAIL, [user.email], fail_silently=False,
            )
        except Exception:
            return Response({'error': 'The recovery email could not be sent. Try again later.'}, status=503)
        audit(request, 'COMPANY_MEMBER_RECOVERY_REQUESTED', tenant, member, reason=reason[:500], metadata={'member_email': user.email})
        return Response({'detail': 'Account recovery instructions were sent.'})
