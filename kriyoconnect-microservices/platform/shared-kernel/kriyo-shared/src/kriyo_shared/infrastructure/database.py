"""
Database infrastructure for KriyoConnect.

Provides SQLAlchemy async engine, session management, and base model
with tenant-aware query filtering.
"""

from __future__ import annotations

import contextlib
from collections.abc import AsyncGenerator
from typing import Any

from sqlalchemy import MetaData, event, pool
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, declared_attr, mapped_column
from sqlalchemy.types import TypeDecorator, CHAR
from sqlalchemy.dialects.postgresql import UUID as PG_UUID

from kriyo_shared.domain.identifiers import TenantId, BranchId, EntityId
from kriyo_shared.infrastructure.config import DatabaseConfig


# =============================================================================
# Custom Types
# =============================================================================

class GUID(TypeDecorator):
    """Platform-independent GUID type using PostgreSQL UUID."""

    impl = CHAR
    cache_ok = True

    def load_dialect_impl(self, dialect):
        if dialect.name == "postgresql":
            return dialect.type_descriptor(PG_UUID())
        return dialect.type_descriptor(CHAR(32))

    def process_bind_param(self, value, dialect):
        if value is None:
            return value
        if isinstance(value, EntityId):
            value = value.value
        elif isinstance(value, UUID):
            pass
        else:
            value = UUID(str(value))
        if dialect.name == "postgresql":
            return value
        return value.hex

    def process_result_value(self, value, dialect):
        if value is None:
            return value
        if dialect.name == "postgresql":
            return UUID(str(value))
        return UUID(value)


# =============================================================================
# Base Model with Tenant/Branch Scoping
# =============================================================================

class Base(DeclarativeBase):
    """Base model with common columns and tenant/branch scoping."""

    metadata = MetaData(
        naming_convention={
            "ix": "ix_%(column_0_label)s",
            "uq": "uq_%(table_name)s_%(column_0_name)s",
            "ck": "ck_%(table_name)s_%(constraint_name)s",
            "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
            "pk": "pk_%(table_name)s",
        }
    )

    # Tenant and branch columns (added to all models via mixin)
    tenant_id: Mapped[TenantId] = mapped_column(GUID(), nullable=False, index=True)
    branch_id: Mapped[BranchId | None] = mapped_column(GUID(), nullable=True, index=True)

    @declared_attr.directive
    def __tablename__(cls) -> str:
        return cls.__name__.lower()


class TenantScopedMixin:
    """Mixin for models that require tenant scoping."""

    tenant_id: Mapped[TenantId] = mapped_column(GUID(), nullable=False, index=True)


class BranchScopedMixin:
    """Mixin for models that require branch scoping."""

    branch_id: Mapped[BranchId | None] = mapped_column(GUID(), nullable=True, index=True)


# =============================================================================
# Engine & Session Management
# =============================================================================

_engine: AsyncEngine | None = None
_session_factory: async_sessionmaker[AsyncSession] | None = None


def get_database_engine(config: DatabaseConfig | None = None) -> AsyncEngine:
    """Get or create the database engine."""
    global _engine
    if _engine is None:
        if config is None:
            config = DatabaseConfig()
        _engine = create_async_engine(
            config.url,
            echo=config.echo,
            pool_size=config.pool_size,
            max_overflow=config.max_overflow,
            pool_timeout=config.pool_timeout,
            pool_recycle=config.pool_recycle,
            pool_pre_ping=True,
            poolclass=pool.AsyncAdaptedQueuePool,
            connect_args={
                "server_settings": {
                    "application_name": config.application_name,
                    "jit": "off",
                },
                "statement_cache_size": 0,
            },
        )
    return _engine


def get_session_factory(config: DatabaseConfig | None = None) -> async_sessionmaker[AsyncSession]:
    """Get or create the session factory."""
    global _session_factory
    if _session_factory is None:
        engine = get_database_engine(config)
        _session_factory = async_sessionmaker(
            engine,
            class_=AsyncSession,
            expire_on_commit=False,
            autoflush=False,
        )
    return _session_factory


@contextlib.asynccontextmanager
async def get_async_session(config: DatabaseConfig | None = None) -> AsyncGenerator[AsyncSession, None]:
    """Get an async database session with automatic cleanup."""
    factory = get_session_factory(config)
    async with factory() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()


# =============================================================================
# Tenant-Aware Query Helpers
# =============================================================================

def apply_tenant_filter(query, tenant_id: TenantId):
    """Apply tenant filter to a query."""
    return query.where(Base.tenant_id == tenant_id)


def apply_branch_filter(query, branch_id: BranchId | None):
    """Apply branch filter to a query."""
    if branch_id is not None:
        return query.where(Base.branch_id == branch_id)
    return query


def apply_tenant_branch_filter(query, tenant_id: TenantId, branch_id: BranchId | None):
    """Apply both tenant and branch filters."""
    query = apply_tenant_filter(query, tenant_id)
    return apply_branch_filter(query, branch_id)


# =============================================================================
# Database Event Listeners
# =============================================================================

@event.listens_for(Base, "before_insert", propagate=True)
def set_tenant_branch_on_insert(mapper, connection, target):
    """Automatically set tenant_id and branch_id on insert if not set."""
    from kriyo_shared.api.dependencies import get_current_tenant_id, get_current_branch_id

    if hasattr(target, "tenant_id") and target.tenant_id is None:
        tenant_id = get_current_tenant_id()
        if tenant_id:
            target.tenant_id = tenant_id

    if hasattr(target, "branch_id") and target.branch_id is None:
        branch_id = get_current_branch_id()
        if branch_id:
            target.branch_id = branch_id


# =============================================================================
# Health Check
# =============================================================================

async def check_database_health(config: DatabaseConfig | None = None) -> dict[str, Any]:
    """Check database connectivity and return health info."""
    engine = get_database_engine(config)
    try:
        async with engine.connect() as conn:
            await conn.execute("SELECT 1")
        return {"status": "healthy", "database": "connected"}
    except Exception as e:
        return {"status": "unhealthy", "database": "disconnected", "error": str(e)}


# =============================================================================
# Migration Helpers
# =============================================================================

async def create_database_if_not_exists(config: DatabaseConfig) -> None:
    """Create database if it doesn't exist (for development)."""
    from sqlalchemy import text
    from sqlalchemy.ext.asyncio import create_async_engine

    # Connect to postgres database to create target database
    postgres_url = config.url.rsplit("/", 1)[0] + "/postgres"
    engine = create_async_engine(postgres_url, isolation_level="AUTOCOMMIT")

    db_name = config.url.rsplit("/", 1)[1]
    async with engine.connect() as conn:
        result = await conn.execute(
            text(f"SELECT 1 FROM pg_database WHERE datname = '{db_name}'")
        )
        if not result.scalar():
            await conn.execute(text(f'CREATE DATABASE "{db_name}"'))

    await engine.dispose()


async def drop_database_if_exists(config: DatabaseConfig) -> None:
    """Drop database if it exists (for testing)."""
    from sqlalchemy import text
    from sqlalchemy.ext.asyncio import create_async_engine

    postgres_url = config.url.rsplit("/", 1)[0] + "/postgres"
    engine = create_async_engine(postgres_url, isolation_level="AUTOCOMMIT")

    db_name = config.url.rsplit("/", 1)[1]
    async with engine.connect() as conn:
        # Terminate connections
        await conn.execute(
            text(
                f"""
                SELECT pg_terminate_backend(pid)
                FROM pg_stat_activity
                WHERE datname = '{db_name}' AND pid <> pg_backend_pid()
                """
            )
        )
        await conn.execute(text(f'DROP DATABASE IF EXISTS "{db_name}"'))

    await engine.dispose()