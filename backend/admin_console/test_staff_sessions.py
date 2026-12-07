import pytest
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import AccessToken

from accounts.models import User
from .mfa import verified_tokens
from .models import AdminAuditLog, AdminStaff
from .test_helpers import authenticate_staff
from .totp import get_totp_token


@pytest.fixture
def staff_directory(db):
    super_user = User.objects.create_user(username="directory-super", email="directory-super@example.test")
    super_admin = AdminStaff.objects.create(user=super_user, role=AdminStaff.Role.SUPER_ADMIN)
    admin = APIClient()
    authenticate_staff(admin, super_admin)
    support_user = User.objects.create_user(username="directory-support", email="directory-support@example.test",
                                            password="directory-test-password-91")
    support = AdminStaff.objects.create(user=support_user, role=AdminStaff.Role.SUPPORT)
    return admin, super_admin, support


def test_staff_directory_lists_verified_admin_login_and_mfa_status(staff_directory):
    admin, super_admin, support = staff_directory
    support.user.last_login = timezone.now()
    support.user.save(update_fields=["last_login"])
    AdminAuditLog.objects.create(actor=super_admin.user, actor_role=super_admin.role, action="ADMIN_LOGIN_SUCCEEDED_MFA")
    response = admin.get("/api/v1/admin/staff")
    assert response.status_code == 200
    assert "no-store" in response["Cache-Control"]
    rows = {row["id"]: row for row in response.data}
    assert rows[super_admin.pk]["mfa_enabled"] is True
    assert rows[super_admin.pk]["last_login"] is not None
    assert rows[super_admin.pk]["is_current"] is True
    assert rows[support.pk]["role"] == AdminStaff.Role.SUPPORT
    assert rows[support.pk]["last_login"] is None
    assert rows[support.pk]["mfa_enabled"] is False
    support_client = APIClient()
    authenticate_staff(support_client, support)
    assert support_client.get("/api/v1/admin/staff").status_code == 403
    assert support_client.post(f"/api/v1/admin/staff/{super_admin.pk}/sessions/revoke").status_code == 403


def test_revocation_blocks_existing_browser_and_bearer_sessions(staff_directory):
    admin, super_admin, support = staff_directory
    browser = APIClient()
    headers = {"secure": True, "HTTP_ORIGIN": "https://testserver", "HTTP_X_KRIYO_BROWSER_SESSION": "1"}
    login = browser.post("/api/v1/admin/auth/login", {"email": support.user.email, "password": "directory-test-password-91"}, format="json", **headers)
    challenge = {"mfa_pending_token": login.data["mfa_pending_token"]}
    secret = browser.post("/api/v1/admin/auth/mfa/setup", challenge, format="json", **headers).data["secret"]
    issued = browser.post("/api/v1/admin/auth/mfa/enable", {**challenge, "code": get_totp_token(secret)}, format="json", **headers)
    assert issued.status_code == 200, issued.data
    assert browser.get("/api/v1/admin/auth/me", HTTP_AUTHORIZATION=f"Bearer {issued.data['access']}").status_code == 200
    support.refresh_from_db()
    bearer = verified_tokens(support)
    old_access = AccessToken(bearer["access"])
    del old_access["admin_session_version"]
    assert APIClient().get("/api/v1/admin/auth/me", HTTP_AUTHORIZATION=f"Bearer {old_access}").status_code == 200

    assert admin.post(f"/api/v1/admin/staff/{support.pk}/sessions/revoke").status_code == 204
    for token in (issued.data["access"], bearer["access"], str(old_access)):
        assert APIClient().get("/api/v1/admin/auth/me", HTTP_AUTHORIZATION=f"Bearer {token}").status_code == 401
    assert APIClient().post("/api/v1/auth/refresh", {"refresh": bearer["refresh"]}, format="json").status_code == 401
    assert browser.post("/api/v1/auth/refresh", {}, format="json", **headers).status_code == 401
    assert admin.get("/api/v1/admin/auth/me").status_code == 200
    record = AdminAuditLog.objects.get(action="ADMIN_SESSIONS_REVOKED")
    assert record.actor_id == super_admin.user_id and record.object_id == str(support.pk)

    pending = browser.post("/api/v1/admin/auth/login", {"email": support.user.email, "password": "directory-test-password-91"}, format="json", **headers)
    new_login = browser.post("/api/v1/admin/auth/mfa/verify", {
        "mfa_pending_token": pending.data["mfa_pending_token"],
        "code": get_totp_token(secret, for_time=support.mfa_last_verified_at.timestamp() + 30),
    }, format="json", **headers)
    assert new_login.status_code == 200
    assert browser.get("/api/v1/admin/auth/me", HTTP_AUTHORIZATION=f"Bearer {new_login.data['access']}").status_code == 200
