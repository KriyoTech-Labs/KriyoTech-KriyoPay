"""
Tenant & Multi-Tenancy Domain Models.

Core models for multi-tenant architecture with branch support.
"""

from __future__ import annotations

import enum
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from kriyo_shared.domain.identifiers import TenantId, BranchId, UserId, WorkspaceId
from kriyo_shared.domain.value_objects import Address, ContactInfo


class TenantStatus(str, enum.Enum):
    """Tenant lifecycle status."""

    ACTIVE = "active"
    TRIAL = "trial"
    SUSPENDED = "suspended"
    CANCELLED = "cancelled"
    PENDING_SETUP = "pending_setup"


class BranchStatus(str, enum.Enum):
    """Branch lifecycle status."""

    ACTIVE = "active"
    INACTIVE = "inactive"
    PENDING = "pending"


class MembershipRole(str, enum.Enum):
    """User membership roles within a tenant."""

    OWNER = "owner"
    ADMIN = "admin"
    MEMBER = "member"
    VIEWER = "viewer"


class PlanTier(str, enum.Enum):
    """Subscription plan tiers."""

    TRIAL = "trial"
    STARTER = "starter"
    PROFESSIONAL = "professional"
    ENTERPRISE = "enterprise"


@dataclass(frozen=True, slots=True)
class Tenant:
    """
    Tenant/Workspace aggregate root.

    Represents a customer organization with its own isolated data.
    """

    id: TenantId
    name: str
    slug: str
    status: TenantStatus = TenantStatus.PENDING_SETUP
    primary_domain: str | None = None
    logo_url: str | None = None
    settings: dict[str, Any] = field(default_factory=dict)
    created_at: datetime = field(default_factory=datetime.utcnow)
    updated_at: datetime = field(default_factory=datetime.utcnow)
    trial_ends_at: datetime | None = None
    cancelled_at: datetime | None = None

    def is_active(self) -> bool:
        return self.status == TenantStatus.ACTIVE

    def is_trial(self) -> bool:
        return self.status == TenantStatus.TRIAL

    def can_access_feature(self, feature_key: str) -> bool:
        """Check if tenant has access to a feature (via plan entitlements)."""
        # Implementation would check plan features
        return True


@dataclass(frozen=True, slots=True)
class Branch:
    """
    Branch/Location within a tenant.

    Represents a physical or logical division of a tenant's operations.
    """

    id: BranchId
    tenant_id: TenantId
    name: str
    code: str
    address: Address | None = None
    contact: ContactInfo | None = None
    status: BranchStatus = BranchStatus.ACTIVE
    is_default: bool = False
    settings: dict[str, Any] = field(default_factory=dict)
    created_at: datetime = field(default_factory=datetime.utcnow)
    updated_at: datetime = field(default_factory=datetime.utcnow)

    def is_active(self) -> bool:
        return self.status == BranchStatus.ACTIVE


@dataclass(frozen=True, slots=True)
class Workspace:
    """
    Workspace represents a tenant's active session context.

    Combines tenant, branch, and user context for request scoping.
    """

    tenant_id: TenantId
    branch_id: BranchId | None
    user_id: UserId
    roles: list[str] = field(default_factory=list)
    permissions: list[str] = field(default_factory=list)
    features: dict[str, bool] = field(default_factory=dict)
    quotas: dict[str, int] = field(default_factory=dict)

    def has_role(self, role: str) -> bool:
        return role in self.roles

    def has_permission(self, permission: str) -> bool:
        return permission in self.permissions

    def has_feature(self, feature_key: str) -> bool:
        return self.features.get(feature_key, False)

    def get_quota(self, quota_key: str) -> int | None:
        return self.quotas.get(quota_key)


@dataclass(frozen=True, slots=True)
class Membership:
    """User membership in a tenant."""

    id: UUID
    tenant_id: TenantId
    user_id: UserId
    role: MembershipRole
    is_active: bool = True
    joined_at: datetime = field(default_factory=datetime.utcnow)
    invited_by: UserId | None = None
    metadata: dict[str, Any] = field(default_factory=dict)

    def is_owner(self) -> bool:
        return self.role == MembershipRole.OWNER

    def is_admin(self) -> bool:
        return self.role in (MembershipRole.OWNER, MembershipRole.ADMIN)


@dataclass(frozen=True, slots=True)
class BranchMembership:
    """User membership in a specific branch."""

    id: UUID
    branch_id: BranchId
    user_id: UserId
    role: MembershipRole
    is_active: bool = True
    assigned_at: datetime = field(default_factory=datetime.utcnow)
    assigned_by: UserId | None = None

    def can_access_branch(self, branch_id: BranchId) -> bool:
        return self.branch_id == branch_id and self.is_active


# =============================================================================
# Pydantic Models for API
# =============================================================================

class TenantCreate(BaseModel):
    """Request model for creating a tenant."""

    name: str = Field(..., min_length=1, max_length=200)
    slug: str = Field(..., min_length=2, max_length=50, pattern=r"^[a-z0-9-]+$")
    primary_domain: str | None = Field(None, max_length=255)
    admin_email: str = Field(..., pattern=r"^[^@]+@[^@]+\.[^@]+$")
    admin_name: str = Field(..., min_length=1, max_length=200)

    @field_validator("slug")
    @classmethod
    def slug_not_reserved(cls, v: str) -> str:
        reserved = {"www", "api", "admin", "app", "mail", "ftp", "ssh", "root"}
        if v in reserved:
            raise ValueError("Slug is reserved")
        return v


class TenantUpdate(BaseModel):
    """Request model for updating a tenant."""

    name: str | None = Field(None, min_length=1, max_length=200)
    primary_domain: str | None = Field(None, max_length=255)
    logo_url: str | None = Field(None, max_length=500)
    settings: dict[str, Any] | None = None


class TenantResponse(BaseModel):
    """Response model for tenant."""

    id: TenantId
    name: str
    slug: str
    status: TenantStatus
    primary_domain: str | None
    logo_url: str | None
    settings: dict[str, Any]
    created_at: datetime
    trial_ends_at: datetime | None


class BranchCreate(BaseModel):
    """Request model for creating a branch."""

    name: str = Field(..., min_length=1, max_length=200)
    code: str = Field(..., min_length=2, max_length=20, pattern=r"^[A-Z0-9-]+$")
    address: Address | None = None
    contact: ContactInfo | None = None
    is_default: bool = False


class BranchUpdate(BaseModel):
    """Request model for updating a branch."""

    name: str | None = Field(None, min_length=1, max_length=200)
    address: Address | None = None
    contact: ContactInfo | None = None
    status: BranchStatus | None = None
    is_default: bool | None = None


class BranchResponse(BaseModel):
    """Response model for branch."""

    id: BranchId
    tenant_id: TenantId
    name: str
    code: str
    address: Address | None
    contact: ContactInfo | None
    status: BranchStatus
    is_default: bool
    created_at: datetime


class MembershipCreate(BaseModel):
    """Request model for creating a membership."""

    user_id: UserId
    role: MembershipRole = MembershipRole.MEMBER


class MembershipUpdate(BaseModel):
    """Request model for updating a membership."""

    role: MembershipRole | None = None
    is_active: bool | None = None


class MembershipResponse(BaseModel):
    """Response model for membership."""

    id: UUID
    tenant_id: TenantId
    user_id: UserId
    role: MembershipRole
    is_active: bool
    joined_at: datetime


class WorkspaceContext(BaseModel):
    """Current workspace context for API requests."""

    tenant_id: TenantId
    branch_id: BranchId | None
    user_id: UserId
    roles: list[str]
    permissions: list[str]
    features: dict[str, bool]
    quotas: dict[str, int]

    class Config:
        from_attributes = True