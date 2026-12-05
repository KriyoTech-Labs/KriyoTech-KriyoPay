"""Account assurance shared by every workspace JWT entry point."""
import hashlib
import secrets
from datetime import timedelta

from django.utils import timezone
from django.utils.crypto import salted_hmac
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.utils import get_md5_hash_password

from .models import WorkspaceAuthChallenge, WorkspaceIdentity, WorkspaceMFAPolicy, WorkspaceRecoveryCode

CHALLENGE_LIFETIME = timedelta(minutes=5)
RECENT_AUTH_SECONDS = 600
GOOGLE_MFA_COOKIE = "kriyo_google_mfa"
GOOGLE_MFA_PATH = "/api/v1/auth/mfa/google"


def digest(value):
    return hashlib.sha256(value).hexdigest()


def tenant_requires_mfa(user):
    return WorkspaceMFAPolicy.objects.filter(
        required=True, tenant__is_deleted=False,
        tenant__memberships__user=user, tenant__memberships__is_active=True,
    ).exists()


def needs_workspace_mfa(user):
    return WorkspaceIdentity.objects.filter(user=user).exists() or tenant_requires_mfa(user)


def check_workspace_assurance(token, user):
    if token.get("admin_staff_id"):
        from admin_console.mfa import current_staff_session, verified_session
        from admin_console.models import AdminStaff
        staff = AdminStaff.objects.select_related("user").filter(user=user, is_active=True).first()
        if not staff or not current_staff_session(staff, token):
            raise AuthenticationFailed("This admin session was revoked. Sign in again.")
        if verified_session(staff, token):
            return
    generation = WorkspaceIdentity.objects.filter(user=user).values_list("generation", flat=True).first()
    if generation and token.get("workspace_mfa") == str(generation):
        return
    if generation or token.get("workspace_mfa") or tenant_requires_mfa(user):
        raise AuthenticationFailed("Sign in again to verify your identity.", code="workspace_mfa_required")


def recent_assurance(token):
    verified_at = token.get("workspace_mfa_at") if token else None
    return type(verified_at) is int and 0 <= timezone.now().timestamp() - verified_at < RECENT_AUTH_SECONDS


def new_challenge(purpose, *, user=None, identity=None, browser=False, remember=False, origin="", material=""):
    raw = secrets.token_urlsafe(32)
    now = timezone.now()
    WorkspaceAuthChallenge.objects.filter(expires_at__lt=now - timedelta(days=1)).delete()
    WorkspaceAuthChallenge.objects.create(
        user=user, purpose=purpose, token_hash=digest(raw.encode()), generation=identity.generation if identity else None,
        credential_version=get_md5_hash_password(user.password) if user else "",
        browser=browser, remember=remember, origin=origin, material=material, expires_at=now + CHALLENGE_LIFETIME,
    )
    return raw


def password_challenge(user, *, browser, remember):
    identity = WorkspaceIdentity.objects.filter(user=user).first()
    return {
        "workspace_mfa_required": True,
        "workspace_mfa_setup": identity is None,
        "authenticator": bool(identity and identity.totp_secret),
        "passkey": bool(identity and identity.passkeys.exists()),
        "pending": new_challenge("password", user=user, identity=identity, browser=browser, remember=remember),
    }


def authenticated_pair(identity, method):
    from partners.authentication import CredentialRefreshToken

    refresh = CredentialRefreshToken.for_user(identity.user)
    refresh["workspace_mfa"] = str(identity.generation)
    refresh["workspace_mfa_at"] = int(timezone.now().timestamp())
    refresh["workspace_method"] = method
    return {"access": str(refresh.access_token), "refresh": str(refresh), "account_type": "WORKSPACE"}


def recovery_digest(user_id, code):
    return salted_hmac("workspace-recovery-code", f"{user_id}:{code}", algorithm="sha256").hexdigest()


def replace_recovery_codes(identity):
    codes = [secrets.token_hex(12).upper() for _ in range(10)]
    identity.recovery_codes.all().delete()
    WorkspaceRecoveryCode.objects.bulk_create([
        WorkspaceRecoveryCode(identity=identity, digest=recovery_digest(identity.pk, code)) for code in codes
    ])
    return ["-".join(code[i:i + 6] for i in range(0, len(code), 6)) for code in codes]
