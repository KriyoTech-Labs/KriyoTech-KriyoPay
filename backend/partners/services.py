"""Compatibility helpers for KriyoConnect customer links and existing message callers."""
from urllib.parse import urlencode

from django.conf import settings
from .instance import product_name


def frontend_link(path, params=None):
    return settings.FRONTEND_BASE_URL + path + ('?' + urlencode(params) if params else '')


def frontend_secret_link(path, params):
    return frontend_link(path) + "#" + urlencode(params)


def branding():
    return {"slug":"", "name":"KriyoTech Labs", "product_name":product_name(), "primary_color":"#16734A", "support_email":settings.PLATFORM_SUPPORT_EMAIL, "is_platform":True}
