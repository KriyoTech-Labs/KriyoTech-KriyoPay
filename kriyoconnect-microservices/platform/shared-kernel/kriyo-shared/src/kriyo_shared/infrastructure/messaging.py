"""
Messaging infrastructure for KriyoConnect.

Provides Kafka producer/consumer with event publishing,
consumer groups, and dead letter handling.
"""

from __future__ import annotations

import asyncio
import json
import logging
from abc import ABC, abstractmethod
from collections.abc import AsyncGenerator, Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import Any

from aiokafka import AIOKafkaConsumer, AIOKafkaProducer
from aiokafka.errors import KafkaError

from kriyo_shared.domain.events import DomainEvent, EventMetadata, EventSerializer
from kriyo_shared.infrastructure.config import MessagingConfig

logger = logging.getLogger(__name__)


# =============================================================================
# Producer
# =============================================================================

_kafka_producer: AIOKafkaProducer | None = None


async def get_kafka_producer(config: MessagingConfig | None = None) -> AIOKafkaProducer:
    """Get or create Kafka producer."""
    global _kafka_producer
    if _kafka_producer is None:
        if config is None:
            config = MessagingConfig()
        _kafka_producer = AIOKafkaProducer(
            bootstrap_servers=config.bootstrap_servers,
            client_id=config.client_id,
            acks=config.acks,
            retries=config.retries,
            retry_backoff_ms=config.retry_backoff_ms,
            compression_type=config.compression_type,
            max_batch_size=config.max_batch_size,
            linger_ms=config.linger_ms,
            buffer_memory=config.buffer_memory,
            value_serializer=lambda v: v,  # We serialize manually
            key_serializer=lambda k: k.encode("utf-8") if k else None,
        )
        await _kafka_producer.start()
    return _kafka_producer


async def close_kafka_producer() -> None:
    """Close Kafka producer."""
    global _kafka_producer
    if _kafka_producer:
        await _kafka_producer.stop()
        _kafka_producer = None


# =============================================================================
# Consumer
# =============================================================================

@dataclass
class ConsumerConfig:
    """Configuration for Kafka consumer."""

    group_id: str
    topics: list[str]
    bootstrap_servers: str
    auto_offset_reset: str = "latest"
    enable_auto_commit: bool = True
    auto_commit_interval_ms: int = 5000
    max_poll_records: int = 500
    session_timeout_ms: int = 30000
    heartbeat_interval_ms: int = 10000
    isolation_level: str = "read_committed"


async def get_kafka_consumer(config: ConsumerConfig) -> AIOKafkaConsumer:
    """Create Kafka consumer."""
    consumer = AIOKafkaConsumer(
        *config.topics,
        bootstrap_servers=config.bootstrap_servers,
        group_id=config.group_id,
        auto_offset_reset=config.auto_offset_reset,
        enable_auto_commit=config.enable_auto_commit,
        auto_commit_interval_ms=config.auto_commit_interval_ms,
        max_poll_records=config.max_poll_records,
        session_timeout_ms=config.session_timeout_ms,
        heartbeat_interval_ms=config.heartbeat_interval_ms,
        isolation_level=config.isolation_level,
        value_deserializer=lambda v: v,  # We deserialize manually
        key_deserializer=lambda k: k.decode("utf-8") if k else None,
    )
    await consumer.start()
    return consumer


# =============================================================================
# Event Publishing
# =============================================================================

class EventPublisher:
    """High-level event publisher with retry and batching."""

    def __init__(
        self,
        producer: AIOKafkaProducer,
        serializer: EventSerializer,
        topic_prefix: str = "kriyo",
    ):
        self._producer = producer
        self._serializer = serializer
        self._topic_prefix = topic_prefix

    def _get_topic(self, event: DomainEvent) -> str:
        """Determine Kafka topic for event."""
        domain = event.metadata.source_service.replace("-service", "")
        return f"{self._topic_prefix}.{domain}.{event.event_type}"

    def _get_headers(self, event: DomainEvent) -> list[tuple[str, bytes]]:
        """Generate Kafka headers."""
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

    async def publish(self, event: DomainEvent) -> None:
        """Publish a single event."""
        topic = self._get_topic(event)
        key = event.get_partition_key()
        value = self._serializer.serialize(event)
        headers = self._get_headers(event)

        try:
            await self._producer.send_and_wait(topic, value=value, key=key, headers=headers)
            logger.debug(f"Published event {event.event_type} to {topic}")
        except KafkaError as e:
            logger.error(f"Failed to publish event {event.event_type}: {e}")
            raise

    async def publish_batch(self, events: list[DomainEvent]) -> None:
        """Publish multiple events."""
        # Group by topic for efficiency
        from collections import defaultdict

        batches: dict[str, list[tuple[bytes | None, bytes, list[tuple[str, bytes]]]]] = defaultdict(list)

        for event in events:
            topic = self._get_topic(event)
            key = event.get_partition_key()
            value = self._serializer.serialize(event)
            headers = self._get_headers(event)
            batches[topic].append((key, value, headers))

        for topic, messages in batches.items():
            for key, value, headers in messages:
                try:
                    await self._producer.send_and_wait(topic, value=value, key=key, headers=headers)
                except KafkaError as e:
                    logger.error(f"Failed to publish event to {topic}: {e}")
                    raise

    async def publish_transactional(
        self, events: list[DomainEvent], transaction_id: str
    ) -> None:
        """Publish events as a transaction."""
        await self._producer.begin_transaction()
        try:
            await self.publish_batch(events)
            await self._producer.commit_transaction()
        except Exception:
            await self._producer.abort_transaction()
            raise


# =============================================================================
# Event Consuming
# =============================================================================

MessageHandler = Callable[[DomainEvent], Any]


class EventConsumer:
    """High-level event consumer with handler registration."""

    def __init__(
        self,
        consumer: AIOKafkaConsumer,
        serializer: EventSerializer,
        handlers: dict[str, list[MessageHandler]] | None = None,
    ):
        self._consumer = consumer
        self._serializer = serializer
        self._handlers: dict[str, list[MessageHandler]] = handlers or {}
        self._running = False

    def register_handler(self, event_type: str, handler: MessageHandler) -> None:
        """Register a handler for an event type."""
        if event_type not in self._handlers:
            self._handlers[event_type] = []
        self._handlers[event_type].append(handler)

    async def start(self) -> None:
        """Start consuming events."""
        self._running = True
        async for message in self._consumer:
            if not self._running:
                break
            await self._process_message(message)

    async def stop(self) -> None:
        """Stop consuming events."""
        self._running = False
        await self._consumer.stop()

    async def _process_message(self, message) -> None:
        """Process a single Kafka message."""
        try:
            event = self._serializer.deserialize(message.value)
            await self._dispatch_event(event)
        except Exception as e:
            logger.error(f"Failed to process message: {e}")
            # Could send to DLQ here
            raise

    async def _dispatch_event(self, event: DomainEvent) -> None:
        """Dispatch event to registered handlers."""
        handlers = self._handlers.get(event.event_type, [])
        for handler in handlers:
            try:
                if asyncio.iscoroutinefunction(handler):
                    await handler(event)
                else:
                    handler(event)
            except Exception as e:
                logger.error(f"Handler {handler.__name__} failed for {event.event_type}: {e}")
                # Continue with other handlers


# =============================================================================
# Consumer Group Manager
# =============================================================================

class ConsumerGroupManager:
    """Manage multiple consumer groups for a service."""

    def __init__(self, config: MessagingConfig):
        self._config = config
        self._consumers: dict[str, EventConsumer] = {}

    def create_consumer(
        self,
        group_id: str,
        topics: list[str],
        serializer: EventSerializer,
    ) -> EventConsumer:
        """Create a new consumer group."""
        consumer_config = ConsumerConfig(
            group_id=f"{self._config.client_id}.{group_id}",
            topics=topics,
            bootstrap_servers=self._config.bootstrap_servers,
        )
        consumer = await get_kafka_consumer(consumer_config)
        event_consumer = EventConsumer(consumer, serializer)
        self._consumers[group_id] = event_consumer
        return event_consumer

    async def start_all(self) -> None:
        """Start all consumer groups."""
        for consumer in self._consumers.values():
            asyncio.create_task(consumer.start())

    async def stop_all(self) -> None:
        """Stop all consumer groups."""
        for consumer in self._consumers.values():
            await consumer.stop()


# =============================================================================
# Dead Letter Queue Handler
# =============================================================================

class DLQHandler:
    """Handle failed messages by sending to dead letter queue."""

    def __init__(
        self,
        producer: AIOKafkaProducer,
        dlq_topic_suffix: str = ".dlq",
    ):
        self._producer = producer
        self._dlq_topic_suffix = dlq_topic_suffix

    async def send_to_dlq(
        self,
        original_topic: str,
        message_value: bytes,
        message_key: bytes | None,
        headers: list[tuple[str, bytes]],
        error: str,
    ) -> None:
        """Send failed message to DLQ."""
        dlq_topic = f"{original_topic}{self._dlq_topic_suffix}"
        dlq_headers = headers + [
            ("original_topic", original_topic.encode()),
            ("error", error.encode()),
            ("failed_at", __import__("datetime").datetime.utcnow().isoformat().encode()),
        ]
        await self._producer.send_and_wait(
            dlq_topic, value=message_value, key=message_key, headers=dlq_headers
        )


# =============================================================================
# Outbox Pattern (for transactional event publishing)
# =============================================================================

@dataclass
class OutboxEvent:
    """Event stored in outbox table for transactional publishing."""

    id: str
    aggregate_id: str
    aggregate_type: str
    event_type: str
    payload: dict[str, Any]
    metadata: dict[str, Any]
    created_at: str
    published_at: str | None = None
    attempts: int = 0


class OutboxPublisher:
    """
    Publish events from outbox table (polled by background worker).

    This ensures events are published even if the message broker is temporarily unavailable.
    """

    def __init__(
        self,
        producer: AIOKafkaProducer,
        serializer: EventSerializer,
        batch_size: int = 100,
    ):
        self._producer = producer
        self._serializer = serializer
        self._batch_size = batch_size

    async def publish_outbox_events(
        self,
        get_events: Callable[[int], AsyncGenerator[OutboxEvent, None]],
        mark_published: Callable[[str], Any],
    ) -> int:
        """Publish events from outbox."""
        published = 0
        async for event in get_events(self._batch_size):
            try:
                domain_event = self._serializer.deserialize_dict(event.payload)
                domain_event.metadata = EventMetadata.from_dict(event.metadata)

                topic = f"kriyo.{event.aggregate_type}.{event.event_type}"
                key = event.aggregate_id
                value = self._serializer.serialize(domain_event)

                await self._producer.send_and_wait(topic, value=value, key=key)
                await mark_published(event.id)
                published += 1
            except Exception as e:
                logger.error(f"Failed to publish outbox event {event.id}: {e}")
                # Increment attempts, will retry later
        return published