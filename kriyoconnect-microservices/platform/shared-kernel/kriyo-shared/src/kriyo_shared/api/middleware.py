"""
FastAPI middleware for KriyoConnect.

Provides middleware for:
- Correlation ID propagation
- Tenant context management
- Request/response logging
- Rate limiting
- Security headers
"""

from __future__ import annotations

import time
import uuid
from typing import Callable

from fastapi import Request, Response
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse
from starlette.types import ASGIApp

from kriyo_shared.api.dependencies import extract_tenant_context
from kriyo_shared.infrastructure.observability import get_tracer, record_exception
from kriyo_shared.infrastructure.cache import get_redis_client, RateLimiter, RateLimitConfig
from kriyo_shared.infrastructure.config import get_cache_config


# =============================================================================
# Correlation ID Middleware
# =============================================================================

class CorrelationIdMiddleware(BaseHTTPMiddleware):
    """Add correlation ID to request state and response headers."""

    def __init__(self, app: ASGIApp, header_name: str = "X-Correlation-ID"):
        super().__init__(app)
        self.header_name = header_name

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        # Get or generate correlation ID
        correlation_id = request.headers.get(self.header_name) or str(uuid.uuid4())

        # Store in request state
        request.state.correlation_id = correlation_id

        # Process request
        response = await call_next(request)

        # Add to response headers
        response.headers[self.header_name] = correlation_id

        return response


# =============================================================================
# Tenant Context Middleware
# =============================================================================

class TenantContextMiddleware(BaseHTTPMiddleware):
    """Extract and validate tenant context for each request."""

    def __init__(
        self,
        app: ASGIApp,
        required_paths: list[str] | None = None,
        excluded_paths: list[str] | None = None,
    ):
        super().__init__(app)
        self.required_paths = required_paths or ["/api/v1"]
        self.excluded_paths = excluded_paths or ["/health", "/metrics", "/docs", "/openapi.json"]

    def _is_tenant_required(self, path: str) -> bool:
        """Check if tenant context is required for path."""
        if any(path.startswith(excluded) for excluded in self.excluded_paths):
            return False
        return any(path.startswith(required) for required in self.required_paths)

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        # Skip if path doesn't require tenant
        if not self._is_tenant_required(request.url.path):
            return await call_next(request)

        # Extract tenant context
        tenant_context = await extract_tenant_context(request)

        if tenant_context is None:
            return JSONResponse(
                status_code=400,
                content={
                    "error": "TENANT_REQUIRED",
                    "message": "Missing required header: X-Workspace",
                },
            )

        # Store in request state
        request.state.tenant_context = tenant_context

        return await call_next(request)


# =============================================================================
# Logging Middleware
# =============================================================================

class LoggingMiddleware(BaseHTTPMiddleware):
    """Log requests and responses with structured logging."""

    def __init__(
        self,
        app: ASGIApp,
        log_requests: bool = True,
        log_responses: bool = True,
        excluded_paths: list[str] | None = None,
    ):
        super().__init__(app)
        self.log_requests = log_requests
        self.log_responses = log_responses
        self.excluded_paths = excluded_paths or ["/health", "/metrics"]

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        # Skip logging for excluded paths
        if any(request.url.path.startswith(path) for path in self.excluded_paths):
            return await call_next(request)

        start_time = time.time()
        correlation_id = getattr(request.state, "correlation_id", None)
        tenant_context = getattr(request.state, "tenant_context", None)

        # Log request
        if self.log_requests:
            import structlog
            logger = structlog.get_logger()
            logger.info(
                "http_request",
                method=request.method,
                path=request.url.path,
                query_params=dict(request.query_params),
                correlation_id=correlation_id,
                tenant_id=str(tenant_context.tenant_id) if tenant_context else None,
                client_ip=request.client.host if request.client else None,
            )

        # Process request
        try:
            response = await call_next(request)
        except Exception as e:
            duration = time.time() - start_time
            if self.log_responses:
                import structlog
                logger = structlog.get_logger()
                logger.error(
                    "http_request_failed",
                    method=request.method,
                    path=request.url.path,
                    duration_ms=round(duration * 1000, 2),
                    correlation_id=correlation_id,
                    error=str(e),
                )
            raise

        duration = time.time() - start_time

        # Log response
        if self.log_responses:
            import structlog
            logger = structlog.get_logger()
            logger.info(
                "http_response",
                method=request.method,
                path=request.url.path,
                status_code=response.status_code,
                duration_ms=round(duration * 1000, 2),
                correlation_id=correlation_id,
                tenant_id=str(tenant_context.tenant_id) if tenant_context else None,
            )

        return response


# =============================================================================
# Rate Limit Middleware
# =============================================================================

_rate_limiter: RateLimiter | None = None


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Rate limiting middleware using Redis."""

    def __init__(
        self,
        app: ASGIApp,
        requests: int = 1000,
        window_seconds: int = 60,
        excluded_paths: list[str] | None = None,
    ):
        super().__init__(app)
        self.requests = requests
        self.window_seconds = window_seconds
        self.excluded_paths = excluded_paths or ["/health", "/metrics"]
        global _rate_limiter
        if _rate_limiter is None:
            config = get_cache_config()
            redis_client = get_redis_client(config)
            _rate_limiter = RateLimiter(redis_client, RateLimitConfig(requests, window_seconds))

    def _get_rate_limit_key(self, request: Request) -> str:
        """Generate rate limit key from request."""
        # Use tenant ID if available, otherwise IP
        tenant_context = getattr(request.state, "tenant_context", None)
        if tenant_context:
            return f"ratelimit:tenant:{tenant_context.tenant_id}"
        client_ip = request.client.host if request.client else "unknown"
        return f"ratelimit:ip:{client_ip}"

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        # Skip rate limiting for excluded paths
        if any(request.url.path.startswith(path) for path in self.excluded_paths):
            return await call_next(request)

        if _rate_limiter is None:
            return await call_next(request)

        key = self._get_rate_limit_key(request)
        allowed, info = await _rate_limiter.check_limit(key)

        # Add rate limit headers
        response = await call_next(request)
        response.headers["X-RateLimit-Limit"] = str(info["limit"])
        response.headers["X-RateLimit-Remaining"] = str(info["remaining"])
        response.headers["X-RateLimit-Reset"] = str(info["reset_in"])

        if not allowed:
            return JSONResponse(
                status_code=429,
                content={
                    "error": "RATE_LIMIT_EXCEEDED",
                    "message": "Rate limit exceeded",
                    "details": info,
                },
                headers={
                    "Retry-After": str(info.get("retry_after", self.window_seconds)),
                    "X-RateLimit-Limit": str(info["limit"]),
                    "X-RateLimit-Remaining": "0",
                    "X-RateLimit-Reset": str(info["reset_in"]),
                },
            )

        return response


# =============================================================================
# Security Headers Middleware
# =============================================================================

class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Add security headers to responses."""

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        response = await call_next(request)

        # Security headers
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["X-XSS-Protection"] = "1; mode=block"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = (
            "geolocation=(), microphone=(), camera=()"
        )

        # CSP for API responses
        if request.url.path.startswith("/api/"):
            response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"

        return response


# =============================================================================
# Request Size Limit Middleware
# =============================================================================

class RequestSizeLimitMiddleware(BaseHTTPMiddleware):
    """Limit request body size."""

    def __init__(
        self,
        app: ASGIApp,
        max_size: int = 10 * 1024 * 1024,  # 10MB default
        excluded_paths: list[str] | None = None,
    ):
        super().__init__(app)
        self.max_size = max_size
        self.excluded_paths = excluded_paths or ["/health"]

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        if any(request.url.path.startswith(path) for path in self.excluded_paths):
            return await call_next(request)

        content_length = request.headers.get("content-length")
        if content_length and int(content_length) > self.max_size:
            return JSONResponse(
                status_code=413,
                content={
                    "error": "PAYLOAD_TOO_LARGE",
                    "message": f"Request body too large. Maximum size: {self.max_size} bytes",
                },
            )

        return await call_next(request)