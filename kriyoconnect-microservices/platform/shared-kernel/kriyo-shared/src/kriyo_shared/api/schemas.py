"""
Standardized API schemas for KriyoConnect.

Provides consistent request/response models across all services.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Any, Generic, TypeVar

from pydantic import BaseModel, Field, field_serializer
from pydantic.generics import GenericModel

from kriyo_shared.domain.identifiers import EntityId


# =============================================================================
# Base Response Models
# =============================================================================

class ErrorDetail(BaseModel):
    """Error detail for API responses."""

    field: str | None = None
    message: str
    code: str | None = None


class ErrorResponse(BaseModel):
    """Standard error response."""

    error: str
    message: str
    details: dict[str, Any] | None = None
    correlation_id: str | None = None
    timestamp: datetime = Field(default_factory=datetime.utcnow)

    model_config = {
        "json_schema_extra": {
            "example": {
                "error": "VALIDATION_ERROR",
                "message": "Request validation failed",
                "details": {"field_errors": {"email": ["Invalid email format"]}},
                "correlation_id": "abc123",
                "timestamp": "2024-01-15T10:30:00Z",
            }
        }
    }


class SuccessResponse(BaseModel, Generic[TypeVar("T")]):
    """Standard success response."""

    success: bool = True
    data: Any = None
    message: str | None = None
    correlation_id: str | None = None
    timestamp: datetime = Field(default_factory=datetime.utcnow)

    model_config = {
        "json_schema_extra": {
            "example": {
                "success": True,
                "data": {"id": "123", "name": "Example"},
                "message": "Operation completed successfully",
                "correlation_id": "abc123",
                "timestamp": "2024-01-15T10:30:00Z",
            }
        }
    }


# =============================================================================
# Pagination
# =============================================================================

class PaginationParams(BaseModel):
    """Pagination query parameters."""

    page: int = Field(default=1, ge=1, description="Page number (1-indexed)")
    page_size: int = Field(default=20, ge=1, le=100, description="Items per page")

    @property
    def offset(self) -> int:
        return (self.page - 1) * self.page_size

    @property
    def limit(self) -> int:
        return self.page_size


class PaginationMeta(BaseModel):
    """Pagination metadata."""

    page: int
    page_size: int
    total_items: int
    total_pages: int
    has_next: bool
    has_previous: bool


class PaginatedResponse(BaseModel, Generic[TypeVar("T")]):
    """Paginated response wrapper."""

    items: list[Any]
    pagination: PaginationMeta

    @classmethod
    def create(
        cls,
        items: list[Any],
        params: PaginationParams,
        total_items: int,
    ) -> "PaginatedResponse":
        total_pages = (total_items + params.page_size - 1) // params.page_size
        pagination = PaginationMeta(
            page=params.page,
            page_size=params.page_size,
            total_items=total_items,
            total_pages=total_pages,
            has_next=params.page < total_pages,
            has_previous=params.page > 1,
        )
        return cls(items=items, pagination=pagination)


# =============================================================================
# Filtering & Sorting
# =============================================================================

class SortParams(BaseModel):
    """Sorting parameters."""

    sort_by: str | None = Field(default=None, description="Field to sort by")
    sort_order: str = Field(default="asc", pattern="^(asc|desc)$", description="Sort order")

    def get_order_by(self) -> tuple[str, bool] | None:
        """Get SQLAlchemy order_by clause."""
        if self.sort_by:
            return (self.sort_by, self.sort_order == "desc")
        return None


class FilterParams(BaseModel):
    """Base filter parameters."""

    search: str | None = Field(default=None, description="Search query")
    created_after: datetime | None = Field(default=None, description="Filter by creation date (after)")
    created_before: datetime | None = Field(default=None, description="Filter by creation date (before)")


# =============================================================================
# Resource Identifiers
# =============================================================================

class ResourceId(BaseModel):
    """Generic resource identifier."""

    id: str
    type: str

    @classmethod
    def from_entity_id(cls, entity_id: EntityId, resource_type: str) -> "ResourceId":
        return cls(id=str(entity_id), type=resource_type)


class BulkIdsRequest(BaseModel):
    """Request for bulk operations."""

    ids: list[str] = Field(..., min_length=1, max_length=1000)
    action: str = Field(..., description="Action to perform")


class BulkOperationResult(BaseModel):
    """Result of bulk operation."""

    success: list[str]
    failed: dict[str, str]  # id -> error message
    total: int
    successful: int
    failed_count: int


# =============================================================================
# Health Check
# =============================================================================

class HealthCheckResponse(BaseModel):
    """Health check response."""

    status: str = "healthy"
    service: str
    version: str
    timestamp: datetime = Field(default_factory=datetime.utcnow)
    checks: dict[str, Any] = Field(default_factory=dict)

    model_config = {
        "json_schema_extra": {
            "example": {
                "status": "healthy",
                "service": "identity-service",
                "version": "1.0.0",
                "timestamp": "2024-01-15T10:30:00Z",
                "checks": {
                    "database": "connected",
                    "redis": "connected",
                    "kafka": "connected",
                },
            }
        }
    }


class ReadinessResponse(BaseModel):
    """Readiness check response."""

    ready: bool
    service: str
    checks: dict[str, bool]


# =============================================================================
# Version Info
# =============================================================================

class VersionInfo(BaseModel):
    """Service version information."""

    service: str
    version: str
    git_commit: str | None = None
    build_date: str | None = None
    python_version: str
    dependencies: dict[str, str] = Field(default_factory=dict)


# =============================================================================
# Webhook
# =============================================================================

class WebhookEvent(BaseModel):
    """Incoming webhook event."""

    event_id: str
    event_type: str
    timestamp: datetime
    payload: dict[str, Any]
    signature: str | None = None


# =============================================================================
# Export/Import
# =============================================================================

class ExportRequest(BaseModel):
    """Data export request."""

    format: str = Field(default="csv", pattern="^(csv|xlsx|json|pdf)$")
    filters: dict[str, Any] = Field(default_factory=dict)
    fields: list[str] | None = None


class ExportResponse(BaseModel):
    """Data export response."""

    export_id: str
    status: str
    download_url: str | None = None
    expires_at: datetime | None = None


# =============================================================================
# Audit
# =============================================================================

class AuditLogEntry(BaseModel):
    """Audit log entry."""

    id: str
    tenant_id: str
    user_id: str | None
    action: str
    resource_type: str
    resource_id: str | None
    changes: dict[str, Any] | None
    ip_address: str | None
    user_agent: str | None
    timestamp: datetime


# =============================================================================
# Feature Flags
# =============================================================================

class FeatureFlag(BaseModel):
    """Feature flag model."""

    key: str
    name: str
    description: str | None
    enabled: bool
    tenant_overrides: dict[str, bool] = Field(default_factory=dict)
    rollout_percentage: int = 100


class FeatureFlagEvaluation(BaseModel):
    """Feature flag evaluation result."""

    key: str
    enabled: bool
    variant: str | None = None
    reason: str


# =============================================================================
# Utility Functions
# =============================================================================

def create_success_response(
    data: Any = None,
    message: str | None = None,
    correlation_id: str | None = None,
) -> SuccessResponse:
    """Create a success response."""
    return SuccessResponse(data=data, message=message, correlation_id=correlation_id)


def create_error_response(
    error: str,
    message: str,
    details: dict[str, Any] | None = None,
    correlation_id: str | None = None,
) -> ErrorResponse:
    """Create an error response."""
    return ErrorResponse(
        error=error,
        message=message,
        details=details,
        correlation_id=correlation_id,
    )