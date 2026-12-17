"""
Infrastructure abstractions for KriyoConnect microservices.

Provides standardized configuration and clients for:
- Database (PostgreSQL with SQLAlchemy)
- Cache (Redis)
- Messaging (Kafka)
- Observability (OpenTelemetry)
- Security (JWT, encryption)
- Configuration (Pydantic Settings)
- HTTP Client (with retry, circuit breaker)
"""

from kriyo_shared.infrastructure.database import (
    DatabaseConfig,
    get_database_engine,
    get_session_factory,
    get_async_session,
    Base,
)
from kriyo_shared.infrastructure.cache import (
    CacheConfig,
    get_redis_client,
    RedisCache,
)
from kriyo_shared.infrastructure.messaging import (
    MessagingConfig,
    get_kafka_producer,
    get_kafka_consumer,
    KafkaEventBus,
)
from kriyo_shared.infrastructure.observability import (
    ObservabilityConfig,
    init_observability,
    get_tracer,
    get_meter,
)
from kriyo_shared.infrastructure.security import (
    SecurityConfig,
    JWTManager,
    PasswordHasher,
    EncryptionService,
)
from kriyo_shared.infrastructure.config import (
    BaseSettings,
    get_settings,
)
from kriyo_shared.infrastructure.http import (
    HTTPClientConfig,
    get_http_client,
    ServiceClient,
)

__all__ = [
    # Database
    "DatabaseConfig",
    "get_database_engine",
    "get_session_factory",
    "get_async_session",
    "Base",
    # Cache
    "CacheConfig",
    "get_redis_client",
    "RedisCache",
    # Messaging
    "MessagingConfig",
    "get_kafka_producer",
    "get_kafka_consumer",
    "KafkaEventBus",
    # Observability
    "ObservabilityConfig",
    "init_observability",
    "get_tracer",
    "get_meter",
    # Security
    "SecurityConfig",
    "JWTManager",
    "PasswordHasher",
    "EncryptionService",
    # Config
    "BaseSettings",
    "get_settings",
    # HTTP
    "HTTPClientConfig",
    "get_http_client",
    "ServiceClient",
]