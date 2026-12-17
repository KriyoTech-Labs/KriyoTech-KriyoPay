"""
Kriyo Events - Domain Event Definitions

This package contains all domain events shared across KriyoConnect microservices.
Events are organized by domain and follow consistent naming conventions.

Event Naming Convention:
- {domain}.{entity}.{action} (e.g., "finance.invoice.created")
- Past tense for events that have occurred
- Include all relevant data for consumers to act without additional queries
"""

from kriyo_events.base import (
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

# Finance events
from kriyo_events.finance.invoice import (
    InvoiceCreatedEvent,
    InvoiceUpdatedEvent,
    InvoiceDeletedEvent,
    InvoiceSubmittedEvent,
    InvoiceApprovedEvent,
    InvoiceRejectedEvent,
    InvoicePaidEvent,
    InvoiceExportedEvent,
)

from kriyo_events.finance.payment import (
    PayoutCreatedEvent,
    PayoutApprovedEvent,
    PayoutPaidEvent,
    PayoutFailedEvent,
    PaymentAllocatedEvent,
    BankStatementImportedEvent,
    ReconciliationCompletedEvent,
)

from kriyo_events.finance.ledger import (
    JournalEntryCreatedEvent,
    JournalEntryPostedEvent,
    ExportGeneratedEvent,
    TallyExportCompletedEvent,
)

# Fleet events
from kriyo_events.fleet.vehicle import (
    VehicleCreatedEvent,
    VehicleUpdatedEvent,
    VehicleDeletedEvent,
    VehicleDocumentAddedEvent,
    VehicleStatusChangedEvent,
)

from kriyo_events.fleet.trip import (
    TripCreatedEvent,
    TripUpdatedEvent,
    TripStartedEvent,
    TripCompletedEvent,
    TripCancelledEvent,
    TripStopArrivedEvent,
    TripStopDepartedEvent,
    TripPODUploadedEvent,
)

from kriyo_events.fleet.dispatch import (
    DispatchPlanCreatedEvent,
    DispatchPlanUpdatedEvent,
    DispatchPlanExecutedEvent,
    DockAppointmentScheduledEvent,
    DockAppointmentCheckedInEvent,
    DockAppointmentCheckedOutEvent,
)

from kriyo_events.fleet.driver import (
    DriverCreatedEvent,
    DriverUpdatedEvent,
    DriverDocumentAddedEvent,
    DriverSalaryCalculatedEvent,
    DriverAdvanceCreatedEvent,
    DriverScoreUpdatedEvent,
    SafetyEventRecordedEvent,
)

from kriyo_events.fleet.tracking import (
    LocationUpdatedEvent,
    GeofenceCreatedEvent,
    GeofenceEventTriggeredEvent,
    RouteDeviationDetectedEvent,
    ETAPredictedEvent,
)

# Procurement events
from kriyo_events.procurement.po import (
    PurchaseOrderCreatedEvent,
    PurchaseOrderUpdatedEvent,
    PurchaseOrderApprovedEvent,
    PurchaseOrderCancelledEvent,
)

from kriyo_events.procurement.grn import (
    GRNCreatedEvent,
    GRNUpdatedEvent,
    GRNQualityInspectedEvent,
)

from kriyo_events.procurement.vendor import (
    VendorCreatedEvent,
    VendorUpdatedEvent,
    VendorPortalAccessGrantedEvent,
)

# Identity events
from kriyo_events.identity.user import (
    UserCreatedEvent,
    UserUpdatedEvent,
    UserActivatedEvent,
    UserDeactivatedEvent,
    UserMFAEnabledEvent,
    UserMFADisabledEvent,
)

from kriyo_events.identity.tenant import (
    TenantCreatedEvent,
    TenantUpdatedEvent,
    TenantSuspendedEvent,
    TenantActivatedEvent,
    BranchCreatedEvent,
    BranchUpdatedEvent,
    MembershipCreatedEvent,
    MembershipUpdatedEvent,
    InvitationSentEvent,
    InvitationAcceptedEvent,
)

# Compliance events
from kriyo_events.compliance.ewaybill import (
    EWayBillGeneratedEvent,
    EWayBillUpdatedEvent,
    EWayBillCancelledEvent,
)

from kriyo_events.compliance.einvoice import (
    EInvoiceGeneratedEvent,
    EInvoiceCancelledEvent,
)

from kriyo_events.compliance.gstr import (
    GSTRFetchedEvent,
    GSTRMatchedEvent,
)

# Communications events
from kriyo_events.communications.notification import (
    NotificationSentEvent,
    NotificationDeliveredEvent,
    NotificationFailedEvent,
    WhatsAppMessageReceivedEvent,
    WhatsAppMessageSentEvent,
)

# AI events
from kriyo_events.ai.extraction import (
    ExtractionStartedEvent,
    ExtractionCompletedEvent,
    ExtractionFailedEvent,
    DocumentExtractedEvent,
)

from kriyo_events.ai.anomaly import (
    AnomalyDetectedEvent,
    AnomalyResolvedEvent,
)

from kriyo_events.ai.copilot import (
    CopilotQueryReceivedEvent,
    CopilotResponseGeneratedEvent,
)

__all__ = [
    # Base
    "DomainEvent",
    "EventMetadata",
    "EventSerializer",
    "EventPublisher",
    "EventHandler",
    "EventBus",
    "KafkaEventBus",
    "get_event_bus",
    "set_event_bus",
    # Finance - Invoice
    "InvoiceCreatedEvent",
    "InvoiceUpdatedEvent",
    "InvoiceDeletedEvent",
    "InvoiceSubmittedEvent",
    "InvoiceApprovedEvent",
    "InvoiceRejectedEvent",
    "InvoicePaidEvent",
    "InvoiceExportedEvent",
    # Finance - Payment
    "PayoutCreatedEvent",
    "PayoutApprovedEvent",
    "PayoutPaidEvent",
    "PayoutFailedEvent",
    "PaymentAllocatedEvent",
    "BankStatementImportedEvent",
    "ReconciliationCompletedEvent",
    # Finance - Ledger
    "JournalEntryCreatedEvent",
    "JournalEntryPostedEvent",
    "ExportGeneratedEvent",
    "TallyExportCompletedEvent",
    # Fleet - Vehicle
    "VehicleCreatedEvent",
    "VehicleUpdatedEvent",
    "VehicleDeletedEvent",
    "VehicleDocumentAddedEvent",
    "VehicleStatusChangedEvent",
    # Fleet - Trip
    "TripCreatedEvent",
    "TripUpdatedEvent",
    "TripStartedEvent",
    "TripCompletedEvent",
    "TripCancelledEvent",
    "TripStopArrivedEvent",
    "TripStopDepartedEvent",
    "TripPODUploadedEvent",
    # Fleet - Dispatch
    "DispatchPlanCreatedEvent",
    "DispatchPlanUpdatedEvent",
    "DispatchPlanExecutedEvent",
    "DockAppointmentScheduledEvent",
    "DockAppointmentCheckedInEvent",
    "DockAppointmentCheckedOutEvent",
    # Fleet - Driver
    "DriverCreatedEvent",
    "DriverUpdatedEvent",
    "DriverDocumentAddedEvent",
    "DriverSalaryCalculatedEvent",
    "DriverAdvanceCreatedEvent",
    "DriverScoreUpdatedEvent",
    "SafetyEventRecordedEvent",
    # Fleet - Tracking
    "LocationUpdatedEvent",
    "GeofenceCreatedEvent",
    "GeofenceEventTriggeredEvent",
    "RouteDeviationDetectedEvent",
    "ETAPredictedEvent",
    # Procurement - PO
    "PurchaseOrderCreatedEvent",
    "PurchaseOrderUpdatedEvent",
    "PurchaseOrderApprovedEvent",
    "PurchaseOrderCancelledEvent",
    # Procurement - GRN
    "GRNCreatedEvent",
    "GRNUpdatedEvent",
    "GRNQualityInspectedEvent",
    # Procurement - Vendor
    "VendorCreatedEvent",
    "VendorUpdatedEvent",
    "VendorPortalAccessGrantedEvent",
    # Identity - User
    "UserCreatedEvent",
    "UserUpdatedEvent",
    "UserActivatedEvent",
    "UserDeactivatedEvent",
    "UserMFAEnabledEvent",
    "UserMFADisabledEvent",
    # Identity - Tenant
    "TenantCreatedEvent",
    "TenantUpdatedEvent",
    "TenantSuspendedEvent",
    "TenantActivatedEvent",
    "BranchCreatedEvent",
    "BranchUpdatedEvent",
    "MembershipCreatedEvent",
    "MembershipUpdatedEvent",
    "InvitationSentEvent",
    "InvitationAcceptedEvent",
    # Compliance - E-Way Bill
    "EWayBillGeneratedEvent",
    "EWayBillUpdatedEvent",
    "EWayBillCancelledEvent",
    # Compliance - E-Invoice
    "EInvoiceGeneratedEvent",
    "EInvoiceCancelledEvent",
    # Compliance - GSTR
    "GSTRFetchedEvent",
    "GSTRMatchedEvent",
    # Communications
    "NotificationSentEvent",
    "NotificationDeliveredEvent",
    "NotificationFailedEvent",
    "WhatsAppMessageReceivedEvent",
    "WhatsAppMessageSentEvent",
    # AI
    "ExtractionStartedEvent",
    "ExtractionCompletedEvent",
    "ExtractionFailedEvent",
    "DocumentExtractedEvent",
    "AnomalyDetectedEvent",
    "AnomalyResolvedEvent",
    "CopilotQueryReceivedEvent",
    "CopilotResponseGeneratedEvent",
]