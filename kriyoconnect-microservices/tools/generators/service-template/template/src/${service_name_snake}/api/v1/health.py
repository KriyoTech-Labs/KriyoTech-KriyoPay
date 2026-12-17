"""
${service_class} Service - Health Check Endpoints
"""

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text

from kriyo_shared.api.schemas import HealthCheckResponse, ReadinessResponse
from ${service_name_snake}.database import get_async_session, get_engine

router = APIRouter(tags=["Health"])


@router.get("/health/live", response_model=HealthCheckResponse)
async def liveness_check() -> HealthCheckResponse:
    """Liveness probe - service is running."""
    return HealthCheckResponse(
        status="healthy",
        service="${service_name}",
        version="0.1.0",
    )


@router.get("/health/ready", response_model=ReadinessResponse)
async def readiness_check(
    session: AsyncSession = Depends(get_async_session),
) -> ReadinessResponse:
    """Readiness probe - service is ready to handle requests."""
    checks = {}

    # Check database
    try:
        await session.execute(text("SELECT 1"))
        checks["database"] = True
    except Exception:
        checks["database"] = False

    # Check Redis (if configured)
    # Add more checks as needed

    ready = all(checks.values())

    return ReadinessResponse(
        ready=ready,
        service="${service_name}",
        checks=checks,
    )


@router.get("/health/startup")
async def startup_check() -> dict[str, str]:
    """Startup probe - service has started."""
    return {"status": "started", "service": "${service_name}"}