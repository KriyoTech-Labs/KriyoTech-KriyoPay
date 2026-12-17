"""
${service_class} Service - API Dependencies
"""

from typing import Annotated

from fastapi import Depends, Header, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from kriyo_shared.api.dependencies import (
    get_tenant_context,
    get_auth_context,
    require_permissions,
    require_roles,
    TenantContext,
    AuthContext,
    RequestContext,
    get_request_context,
)
from kriyo_shared.domain.identifiers import TenantId, BranchId, UserId


security = HTTPBearer(auto_error=False)


async def extract_tenant_context(
    x_workspace: Annotated[str | None, Header(alias="X-Workspace")] = None,
    x_branch: Annotated[str | None, Header(alias="X-Branch")] = None,
) -> TenantContext | None:
    """Extract tenant context from headers."""
    if not x_workspace:
        return None

    try:
        tenant_id = TenantId(x_workspace)
    except ValueError:
        tenant_id = TenantId(x_workspace)

    branch_id = None
    if x_branch:
        try:
            branch_id = BranchId(x_branch)
        except ValueError:
            from kriyo_shared.domain.exceptions import TenantIsolationError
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
    """Require tenant context."""
    if tenant_context is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing required header: X-Workspace",
        )
    return tenant_context


# Type aliases for common dependencies
TenantContextDep = Annotated[TenantContext, Depends(require_tenant_context)]
AuthContextDep = Annotated["AuthContext", Depends(get_auth_context)]
RequestContextDep = Annotated[RequestContext, Depends(get_request_context)]