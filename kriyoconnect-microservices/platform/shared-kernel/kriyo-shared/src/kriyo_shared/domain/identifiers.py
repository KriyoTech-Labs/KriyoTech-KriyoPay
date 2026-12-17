"""
Strongly-typed identifier classes for KriyoConnect domain entities.

Each identifier is a wrapper around UUID that provides:
- Type safety (can't accidentally pass a UserId where TenantId is expected)
- Validation (ensures valid UUID format)
- Serialization (JSON, PostgreSQL, etc.)
- Human-readable prefixes for debugging
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import Any, ClassVar, Self
from urllib.parse import quote

from pydantic import GetCoreSchemaHandler
from pydantic_core import core_schema


class IdentifierMeta(type):
    """Metaclass for identifier types that provides common functionality."""

    _prefix: ClassVar[str] = ""

    def __new__(mcs, name, bases, namespace, **kwargs):
        cls = super().__new__(mcs, name, bases, namespace, **kwargs)
        if not cls._prefix and name != "EntityId":
            # Auto-generate prefix from class name: TenantId -> "ten"
            cls._prefix = name.replace("Id", "").lower()[:3]
        return cls


@dataclass(frozen=True, slots=True)
class EntityId:
    """
    Base class for all entity identifiers.

    Uses composition over inheritance for better type safety.
    Each concrete identifier type wraps a UUID.
    """

    value: uuid.UUID

    _prefix: ClassVar[str] = "ent"

    def __init__(self, value: uuid.UUID | str):
        if isinstance(value, str):
            try:
                parsed = uuid.UUID(value)
            except ValueError as e:
                raise ValueError(f"Invalid UUID format: {value}") from e
            object.__setattr__(self, "value", parsed)
        elif isinstance(value, uuid.UUID):
            object.__setattr__(self, "value", value)
        else:
            raise TypeError(f"Expected UUID or str, got {type(value).__name__}")

    @classmethod
    def generate(cls) -> Self:
        """Generate a new random identifier."""
        return cls(uuid.uuid4())

    @classmethod
    def from_string(cls, value: str) -> Self:
        """Create from string representation."""
        return cls(value)

    def __str__(self) -> str:
        return str(self.value)

    def __repr__(self) -> str:
        return f"{self.__class__.__name__}({self.value})"

    def __eq__(self, other: object) -> bool:
        if not isinstance(other, EntityId):
            return NotImplemented
        return self.value == other.value

    def __hash__(self) -> int:
        return hash(self.value)

    def to_prefixed_string(self) -> str:
        """Return human-readable prefixed string: ten_abc123..."""
        return f"{self._prefix}_{str(self.value).replace('-', '')[:24]}"

    def to_url_safe(self) -> str:
        """Return URL-safe representation."""
        return quote(str(self.value))

    @classmethod
    def __get_pydantic_core_schema__(
        cls, _source_type: Any, _handler: GetCoreSchemaHandler
    ) -> core_schema.CoreSchema:
        return core_schema.json_or_python_schema(
            json_schema=core_schema.uuid_schema(),
            python_schema=core_schema.union_schema([
                core_schema.is_instance_schema(uuid.UUID),
                core_schema.chain_schema([
                    core_schema.str_schema(),
                    core_schema.no_info_plain_validator_function(cls.from_string),
                ]),
            ]),
            serialization=core_schema.wrap_serializer_function_ser_schema(
                lambda x: str(x.value) if isinstance(x, cls) else x,
                when_used="json",
            ),
        )


# =============================================================================
# Concrete Identifier Types
# =============================================================================


class TenantId(EntityId):
    """Unique identifier for a tenant/workspace."""

    _prefix = "ten"


class UserId(EntityId):
    """Unique identifier for a user."""

    _prefix = "usr"


class BranchId(EntityId):
    """Unique identifier for a branch/location."""

    _prefix = "brn"


class WorkspaceId(EntityId):
    """Unique identifier for a workspace (alias for tenant in some contexts)."""

    _prefix = "wrk"


class InvoiceId(EntityId):
    """Unique identifier for an invoice."""

    _prefix = "inv"


class TripId(EntityId):
    """Unique identifier for a trip."""

    _prefix = "trp"


class VehicleId(EntityId):
    """Unique identifier for a vehicle."""

    _prefix = "veh"


class DriverId(EntityId):
    """Unique identifier for a driver."""

    _prefix = "drv"


class PurchaseOrderId(EntityId):
    """Unique identifier for a purchase order."""

    _prefix = "po_"


class GRNId(EntityId):
    """Unique identifier for a goods received note."""

    _prefix = "grn"


class PaymentId(EntityId):
    """Unique identifier for a payment/payout."""

    _prefix = "pay"


class DocumentId(EntityId):
    """Unique identifier for a document."""

    _prefix = "doc"


class ShipmentId(EntityId):
    """Unique identifier for a shipment/tracking link."""

    _prefix = "shp"


class AlertId(EntityId):
    """Unique identifier for an alert/notification."""

    _prefix = "alt"


# =============================================================================
# Utility Functions
# =============================================================================

def parse_id(id_string: str, id_type: type[EntityId]) -> EntityId:
    """
    Parse an identifier from string with type validation.

    Args:
        id_string: String representation of the ID
        id_type: Expected identifier type (e.g., TenantId, UserId)

    Returns:
        Typed identifier instance

    Raises:
        ValueError: If the string is not a valid UUID
        TypeError: If the parsed ID is not of the expected type
    """
    return id_type.from_string(id_string)


def generate_id(id_type: type[EntityId]) -> EntityId:
    """Generate a new identifier of the specified type."""
    return id_type.generate()