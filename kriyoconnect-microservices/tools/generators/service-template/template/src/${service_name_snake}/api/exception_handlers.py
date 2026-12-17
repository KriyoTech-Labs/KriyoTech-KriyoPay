"""
${service_class} Service - Exception Handlers
"""

# This file registers shared exception handlers
# Add service-specific exception handlers here if needed

from kriyo_shared.api.exception_handlers import register_exception_handlers

__all__ = ["register_exception_handlers"]