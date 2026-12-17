"""
Domain primitives and shared value objects for KriyoConnect.

This module contains the core building blocks used across all services:
- Identifier types (TenantId, UserId, BranchId, etc.)
- Role and permission definitions
- Domain events and event metadata
- Value objects (Money, Address, etc.)
- Domain exceptions
"""

from kriyo_shared.domain.identifiers import (
    TenantId,
    UserId,
    BranchId,
    WorkspaceId,
    InvoiceId,
    TripId,
    VehicleId,
    DriverId,
    EntityId,
)
from kriyo_shared.domain.rbac import (
    Role,
    Permission,
    Resource,
    Action,
    RolePermissionMap,
    DEFAULT_ROLES,
    DEFAULT_PERMISSIONS,
)
from kriyo_shared.domain.events import (
    DomainEvent,
    EventMetadata,
    EventSerializer,
    EventPublisher,
    EventHandler,
)
from kriyo_shared.domain.value_objects import (
    Money,
    Currency,
    Address,
    ContactInfo,
    GSTIN,
    PAN,
    IFSC,
    Percentage,
    Quantity,
    Rate,
)
from kriyo_shared.domain.exceptions import (
    DomainException,
    ValidationError,
    NotFoundError,
    ConflictError,
    AuthorizationError,
    BusinessRuleViolation,
)
from kriyo_shared.domain.tenant import (
    Tenant,
    Branch,
    Workspace,
    Membership,
    BranchMembership,
    TenantStatus,
    BranchStatus,
    MembershipRole,
)

__all__ = [
    # Identifiers
    "TenantId",
    "UserId",
    "BranchId",
    "WorkspaceId",
    "InvoiceId",
    "TripId",
    "VehicleId",
    "DriverId",
    "EntityId",
    # RBAC
    "Role",
    "Permission",
    "Resource",
    "Action",
    "RolePermissionMap",
    "DEFAULT_ROLES",
    "DEFAULT_PERMISSIONS",
    # Events
    "DomainEvent",
    "EventMetadata",
    "EventSerializer",
    "EventPublisher",
    "EventHandler",
    # Value Objects
    "Money",
    "Currency",
    "Address",
    "ContactInfo",
    "GSTIN",
    "PAN",
    "IFSC",
    "Percentage",
    "Quantity",
    "Rate",
    # Exceptions
    "DomainException",
    "ValidationError",
    "NotFoundError",
    "ConflictError",
    "AuthorizationError",
    "BusinessRuleViolation",
    # Tenant
    "Tenant",
    "Branch",
    "Workspace",
    "Membership",
    "BranchMembership",
    "TenantStatus",
    "BranchStatus",
    "MembershipRole",
]