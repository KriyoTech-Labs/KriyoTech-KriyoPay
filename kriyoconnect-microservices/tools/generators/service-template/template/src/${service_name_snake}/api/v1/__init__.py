"""
${service_class} Service - API v1 Router
"""

from fastapi import APIRouter

from .health import router as health_router

# Main API router
router = APIRouter()

# Include sub-routers
router.include_router(health_router)

# TODO: Add your domain routers here
# from .invoices import router as invoices_router
# router.include_router(invoices_router, prefix="/invoices", tags=["Invoices"])