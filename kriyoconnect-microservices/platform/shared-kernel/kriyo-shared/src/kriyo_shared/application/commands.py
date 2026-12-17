"""
Command definitions for KriyoConnect.

Commands represent intentions to change state.
They are processed by CommandHandlers and return results or raise exceptions.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Generic, TypeVar
from uuid import uuid4

from pydantic import BaseModel, Field

from kriyo_shared.domain.identifiers import EntityId, TenantId, UserId


R = TypeVar("R")


@dataclass(frozen=True, slots=True)
class Command(Generic[R]):
    """
    Base command class.

    Commands are immutable and represent a request to perform an action.
    They carry all data needed for execution.
    """

    command_id: str = field(default_factory=lambda: str(uuid4()))
    timestamp: datetime = field(default_factory=datetime.utcnow)
    tenant_id: TenantId | None = None
    user_id: UserId | None = None
    correlation_id: str | None = None


class CommandHandler(ABC, Generic[R]):
    """Base command handler interface."""

    @abstractmethod
    async def handle(self, command: Command[R]) -> R:
        """Handle the command and return result."""
        pass


# =============================================================================
# Common Command Base Classes
# =============================================================================

@dataclass(frozen=True, slots=True)
class CreateCommand(Command[EntityId]):
    """Base command for creating entities."""

    pass


@dataclass(frozen=True, slots=True)
class UpdateCommand(Command[bool]):
    """Base command for updating entities."""

    entity_id: EntityId


@dataclass(frozen=True, slots=True)
class DeleteCommand(Command[bool]):
    """Base command for deleting entities."""

    entity_id: EntityId
    hard_delete: bool = False


# =============================================================================
# Specific Commands (Examples)
# =============================================================================

@dataclass(frozen=True, slots=True)
class CreateInvoiceCommand(CreateCommand):
    """Command to create an invoice."""

    vendor_id: EntityId
    invoice_number: str
    invoice_date: datetime
    due_date: datetime
    line_items: list[dict[str, Any]]
    total_amount: str  # Money as string
    currency: str = "INR"
    branch_id: EntityId | None = None


@dataclass(frozen=True, slots=True)
class ApproveInvoiceCommand(Command[bool]):
    """Command to approve an invoice."""

    invoice_id: EntityId
    approver_id: UserId
    comments: str | None = None


@dataclass(frozen=True, slots=True)
class RejectInvoiceCommand(Command[bool]):
    """Command to reject an invoice."""

    invoice_id: EntityId
    rejector_id: UserId
    reason: str


@dataclass(frozen=True, slots=True)
class CreateTripCommand(CreateCommand):
    """Command to create a trip."""

    vehicle_id: EntityId
    driver_id: EntityId
    origin: str
    destination: str
    scheduled_start: datetime
    branch_id: EntityId | None = None


@dataclass(frozen=True, slots=True)
class StartTripCommand(Command[bool]):
    """Command to start a trip."""

    trip_id: EntityId
    driver_id: UserId
    start_odometer: int
    location: dict[str, float]  # lat, lng


@dataclass(frozen=True, slots=True)
class CompleteTripCommand(Command[bool]):
    """Command to complete a trip."""

    trip_id: EntityId
    driver_id: UserId
    end_odometer: int
    location: dict[str, float]
    pod_data: dict[str, Any] | None = None


# =============================================================================
# Command Result Types
# =============================================================================

@dataclass(frozen=True, slots=True)
class CommandResult(Generic[R]):
    """Result of command execution."""

    success: bool
    data: R | None = None
    error: str | None = None
    events: list[Any] = field(default_factory=list)

    @classmethod
    def success_result(cls, data: R, events: list[Any] = None) -> "CommandResult[R]":
        return cls(success=True, data=data, events=events or [])

    @classmethod
    def failure_result(cls, error: str) -> "CommandResult[R]":
        return cls(success=False, error=error)


# =============================================================================
# Pydantic Command Models (for API)
# =============================================================================

class CommandRequest(BaseModel):
    """Base model for command requests via API."""

    correlation_id: str | None = None

    model_config = {
        "extra": "forbid",
    }


class CreateInvoiceRequest(CommandRequest):
    """API request for creating invoice."""

    vendor_id: str
    invoice_number: str
    invoice_date: datetime
    due_date: datetime
    line_items: list[dict[str, Any]]
    total_amount: str
    currency: str = "INR"
    branch_id: str | None = None


class ApproveInvoiceRequest(CommandRequest):
    """API request for approving invoice."""

    approver_id: str
    comments: str | None = None


class RejectInvoiceRequest(CommandRequest):
    """API request for rejecting invoice."""

    rejector_id: str
    reason: str


class CommandResponse(BaseModel, Generic[R]):
    """API response for command execution."""

    success: bool
    data: R | None = None
    error: str | None = None
    command_id: str