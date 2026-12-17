"""
Invoice domain events for KriyoConnect.
"""

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import Field

from kriyo_shared.domain.events import DomainEvent
from kriyo_shared.domain.identifiers import InvoiceId, TenantId, UserId, BranchId
from kriyo_shared.domain.value_objects import Money


class InvoiceCreatedEvent(DomainEvent):
    """Event raised when an invoice is created."""

    event_type: str = "finance.invoice.created"
    event_version: int = 1

    invoice_id: InvoiceId
    vendor_id: UUID
    invoice_number: str
    invoice_date: datetime
    due_date: datetime
    total_amount: Money
    branch_id: BranchId | None = None
    source: str = "manual"  # manual, email, whatsapp, portal, api
    line_items_count: int


class InvoiceUpdatedEvent(DomainEvent):
    """Event raised when an invoice is updated."""

    event_type: str = "finance.invoice.updated"
    event_version: int = 1

    invoice_id: InvoiceId
    changed_fields: dict[str, Any]
    previous_values: dict[str, Any]


class InvoiceDeletedEvent(DomainEvent):
    """Event raised when an invoice is deleted."""

    event_type: str = "finance.invoice.deleted"
    event_version: int = 1

    invoice_id: InvoiceId
    deleted_by: UserId
    reason: str | None = None


class InvoiceSubmittedEvent(DomainEvent):
    """Event raised when an invoice is submitted for approval."""

    event_type: str = "finance.invoice.submitted"
    event_version: int = 1

    invoice_id: InvoiceId
    submitted_by: UserId
    approval_rule_id: UUID | None = None


class InvoiceApprovedEvent(DomainEvent):
    """Event raised when an invoice is approved."""

    event_type: str = "finance.invoice.approved"
    event_version: int = 1

    invoice_id: InvoiceId
    approved_by: UserId
    approval_step: int
    comments: str | None = None


class InvoiceRejectedEvent(DomainEvent):
    """Event raised when an invoice is rejected."""

    event_type: str = "finance.invoice.rejected"
    event_version: int = 1

    invoice_id: InvoiceId
    rejected_by: UserId
    reason: str
    approval_step: int


class InvoicePaidEvent(DomainEvent):
    """Event raised when an invoice is paid."""

    event_type: str = "finance.invoice.paid"
    event_version: int = 1

    invoice_id: InvoiceId
    payout_id: UUID
    paid_amount: Money
    payment_date: datetime
    payment_method: str


class InvoiceExportedEvent(DomainEvent):
    """Event raised when an invoice is exported to ERP."""

    event_type: str = "finance.invoice.exported"
    event_version: int = 1

    invoice_id: InvoiceId
    export_id: UUID
    erp_system: str  # tally, dynamics, erpnext, zoho
    export_format: str