"""
${service_class} Service - Custom Middleware
"""

# This file is intentionally minimal - use shared middleware from kriyo_shared
# Add service-specific middleware here if needed

from kriyo_shared.api.middleware import (
    CorrelationIdMiddleware,
    LoggingMiddleware,
    RateLimitMiddleware,
    SecurityHeadersMiddleware,
    TenantContextMiddleware,
)

__all__ = [
    "CorrelationIdMiddleware",
    "LoggingMiddleware",
    "RateLimitMiddleware",
    "SecurityHeadersMiddleware",
    "TenantContextMiddleware",
]