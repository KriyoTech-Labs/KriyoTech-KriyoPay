"""Browser transport for the existing Simple JWT login and refresh endpoints."""
from datetime import timedelta
from urllib.parse import urlsplit

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from django.utils.cache import add_never_cache_headers
from rest_framework.exceptions import AuthenticationFailed, PermissionDenied
from rest_framework.response import Response
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.settings import api_settings
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken
from rest_framework_simplejwt.tokens import RefreshToken, UntypedToken
from rest_framework_simplejwt.views import TokenBlacklistView, TokenRefreshView

COOKIE = "kriyo_browser_session"
COOKIE_PATH = "/api/v1/auth/"
SESSION_HEADER = "X-Kriyo-Browser-Session"
ACCESS_WINDOW = timedelta(minutes=10)
IDLE_WINDOW = timedelta(hours=2)


def browser_requested(request):
    if request.headers.get(SESSION_HEADER) != "1":
        return False
    origin = request.headers.get("Origin", "")
    host_origin = f"{request.scheme}://{request.get_host()}"
    configured = {host_origin, settings.FRONTEND_BASE_URL}
    try:
        parsed = urlsplit(origin)
    except ValueError:
        raise PermissionDenied("Open sign-in from the KriyoConnect workspace.") from None
    local = settings.DEBUG and parsed.scheme == "http" and parsed.netloc in {
        "localhost:3000", "localhost:3002", "127.0.0.1:3000", "127.0.0.1:3002",
    } and not (parsed.path or parsed.query or parsed.fragment)
    if not origin or (origin not in configured and not local) or (parsed.scheme != "https" and not local):
        raise PermissionDenied("Open sign-in from the KriyoConnect workspace.")
    return True


def set_refresh_cookie(response, request, token, *, secure=None):
    remaining = max(1, token["exp"] - int(timezone.now().timestamp()))
    response.set_cookie(COOKIE, str(token), path=COOKIE_PATH, httponly=True, samesite="Lax",
                        secure=request.headers.get("Origin", "").startswith("https://") if secure is None else secure,
                        max_age=remaining if token.get("browser_persistent") else None)


def browser_access(token):
    access = token.access_token
    access.set_exp(lifetime=ACCESS_WINDOW)
    access["exp"] = min(access["exp"], token["browser_until"])
    return str(access)


@transaction.atomic
def issue_browser_session(request, response, *, persistent=None, secure=None):
    """Keep the first outstanding token as the stable revocation record."""
    if not response.data.get("refresh"):
        revoke_browser_session(request)
        return response
    revoke_browser_session(request)
    token = RefreshToken(response.data.pop("refresh"))
    persistent = request.data.get("remember") is True if persistent is None else persistent
    limit = api_settings.REFRESH_TOKEN_LIFETIME if persistent else min(api_settings.REFRESH_TOKEN_LIFETIME, timedelta(hours=12))
    token["browser_until"] = int((timezone.now() + limit).timestamp())
    token["browser_persistent"] = persistent
    token["browser_sid"] = token[api_settings.JTI_CLAIM]
    OutstandingToken.objects.filter(jti=token["browser_sid"]).update(
        expires_at=timezone.now() + limit,
    )
    token.set_jti()
    token.set_exp(lifetime=limit if persistent else min(limit, IDLE_WINDOW))
    token.outstand()
    response.data.update(access=browser_access(token), browser_session=True)
    set_refresh_cookie(response, request, token, secure=secure)
    return response


class NoStoreAuth:
    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        add_never_cache_headers(response)
        response["Referrer-Policy"] = "no-referrer"
        return response


def browser_anchor(request):
    try:
        raw = request.COOKIES.get(COOKIE, "")
        claims = UntypedToken(raw)
        if claims.get(api_settings.TOKEN_TYPE_CLAIM) != "refresh" or not claims.get("browser_sid"):
            raise TokenError()
        anchor = OutstandingToken.objects.select_for_update().filter(
            jti=claims["browser_sid"], user_id=claims[api_settings.USER_ID_CLAIM], expires_at__gt=timezone.now(),
        ).first()
        if not anchor or BlacklistedToken.objects.filter(token=anchor).exists():
            raise TokenError()
        return raw, anchor
    except (TokenError, KeyError, ValueError):
        raise AuthenticationFailed("Your session expired. Sign in again.") from None


def revoke_browser_session(request):
    try:
        raw, anchor = browser_anchor(request)
    except AuthenticationFailed:
        return None
    BlacklistedToken.objects.get_or_create(token=anchor)
    try:
        RefreshToken(raw).blacklist()
    except TokenError:
        pass
    return anchor


class SessionRefreshView(NoStoreAuth, TokenRefreshView):
    @transaction.atomic
    def post(self, request, *args, **kwargs):
        if not browser_requested(request):
            return super().post(request, *args, **kwargs)
        from partners.authentication import check_binding, check_credentials
        from accounts.workspace_mfa import check_workspace_assurance
        raw, anchor = browser_anchor(request)
        try:
            token = RefreshToken(raw)
            check_binding(token)
            check_credentials(token, anchor.user)
            check_workspace_assurance(token, anchor.user)
        except TokenError:
            raise AuthenticationFailed("Your session expired. Sign in again.") from None
        if token.get("admin_staff_id"):
            from admin_console.mfa import verified_session
            from admin_console.models import AdminStaff
            staff = AdminStaff.objects.select_related("user").filter(user_id=anchor.user_id, is_active=True).first()
            if not staff or not verified_session(staff, token):
                raise AuthenticationFailed("Verify your sign-in again.")
        remaining = token["browser_until"] - int(timezone.now().timestamp())
        if remaining <= 0:
            raise AuthenticationFailed("Your session expired. Sign in again.")
        token.blacklist()
        token.set_jti()
        token.set_iat()
        token.set_exp(lifetime=min(timedelta(seconds=remaining), api_settings.REFRESH_TOKEN_LIFETIME
                                  if token["browser_persistent"] else IDLE_WINDOW))
        token.outstand()
        response = Response({"access": browser_access(token), "browser_session": True})
        set_refresh_cookie(response, request, token)
        return response


class SessionLogoutView(NoStoreAuth, TokenBlacklistView):
    @transaction.atomic
    def post(self, request, *args, **kwargs):
        if not browser_requested(request):
            return super().post(request, *args, **kwargs)
        response = Response(status=204)
        anchor = revoke_browser_session(request)
        if anchor:
            from admin_console.models import AdminAuditLog, AdminStaff
            staff = AdminStaff.objects.filter(user_id=anchor.user_id, is_active=True).first()
            if staff:
                AdminAuditLog.objects.create(actor_id=anchor.user_id, actor_role=staff.role, action="ADMIN_LOGOUT")
        response.delete_cookie(COOKIE, path=COOKIE_PATH, samesite="Lax")
        return response
