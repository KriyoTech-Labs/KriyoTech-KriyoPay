"""
Handler registry and base handlers for KriyoConnect.

Provides:
- Handler registry for automatic discovery
- Base handler classes with common functionality
- Transaction management integration
"""

from __future__ import annotations

import logging
from abc import ABC, abstractmethod
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any, TypeVar

from kriyo_shared.application.commands import Command, CommandHandler
from kriyo_shared.application.queries import Query, QueryHandler
from kriyo_shared.application.mediator import Mediator, Middleware
from kriyo_shared.application.unit_of_work import UnitOfWork
from kriyo_shared.domain.events import DomainEvent, get_event_bus

logger = logging.getLogger(__name__)

C = TypeVar("C", bound=Command)
Q = TypeVar("Q", bound=Query)
R = TypeVar("R")


# =============================================================================
# Handler Registry
# =============================================================================

@dataclass
class HandlerRegistration:
    """Handler registration metadata."""

    handler_type: type
    message_type: type
    is_command: bool
    middleware: list[Middleware] = field(default_factory=list)


class HandlerRegistry:
    """
    Registry for command and query handlers.

    Supports:
    - Automatic handler discovery via decorators
    - Handler metadata storage
    - Integration with Mediator
    """

    def __init__(self):
        self._registrations: dict[type, HandlerRegistration] = {}

    def register_command(
        self,
        command_type: type[C],
        handler_type: type[CommandHandler],
        middleware: list[Middleware] | None = None,
    ) -> None:
        """Register a command handler."""
        if command_type in self._registrations:
            raise ValueError(f"Handler already registered for {command_type.__name__}")

        self._registrations[command_type] = HandlerRegistration(
            handler_type=handler_type,
            message_type=command_type,
            is_command=True,
            middleware=middleware or [],
        )
        logger.debug(f"Registered command handler: {command_type.__name__} -> {handler_type.__name__}")

    def register_query(
        self,
        query_type: type[Q],
        handler_type: type[QueryHandler],
        middleware: list[Middleware] | None = None,
    ) -> None:
        """Register a query handler."""
        if query_type in self._registrations:
            raise ValueError(f"Handler already registered for {query_type.__name__}")

        self._registrations[query_type] = HandlerRegistration(
            handler_type=handler_type,
            message_type=query_type,
            is_command=False,
            middleware=middleware or [],
        )
        logger.debug(f"Registered query handler: {query_type.__name__} -> {handler_type.__name__}")

    def get_registration(self, message_type: type) -> HandlerRegistration | None:
        """Get handler registration for message type."""
        return self._registrations.get(message_type)

    def get_all_registrations(self) -> list[HandlerRegistration]:
        """Get all handler registrations."""
        return list(self._registrations.values())

    def register_with_mediator(self, mediator: Mediator) -> None:
        """Register all handlers with mediator."""
        for registration in self._registrations.values():
            if registration.is_command:
                mediator.register_command_handler(
                    registration.message_type,
                    registration.handler_type(),
                )
            else:
                mediator.register_query_handler(
                    registration.message_type,
                    registration.handler_type(),
                )

            # Add handler-specific middleware
            for middleware in registration.middleware:
                mediator.add_middleware(middleware)


# Global registry instance
_registry: HandlerRegistry | None = None


def get_handler_registry() -> HandlerRegistry:
    """Get global handler registry."""
    global _registry
    if _registry is None:
        _registry = HandlerRegistry()
    return _registry


# =============================================================================
# Decorators for Handler Registration
# =============================================================================

def command_handler(
    command_type: type[C],
    middleware: list[Middleware] | None = None,
):
    """Decorator to register a command handler."""

    def decorator(handler_class: type[CommandHandler]):
        registry = get_handler_registry()
        registry.register_command(command_type, handler_class, middleware)
        return handler_class

    return decorator


def query_handler(
    query_type: type[Q],
    middleware: list[Middleware] | None = None,
):
    """Decorator to register a query handler."""

    def decorator(handler_class: type[QueryHandler]):
        registry = get_handler_registry()
        registry.register_query(query_type, handler_class, middleware)
        return handler_class

    return decorator


# =============================================================================
# Base Handler Classes
# =============================================================================

class BaseCommandHandler(CommandHandler[C, R], ABC):
    """
    Base command handler with common functionality.

    Provides:
    - Unit of Work integration
    - Event publishing
    - Error handling
    """

    def __init__(self, uow_factory: Callable[[], UnitOfWork]):
        self._uow_factory = uow_factory

    async def handle(self, command: C) -> R:
        """Handle command with transaction management."""
        async with self._uow_factory() as uow:
            try:
                result = await self._handle(command, uow)
                await uow.commit()
                await self._publish_events(uow)
                return result
            except Exception:
                await uow.rollback()
                raise

    @abstractmethod
    async def _handle(self, command: C, uow: UnitOfWork) -> R:
        """Actual command handling logic."""
        pass

    async def _publish_events(self, uow: UnitOfWork) -> None:
        """Publish domain events collected during transaction."""
        event_bus = get_event_bus()
        for event in uow.get_events():
            await event_bus.publish(event)


class BaseQueryHandler(QueryHandler[Q, R], ABC):
    """
    Base query handler with common functionality.

    Provides:
    - Read-only transaction
    - Caching integration
    """

    def __init__(self, uow_factory: Callable[[], UnitOfWork]):
        self._uow_factory = uow_factory

    async def handle(self, query: Q) -> R:
        """Handle query."""
        async with self._uow_factory() as uow:
            return await self._handle(query, uow)

    @abstractmethod
    async def _handle(self, query: Q, uow: UnitOfWork) -> R:
        """Actual query handling logic."""
        pass


# =============================================================================
# Repository Pattern Integration
# =============================================================================

class RepositoryMixin:
    """Mixin providing repository access within handlers."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._repositories: dict[str, Any] = {}

    def get_repository(self, name: str) -> Any:
        """Get repository from current unit of work."""
        # This would be implemented based on UoW design
        raise NotImplementedError


# =============================================================================
# Event Publishing Helpers
# =============================================================================

async def publish_event(event: DomainEvent) -> None:
    """Publish a domain event."""
    event_bus = get_event_bus()
    await event_bus.publish(event)


async def publish_events(events: list[DomainEvent]) -> None:
    """Publish multiple domain events."""
    event_bus = get_event_bus()
    await event_bus.publish_batch(events)