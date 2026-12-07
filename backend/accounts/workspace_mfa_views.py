import json
import logging
import re
import uuid
from collections.abc import Mapping
from datetime import timedelta
from urllib.parse import urlsplit

from django.conf import settings
from django.core.signing import BadSignature
from django.db import IntegrityError, transaction
from django.utils import timezone
from django.utils.crypto import constant_time_compare
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.utils import get_md5_hash_password
from webauthn import (
    base64url_to_bytes, generate_authentication_options, generate_registration_options,
    options_to_json, verify_authentication_response, verify_registration_response,
)
from webauthn.helpers import bytes_to_base64url
from webauthn.helpers.exceptions import WebAuthnException
from webauthn.helpers.structs import (
    AuthenticatorSelectionCriteria, PublicKeyCredentialDescriptor,
    ResidentKeyRequirement, UserVerificationRequirement,
)

from admin_console.models import AdminStaff
from admin_console.totp import decrypt_secret, encrypt_secret, generate_totp_secret, get_totp_uri, matching_totp_step
from audit.models import AuditLog
from tenants.models import Tenant
from .browser_sessions import NoStoreAuth, browser_requested, issue_browser_session
from .models import Membership, User, WorkspaceAuthChallenge, WorkspaceIdentity, WorkspaceMFAPolicy, WorkspacePasskey
from .workspace_mfa import (
    GOOGLE_MFA_COOKIE, GOOGLE_MFA_PATH, authenticated_pair, check_workspace_assurance, digest, new_challenge, recent_assurance,
    recovery_digest, replace_recovery_codes,
)

logger = logging.getLogger(__name__)


def invalid():
    return Response({"detail": "Verification failed or expired. Try again or restart sign-in."}, status=400)


def lock_user(user_id):
    user = User.objects.select_for_update().filter(pk=user_id, is_active=True).first()
    if user and not AdminStaff.objects.filter(user=user, is_active=True).exists():
        return user
    return None


def get_challenge(raw, purpose, browser):
    if not isinstance(raw, str) or not re.fullmatch(r"[A-Za-z0-9_-]{43}", raw):
        return None
    return WorkspaceAuthChallenge.objects.select_for_update().filter(
        token_hash=digest(raw.encode()), purpose=purpose, browser=browser,
        expires_at__gt=timezone.now(), used_at__isnull=True, attempts__lt=5,
    ).first()


def challenge_matches(challenge, user, identity):
    return bool(user and challenge.user_id == user.pk
                and constant_time_compare(challenge.credential_version, get_md5_hash_password(user.password))
                and challenge.generation == (identity.generation if identity else None))


def use_challenge(challenge):
    challenge.used_at = timezone.now()
    challenge.material = ""
    challenge.save(update_fields=["used_at", "material"])


def count_attempt(challenge):
    challenge.attempts += 1
    challenge.save(update_fields=["attempts"])


def passkey_origin(request):
    origin = request.headers.get("Origin", "")
    if not browser_requested(request) or origin != settings.FRONTEND_BASE_URL:
        raise PermissionDenied("Open passkey verification from the configured KriyoConnect sign-in page.")
    return origin


def credential_from(data):
    credential = data.get("credential")
    if not isinstance(credential, dict) or len(json.dumps(credential)) > 65536:
        return None
    return credential


def issue_identity(request, identity, method, *, browser, remember, new=False, rotate=False):
    codes = replace_recovery_codes(identity) if new or rotate else None
    payload = authenticated_pair(identity, method)
    if codes:
        payload["recovery_codes"] = codes
    logger.info("Workspace identity verified", extra={"actor_id": str(identity.pk), "method": method})
    response = Response(payload)
    return issue_browser_session(request, response, persistent=remember) if browser else response


def start_enrollment(user, identity, *, browser, remember, method, origin="", from_login=False):
    purpose = f"{'login' if from_login else 'account'}_{method}"
    if method == "totp":
        secret = generate_totp_secret()
        pending = new_challenge(purpose, user=user, identity=identity, browser=browser, remember=remember,
                                material=encrypt_secret(secret))
        return Response({"pending": pending, "secret": secret, "uri": get_totp_uri(secret, user.email, "KriyoConnect")})
    descriptors = [PublicKeyCredentialDescriptor(id=bytes(key.credential_id)) for key in identity.passkeys.all()] if identity else []
    options = generate_registration_options(
        rp_id=urlsplit(origin).hostname, rp_name="KriyoConnect", user_id=user.pk.bytes, user_name=user.email,
        exclude_credentials=descriptors, timeout=120000,
        authenticator_selection=AuthenticatorSelectionCriteria(
            resident_key=ResidentKeyRequirement.REQUIRED, user_verification=UserVerificationRequirement.REQUIRED,
        ),
    )
    pending = new_challenge(purpose, user=user, identity=identity, browser=True, remember=remember, origin=origin,
                            material=bytes_to_base64url(options.challenge))
    return Response({"pending": pending, "options": json.loads(options_to_json(options))})


def finish_enrollment(request, data, challenge, user, identity, method):
    count_attempt(challenge)
    if method == "totp":
        if identity and identity.totp_secret:
            return invalid()
        secret = decrypt_secret(challenge.material)
        step = matching_totp_step(secret, data.get("code"))
        if step is None:
            return invalid()
    else:
        credential = credential_from(data)
        if not credential or passkey_origin(request) != challenge.origin:
            return invalid()
        try:
            key = verify_registration_response(
                credential=credential, expected_challenge=base64url_to_bytes(challenge.material),
                expected_rp_id=urlsplit(challenge.origin).hostname, expected_origin=challenge.origin,
                require_user_verification=True,
            )
        except (WebAuthnException, TypeError, ValueError, KeyError):
            return invalid()
    created = identity is None
    try:
        with transaction.atomic():
            identity = identity or WorkspaceIdentity.objects.create(user=user)
            if method == "totp":
                identity.totp_secret, identity.totp_step = challenge.material, step
                identity.save(update_fields=["totp_secret", "totp_step"])
            else:
                if identity.passkeys.count() >= 10:
                    return Response({"detail": "Remove an older passkey before adding another."}, status=400)
                label = data.get("label")
                WorkspacePasskey.objects.create(
                    identity=identity, credential_hash=digest(key.credential_id), credential_id=key.credential_id,
                    public_key=key.credential_public_key, sign_count=key.sign_count,
                    label=(label.strip()[:80] if isinstance(label, str) else "") or "Passkey",
                )
    except IntegrityError:
        return invalid()
    use_challenge(challenge)
    return issue_identity(request, identity, method, browser=challenge.browser, remember=challenge.remember, new=created)


class WorkspaceVerificationBase(NoStoreAuth, APIView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "workspace_mfa"

    def data(self, request):
        if not isinstance(request.data, Mapping):
            raise ValidationError("Send an object with named fields.")
        return request.data


class WorkspaceVerification(WorkspaceVerificationBase):
    authentication_classes = []
    permission_classes = [AllowAny]

    @transaction.atomic
    def post(self, request, operation):
        data, browser = self.data(request), browser_requested(request)
        if operation == "google":
            if not browser:
                return invalid()
            try:
                payload = json.loads(request.get_signed_cookie(GOOGLE_MFA_COOKIE, salt=GOOGLE_MFA_COOKIE, max_age=300))
            except (KeyError, BadSignature, ValueError):
                return invalid()
            response = Response(payload)
            response.delete_cookie(GOOGLE_MFA_COOKIE, path=GOOGLE_MFA_PATH, samesite="Strict")
            return response
        if operation == "passkey/start":
            origin = passkey_origin(request)
            user = identity = None
            remember = data.get("remember") is True
            if data.get("pending"):
                first = get_challenge(data["pending"], "password", True)
                if not first:
                    return invalid()
                user = lock_user(first.user_id)
                identity = WorkspaceIdentity.objects.filter(user=user).first() if user else None
                if not identity or not challenge_matches(first, user, identity):
                    return invalid()
                remember = first.remember
            descriptors = [PublicKeyCredentialDescriptor(id=bytes(key.credential_id)) for key in identity.passkeys.all()] if identity else None
            options = generate_authentication_options(
                rp_id=urlsplit(origin).hostname, user_verification=UserVerificationRequirement.REQUIRED, timeout=120000,
                allow_credentials=descriptors,
            )
            pending = new_challenge("passkey", user=user, identity=identity, browser=True, origin=origin, remember=remember,
                                    material=bytes_to_base64url(options.challenge))
            return Response({"options": json.loads(options_to_json(options)), "pending": pending})
        if operation == "passkey/finish":
            return self.authenticate_passkey(request, data, browser)
        if operation in {"totp/finish", "register/finish"}:
            method = "totp" if operation == "totp/finish" else "registration"
            challenge = get_challenge(data.get("pending"), f"login_{method}", browser)
        else:
            challenge = get_challenge(data.get("pending"), "password", browser)
        if not challenge:
            return invalid()
        user = lock_user(challenge.user_id)
        identity = WorkspaceIdentity.objects.filter(user=user).first() if user else None
        if not challenge_matches(challenge, user, identity):
            return invalid()
        if operation in {"totp/finish", "register/finish"}:
            return finish_enrollment(request, data, challenge, user, identity, method)
        if operation in {"totp/start", "register/start"}:
            if identity:
                return invalid()
            if operation == "register/start":
                return start_enrollment(user, identity, browser=browser, remember=challenge.remember, method="registration",
                                        origin=passkey_origin(request), from_login=True)
            return start_enrollment(user, identity, browser=browser, remember=challenge.remember, method="totp", from_login=True)
        if operation != "verify" or not identity:
            return invalid()
        count_attempt(challenge)
        code = data.get("code")
        if not isinstance(code, str) or len(code) > 40:
            return invalid()
        if data.get("method") == "recovery":
            normalized = code.strip().replace("-", "").upper()
            if not re.fullmatch(r"[A-F0-9]{24}", normalized):
                return invalid()
            count = identity.recovery_codes.filter(digest=recovery_digest(user.pk, normalized), used_at__isnull=True).update(used_at=timezone.now())
            if not count:
                return invalid()
            method = "recovery"
        else:
            now = timezone.now()
            if identity.totp_retry_at and identity.totp_retry_at > now:
                return Response({"detail": "Too many authenticator attempts. Try again later or use another method."}, status=429)
            step = matching_totp_step(decrypt_secret(identity.totp_secret), code)
            if step is None or step <= identity.totp_step:
                if identity.totp_secret:
                    identity.totp_failures += 1
                    if identity.totp_failures >= 10:
                        identity.totp_retry_at = now + timedelta(minutes=10)
                        identity.totp_failures = 0
                    identity.save(update_fields=["totp_failures", "totp_retry_at"])
                return invalid()
            identity.totp_step = step
            identity.totp_failures, identity.totp_retry_at = 0, None
            identity.save(update_fields=["totp_step", "totp_failures", "totp_retry_at"])
            method = "totp"
        use_challenge(challenge)
        return issue_identity(request, identity, method, browser=browser, remember=challenge.remember)

    def authenticate_passkey(self, request, data, browser):
        origin = passkey_origin(request)
        challenge = get_challenge(data.get("pending"), "passkey", browser)
        credential = credential_from(data)
        if not challenge or challenge.origin != origin or not credential:
            return invalid()
        count_attempt(challenge)
        try:
            raw_id = base64url_to_bytes(credential["id"])
        except (KeyError, TypeError, ValueError):
            return invalid()
        key_id = digest(raw_id)
        user_id = WorkspacePasskey.objects.filter(credential_hash=key_id).values_list("identity_id", flat=True).first()
        user = lock_user(user_id) if user_id else None
        if not user:
            return invalid()
        key = WorkspacePasskey.objects.select_related("identity").filter(credential_hash=key_id, identity_id=user.pk).first()
        if not key or (challenge.user_id and not challenge_matches(challenge, user, key.identity)):
            return invalid()
        try:
            user_handle = (credential.get("response") or {}).get("userHandle")
            if (user_handle is None and not challenge.user_id) or (user_handle is not None and base64url_to_bytes(user_handle) != user.pk.bytes):
                return invalid()
            verified = verify_authentication_response(
                credential=credential, expected_challenge=base64url_to_bytes(challenge.material),
                expected_rp_id=urlsplit(origin).hostname, expected_origin=origin, credential_public_key=bytes(key.public_key),
                credential_current_sign_count=key.sign_count, require_user_verification=True,
            )
        except (WebAuthnException, AttributeError, TypeError, ValueError, KeyError):
            return invalid()
        key.sign_count, key.last_used_at = verified.new_sign_count, timezone.now()
        key.save(update_fields=["sign_count", "last_used_at"])
        use_challenge(challenge)
        return issue_identity(request, key.identity, "passkey", browser=True, remember=challenge.remember)


class WorkspaceSecurity(WorkspaceVerificationBase):
    permission_classes = [IsAuthenticated]

    def selected_membership(self, request):
        workspace = request.headers.get("X-Workspace", "")
        return Membership.objects.select_related("tenant").filter(
            user=request.user, is_active=True, tenant__workspace_key=workspace, tenant__is_deleted=False,
        ).first()

    def get(self, request):
        if AdminStaff.objects.filter(user=request.user, is_active=True).exists():
            raise PermissionDenied("Manage platform staff MFA in the administrator console.")
        identity = WorkspaceIdentity.objects.filter(user=request.user).first()
        membership = self.selected_membership(request)
        return Response({
            "authenticator": bool(identity and identity.totp_secret),
            "passkeys": list(identity.passkeys.values("id", "label", "created_at", "last_used_at")) if identity else [],
            "recovery_remaining": identity.recovery_codes.filter(used_at__isnull=True).count() if identity else 0,
            "required": bool(membership and WorkspaceMFAPolicy.objects.filter(tenant=membership.tenant, required=True).exists()),
            "can_manage_policy": bool(membership and membership.role == Membership.Role.OWNER),
            "recent": recent_assurance(request.auth),
        })

    @transaction.atomic
    def post(self, request, operation):
        data = self.data(request)
        if not browser_requested(request):
            raise PermissionDenied("Manage sign-in methods from the KriyoConnect workspace.")
        user = lock_user(request.user.pk)
        if not user:
            raise PermissionDenied("Workspace identity settings are unavailable for this account.")
        check_workspace_assurance(request.auth, user)
        identity = WorkspaceIdentity.objects.filter(user=user).first()
        if identity and not recent_assurance(request.auth):
            raise PermissionDenied("Sign in again before changing your security settings.")
        remember = request.auth.get("browser_persistent") is True
        if operation.endswith("/start"):
            if not identity:
                password = data.get("password")
                if not isinstance(password, str) or len(password) > 1024 or not user.check_password(password):
                    return Response({"detail": "Enter your current password to enroll."}, status=400)
            if operation == "totp/start" and not (identity and identity.totp_secret):
                return start_enrollment(user, identity, browser=True, remember=remember, method="totp")
            if operation == "register/start":
                return start_enrollment(user, identity, browser=True, remember=remember, method="registration",
                                        origin=passkey_origin(request))
        if operation in {"totp/finish", "register/finish"}:
            method = "totp" if operation == "totp/finish" else "registration"
            challenge = get_challenge(data.get("pending"), f"account_{method}", True)
            if not challenge or not challenge_matches(challenge, user, identity):
                return invalid()
            return finish_enrollment(request, data, challenge, user, identity, method)
        if not identity:
            raise PermissionDenied("Enroll a sign-in method first.")
        if operation == "policy":
            return self.update_policy(request, data)
        if operation == "recovery":
            return Response({"recovery_codes": replace_recovery_codes(identity)})
        if operation == "passkey/remove":
            key_id = data.get("id")
            if type(key_id) is not int or not 0 < key_id < 2 ** 63:
                return invalid()
            if not identity.totp_secret and identity.passkeys.count() <= 1:
                raise ValidationError("Add another sign-in method before removing your last passkey.")
            removed, _ = identity.passkeys.filter(pk=key_id).delete()
            if not removed:
                return invalid()
        elif operation == "totp/remove" and identity.totp_secret and identity.passkeys.exists():
            identity.totp_secret, identity.totp_step = "", -1
            identity.totp_failures, identity.totp_retry_at = 0, None
        else:
            raise ValidationError("Add another sign-in method before removing your authenticator.")
        identity.generation = uuid.uuid4()
        identity.save(update_fields=["generation", "totp_secret", "totp_step", "totp_failures", "totp_retry_at"])
        return issue_identity(request, identity, request.auth.get("workspace_method"), browser=True, remember=remember)

    def update_policy(self, request, data):
        membership = self.selected_membership(request)
        if not membership or membership.role != Membership.Role.OWNER:
            raise PermissionDenied("Only a workspace owner can change this policy.")
        if request.auth.get("workspace_method") == "recovery":
            raise PermissionDenied("Verify with an authenticator or passkey before changing this policy.")
        required = data.get("required")
        if type(required) is not bool:
            raise ValidationError("Choose whether to require MFA.")
        tenant = Tenant.objects.select_for_update().get(pk=membership.tenant_id)
        WorkspaceMFAPolicy.objects.update_or_create(tenant=tenant, defaults={"required": required})
        AuditLog.objects.create(tenant=tenant, actor=request.user, action="WORKSPACE_MFA_POLICY_CHANGED",
                                object_type="Tenant", object_id=str(tenant.pk), metadata={"required": required})
        return Response({"required": required})
