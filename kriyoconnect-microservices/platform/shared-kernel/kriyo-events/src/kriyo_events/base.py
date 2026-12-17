"""
Base event classes for Kriyo Events.

Re-exports core event infrastructure from kriyo-shared.
"""

from kriyo_shared.domain.events import (
    DomainEvent,
    EventMetadata,
    EventSerializer,
    EventPublisher,
    EventHandler,
    EventBus,
    KafkaEventBus,
    get_event_bus,
    set_event_bus,
)

__all__ = [
    "DomainEvent",
    "EventMetadata",
    "EventSerializer",
    "EventPublisher",
    "EventHandler",
    "EventBus",
    "KafkaEventBus",
    "get_event_bus",
    "set_event_bus",
]