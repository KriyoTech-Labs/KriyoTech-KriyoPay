"""
Cache infrastructure for KriyoConnect.

Provides Redis client with typed caching, distributed locking,
and session management.
"""

from __future__ import annotations

import json
import pickle
from abc import ABC, abstractmethod
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import Any, Generic, TypeVar

import redis.asyncio as redis
from redis.asyncio.lock import Lock as RedisLock
from redis.exceptions import LockError

from kriyo_shared.infrastructure.config import CacheConfig


T = TypeVar("T")


# =============================================================================
# Redis Client Management
# =============================================================================

_redis_client: redis.Redis | None = None


def get_redis_client(config: CacheConfig | None = None) -> redis.Redis:
    """Get or create Redis client."""
    global _redis_client
    if _redis_client is None:
        if config is None:
            config = CacheConfig()
        _redis_client = redis.from_url(
            config.url,
            encoding="utf-8",
            decode_responses=True,
            max_connections=config.max_connections,
            socket_timeout=config.socket_timeout,
            socket_connect_timeout=config.socket_connect_timeout,
            retry_on_timeout=config.retry_on_timeout,
            health_check_interval=30,
        )
    return _redis_client


async def close_redis_client() -> None:
    """Close Redis client connection."""
    global _redis_client
    if _redis_client:
        await _redis_client.close()
        _redis_client = None


# =============================================================================
# Cache Interface
# =============================================================================

class CacheBackend(ABC):
    """Abstract cache backend interface."""

    @abstractmethod
    async def get(self, key: str) -> Any | None:
        pass

    @abstractmethod
    async def set(self, key: str, value: Any, ttl: int | None = None) -> bool:
        pass

    @abstractmethod
    async def delete(self, key: str) -> bool:
        pass

    @abstractmethod
    async def exists(self, key: str) -> bool:
        pass

    @abstractmethod
    async def increment(self, key: str, amount: int = 1) -> int:
        pass

    @abstractmethod
    async def expire(self, key: str, ttl: int) -> bool:
        pass

    @abstractmethod
    async def ttl(self, key: str) -> int:
        pass


class RedisCache(CacheBackend):
    """Redis implementation of cache backend."""

    def __init__(self, client: redis.Redis | None = None, config: CacheConfig | None = None):
        self._client = client or get_redis_client(config)
        self._config = config or CacheConfig()
        self._default_ttl = self._config.default_ttl

    def _make_key(self, key: str) -> str:
        """Add prefix to key."""
        return f"{self._config.key_prefix}{key}"

    async def get(self, key: str) -> Any | None:
        """Get value from cache."""
        data = await self._client.get(self._make_key(key))
        if data is None:
            return None
        try:
            return json.loads(data)
        except json.JSONDecodeError:
            return data

    async def set(self, key: str, value: Any, ttl: int | None = None) -> bool:
        """Set value in cache with optional TTL."""
        serialized = json.dumps(value, default=str)
        return await self._client.set(
            self._make_key(key),
            serialized,
            ex=ttl or self._default_ttl,
        )

    async def delete(self, key: str) -> bool:
        """Delete key from cache."""
        return await self._client.delete(self._make_key(key)) > 0

    async def exists(self, key: str) -> bool:
        """Check if key exists."""
        return await self._client.exists(self._make_key(key)) > 0

    async def increment(self, key: str, amount: int = 1) -> int:
        """Increment numeric value."""
        return await self._client.incrby(self._make_key(key), amount)

    async def expire(self, key: str, ttl: int) -> bool:
        """Set TTL on existing key."""
        return await self._client.expire(self._make_key(key), ttl)

    async def ttl(self, key: str) -> int:
        """Get remaining TTL."""
        return await self._client.ttl(self._make_key(key))

    # Additional Redis-specific methods
    async def get_many(self, keys: list[str]) -> dict[str, Any]:
        """Get multiple keys at once."""
        prefixed_keys = [self._make_key(k) for k in keys]
        values = await self._client.mget(prefixed_keys)
        result = {}
        for key, value in zip(keys, values, strict=False):
            if value is not None:
                try:
                    result[key] = json.loads(value)
                except json.JSONDecodeError:
                    result[key] = value
        return result

    async def set_many(self, mapping: dict[str, Any], ttl: int | None = None) -> bool:
        """Set multiple keys at once."""
        serialized = {self._make_key(k): json.dumps(v, default=str) for k, v in mapping.items()}
        return await self._client.mset(serialized)

    async def delete_many(self, keys: list[str]) -> int:
        """Delete multiple keys."""
        prefixed_keys = [self._make_key(k) for k in keys]
        return await self._client.delete(*prefixed_keys)

    async def keys(self, pattern: str) -> list[str]:
        """Find keys matching pattern."""
        return await self._client.keys(self._make_key(pattern))

    async def scan(self, pattern: str, count: int = 100) -> AsyncGenerator[str, None]:
        """Scan keys matching pattern (non-blocking)."""
        async for key in self._client.scan_iter(match=self._make_key(pattern), count=count):
            yield key.decode() if isinstance(key, bytes) else key


# =============================================================================
# Typed Cache
# =============================================================================

@dataclass
class CacheEntry(Generic[T]):
    """Typed cache entry with metadata."""

    key: str
    value: T
    ttl: int | None = None


class TypedCache(Generic[T]):
    """Type-safe cache wrapper."""

    def __init__(self, cache: RedisCache, serializer: type[T] | None = None):
        self._cache = cache
        self._serializer = serializer

    async def get(self, key: str) -> T | None:
        value = await self._cache.get(key)
        if value is None:
            return None
        if self._serializer and hasattr(self._serializer, "model_validate"):
            return self._serializer.model_validate(value)
        return value

    async def set(self, key: str, value: T, ttl: int | None = None) -> bool:
        if self._serializer and hasattr(value, "model_dump"):
            serialized = value.model_dump(mode="json")
        else:
            serialized = value
        return await self._cache.set(key, serialized, ttl)

    async def delete(self, key: str) -> bool:
        return await self._cache.delete(key)


# =============================================================================
# Distributed Locking
# =============================================================================

@dataclass
class LockConfig:
    """Configuration for distributed locks."""

    timeout: float = 10.0  # Lock acquisition timeout
    blocking_timeout: float = 10.0  # Max time to wait for lock
    lock_ttl: float = 30.0  # Lock TTL (auto-release)


class DistributedLock:
    """Distributed lock using Redis."""

    def __init__(
        self,
        client: redis.Redis,
        name: str,
        config: LockConfig | None = None,
    ):
        self._client = client
        self._name = f"lock:{name}"
        self._config = config or LockConfig()
        self._lock: RedisLock | None = None

    async def acquire(self) -> bool:
        """Acquire the lock."""
        self._lock = self._client.lock(
            self._name,
            timeout=self._config.lock_ttl,
            blocking_timeout=self._config.blocking_timeout,
        )
        try:
            return await self._lock.acquire(blocking=True)
        except LockError:
            return False

    async def release(self) -> bool:
        """Release the lock."""
        if self._lock:
            try:
                await self._lock.release()
                return True
            except LockError:
                return False
        return False

    async def extend(self, additional_time: float) -> bool:
        """Extend lock TTL."""
        if self._lock:
            try:
                return await self._lock.extend(additional_time)
            except LockError:
                return False
        return False

    @asynccontextmanager
    async def locked(self):
        """Context manager for lock."""
        acquired = await self.acquire()
        if not acquired:
            raise RuntimeError(f"Could not acquire lock: {self._name}")
        try:
            yield
        finally:
            await self.release()


# =============================================================================
# Session Management
# =============================================================================

class SessionManager:
    """Manage user sessions in Redis."""

    def __init__(self, cache: RedisCache, ttl: int = 86400 * 7):  # 7 days default
        self._cache = cache
        self._ttl = ttl
        self._prefix = "session:"

    def _session_key(self, session_id: str) -> str:
        return f"{self._prefix}{session_id}"

    async def create_session(
        self,
        session_id: str,
        user_id: str,
        tenant_id: str,
        branch_id: str | None = None,
        roles: list[str] | None = None,
        permissions: list[str] | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Create a new session."""
        session_data = {
            "user_id": user_id,
            "tenant_id": tenant_id,
            "branch_id": branch_id,
            "roles": roles or [],
            "permissions": permissions or [],
            "metadata": metadata or {},
            "created_at": __import__("datetime").datetime.utcnow().isoformat(),
        }
        await self._cache.set(self._session_key(session_id), session_data, self._ttl)
        return session_data

    async def get_session(self, session_id: str) -> dict[str, Any] | None:
        """Get session data."""
        return await self._cache.get(self._session_key(session_id))

    async def update_session(
        self,
        session_id: str,
        data: dict[str, Any],
        extend_ttl: bool = True,
    ) -> bool:
        """Update session data."""
        ttl = self._ttl if extend_ttl else None
        return await self._cache.set(self._session_key(session_id), data, ttl)

    async def delete_session(self, session_id: str) -> bool:
        """Delete a session."""
        return await self._cache.delete(self._session_key(session_id))

    async def extend_session(self, session_id: str, ttl: int | None = None) -> bool:
        """Extend session TTL."""
        return await self._cache.expire(self._session_key(session_id), ttl or self._ttl)

    async def get_user_sessions(self, user_id: str) -> list[dict[str, Any]]:
        """Get all sessions for a user (requires scanning)."""
        sessions = []
        pattern = f"{self._prefix}*"
        async for key in self._cache.scan(pattern):
            session = await self._cache.get(key)
            if session and session.get("user_id") == user_id:
                sessions.append(session)
        return sessions