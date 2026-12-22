"""Create repeatable synthetic data and optionally issue a sandbox API key."""

import secrets

from django.conf import settings
from django.contrib.auth.hashers import make_password
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from accounts.models import Membership, User
from fleet.models import FleetCustomer
from phase3.models import TenantAPIKey
from tenants.models import Tenant, default_branch_for


WORKSPACE_KEY = 'kriyoconnect-sandbox-demo'
OWNER_EMAIL = 'owner@sandbox.kriyoconnect.local'


class Command(BaseCommand):
    help = 'Create the synthetic sandbox workspace and optionally issue a scoped API key'

    def add_arguments(self, parser):
        parser.add_argument('--issue-key', action='store_true', help='Create and print one sandbox API key')

    @transaction.atomic
    def handle(self, *args, **options):
        if getattr(settings, 'KRIYOCONNECT_ENVIRONMENT', 'live') != 'sandbox':
            raise CommandError('seed_sandbox is only available when KRIYOCONNECT_ENVIRONMENT=sandbox')

        tenant, created = Tenant.objects.get_or_create(
            workspace_key=WORKSPACE_KEY,
            defaults={'name': 'KriyoConnect Sandbox Demo', 'settings': {'sandbox_demo': True, 'synthetic_data': True}},
        )
        if not created and not (tenant.settings or {}).get('sandbox_demo'):
            raise CommandError(f'Workspace key {WORKSPACE_KEY} is already used by a non-sandbox tenant.')
        tenant.name = 'KriyoConnect Sandbox Demo'
        tenant.is_deleted = False
        tenant.deleted_at = None
        tenant.settings = {**(tenant.settings or {}), 'sandbox_demo': True, 'synthetic_data': True}
        tenant.save(update_fields=['name', 'is_deleted', 'deleted_at', 'settings'])

        owner = User.objects.filter(email=OWNER_EMAIL).first()
        password = None
        if owner is None:
            password = secrets.token_urlsafe(24)
            owner = User.objects.create_user(
                email=OWNER_EMAIL,
                username=OWNER_EMAIL,
                password=password,
                first_name='Sandbox',
                last_name='Owner',
            )
        elif not Membership.objects.filter(tenant=tenant, user=owner).exists():
            raise CommandError(f'Reserved sandbox owner {OWNER_EMAIL} already exists outside this workspace.')

        membership, _ = Membership.objects.get_or_create(
            tenant=tenant, user=owner, defaults={'role': Membership.Role.OWNER}
        )
        if membership.role != Membership.Role.OWNER or not membership.is_active:
            membership.role = Membership.Role.OWNER
            membership.is_active = True
            membership.save(update_fields=['role', 'is_active'])
        branch = default_branch_for(tenant.id)
        branch.name = 'Sandbox Operations'
        branch.active = True
        branch.save(update_fields=['name', 'active'])

        customer, _ = FleetCustomer.objects.get_or_create(
            tenant=tenant,
            name='Northstar Demo Retail',
            defaults={
                'branch': branch,
                'contact_name': 'Sandbox Contact',
                'email': 'receiving@northstar.demo.invalid',
                'phone': '+919000000000',
                'billing_address': '100 Synthetic Avenue, Bengaluru, Karnataka',
                'notes': 'Synthetic sandbox fixture. No real customer or contact.',
            },
        )

        self.stdout.write(self.style.SUCCESS(f'Sandbox workspace ready: {tenant.workspace_key}'))
        self.stdout.write(f'Customer: {customer.id} · {customer.name}')
        if password:
            self.stdout.write(self.style.WARNING(f'Owner login: {OWNER_EMAIL} · one-time password: {password}'))

        if options['issue_key']:
            prefix = 'kp_sandbox_' + secrets.token_hex(6)
            token = prefix + '_' + secrets.token_urlsafe(32)
            key = TenantAPIKey.objects.create(
                tenant=tenant,
                name='Sandbox transport API',
                prefix=prefix,
                secret_hash=make_password(token),
                scopes=['transport_orders:read', 'transport_orders:write'],
                created_by=owner,
            )
            self.stdout.write(self.style.WARNING(f'Sandbox API token (shown once, id {key.id}): {token}'))
