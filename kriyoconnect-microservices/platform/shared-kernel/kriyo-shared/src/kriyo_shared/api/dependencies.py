"""
FastAPI dependencies for KriyoConnect.

Provides dependency injection for:
- Tenant context extraction from headers
- Authentication context from JWT
- Request context with correlation IDs
- Permission and role checks
- Feature flag checks
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import Annotated, Any

from fastapi import Depends, Header, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from kriyo_shared.domain.identifiers import TenantId, BranchId, UserId
from kriyo_shared.domain.exceptions import (
    AuthorizationError,
    AuthenticationError,
    TenantIsolationError,
    FeatureNotEnabledError,
)
from kriyo_shared.infrastructure.security import JWTManager
from kriyo_shared.infrastructure.config import get_security_config


# =============================================================================
# Security Scheme
# =============================================================================

security = HTTPBearer(auto_error=False)


# =============================================================================
# Context Objects
# =============================================================================

@dataclass
class TenantContext:
    """Tenant context extracted from request."""

    tenant_id: TenantId
    branch_id: BranchId | None
    workspace_key: str | None = None

    def __post_init__(self):
        if isinstance(self.tenant_id, str):
            self.tenant_id = TenantId(self.tenant_id)
        if self.branch_id and isinstance(self.branch_id, str):
            self.branch_id = BranchId(self.branch_id)


@dataclass
class AuthContext:
    """Authentication context from JWT token."""

    user_id: UserId
    tenant_id: TenantId | None
    branch_id: BranchId | None
    roles: list[str]
    permissions: list[str]
    session_id: str | None = None
    token_type: str = "access"

    def __post_init__(self):
        if isinstance(self.user_id, str):
            self.user_id = UserId(self.user_id)
        if self.tenant_id and isinstance(self.tenant_id, str):
            self.tenant_id = TenantId(self.tenant_id)
        if self.branch_id and isinstance(self.branch_id, str):
            self.branch_id = BranchId(self.branch_id)


@dataclass
class RequestContext:
    """Complete request context."""

    correlation_id: uuid.UUID
    tenant_context: TenantContext | None
    auth_context: AuthContext | None
    client_ip: str | None = None
    user_agent: str | None = None


# =============================================================================
# JWT Manager Dependency
# =============================================================================

_jwt_manager: JWTManager | None = None


def get_jwt_manager() -> JWTManager:
    """Get JWT manager instance."""
    global _jwt_manager
    if _jwt_manager is None:
        config = get_security_config()
        _jwt_manager = JWTManager(config)
    return _jwt_manager


# =============================================================================
# Tenant Context Extraction
# =============================================================================

async def extract_tenant_context(
    request: Request,
    x_workspace: Annotated[str | None, Header(alias="X-Workspace")] = None,
    x_branch: Annotated[str | None, Header(alias="X-Branch")] = None,
) -> TenantContext | None:
    """
    Extract tenant context from headers.

    X-Workspace: Tenant workspace key or ID (required for tenant-scoped requests)
    X-Branch: Branch ID (optional, for branch-scoped requests)
    """
    if not x_workspace:
        return None

    try:
        tenant_id = TenantId(x_workspace)
    except ValueError:
        # Might be workspace key, not ID
        # In production, would resolve key to ID via tenant service
        tenant_id = TenantId(x_workspace)

    branch_id = None
    if x_branch:
        try:
            branch_id = BranchId(x_branch)
        except ValueError:
            raise TenantIsolationError(
                message="Invalid branch ID format",
                attempted_branch_id=x_branch,
            )

    return TenantContext(
        tenant_id=tenant_id,
        branch_id=branch_id,
        workspace_key=x_workspace,
    )


async def require_tenant_context(
    tenant_context: Annotated[TenantContext | None, Depends(extract_tenant_context)],
) -> TenantContext:
    """Require tenant context (raise 400 if missing)."""
    if tenant_context is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing required header: X-Workspace",
        )
    return tenant_context


# =============================================================================
# Authentication Context Extraction
# =============================================================================

async def extract_auth_context(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(security)] = None,
    jwt_manager: Annotated[JWTManager, Depends(get_jwt_manager)] = None,
) -> AuthContext | None:
    """Extract authentication context from JWT token."""
    if not credentials:
        return None

    try:
        payload = jwt_manager.decode_token(credentials.credentials, "access")
    except Exception as e:
        raise AuthenticationError(message=str(e)) from e

    user_id = UserId(payload.sub)
    tenant_id = TenantId(payload.tenant_id) if payload.tenant_id else None
    branch_id = BranchId(payload.branch_id) if payload.branch_id else None

    return AuthContext(
        user_id=user_id,
        tenant_id=tenant_id,
        branch_id=branch_id,
        roles=payload.roles,
        permissions=payload.permissions,
        session_id=payload.session_id,
        token_type=payload.type,
    )


async def require_auth_context(
    auth_context: Annotated[AuthContext | None, Depends(extract_auth_context)],
) -> AuthContext:
    """Require authentication context (raise 401 if missing)."""
    if auth_context is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return auth_context


# =============================================================================
# Request Context
# =============================================================================

async def get_request_context(
    request: Request,
    tenant_context: Annotated[TenantContext | None, Depends(extract_tenant_context)] = None,
    auth_context: Annotated[AuthContext | None, Depends(extract_auth_context)] = None,
) -> RequestContext:
    """Build complete request context."""
    correlation_id = getattr(request.state, "correlation_id", uuid.uuid4())
    client_ip = request.client.host if request.client else None
    user_agent = request.headers.get("user-agent")

    return RequestContext(
        correlation_id=correlation_id,
        tenant_context=tenant_context,
        auth_context=auth_context,
        client_ip=client_ip,
        user_agent=user_agent,
    )


# =============================================================================
# Permission & Role Checks
# =============================================================================

def require_permissions(*permissions: str):
    """Dependency that checks for required permissions."""

    async def check_permissions(
        auth_context: Annotated[AuthContext, Depends(require_auth_context)],
    ) -> AuthContext:
        missing = [p for p in permissions if p not in auth_context.permissions]
        if missing:
            raise AuthorizationError(
                message=f"Missing required permissions: {', '.join(missing)}",
                required_permission=missing[0],
            )
        return auth_context

    return check_permissions


def require_roles(*roles: str):
    """Dependency that checks for required roles."""

    async def check_roles(
        auth_context: Annotated[AuthContext, Depends(require_auth_context)],
    ) -> AuthContext:
        if not any(r in auth_context.roles for r in roles):
            raise AuthorizationError(
                message=f"Required roles: {', '.join(roles)}",
            )
        return auth_context

    return check_roles


def require_feature(feature_key: str):
    """Dependency that checks if feature is enabled for tenant."""

    async def check_feature(
        tenant_context: Annotated[TenantContext, Depends(require_tenant_context)],
        # In production, would check feature flag service
    ) -> TenantContext:
        # Placeholder - would integrate with feature flag service
        # For now, assume all features enabled
        return tenant_context

    return check_feature


# =============================================================================
# Combined Dependencies
# =============================================================================

async def get_current_user_id(
    auth_context: Annotated[AuthContext, Depends(require_auth_context)],
) -> UserId:
    """Get current user ID."""
    return auth_context.user_id


async def get_current_tenant_id(
    auth_context: Annotated[AuthContext, Depends(require_auth_context)],
) -> TenantId:
    """Get current tenant ID from auth context."""
    if not auth_context.tenant_id:
        raise TenantIsolationError("No tenant in authentication context")
    return auth_context.tenant_id


async def get_current_branch_id(
    auth_context: Annotated[AuthContext, Depends(require_auth_context)],
) -> BranchId | None:
    """Get current branch ID from auth context."""
    return auth_context.branch_id


# Type aliases for common dependency combinations
TenantContextDep = Annotated[TenantContext, Depends(require_tenant_context)]
AuthContextDep = Annotated[AuthContext, Depends(require_auth_context)]
RequestContextDep = Annotated[RequestContext, Depends(get_request_context)]
UserIdDep = Annotated[UserId, Depends(get_current_user_id)]
TenantIdDep = Annotated[TenantId, Depends(get_current_tenant_id)]
BranchIdDep = Annotated[BranchId | None, Depends(get_current_branch_id)]