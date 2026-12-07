import logging
from django.contrib.auth.models import update_last_login
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.throttling import ScopedRateThrottle
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer, TokenObtainSerializer
from rest_framework_simplejwt.settings import api_settings
from rest_framework_simplejwt.views import TokenObtainPairView
from admin_console.models import AdminStaff
from admin_console.auth import login_for_staff
from partners.authentication import CredentialRefreshToken
from accounts.browser_sessions import NoStoreAuth, browser_requested, issue_browser_session
from accounts.workspace_mfa import needs_workspace_mfa, password_challenge

logger = logging.getLogger(__name__)


class UnifiedLoginSerializer(TokenObtainPairSerializer):
    """Issue the ordinary JWT and tell the client which signed-in surface to open."""

    def validate(self, attrs):
        try:
            TokenObtainSerializer.validate(self, attrs)
        except AuthenticationFailed:
            logger.info("Sign-in failed")
            raise
        staff = AdminStaff.objects.filter(user=self.user, is_active=True).first()
        if staff:
            data = login_for_staff(staff)
        elif needs_workspace_mfa(self.user):
            data = password_challenge(
                self.user, browser=self.context["view"].browser, remember=self.context["request"].data.get("remember") is True,
            )
        else:
            refresh = CredentialRefreshToken.for_user(self.user)
            data = {"access": str(refresh.access_token), "refresh": str(refresh)}
            if api_settings.UPDATE_LAST_LOGIN:
                update_last_login(None, self.user)
            logger.info("Workspace identity verified", extra={"actor_id": str(self.user.pk)})
        data["account_type"] = "ADMIN" if staff else "WORKSPACE"
        if staff:
            data['admin_role'] = staff.role
        return data


class UnifiedLoginView(NoStoreAuth, TokenObtainPairView):
    serializer_class = UnifiedLoginSerializer
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "admin_login"

    def post(self, request, *args, **kwargs):
        self.browser = browser_requested(request)
        response = super().post(request, *args, **kwargs)
        return issue_browser_session(request, response) if self.browser else response
