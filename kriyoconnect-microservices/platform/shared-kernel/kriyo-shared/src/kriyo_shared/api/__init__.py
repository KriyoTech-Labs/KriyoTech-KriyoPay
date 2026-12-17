"""
API layer for KriyoConnect microservices.

Provides FastAPI integration with:
- Tenant context extraction
- Authentication & authorization
- Request/response middleware
- Exception handling
- Standardized response schemas
"""

from kriyo_shared.api.dependencies import (
    get_tenant_context,
    get_auth_context,
    get_request_context,
    require_permissions,
    require_roles,
    require_feature,
    TenantContext,
    AuthContext,
    RequestContext,
)
from kriyo_shared.api.middleware import (
    TenantContextMiddleware,
    CorrelationIdMiddleware,
    LoggingMiddleware,
    RateLimitMiddleware,
)
from kriyo_shared.api.exception_handlers import (
    register_exception_handlers,
    domain_exception_handler,
    validation_exception_handler,
    http_exception_handler,
    unhandled_exception_handler,
)
from kriyo_shared.api.schemas import (
    ErrorResponse,
    SuccessResponse,
    PaginatedResponse,
    PaginationParams,
)

__all__ = [
    # Dependencies
    "get_tenant_context",
    "get_auth_context",
    "get_request_context",
    "require_permissions",
    "require_roles",
    "require_feature",
    "TenantContext",
    "AuthContext",
    "RequestContext",
    # Middleware
    "TenantContextMiddleware",
    "CorrelationIdMiddleware",
    "LoggingMiddleware",
    "RateLimitMiddleware",
    # Exception Handlers
    "register_exception_handlers",
    "domain_exception_handler",
    "validation_exception_handler",
    "http_exception_handler",
    "unhandled_exception_handler",
    # Schemas
    "ErrorResponse",
    "SuccessResponse",
    "PaginatedResponse",
    "PaginationParams",
]