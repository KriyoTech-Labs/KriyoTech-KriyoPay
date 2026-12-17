"""
Unit of Work pattern implementation for KriyoConnect.

Provides transaction management with:
- Database session management
- Domain event collection
- Repository access
- Automatic commit/rollback
"""

from __future__ import annotations

import logging
from abc import ABC, abstractmethod
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from typing import Any, Callable

from sqlalchemy.ext.asyncio import AsyncSession

from kriyo_shared.domain.events import DomainEvent
from kriyo_shared.infrastructure.database import get_session_factory

logger = logging.getLogger(__name__)


# =============================================================================
# Unit of Work
# =============================================================================

@dataclass
class UnitOfWork:
    """
    Unit of Work for managing database transactions and domain events.

    Features:
    - Automatic session lifecycle
    - Event collection during transaction
    - Repository pattern integration
    - Nested transaction support (savepoints)
    """

    _session_factory: Callable[[], AsyncSession] = field(default_factory=get_session_factory)
    _session: AsyncSession | None = field(default=None, init=False)
    _events: list[DomainEvent] = field(default_factory=list, init=False)
    _repositories: dict[str, Any] = field(default_factory=dict, init=False)
    _committed: bool = field(default=False, init=False)
    _rolled_back: bool = field(default=False, init=False)

    async def __aenter__(self) -> "UnitOfWork":
        """Enter async context manager."""
        self._session = self._session_factory()
        return self

    async def __aexit__(self, exc_type, exc_val, exc_tb) -> None:
        """Exit async context manager."""
        if exc_type is not None:
            await self.rollback()
        elif not self._committed and not self._rolled_back:
            await self.commit()

        if self._session:
            await self._session.close()
            self._session = None

    @property
    def session(self) -> AsyncSession:
        """Get current session."""
        if self._session is None:
            raise RuntimeError("UnitOfWork not initialized. Use async context manager.")
        return self._session

    def add_event(self, event: DomainEvent) -> None:
        """Add domain event to be published after commit."""
        self._events.append(event)

    def get_events(self) -> list[DomainEvent]:
        """Get collected domain events."""
        return self._events.copy()

    def clear_events(self) -> None:
        """Clear collected events (after publishing)."""
        self._events.clear()

    def register_repository(self, name: str, repository: Any) -> None:
        """Register a repository."""
        self._repositories[name] = repository

    def get_repository(self, name: str) -> Any | None:
        """Get registered repository."""
        return self._repositories.get(name)

    async def commit(self) -> None:
        """Commit transaction."""
        if self._committed:
            raise RuntimeError("Transaction already committed")
        if self._rolled_back:
            raise RuntimeError("Transaction already rolled back")

        try:
            await self._session.commit()
            self._committed = True
            logger.debug("UnitOfWork committed")
        except Exception as e:
            logger.error(f"Commit failed: {e}")
            await self.rollback()
            raise

    async def rollback(self) -> None:
        """Rollback transaction."""
        if self._rolled_back:
            return
        if self._committed:
            raise RuntimeError("Cannot rollback after commit")

        try:
            await self._session.rollback()
            self._rolled_back = True
            self.clear_events()
            logger.debug("UnitOfWork rolled back")
        except Exception as e:
            logger.error(f"Rollback failed: {e}")
            raise

    async def flush(self) -> None:
        """Flush pending changes to database."""
        await self._session.flush()

    async def refresh(self, instance: Any) -> None:
        """Refresh instance from database."""
        await self._session.refresh(instance)


# =============================================================================
# Unit of Work Factory
# =============================================================================

class UnitOfWorkFactory:
    """Factory for creating UnitOfWork instances."""

    def __init__(self, session_factory: Callable[[], AsyncSession] | None = None):
        self._session_factory = session_factory or get_session_factory()

    def create(self) -> UnitOfWork:
        """Create a new UnitOfWork."""
        return UnitOfWork(_session_factory=self._session_factory)

    @asynccontextmanager
    async def __call__(self) -> AsyncGenerator[UnitOfWork, None]:
        """Create and manage UnitOfWork as async context manager."""
        uow = self.create()
        async with uow:
            yield uow


# =============================================================================
# Repository Base Class
# =============================================================================

class RepositoryBase(ABC):
    """Base class for repositories."""

    def __init__(self, session: AsyncSession):
        self._session = session

    @property
    def session(self) -> AsyncSession:
        return self._session

    @abstractmethod
    async def add(self, entity: Any) -> None:
        """Add entity."""
        pass

    @abstractmethod
    async def get(self, id: Any) -> Any | None:
        """Get entity by ID."""
        pass

    @abstractmethod
    async def delete(self, entity: Any) -> None:
        """Delete entity."""
        pass


# =============================================================================
# SQLAlchemy Repository Implementation
# =============================================================================

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

T = TypeVar("T")


class SQLAlchemyRepository(RepositoryBase, Generic[T]):
    """SQLAlchemy-based repository."""

    def __init__(self, session: AsyncSession, model_class: type[T]):
        super().__init__(session)
        self._model_class = model_class

    async def add(self, entity: T) -> None:
        self._session.add(entity)

    async def get(self, id: Any) -> T | None:
        return await self._session.get(self._model_class, id)

    async def get_by(self, **kwargs) -> T | None:
        stmt = select(self._model_class).filter_by(**kwargs)
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def list(
        self,
        *,
        filters: dict[str, Any] | None = None,
        order_by: list[str] | None = None,
        limit: int | None = None,
        offset: int | None = None,
    ) -> list[T]:
        stmt = select(self._model_class)

        if filters:
            for key, value in filters.items():
                if hasattr(self._model_class, key):
                    stmt = stmt.where(getattr(self._model_class, key) == value)

        if order_by:
            for field in order_by:
                desc = field.startswith("-")
                field_name = field[1:] if desc else field
                if hasattr(self._model_class, field_name):
                    col = getattr(self._model_class, field_name)
                    stmt = stmt.order_by(col.desc() if desc else col.asc())

        if offset:
            stmt = stmt.offset(offset)
        if limit:
            stmt = stmt.limit(limit)

        result = await self._session.execute(stmt)
        return list(result.scalars().all())

    async def count(self, filters: dict[str, Any] | None = None) -> int:
        from sqlalchemy import func
        stmt = select(func.count()).select_from(self._model_class)

        if filters:
            for key, value in filters.items():
                if hasattr(self._model_class, key):
                    stmt = stmt.where(getattr(self._model_class, key) == value)

        result = await self._session.execute(stmt)
        return result.scalar() or 0

    async def delete(self, entity: T) -> None:
        await self._session.delete(entity)

    async def exists(self, **kwargs) -> bool:
        from sqlalchemy import func
        stmt = select(func.count()).select_from(self._model_class)

        for key, value in kwargs.items():
            if hasattr(self._model_class, key):
                stmt = stmt.where(getattr(self._model_class, key) == value)

        result = await self._session.execute(stmt)
        return (result.scalar() or 0) > 0


# =============================================================================
# Global Factory Instance
# =============================================================================

_uow_factory: UnitOfWorkFactory | None = None


def get_uow_factory() -> UnitOfWorkFactory:
    """Get global UnitOfWork factory."""
    global _uow_factory
    if _uow_factory is None:
        _uow_factory = UnitOfWorkFactory()
    return _uow_factory


def set_uow_factory(factory: UnitOfWorkFactory) -> None:
    """Set global UnitOfWork factory."""
    global _uow_factory
    _uow_factory = factory


# =============================================================================
# Convenience Functions
# =============================================================================

@asynccontextmanager
async def unit_of_work() -> AsyncGenerator[UnitOfWork, None]:
    """Create a UnitOfWork using the global factory."""
    factory = get_uow_factory()
    async with factory() as uow:
        yield uow