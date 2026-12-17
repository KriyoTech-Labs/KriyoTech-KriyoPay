"""
Query definitions for KriyoConnect.

Queries represent read-only operations that return data without modifying state.
They are processed by QueryHandlers.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Generic, TypeVar
from uuid import uuid4

from pydantic import BaseModel, Field

from kriyo_shared.api.schemas import PaginationParams, SortParams, FilterParams
from kriyo_shared.domain.identifiers import EntityId, TenantId, UserId


R = TypeVar("R")


@dataclass(frozen=True, slots=True)
class Query(Generic[R]):
    """
    Base query class.

    Queries are immutable and represent a request for data.
    They should not modify any state.
    """

    query_id: str = field(default_factory=lambda: str(uuid4()))
    timestamp: datetime = field(default_factory=datetime.utcnow)
    tenant_id: TenantId | None = None
    user_id: UserId | None = None
    correlation_id: str | None = None


class QueryHandler(ABC, Generic[R]):
    """Base query handler interface."""

    @abstractmethod
    async def handle(self, query: Query[R]) -> R:
        """Handle the query and return result."""
        pass


# =============================================================================
# Common Query Base Classes
# =============================================================================

@dataclass(frozen=True, slots=True)
class GetByIdQuery(Query[R | None]):
    """Query to get entity by ID."""

    entity_id: EntityId


@dataclass(frozen=True, slots=True)
class ListQuery(Query[list[R]]):
    """Query to list entities with pagination and filtering."""

    pagination: PaginationParams = field(default_factory=PaginationParams)
    sort: SortParams = field(default_factory=SortParams)
    filters: FilterParams = field(default_factory=FilterParams)
    # Additional filter fields can be added by subclasses


# =============================================================================
# Specific Queries (Examples)
# =============================================================================

@dataclass(frozen=True, slots=True)
class GetInvoiceQuery(GetByIdQuery[dict[str, Any] | None]):
    """Query to get invoice by ID."""

    pass


@dataclass(frozen=True, slots=True)
class ListInvoicesQuery(ListQuery[dict[str, Any]]):
    """Query to list invoices."""

    status: str | None = None
    vendor_id: EntityId | None = None
    date_from: datetime | None = None
    date_to: datetime | None = None
    amount_min: str | None = None
    amount_max: str | None = None


@dataclass(frozen=True, slots=True)
class GetTripQuery(GetByIdQuery[dict[str, Any] | None]):
    """Query to get trip by ID."""

    pass


@dataclass(frozen=True, slots=True)
class ListTripsQuery(ListQuery[dict[str, Any]]):
    """Query to list trips."""

    vehicle_id: EntityId | None = None
    driver_id: EntityId | None = None
    status: str | None = None
    date_from: datetime | None = None
    date_to: datetime | None = None


@dataclass(frozen=True, slots=True)
class GetVehicleQuery(GetByIdQuery[dict[str, Any] | None]):
    """Query to get vehicle by ID."""

    pass


@dataclass(frozen=True, slots=True)
class ListVehiclesQuery(ListQuery[dict[str, Any]]):
    """Query to list vehicles."""

    status: str | None = None
    vehicle_type: str | None = None
    branch_id: EntityId | None = None


@dataclass(frozen=True, slots=True)
class GetDashboardStatsQuery(Query[dict[str, Any]]):
    """Query to get dashboard statistics."""

    date_from: datetime | None = None
    date_to: datetime | None = None


# =============================================================================
# Query Result Types
# =============================================================================

@dataclass(frozen=True, slots=True)
class QueryResult(Generic[R]):
    """Result of query execution."""

    data: R
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True, slots=True)
class PaginatedQueryResult(Generic[R]):
    """Paginated query result."""

    items: list[R]
    total: int
    page: int
    page_size: int
    total_pages: int


# =============================================================================
# Pydantic Query Models (for API)
# =============================================================================

class QueryRequest(BaseModel):
    """Base model for query requests via API."""

    correlation_id: str | None = None

    model_config = {
        "extra": "forbid",
    }


class PaginationQueryParams(BaseModel):
    """Pagination query parameters for API."""

    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=100)

    def to_pagination_params(self) -> PaginationParams:
        return PaginationParams(page=self.page, page_size=self.page_size)


class SortQueryParams(BaseModel):
    """Sort query parameters for API."""

    sort_by: str | None = None
    sort_order: str = Field(default="asc", pattern="^(asc|desc)$")


class ListInvoicesRequest(QueryRequest, PaginationQueryParams, SortQueryParams):
    """API request for listing invoices."""

    status: str | None = None
    vendor_id: str | None = None
    date_from: datetime | None = None
    date_to: datetime | None = None
    amount_min: str | None = None
    amount_max: str | None = None


class QueryResponse(BaseModel, Generic[R]):
    """API response for query execution."""

    data: R
    metadata: dict[str, Any] = Field(default_factory=dict)


class PaginatedQueryResponse(BaseModel, Generic[R]):
    """API response for paginated query."""

    items: list[R]
    total: int
    page: int
    page_size: int
    total_pages: int