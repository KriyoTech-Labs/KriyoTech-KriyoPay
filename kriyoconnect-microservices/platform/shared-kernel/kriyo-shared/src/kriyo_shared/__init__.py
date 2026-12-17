"""
Kriyo Shared Kernel

Core shared library for all KriyoConnect microservices.
Provides domain models, infrastructure abstractions, and application primitives.
"""

from kriyo_shared.domain import (
    TenantId,
    UserId,
    BranchId,
    Role,
    Permission,
    DomainEvent,
    EventMetadata,
)
from kriyo_shared.infrastructure import (
    DatabaseConfig,
    CacheConfig,
    MessagingConfig,
    ObservabilityConfig,
    SecurityConfig,
    get_database_engine,
    get_session_factory,
    get_redis_client,
    get_kafka_producer,
    get_kafka_consumer,
    init_observability,
)
from kriyo_shared.application import (
    Command,
    Query,
    CommandHandler,
    QueryHandler,
    Mediator,
    UnitOfWork,
)
from kriyo_shared.api import (
    TenantContext,
    AuthContext,
    RequestContext,
    get_tenant_context,
    get_auth_context,
    require_permissions,
    require_roles,
)

__version__ = "0.1.0"

__all__ = [
    # Domain
    "TenantId",
    "UserId",
    "BranchId",
    "Role",
    "Permission",
    "DomainEvent",
    "EventMetadata",
    # Infrastructure
    "DatabaseConfig",
    "CacheConfig",
    "MessagingConfig",
    "ObservabilityConfig",
    "SecurityConfig",
    "get_database_engine",
    "get_session_factory",
    "get_redis_client",
    "get_kafka_producer",
    "get_kafka_consumer",
    "init_observability",
    # Application
    "Command",
    "Query",
    "CommandHandler",
    "QueryHandler",
    "Mediator",
    "UnitOfWork",
    # API
    "TenantContext",
    "AuthContext",
    "RequestContext",
    "get_tenant_context",
    "get_auth_context",
    "require_permissions",
    "require_roles",
]