"""
Production settings - extends base.
"""

from .base import *

DEBUG = False

# Security
SECURE_SSL_REDIRECT = True
SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SAMESITE = "Lax"
SECURE_HSTS_SECONDS = 31536000
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD = True
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_BROWSER_XSS_FILTER = True
SECURE_REFERRER_POLICY = 'strict-origin-when-cross-origin'

# Request size limits (DoS protection)
DATA_UPLOAD_MAX_MEMORY_SIZE = 10 * 1024 * 1024  # 10MB
FILE_UPLOAD_MAX_MEMORY_SIZE = 10 * 1024 * 1024  # 10MB
DATA_UPLOAD_MAX_NUMBER_FIELDS = 1000

# Expect-CT header for Certificate Transparency
SECURE_EXPECT_CT = True
SECURE_EXPECT_CT_MAX_AGE = 86400
SECURE_EXPECT_CT_ENFORCE = True
SECURE_EXPECT_CT_REPORT_URI = "/api/v1/security/ct-report"

# CORS - explicitly configured for production (no CORS_ALLOW_ALL_ORIGINS)
CORS_ALLOWED_ORIGINS = [origin.strip() for origin in os.getenv("CORS_ALLOWED_ORIGINS", "").split(",") if origin.strip()]
CORS_ALLOW_CREDENTIALS = True

# Field Encryption - REQUIRED in production for PII protection
FIELD_ENCRYPTION_KEY = os.getenv("FIELD_ENCRYPTION_KEY")
if not FIELD_ENCRYPTION_KEY:
    raise RuntimeError("FIELD_ENCRYPTION_KEY is required in production. Generate with: python manage.py rotate_secrets --secret-type fernet")
FIELD_ENCRYPTION_CURRENT_VERSION = int(os.getenv("FIELD_ENCRYPTION_CURRENT_VERSION", "1"))

# Allowed hosts from env
ALLOWED_HOSTS = os.getenv('DJANGO_ALLOWED_HOSTS', '').split(',')

# Database connection pooling
DATABASES['default']['CONN_MAX_AGE'] = 600
DATABASES['default']['OPTIONS'] = {
    'connect_timeout': 10,
    'keepalives': 1,
    'keepalives_idle': 30,
    'keepalives_interval': 10,
    'keepalives_count': 5,
}

# Cache with Redis
CACHES = {
    'default': {
        'BACKEND': 'django.core.cache.backends.redis.RedisCache',
        'LOCATION': os.getenv('REDIS_URL', 'redis://localhost:6379/1'),
        'KEY_PREFIX': 'kriyopay',
        'OPTIONS': {
            'socket_connect_timeout': 5,
            'socket_timeout': 5,
            'retry_on_timeout': True,
            'health_check_interval': 30,
        },
    },
    'fleet_tracking': {
        'BACKEND': 'django.core.cache.backends.redis.RedisCache',
        'LOCATION': os.getenv('FLEET_CACHE_URL', os.getenv('REDIS_URL', 'redis://localhost:6379/2')),
        'KEY_PREFIX': 'kriyopay-fleet',
        'OPTIONS': {'socket_connect_timeout': 2, 'socket_timeout': 2},
    },
}

# Session storage
SESSION_ENGINE = 'django.contrib.sessions.backends.cache'
SESSION_CACHE_ALIAS = 'default'

# Static files with manifest storage
STATICFILES_STORAGE = 'django.contrib.staticfiles.storage.ManifestStaticFilesStorage'

# Email via SMTP
EMAIL_BACKEND = 'django.core.mail.backends.smtp.EmailBackend'
EMAIL_HOST = os.getenv('EMAIL_HOST', '')
EMAIL_PORT = int(os.getenv('EMAIL_PORT', '587'))
EMAIL_USE_TLS = os.getenv('EMAIL_USE_TLS', '1') == '1'
EMAIL_HOST_USER = os.getenv('EMAIL_HOST_USER', '')
EMAIL_HOST_PASSWORD = os.getenv('EMAIL_HOST_PASSWORD', '')

# Logging - JSON format for log aggregation
LOG_FORMAT = 'json'
LOG_LEVEL = os.getenv('DJANGO_LOG_LEVEL', 'INFO').upper()

# Sentry (configured in base)

# Health checks
HEALTH_CHECK = {
    'DATABASE': True,
    'CACHE': True,
    'REDIS': True,
    'STORAGE': True,
}

# Monitoring
PROMETHEUS_EXPORT_MIGRATIONS = False
