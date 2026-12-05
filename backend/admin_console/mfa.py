"""Shared staff MFA policy and JWT assurance, independent of login surface."""
from django.utils import timezone
from django.utils.crypto import constant_time_compare, salted_hmac
from partners.authentication import CredentialRefreshToken

from .models import AdminStaff
from .totp import decrypt_secret


MFA_SESSION_SECONDS = 24 * 60 * 60


def requires_mfa(staff):
    """Require MFA for all admin staff roles."""
    # Always require MFA for admin staff - mfa_enforced defaults to True for new staff
    # Existing staff will be migrated to have mfa_enforced=True
    return True


def credential_fingerprint(staff):
    credentials = f"{staff.user.password}:{decrypt_secret(staff.mfa_secret)}"
    if staff.session_version:
        credentials = f"{credentials}:{staff.session_version}"
    return salted_hmac("kriyopay.admin.mfa.credentials",
                       credentials, algorithm="sha256").hexdigest()


def current_staff_session(staff, token):
    version = token.get("admin_session_version", 0)
    return (token.get("admin_staff_id") == str(staff.pk)
            and type(version) is int and version == staff.session_version)


def verified_session(staff, token):
    if not token or not hasattr(token, "get") or not staff.mfa_enabled or not decrypt_secret(staff.mfa_secret):
        return False
    verified_at = token.get("admin_mfa_at")
    if type(verified_at) is not int or not 0 <= timezone.now().timestamp() - verified_at < MFA_SESSION_SECONDS:
        return False
    return (current_staff_session(staff, token)
            and constant_time_compare(str(token.get("admin_mfa_credentials", "")), credential_fingerprint(staff)))


def verified_tokens(staff):
    """Call only after successful MFA; refresh retains the original assurance time."""
    refresh = CredentialRefreshToken.for_user(staff.user)
    refresh["admin_staff_id"] = str(staff.pk)
    refresh["admin_session_version"] = staff.session_version
    refresh["admin_mfa_at"] = int(timezone.now().timestamp())
    refresh["admin_mfa_credentials"] = credential_fingerprint(staff)
    return {"access": str(refresh.access_token), "refresh": str(refresh),
            "role": staff.role, "mfa_required": False, "mfa_verified": True}
