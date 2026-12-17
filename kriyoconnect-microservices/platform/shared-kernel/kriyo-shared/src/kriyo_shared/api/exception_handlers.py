"""
Exception handlers for KriyoConnect.

Provides standardized error responses for all exception types.
"""

from __future__ import annotations

import traceback
import uuid
from typing import Any

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import ValidationError as PydanticValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException

from kriyo_shared.domain.exceptions import (
    DomainException,
    ValidationError,
    NotFoundError,
    ConflictError,
    AuthorizationError,
    AuthenticationError,
    BusinessRuleViolation,
    ConcurrencyError,
    RateLimitError,
    ExternalServiceError,
    ConfigurationError,
    TenantIsolationError,
    BranchScopeError,
    QuotaExceededError,
    FeatureNotEnabledError,
)
from kriyo_shared.infrastructure.observability import record_exception


# =============================================================================
# Exception Handler Registration
# =============================================================================

def register_exception_handlers(app: FastAPI) -> None:
    """Register all exception handlers with FastAPI app."""

    # Domain exceptions
    app.add_exception_handler(DomainException, domain_exception_handler)
    app.add_exception_handler(ValidationError, validation_exception_handler)
    app.add_exception_handler(NotFoundError, not_found_exception_handler)
    app.add_exception_handler(ConflictError, conflict_exception_handler)
    app.add_exception_handler(AuthorizationError, authorization_exception_handler)
    app.add_exception_handler(AuthenticationError, authentication_exception_handler)
    app.add_exception_handler(BusinessRuleViolation, business_rule_exception_handler)
    app.add_exception_handler(ConcurrencyError, concurrency_exception_handler)
    app.add_exception_handler(RateLimitError, rate_limit_exception_handler)
    app.add_exception_handler(ExternalServiceError, external_service_exception_handler)
    app.add_exception_handler(ConfigurationError, configuration_exception_handler)
    app.add_exception_handler(TenantIsolationError, tenant_isolation_exception_handler)
    app.add_exception_handler(BranchScopeError, branch_scope_exception_handler)
    app.add_exception_handler(QuotaExceededError, quota_exceeded_exception_handler)
    app.add_exception_handler(FeatureNotEnabledError, feature_not_enabled_exception_handler)

    # FastAPI/Starlette exceptions
    app.add_exception_handler(RequestValidationError, request_validation_exception_handler)
    app.add_exception_handler(PydanticValidationError, pydantic_validation_exception_handler)
    app.add_exception_handler(StarletteHTTPException, http_exception_handler)
    app.add_exception_handler(Exception, unhandled_exception_handler)


# =============================================================================
# Individual Handlers
# =============================================================================

async def domain_exception_handler(request: Request, exc: DomainException) -> JSONResponse:
    """Handle base domain exception."""
    return _create_error_response(
        request=request,
        status_code=status.HTTP_400_BAD_REQUEST,
        error=exc.code,
        message=exc.message,
        details=exc.details,
    )


async def validation_exception_handler(request: Request, exc: ValidationError) -> JSONResponse:
    """Handle validation error."""
    return _create_error_response(
        request=request,
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        error=exc.code,
        message=exc.message,
        details=exc.details,
    )


async def not_found_exception_handler(request: Request, exc: NotFoundError) -> JSONResponse:
    """Handle not found error."""
    return _create_error_response(
        request=request,
        status_code=status.HTTP_404_NOT_FOUND,
        error=exc.code,
        message=exc.message,
        details=exc.details,
    )


async def conflict_exception_handler(request: Request, exc: ConflictError) -> JSONResponse:
    """Handle conflict error."""
    return _create_error_response(
        request=request,
        status_code=status.HTTP_409_CONFLICT,
        error=exc.code,
        message=exc.message,
        details=exc.details,
    )


async def authorization_exception_handler(request: Request, exc: AuthorizationError) -> JSONResponse:
    """Handle authorization error."""
    return _create_error_response(
        request=request,
        status_code=status.HTTP_403_FORBIDDEN,
        error=exc.code,
        message=exc.message,
        details=exc.details,
    )


async def authentication_exception_handler(request: Request, exc: AuthenticationError) -> JSONResponse:
    """Handle authentication error."""
    return _create_error_response(
        request=request,
        status_code=status.HTTP_401_UNAUTHORIZED,
        error=exc.code,
        message=exc.message,
        details=exc.details,
        headers={"WWW-Authenticate": "Bearer"},
    )


async def business_rule_exception_handler(request: Request, exc: BusinessRuleViolation) -> JSONResponse:
    """Handle business rule violation."""
    return _create_error_response(
        request=request,
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        error=exc.code,
        message=exc.message,
        details=exc.details,
    )


async def concurrency_exception_handler(request: Request, exc: ConcurrencyError) -> JSONResponse:
    """Handle concurrency error."""
    return _create_error_response(
        request=request,
        status_code=status.HTTP_409_CONFLICT,
        error=exc.code,
        message=exc.message,
        details=exc.details,
    )


async def rate_limit_exception_handler(request: Request, exc: RateLimitError) -> JSONResponse:
    """Handle rate limit error."""
    headers = {}
    if exc.details.get("retry_after"):
        headers["Retry-After"] = str(exc.details["retry_after"])

    return _create_error_response(
        request=request,
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        error=exc.code,
        message=exc.message,
        details=exc.details,
        headers=headers,
    )


async def external_service_exception_handler(request: Request, exc: ExternalServiceError) -> JSONResponse:
    """Handle external service error."""
    return _create_error_response(
        request=request,
        status_code=status.HTTP_502_BAD_GATEWAY,
        error=exc.code,
        message=exc.message,
        details=exc.details,
    )


async def configuration_exception_handler(request: Request, exc: ConfigurationError) -> JSONResponse:
    """Handle configuration error."""
    return _create_error_response(
        request=request,
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        error=exc.code,
        message=exc.message,
        details=exc.details,
    )


async def tenant_isolation_exception_handler(request: Request, exc: TenantIsolationError) -> JSONResponse:
    """Handle tenant isolation error."""
    return _create_error_response(
        request=request,
        status_code=status.HTTP_403_FORBIDDEN,
        error=exc.code,
        message=exc.message,
        details=exc.details,
    )


async def branch_scope_exception_handler(request: Request, exc: BranchScopeError) -> JSONResponse:
    """Handle branch scope error."""
    return _create_error_response(
        request=request,
        status_code=status.HTTP_403_FORBIDDEN,
        error=exc.code,
        message=exc.message,
        details=exc.details,
    )


async def quota_exceeded_exception_handler(request: Request, exc: QuotaExceededError) -> JSONResponse:
    """Handle quota exceeded error."""
    return _create_error_response(
        request=request,
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        error=exc.code,
        message=exc.message,
        details=exc.details,
    )


async def feature_not_enabled_exception_handler(request: Request, exc: FeatureNotEnabledError) -> JSONResponse:
    """Handle feature not enabled error."""
    return _create_error_response(
        request=request,
        status_code=status.HTTP_403_FORBIDDEN,
        error=exc.code,
        message=exc.message,
        details=exc.details,
    )


# =============================================================================
# FastAPI/Pydantic Exception Handlers
# =============================================================================

async def request_validation_exception_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    """Handle FastAPI request validation error."""
    errors = {}
    for error in exc.errors():
        field = ".".join(str(loc) for loc in error["loc"])
        if field not in errors:
            errors[field] = []
        errors[field].append(error["msg"])

    return _create_error_response(
        request=request,
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        error="VALIDATION_ERROR",
        message="Request validation failed",
        details={"field_errors": errors},
    )


async def pydantic_validation_exception_handler(request: Request, exc: PydanticValidationError) -> JSONResponse:
    """Handle Pydantic validation error."""
    errors = {}
    for error in exc.errors():
        field = ".".join(str(loc) for loc in error["loc"])
        if field not in errors:
            errors[field] = []
        errors[field].append(error["msg"])

    return _create_error_response(
        request=request,
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        error="VALIDATION_ERROR",
        message="Data validation failed",
        details={"field_errors": errors},
    )


async def http_exception_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
    """Handle Starlette HTTP exception."""
    return _create_error_response(
        request=request,
        status_code=exc.status_code,
        error="HTTP_ERROR",
        message=exc.detail,
        details={},
    )


async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Handle unhandled exceptions."""
    # Record in tracing
    record_exception(exc)

    # Log full traceback
    import structlog
    logger = structlog.get_logger()
    logger.error(
        "unhandled_exception",
        path=request.url.path,
        method=request.method,
        error=str(exc),
        traceback=traceback.format_exc(),
    )

    # Generate error ID for tracking
    error_id = str(uuid.uuid4())[:8]

    return _create_error_response(
        request=request,
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        error="INTERNAL_SERVER_ERROR",
        message="An unexpected error occurred",
        details={"error_id": error_id},
    )


# =============================================================================
# Response Helper
# =============================================================================

def _create_error_response(
    request: Request,
    status_code: int,
    error: str,
    message: str,
    details: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    """Create standardized error response."""
    correlation_id = getattr(request.state, "correlation_id", None)

    response_body = {
        "error": error,
        "message": message,
    }

    if details:
        response_body["details"] = details

    if correlation_id:
        response_body["correlation_id"] = correlation_id

    response = JSONResponse(
        status_code=status_code,
        content=response_body,
        headers=headers or {},
    )

    # Add correlation ID to response headers
    if correlation_id:
        response.headers["X-Correlation-ID"] = correlation_id

    return response