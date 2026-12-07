"""Reject retired reseller sessions without changing existing KriyoConnect logins."""
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.serializers import TokenRefreshSerializer, TokenBlacklistSerializer
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.utils import get_md5_hash_password
from django.utils.crypto import constant_time_compare


def check_binding(token):
    if token.get("partner_schema", "public") != "public" or token.get("product_instance"):
        raise AuthenticationFailed("This retired product session cannot access KriyoConnect. Sign in again.")

class CredentialRefreshToken(RefreshToken):
    @classmethod
    def for_user(cls, user):
        token = super().for_user(user)
        token["credential_version"] = get_md5_hash_password(user.password)
        return token


def check_credentials(token, user):
    if not user or not user.is_active:
        raise AuthenticationFailed("Your session expired. Sign in again.")
    version = token.get("credential_version")
    if version is not None and not constant_time_compare(version, get_md5_hash_password(user.password)):
        raise AuthenticationFailed("Your session expired. Sign in again.")


class KriyoPayJWTAuthentication(JWTAuthentication):
    def get_validated_token(self, raw_token):
        token = super().get_validated_token(raw_token)
        check_binding(token)
        return token

    def get_user(self, validated_token):
        from accounts.workspace_mfa import check_workspace_assurance
        user = super().get_user(validated_token)
        check_credentials(validated_token, user)
        check_workspace_assurance(validated_token, user)
        sid = validated_token.get("browser_sid")
        if sid and BlacklistedToken.objects.filter(token__jti=sid).exists():
            raise AuthenticationFailed("Your session expired. Sign in again.")
        return user


class KriyoPayTokenRefreshSerializer(TokenRefreshSerializer):
    def validate(self, attrs):
        from django.contrib.auth import get_user_model
        from rest_framework_simplejwt.settings import api_settings
        token = self.token_class(attrs["refresh"])
        check_binding(token)
        if token.get("browser_sid"):
            raise AuthenticationFailed("Use the browser session endpoint to renew this session.")
        user = get_user_model().objects.filter(**{api_settings.USER_ID_FIELD: token.get(api_settings.USER_ID_CLAIM)}).first()
        check_credentials(token, user)
        from accounts.workspace_mfa import check_workspace_assurance
        check_workspace_assurance(token, user)
        return super().validate(attrs)


class KriyoPayTokenBlacklistSerializer(TokenBlacklistSerializer):
    def validate(self, attrs):
        token = self.token_class(attrs["refresh"])
        check_binding(token)
        if token.get("browser_sid"):
            raise AuthenticationFailed("Use the browser session endpoint to sign out.")
        return super().validate(attrs)
