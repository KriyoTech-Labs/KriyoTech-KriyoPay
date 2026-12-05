"""
Development settings - extends base.
"""
from .base import *

DEBUG = True
ALLOWED_HOSTS = ["localhost", "127.0.0.1", "0.0.0.0"]
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:3002").rstrip("/")
FRONTEND_BASE_URL = os.getenv("FRONTEND_BASE_URL", "http://localhost:3002").rstrip("/")

# Disable security headers for local development
SECURITY_CSP = None
SECURITY_HSTS_MAX_AGE = 0
SECURITY_HSTS_INCLUDE_SUBDOMAINS = False
SECURITY_HSTS_PRELOAD = False

# Console logging
LOG_FORMAT = "console"

# Django Debug Toolbar (if installed)
if DEBUG:
    try:
        import debug_toolbar
        INSTALLED_APPS += ["debug_toolbar"]
        MIDDLEWARE = ["debug_toolbar.middleware.DebugToolbarMiddleware"] + MIDDLEWARE
        INTERNAL_IPS = ["127.0.0.1", "localhost"]
    except ImportError:
        pass

# Email to console
EMAIL_BACKEND = "django.core.mail.backends.console.EmailBackend"

# CORS for local frontend
CORS_ALLOWED_ORIGINS = [
    "http://localhost:3002",
    "http://127.0.0.1:3002",
]
# CORS_ALLOW_ALL_ORIGINS = True  # REMOVED: Security risk - never enable in any environment
