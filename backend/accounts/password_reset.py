import logging

from django.conf import settings
from django.contrib.auth import get_user_model, password_validation
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError
from django.core.mail import send_mail
from django.db import transaction
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken
from django.utils import timezone
from accounts.browser_sessions import NoStoreAuth

logger = logging.getLogger(__name__)


class PasswordResetRequest(NoStoreAuth, APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'password_reset'

    def post(self, request):
        email = request.data.get("email", "") if isinstance(request.data, dict) else ""
        email = email.strip() if isinstance(email, str) and len(email) <= 254 else ""
        user = get_user_model().objects.filter(email__iexact=email, is_active=True).first() if email else None
        if user:
            uid = urlsafe_base64_encode(force_bytes(user.pk))
            token = default_token_generator.make_token(user)
            from partners.services import frontend_secret_link, branding
            reset_url = frontend_secret_link("/reset-password", {"uid": uid, "token": token})
            product = branding()["product_name"]
            try:
                send_mail(
                    f'Reset your {product} password',
                    f'A password reset was requested for your {product} account.\n\nOpen this one-time link within 24 hours to choose a new password:\n{reset_url}\n\nIf you did not request this, you can ignore this email.',
                    settings.DEFAULT_FROM_EMAIL,
                    [user.email],
                    fail_silently=False,
                )
            except Exception:
                # Do not disclose whether an account exists or expose reset tokens in API errors.
                pass
        logger.info("Password recovery requested")
        return Response({"detail": "If an account exists for this email address, password reset instructions will be sent."})


class PasswordResetConfirm(NoStoreAuth, APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'password_reset'

    @transaction.atomic
    def post(self, request):
        if not isinstance(request.data, dict):
            return Response({"error": "A valid reset link and new password are required."}, status=400)
        uid, token, password = request.data.get("uid"), request.data.get("token"), request.data.get("new_password")
        if not all(isinstance(value, str) and 0 < len(value) <= limit
                   for value, limit in ((uid, 128), (token, 256), (password, 1024))):
            return Response({"error": "A valid reset link and new password are required."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            user_id = force_str(urlsafe_base64_decode(uid))
            user = get_user_model().objects.select_for_update().get(pk=user_id, is_active=True)
        except (TypeError, ValueError, OverflowError, ValidationError, get_user_model().DoesNotExist):
            return Response({"error": "This reset link is invalid or has expired."}, status=status.HTTP_400_BAD_REQUEST)
        if not default_token_generator.check_token(user, token):
            return Response({'error': 'This reset link is invalid or has expired.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            password_validation.validate_password(password, user)
        except ValidationError as error:
            return Response({'error': ' '.join(error.messages)}, status=status.HTTP_400_BAD_REQUEST)
        user.set_password(password)
        user.save(update_fields=["password"])
        tokens = OutstandingToken.objects.filter(user=user, expires_at__gt=timezone.now()).values_list("pk", flat=True)
        BlacklistedToken.objects.bulk_create([BlacklistedToken(token_id=pk) for pk in tokens], ignore_conflicts=True)
        from admin_console.models import AdminAuditLog, AdminStaff
        staff = AdminStaff.objects.filter(user=user, is_active=True).first()
        if staff:
            AdminAuditLog.objects.create(actor=user, actor_role=staff.role, action="ADMIN_PASSWORD_RESET", object_type="User", object_id=str(user.pk))
        transaction.on_commit(lambda: logger.info("Password reset completed", extra={"actor_id": str(user.pk)}))
        return Response({"detail": "Password reset successful. You can now sign in with your new password."})
