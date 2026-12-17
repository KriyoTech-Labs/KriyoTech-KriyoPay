"""
Mediator pattern implementation for KriyoConnect.

Provides centralized dispatching of commands and queries to their handlers.
Supports middleware for cross-cutting concerns.
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any, TypeVar

from kriyo_shared.application.commands import Command, CommandHandler
from kriyo_shared.application.queries import Query, QueryHandler

logger = logging.getLogger(__name__)

C = TypeVar("C", bound=Command)
Q = TypeVar("Q", bound=Query)
R = TypeVar("R")


@dataclass
class Middleware:
    """Middleware for command/query processing."""

    name: str
    before: Callable[[Any], Any] | None = None
    after: Callable[[Any, Any], Any] | None = None
    on_error: Callable[[Any, Exception], Any] | None = None


class Mediator:
    """
    Mediator for dispatching commands and queries.

    Features:
    - Handler registration and resolution
    - Middleware pipeline
    - Logging and metrics
    - Error handling
    """

    def __init__(self):
        self._command_handlers: dict[type[Command], CommandHandler] = {}
        self._query_handlers: dict[type[Query], QueryHandler] = {}
        self._middlewares: list[Middleware] = []

    def register_command_handler(
        self,
        command_type: type[C],
        handler: CommandHandler,
    ) -> None:
        """Register a command handler."""
        if command_type in self._command_handlers:
            raise ValueError(f"Handler already registered for {command_type.__name__}")
        self._command_handlers[command_type] = handler
        logger.debug(f"Registered command handler for {command_type.__name__}")

    def register_query_handler(
        self,
        query_type: type[Q],
        handler: QueryHandler,
    ) -> None:
        """Register a query handler."""
        if query_type in self._query_handlers:
            raise ValueError(f"Handler already registered for {query_type.__name__}")
        self._query_handlers[query_type] = handler
        logger.debug(f"Registered query handler for {query_type.__name__}")

    def add_middleware(self, middleware: Middleware) -> None:
        """Add middleware to pipeline."""
        self._middlewares.append(middleware)
        logger.debug(f"Added middleware: {middleware.name}")

    async def send(self, command: C) -> R:
        """Send a command and return result."""
        command_type = type(command)
        handler = self._command_handlers.get(command_type)

        if not handler:
            raise ValueError(f"No handler registered for command: {command_type.__name__}")

        # Run middleware pipeline
        return await self._execute_with_middleware(command, handler)

    async def query(self, query: Q) -> R:
        """Execute a query and return result."""
        query_type = type(query)
        handler = self._query_handlers.get(query_type)

        if not handler:
            raise ValueError(f"No handler registered for query: {query_type.__name__}")

        # Run middleware pipeline
        return await self._execute_with_middleware(query, handler)

    async def _execute_with_middleware(self, message: C | Q, handler: CommandHandler | QueryHandler) -> R:
        """Execute handler with middleware pipeline."""
        # Before middleware
        for middleware in self._middlewares:
            if middleware.before:
                try:
                    await middleware.before(message)
                except Exception as e:
                    logger.error(f"Middleware {middleware.name} before failed: {e}")
                    if middleware.on_error:
                        await middleware.on_error(message, e)
                    raise

        try:
            # Execute handler
            result = await handler.handle(message)

            # After middleware
            for middleware in reversed(self._middlewares):
                if middleware.after:
                    try:
                        await middleware.after(message, result)
                    except Exception as e:
                        logger.error(f"Middleware {middleware.name} after failed: {e}")

            return result

        except Exception as e:
            # Error middleware
            for middleware in reversed(self._middlewares):
                if middleware.on_error:
                    try:
                        await middleware.on_error(message, e)
                    except Exception as me:
                        logger.error(f"Middleware {middleware.name} on_error failed: {me}")
            raise


# =============================================================================
# Built-in Middleware
# =============================================================================

class LoggingMiddleware:
    """Middleware for logging command/query execution."""

    def __init__(self):
        self.middleware = Middleware(
            name="logging",
            before=self._before,
            after=self._after,
            on_error=self._on_error,
        )

    async def _before(self, message: Command | Query) -> None:
        logger.info(
            f"Executing {message.__class__.__name__}",
            extra={
                "message_id": getattr(message, "command_id", getattr(message, "query_id", None)),
                "correlation_id": getattr(message, "correlation_id", None),
                "tenant_id": str(getattr(message, "tenant_id", None)) if getattr(message, "tenant_id", None) else None,
            },
        )

    async def _after(self, message: Command | Query, result: Any) -> None:
        logger.info(
            f"Completed {message.__class__.__name__}",
            extra={
                "message_id": getattr(message, "command_id", getattr(message, "query_id", None)),
                "success": True,
            },
        )

    async def _on_error(self, message: Command | Query, error: Exception) -> None:
        logger.error(
            f"Failed {message.__class__.__name__}: {error}",
            extra={
                "message_id": getattr(message, "command_id", getattr(message, "query_id", None)),
                "error": str(error),
            },
        )


class MetricsMiddleware:
    """Middleware for collecting metrics."""

    def __init__(self):
        self.middleware = Middleware(
            name="metrics",
            before=self._before,
            after=self._after,
            on_error=self._on_error,
        )
        self._start_times: dict[str, float] = {}

    async def _before(self, message: Command | Query) -> None:
        import time
        message_id = getattr(message, "command_id", getattr(message, "query_id", None))
        if message_id:
            self._start_times[message_id] = time.time()

    async def _after(self, message: Command | Query, result: Any) -> None:
        import time
        message_id = getattr(message, "command_id", getattr(message, "query_id", None))
        if message_id and message_id in self._start_times:
            duration = time.time() - self._start_times.pop(message_id)
            # Record metric
            logger.info(
                f"Duration for {message.__class__.__name__}: {duration:.3f}s",
                extra={"duration_seconds": duration},
            )

    async def _on_error(self, message: Command | Query, error: Exception) -> None:
        import time
        message_id = getattr(message, "command_id", getattr(message, "query_id", None))
        if message_id and message_id in self._start_times:
            duration = time.time() - self._start_times.pop(message_id)
            logger.info(
                f"Duration for failed {message.__class__.__name__}: {duration:.3f}s",
                extra={"duration_seconds": duration, "error": str(error)},
            )


class ValidationMiddleware:
    """Middleware for validating commands/queries before execution."""

    def __init__(self, validators: dict[type, Callable] | None = None):
        self._validators = validators or {}
        self.middleware = Middleware(
            name="validation",
            before=self._before,
        )

    async def _before(self, message: Command | Query) -> None:
        validator = self._validators.get(type(message))
        if validator:
            await validator(message)


# =============================================================================
# Global Mediator Instance
# =============================================================================

_mediator: Mediator | None = None


def get_mediator() -> Mediator:
    """Get global mediator instance."""
    global _mediator
    if _mediator is None:
        _mediator = Mediator()
        # Add default middleware
        _mediator.add_middleware(LoggingMiddleware().middleware)
        _mediator.add_middleware(MetricsMiddleware().middleware)
    return _mediator


def set_mediator(mediator: Mediator) -> None:
    """Set global mediator instance."""
    global _mediator
    _mediator = mediator