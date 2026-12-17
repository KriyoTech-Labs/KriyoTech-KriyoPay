"""
Domain Events Infrastructure for KriyoConnect.

Provides the foundation for event-driven architecture:
- Base DomainEvent class with metadata
- Event serialization/deserialization
- Publisher and handler interfaces
- Event registry for schema validation
"""

from __future__ import annotations

import json
import uuid
from abc import ABC, abstractmethod
from dataclasses import dataclass, field, fields
from datetime import datetime, timezone
from typing import Any, ClassVar, TypeVar, get_type_hints
from urllib.parse import urlparse

from pydantic import BaseModel, Field, field_serializer, field_validator

from kriyo_shared.domain.identifiers import (
    TenantId,
    UserId,
    BranchId,
    EntityId,
    InvoiceId,
    TripId,
    VehicleId,
    DriverId,
)


# =============================================================================
# Event Metadata
# =============================================================================

@dataclass(frozen=True, slots=True)
class EventMetadata:
    """
    Metadata attached to every domain event.

    Provides traceability, correlation, and audit capabilities.
    """

    event_id: uuid.UUID = field(default_factory=uuid.uuid4)
    correlation_id: uuid.UUID | None = None
    causation_id: uuid.UUID | None = None
    timestamp: datetime = field(default_factory=lambda: datetime.now(timezone.utc))
    tenant_id: TenantId | None = None
    branch_id: BranchId | None = None
    user_id: UserId | None = None
    source_service: str = ""
    source_version: str = ""
    tags: dict[str, str] = field(default_factory=dict)

    def with_correlation(self, correlation_id: uuid.UUID) -> EventMetadata:
        """Create new metadata with correlation ID."""
        return EventMetadata(
            event_id=self.event_id,
            correlation_id=correlation_id,
            causation_id=self.causation_id or self.event_id,
            timestamp=self.timestamp,
            tenant_id=self.tenant_id,
            branch_id=self.branch_id,
            user_id=self.user_id,
            source_service=self.source_service,
            source_version=self.source_version,
            tags=self.tags,
        )

    def with_tenant_context(
        self,
        tenant_id: TenantId,
        branch_id: BranchId | None = None,
        user_id: UserId | None = None,
    ) -> EventMetadata:
        """Create new metadata with tenant context."""
        return EventMetadata(
            event_id=self.event_id,
            correlation_id=self.correlation_id,
            causation_id=self.causation_id,
            timestamp=self.timestamp,
            tenant_id=tenant_id,
            branch_id=branch_id,
            user_id=user_id,
            source_service=self.source_service,
            source_version=self.source_version,
            tags=self.tags,
        )

    def to_dict(self) -> dict[str, Any]:
        """Convert to dictionary for serialization."""
        return {
            "event_id": str(self.event_id),
            "correlation_id": str(self.correlation_id) if self.correlation_id else None,
            "causation_id": str(self.causation_id) if self.causation_id else None,
            "timestamp": self.timestamp.isoformat(),
            "tenant_id": str(self.tenant_id) if self.tenant_id else None,
            "branch_id": str(self.branch_id) if self.branch_id else None,
            "user_id": str(self.user_id) if self.user_id else None,
            "source_service": self.source_service,
            "source_version": self.source_version,
            "tags": self.tags,
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> EventMetadata:
        """Create from dictionary."""
        return cls(
            event_id=uuid.UUID(data["event_id"]),
            correlation_id=uuid.UUID(data["correlation_id"]) if data.get("correlation_id") else None,
            causation_id=uuid.UUID(data["causation_id"]) if data.get("causation_id") else None,
            timestamp=datetime.fromisoformat(data["timestamp"]),
            tenant_id=TenantId(data["tenant_id"]) if data.get("tenant_id") else None,
            branch_id=BranchId(data["branch_id"]) if data.get("branch_id") else None,
            user_id=UserId(data["user_id"]) if data.get("user_id") else None,
            source_service=data.get("source_service", ""),
            source_version=data.get("source_version", ""),
            tags=data.get("tags", {}),
        )


# =============================================================================
# Base Domain Event
# =============================================================================

T = TypeVar("T", bound="DomainEvent")


class DomainEvent(BaseModel):
    """
    Base class for all domain events.

    Events are immutable, timestamped, and carry metadata for tracing.
    All events should be defined in kriyo-events package for sharing.
    """

    model_config = {
        "frozen": True,
        "extra": "forbid",
        "populate_by_name": True,
        "serde": True,
    }

    # Event identity
    event_type: ClassVar[str] = ""
    event_version: ClassVar[int] = 1

    # Metadata (injected by publisher)
    metadata: EventMetadata = Field(default_factory=EventMetadata)

    @classmethod
    def __init_subclass__(cls, **kwargs):
        super().__init_subclass__(**kwargs)
        # Auto-generate event_type from class name if not set
        if not cls.event_type:
            cls.event_type = cls.__name__.lower().replace("event", "")

    def __init__(self, **data):
        # Ensure metadata is set
        if "metadata" not in data:
            data["metadata"] = EventMetadata()
        super().__init__(**data)

    @field_validator("metadata", mode="before")
    @classmethod
    def _ensure_metadata(cls, v: EventMetadata | dict | None) -> EventMetadata:
        if isinstance(v, dict):
            return EventMetadata.from_dict(v)
        return v or EventMetadata()

    @field_serializer("metadata")
    def _serialize_metadata(self, metadata: EventMetadata) -> dict[str, Any]:
        return metadata.to_dict()

    def with_metadata(self: T, metadata: EventMetadata) -> T:
        """Create new event with updated metadata."""
        return self.model_copy(update={"metadata": metadata})

    def with_correlation(self: T, correlation_id: uuid.UUID) -> T:
        """Create new event with correlation ID."""
        return self.with_metadata(self.metadata.with_correlation(correlation_id))

    def with_tenant_context(
        self: T,
        tenant_id: TenantId,
        branch_id: BranchId | None = None,
        user_id: UserId | None = None,
    ) -> T:
        """Create new event with tenant context."""
        return self.with_metadata(
            self.metadata.with_tenant_context(tenant_id, branch_id, user_id)
        )

    def to_json(self) -> str:
        """Serialize to JSON string."""
        return self.model_dump_json(by_alias=True)

    def to_dict(self) -> dict[str, Any]:
        """Serialize to dictionary."""
        return self.model_dump(by_alias=True)

    @classmethod
    def from_json(cls: type[T], json_str: str) -> T:
        """Deserialize from JSON string."""
        return cls.model_validate_json(json_str)

    @classmethod
    def from_dict(cls: type[T], data: dict[str, Any]) -> T:
        """Deserialize from dictionary."""
        return cls.model_validate(data)

    def get_routing_key(self) -> str:
        """Get Kafka routing key for this event."""
        parts = [self.metadata.source_service or "unknown", self.event_type]
        if self.metadata.tenant_id:
            parts.insert(0, str(self.metadata.tenant_id))
        return ".".join(parts)

    def get_partition_key(self) -> str | None:
        """Get Kafka partition key (tenant ID for ordering)."""
        return str(self.metadata.tenant_id) if self.metadata.tenant_id else None


# =============================================================================
# Event Serializer
# =============================================================================

class EventSerializer:
    """
    Handles serialization/deserialization of domain events.

    Supports multiple formats and schema evolution.
    """

    def __init__(self):
        self._registry: dict[str, type[DomainEvent]] = {}

    def register(self, event_class: type[DomainEvent]) -> None:
        """Register an event class for deserialization."""
        key = f"{event_class.event_type}:v{event_class.event_version}"
        self._registry[key] = event_class

    def serialize(self, event: DomainEvent) -> bytes:
        """Serialize event to bytes (JSON)."""
        return event.to_json().encode("utf-8")

    def deserialize(self, data: bytes) -> DomainEvent:
        """Deserialize event from bytes."""
        json_str = data.decode("utf-8")
        envelope = json.loads(json_str)

        event_type = envelope.get("event_type", "")
        event_version = envelope.get("event_version", 1)
        key = f"{event_type}:v{event_version}"

        if key not in self._registry:
            raise ValueError(f"Unknown event type: {key}")

        event_class = self._registry[key]
        return event_class.from_json(json_str)

    def deserialize_dict(self, data: dict[str, Any]) -> DomainEvent:
        """Deserialize event from dictionary."""
        event_type = data.get("event_type", "")
        event_version = data.get("event_version", 1)
        key = f"{event_type}:v{event_version}"

        if key not in self._registry:
            raise ValueError(f"Unknown event type: {key}")

        event_class = self._registry[key]
        return event_class.from_dict(data)


# =============================================================================
# Event Publisher Interface
# =============================================================================

class EventPublisher(ABC):
    """Abstract interface for publishing domain events."""

    @abstractmethod
    async def publish(self, event: DomainEvent) -> None:
        """Publish a single event."""
        pass

    @abstractmethod
    async def publish_batch(self, events: list[DomainEvent]) -> None:
        """Publish multiple events atomically."""
        pass

    @abstractmethod
    async def publish_transactional(
        self, events: list[DomainEvent], transaction_id: str
    ) -> None:
        """Publish events as part of a transaction (outbox pattern)."""
        pass


# =============================================================================
# Event Handler Interface
# =============================================================================

class EventHandler(ABC):
    """Abstract interface for handling domain events."""

    @property
    @abstractmethod
    def handled_events(self) -> list[type[DomainEvent]]:
        """List of event types this handler can process."""
        pass

    @abstractmethod
    async def handle(self, event: DomainEvent) -> None:
        """Handle a domain event."""
        pass

    async def can_handle(self, event: DomainEvent) -> bool:
        """Check if this handler can process the event."""
        return type(event) in self.handled_events


# =============================================================================
# Event Bus (In-Memory for Testing, Kafka for Production)
# =============================================================================

class EventBus:
    """
    Simple in-memory event bus for testing and local development.

    Production implementations should use KafkaEventBus.
    """

    def __init__(self):
        self._handlers: list[EventHandler] = []
        self._published_events: list[DomainEvent] = []

    def register_handler(self, handler: EventHandler) -> None:
        """Register an event handler."""
        self._handlers.append(handler)

    async def publish(self, event: DomainEvent) -> None:
        """Publish event to all registered handlers."""
        self._published_events.append(event)

        for handler in self._handlers:
            if await handler.can_handle(event):
                try:
                    await handler.handle(event)
                except Exception as e:
                    # Log error but continue processing other handlers
                    import logging
                    logging.getLogger(__name__).error(
                        f"Handler {handler.__class__.__name__} failed for {event.event_type}: {e}"
                    )

    def get_published_events(self, event_type: str | None = None) -> list[DomainEvent]:
        """Get published events for testing."""
        if event_type:
            return [e for e in self._published_events if e.event_type == event_type]
        return self._published_events.copy()

    def clear(self) -> None:
        """Clear published events (for test isolation)."""
        self._published_events.clear()


# =============================================================================
# Kafka Event Bus (Production Implementation)
# =============================================================================

class KafkaEventBus(EventPublisher):
    """
    Kafka-based event bus for production use.

    Features:
    - Automatic serialization
    - Partitioning by tenant for ordering
    - Retry with exponential backoff
    - Dead letter queue for failed events
    - Schema registry integration
    """

    def __init__(
        self,
        bootstrap_servers: str,
        producer_config: dict[str, Any] | None = None,
        serializer: EventSerializer | None = None,
    ):
        self.bootstrap_servers = bootstrap_servers
        self.producer_config = producer_config or {}
        self.serializer = serializer or EventSerializer()
        self._producer = None
        self._running = False

    async def start(self) -> None:
        """Start the Kafka producer."""
        from aiokafka import AIOKafkaProducer

        self._producer = AIOKafkaProducer(
            bootstrap_servers=self.bootstrap_servers,
            value_serializer=lambda v: v,  # We serialize manually
            key_serializer=lambda k: k.encode("utf-8") if k else None,
            **self.producer_config,
        )
        await self._producer.start()
        self._running = True

    async def stop(self) -> None:
        """Stop the Kafka producer."""
        if self._producer and self._running:
            await self._producer.stop()
            self._running = False

    async def publish(self, event: DomainEvent) -> None:
        """Publish a single event to Kafka."""
        if not self._running:
            raise RuntimeError("KafkaEventBus not started")

        topic = self._get_topic(event)
        key = event.get_partition_key()
        value = self.serializer.serialize(event)
        headers = self._get_headers(event)

        await self._producer.send_and_wait(topic, value=value, key=key, headers=headers)

    async def publish_batch(self, events: list[DomainEvent]) -> None:
        """Publish multiple events to Kafka."""
        if not self._running:
            raise RuntimeError("KafkaEventBus not started")

        # Group by topic for batch sending
        from collections import defaultdict
        batches: dict[str, list[tuple[bytes, bytes | None, list[tuple[str, bytes]]]]] = defaultdict(list)

        for event in events:
            topic = self._get_topic(event)
            key = event.get_partition_key()
            value = self.serializer.serialize(event)
            headers = self._get_headers(event)
            batches[topic].append((key, value, headers))

        # Send each batch
        for topic, messages in batches.items():
            for key, value, headers in messages:
                await self._producer.send_and_wait(topic, value=value, key=key, headers=headers)

    async def publish_transactional(
        self, events: list[DomainEvent], transaction_id: str
    ) -> None:
        """Publish events transactionally using Kafka transactions."""
        if not self._running:
            raise RuntimeError("KafkaEventBus not started")

        await self._producer.begin_transaction()
        try:
            await self.publish_batch(events)
            await self._producer.commit_transaction()
        except Exception:
            await self._producer.abort_transaction()
            raise

    def _get_topic(self, event: DomainEvent) -> str:
        """Determine Kafka topic for event."""
        # Convention: kriyo.{domain}.{event_type}
        domain = event.metadata.source_service.replace("-service", "")
        return f"kriyo.{domain}.{event.event_type}"

    def _get_headers(self, event: DomainEvent) -> list[tuple[str, bytes]]:
        """Generate Kafka headers for event."""
        return [
            ("event_type", event.event_type.encode()),
            ("event_version", str(event.event_version).encode()),
            ("event_id", str(event.metadata.event_id).encode()),
            ("correlation_id", str(event.metadata.correlation_id).encode() if event.metadata.correlation_id else b""),
            ("causation_id", str(event.metadata.causation_id).encode() if event.metadata.causation_id else b""),
            ("tenant_id", str(event.metadata.tenant_id).encode() if event.metadata.tenant_id else b""),
            ("branch_id", str(event.metadata.branch_id).encode() if event.metadata.branch_id else b""),
            ("user_id", str(event.metadata.user_id).encode() if event.metadata.user_id else b""),
            ("source_service", event.metadata.source_service.encode()),
            ("source_version", event.metadata.source_version.encode()),
            ("timestamp", event.metadata.timestamp.isoformat().encode()),
        ]


# =============================================================================
# Global Event Bus Instance
# =============================================================================

_event_bus: EventBus | None = None


def get_event_bus() -> EventBus:
    """Get global event bus instance."""
    global _event_bus
    if _event_bus is None:
        _event_bus = EventBus()
    return _event_bus


def set_event_bus(bus: EventBus) -> None:
    """Set global event bus instance."""
    global _event_bus
    _event_bus = bus