"""
Role-Based Access Control (RBAC) definitions for KriyoConnect.

Defines the standard roles, permissions, resources, and actions used across
all services. Services can extend these with domain-specific permissions.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import ClassVar


class Resource(str, Enum):
    """System resources that can be accessed."""

    # Platform resources
    TENANT = "tenant"
    BRANCH = "branch"
    WORKSPACE = "workspace"
    USER = "user"
    ROLE = "role"
    MEMBERSHIP = "membership"
    INVITATION = "invitation"
    API_KEY = "api_key"
    AUDIT_LOG = "audit_log"
    FEATURE_FLAG = "feature_flag"
    PLAN = "plan"
    SUBSCRIPTION = "subscription"
    BILLING = "billing"

    # Finance resources
    INVOICE = "invoice"
    INVOICE_LINE = "invoice_line"
    EXTRACTION = "extraction"
    MATCHING = "matching"
    EXCEPTION = "exception"
    APPROVAL = "approval"
    APPROVAL_RULE = "approval_rule"
    PAYOUT = "payout"
    BANK_STATEMENT = "bank_statement"
    RECONCILIATION = "reconciliation"
    EXPORT = "export"
    DUPLICATE_CHECK = "duplicate_check"
    DOCUMENT = "document"
    VENDOR = "vendor"
    PURCHASE_ORDER = "purchase_order"
    GRN = "grn"
    CREDIT_DEBIT_NOTE = "credit_debit_note"
    LEDGER_ACCOUNT = "ledger_account"
    JOURNAL_ENTRY = "journal_entry"
    BUDGET = "budget"
    TAX_RATE = "tax_rate"
    TALLY_MAPPING = "tally_mapping"

    # Fleet resources
    VEHICLE = "vehicle"
    VEHICLE_DOCUMENT = "vehicle_document"
    GPS_DEVICE = "gps_device"
    FUEL_CARD = "fuel_card"
    MAINTENANCE = "maintenance"
    WORK_ORDER = "work_order"
    WORKSHOP = "workshop"
    TYRE = "tyre"
    SPARE_PART = "spare_part"
    STOCK_MOVEMENT = "stock_movement"
    INCIDENT = "incident"
    INSURANCE = "insurance"
    TRANSPORT_ORDER = "transport_order"
    LORRY_RECEIPT = "lorry_receipt"
    TRIP = "trip"
    TRIP_STOP = "trip_stop"
    DISPATCH_PLAN = "dispatch_plan"
    DOCK = "dock"
    DOCK_APPOINTMENT = "dock_appointment"
    RETURN_LOAD = "return_load"
    CUSTOMER = "customer"
    SHIPMENT_LINK = "shipment_link"
    DRIVER = "driver"
    DRIVER_DOCUMENT = "driver_document"
    PAY_POLICY = "pay_policy"
    SALARY_RECORD = "salary_record"
    ADVANCE = "advance"
    SCORECARD = "scorecard"
    SAFETY_EVENT = "safety_event"
    ROSTER = "roster"
    BONUS = "bonus"
    LOCATION_SAMPLE = "location_sample"
    GEOFENCE = "geofence"
    GEOFENCE_EVENT = "geofence_event"
    ROUTE_SNAPSHOT = "route_snapshot"
    ETA_PREDICTION = "eta_prediction"
    LOAD = "load"
    TRUCK = "truck"
    BID = "bid"
    MATCH = "match"
    ESCROW = "escrow"
    RATING = "rating"

    # AI/ML resources
    MODEL = "model"
    PREDICTION = "prediction"
    ANOMALY = "anomaly"
    EXTRACTION_JOB = "extraction_job"
    COPILOT_SESSION = "copilot_session"
    DOCUMENT_EMBEDDING = "document_embedding"

    # Communications resources
    TEMPLATE = "template"
    MESSAGE = "message"
    NOTIFICATION = "notification"
    CONSENT = "consent"
    WEBHOOK = "webhook"
    CAMPAIGN = "campaign"

    # Compliance resources
    EWAY_BILL = "eway_bill"
    EINVOICE = "einvoice"
    GSTR = "gstr"
    VAHAN = "vahan"
    SARATHI = "sarathi"
    TDS_GST = "tds_gst"
    COMPLIANCE_DOCUMENT = "compliance_document"
    COMPLIANCE_ALERT = "compliance_alert"


class Action(str, Enum):
    """Actions that can be performed on resources."""

    CREATE = "create"
    READ = "read"
    UPDATE = "update"
    DELETE = "delete"
    LIST = "list"
    EXPORT = "export"
    IMPORT = "import"
    APPROVE = "approve"
    REJECT = "reject"
    DELEGATE = "delegate"
    ESCALATE = "escalate"
    OVERRIDE = "override"
    CANCEL = "cancel"
    VOID = "void"
    PRINT = "print"
    DOWNLOAD = "download"
    UPLOAD = "upload"
    SYNC = "sync"
    EXECUTE = "execute"
    SCHEDULE = "schedule"
    ASSIGN = "assign"
    UNASSIGN = "unassign"
    VERIFY = "verify"
    MATCH = "match"
    EXTRACT = "extract"
    REVIEW = "review"
    PAY = "pay"
    RECONCILE = "reconcile"
    SETTLE = "settle"
    TRACK = "track"
    DISPATCH = "dispatch"
    START = "start"
    COMPLETE = "complete"
    SUBMIT = "submit"
    GENERATE = "generate"
    VALIDATE = "validate"


@dataclass(frozen=True, slots=True)
class Permission:
    """
    A specific permission combining resource and action.

    Format: "{resource}:{action}" (e.g., "invoice:create", "trip:read")
    """

    resource: Resource
    action: Action

    def __str__(self) -> str:
        return f"{self.resource.value}:{self.action.value}"

    def __repr__(self) -> str:
        return f"Permission({self.resource.value}:{self.action.value})"

    @classmethod
    def from_string(cls, value: str) -> Permission:
        """Parse permission from string format 'resource:action'."""
        try:
            resource_str, action_str = value.split(":", 1)
            return cls(Resource(resource_str), Action(action_str))
        except (ValueError, KeyError) as e:
            raise ValueError(f"Invalid permission format: {value}") from e

    def implies(self, other: Permission) -> bool:
        """Check if this permission implies another (for hierarchical permissions)."""
        if self.resource != other.resource:
            return False
        # Admin actions imply read
        if self.action in (Action.CREATE, Action.UPDATE, Action.DELETE, Action.APPROVE):
            return other.action == Action.READ
        return self == other


class Role(str, Enum):
    """
    Standard system roles.

    These are the base roles. Services can define additional roles
    but should map them to these standard roles for cross-service auth.
    """

    # Platform roles
    SUPER_ADMIN = "super_admin"
    ADMIN = "admin"
    SUPPORT = "support"
    BILLING_ADMIN = "billing_admin"
    READ_ONLY = "read_only"

    # Tenant roles
    OWNER = "owner"
    FINANCE = "finance"
    PURCHASE = "purchase"
    STORE = "store"
    APPROVER = "approver"
    AUDITOR = "auditor"
    FLEET = "fleet"
    DISPATCHER = "dispatcher"
    DRIVER = "driver"
    ACCOUNTANT = "accountant"
    HR = "hr"
    OPERATIONS = "operations"
    COMPLIANCE = "compliance"
    IT_ADMIN = "it_admin"

    # External roles
    VENDOR = "vendor"
    CUSTOMER = "customer"


# =============================================================================
# Default Role-Permission Mappings
# =============================================================================

# Platform role permissions
PLATFORM_ROLE_PERMISSIONS: dict[Role, set[Permission]] = {
    Role.SUPER_ADMIN: {Permission(r, a) for r in Resource for a in Action},
    Role.ADMIN: {
        Permission(r, a)
        for r in [
            Resource.TENANT,
            Resource.BRANCH,
            Resource.WORKSPACE,
            Resource.USER,
            Resource.ROLE,
            Resource.MEMBERSHIP,
            Resource.INVITATION,
            Resource.AUDIT_LOG,
            Resource.FEATURE_FLAG,
            Resource.PLAN,
            Resource.SUBSCRIPTION,
            Resource.BILLING,
        ]
        for a in [Action.CREATE, Action.READ, Action.UPDATE, Action.DELETE, Action.LIST]
    },
    Role.SUPPORT: {
        Permission(r, a)
        for r in [
            Resource.TENANT,
            Resource.BRANCH,
            Resource.WORKSPACE,
            Resource.USER,
            Resource.MEMBERSHIP,
            Resource.AUDIT_LOG,
        ]
        for a in [Action.READ, Action.LIST]
    },
    Role.BILLING_ADMIN: {
        Permission(r, a)
        for r in [Resource.PLAN, Resource.SUBSCRIPTION, Resource.BILLING, Resource.INVOICE]
        for a in [Action.CREATE, Action.READ, Action.UPDATE, Action.DELETE, Action.LIST]
    },
    Role.READ_ONLY: {
        Permission(r, Action.READ)
        for r in Resource
    },
}

# Tenant role permissions
TENANT_ROLE_PERMISSIONS: dict[Role, set[Permission]] = {
    Role.OWNER: {
        Permission(r, a)
        for r in Resource
        for a in Action
        if r not in [Resource.TENANT, Resource.PLAN, Resource.SUBSCRIPTION, Resource.BILLING]
    },
    Role.FINANCE: {
        Permission(r, a)
        for r in [
            Resource.INVOICE,
            Resource.INVOICE_LINE,
            Resource.EXTRACTION,
            Resource.MATCHING,
            Resource.EXCEPTION,
            Resource.APPROVAL,
            Resource.PAYOUT,
            Resource.BANK_STATEMENT,
            Resource.RECONCILIATION,
            Resource.EXPORT,
            Resource.CREDIT_DEBIT_NOTE,
            Resource.LEDGER_ACCOUNT,
            Resource.JOURNAL_ENTRY,
            Resource.BUDGET,
            Resource.TAX_RATE,
            Resource.VENDOR,
            Resource.PURCHASE_ORDER,
            Resource.GRN,
            Resource.TALLY_MAPPING,
        ]
        for a in [Action.CREATE, Action.READ, Action.UPDATE, Action.DELETE, Action.LIST, Action.APPROVE, Action.EXPORT]
    },
    Role.PURCHASE: {
        Permission(r, a)
        for r in [
            Resource.VENDOR,
            Resource.PURCHASE_ORDER,
            Resource.GRN,
            Resource.INVOICE,
            Resource.MATCHING,
            Resource.EXCEPTION,
        ]
        for a in [Action.CREATE, Action.READ, Action.UPDATE, Action.LIST, Action.APPROVE]
    },
    Role.STORE: {
        Permission(r, a)
        for r in [Resource.GRN, Resource.SPARE_PART, Resource.STOCK_MOVEMENT, Resource.INVOICE]
        for a in [Action.CREATE, Action.READ, Action.UPDATE, Action.LIST]
    },
    Role.APPROVER: {
        Permission(r, a)
        for r in [Resource.INVOICE, Resource.EXCEPTION, Resource.APPROVAL, Resource.PAYOUT, Resource.PURCHASE_ORDER]
        for a in [Action.READ, Action.LIST, Action.APPROVE, Action.REJECT, Action.DELEGATE]
    },
    Role.AUDITOR: {
        Permission(r, Action.READ)
        for r in [
            Resource.INVOICE,
            Resource.EXCEPTION,
            Resource.APPROVAL,
            Resource.PAYOUT,
            Resource.BANK_STATEMENT,
            Resource.RECONCILIATION,
            Resource.JOURNAL_ENTRY,
            Resource.AUDIT_LOG,
        ]
    },
    Role.FLEET: {
        Permission(r, a)
        for r in [
            Resource.VEHICLE,
            Resource.VEHICLE_DOCUMENT,
            Resource.GPS_DEVICE,
            Resource.FUEL_CARD,
            Resource.MAINTENANCE,
            Resource.WORK_ORDER,
            Resource.WORKSHOP,
            Resource.TYRE,
            Resource.SPARE_PART,
            Resource.STOCK_MOVEMENT,
            Resource.INCIDENT,
            Resource.INSURANCE,
            Resource.TRANSPORT_ORDER,
            Resource.LORRY_RECEIPT,
            Resource.TRIP,
            Resource.TRIP_STOP,
            Resource.DISPATCH_PLAN,
            Resource.DOCK,
            Resource.DOCK_APPOINTMENT,
            Resource.RETURN_LOAD,
            Resource.CUSTOMER,
            Resource.SHIPMENT_LINK,
            Resource.DRIVER,
            Resource.DRIVER_DOCUMENT,
            Resource.PAY_POLICY,
            Resource.SALARY_RECORD,
            Resource.ADVANCE,
            Resource.SCORECARD,
            Resource.SAFETY_EVENT,
            Resource.ROSTER,
            Resource.BONUS,
            Resource.LOCATION_SAMPLE,
            Resource.GEOFENCE,
            Resource.GEOFENCE_EVENT,
            Resource.ROUTE_SNAPSHOT,
            Resource.ETA_PREDICTION,
        ]
        for a in [Action.CREATE, Action.READ, Action.UPDATE, Action.DELETE, Action.LIST, Action.ASSIGN, Action.DISPATCH]
    },
    Role.DISPATCHER: {
        Permission(r, a)
        for r in [
            Resource.TRANSPORT_ORDER,
            Resource.LORRY_RECEIPT,
            Resource.TRIP,
            Resource.TRIP_STOP,
            Resource.DISPATCH_PLAN,
            Resource.DOCK,
            Resource.DOCK_APPOINTMENT,
            Resource.RETURN_LOAD,
            Resource.VEHICLE,
            Resource.DRIVER,
            Resource.LOCATION_SAMPLE,
            Resource.GEOFENCE,
            Resource.ROUTE_SNAPSHOT,
            Resource.ETA_PREDICTION,
        ]
        for a in [Action.CREATE, Action.READ, Action.UPDATE, Action.LIST, Action.DISPATCH, Action.ASSIGN]
    },
    Role.DRIVER: {
        Permission(r, a)
        for r in [
            Resource.TRIP,
            Resource.TRIP_STOP,
            Resource.LOCATION_SAMPLE,
            Resource.DRIVER_DOCUMENT,
            Resource.SHIPMENT_LINK,
            Resource.INCIDENT,
        ]
        for a in [Action.READ, Action.UPDATE, Action.START, Action.COMPLETE, Action.SUBMIT, Action.UPLOAD]
    },
    Role.ACCOUNTANT: {
        Permission(r, a)
        for r in [
            Resource.LEDGER_ACCOUNT,
            Resource.JOURNAL_ENTRY,
            Resource.BUDGET,
            Resource.TAX_RATE,
            Resource.TALLY_MAPPING,
            Resource.EXPORT,
            Resource.BANK_STATEMENT,
            Resource.RECONCILIATION,
        ]
        for a in [Action.CREATE, Action.READ, Action.UPDATE, Action.LIST, Action.EXPORT]
    },
    Role.HR: {
        Permission(r, a)
        for r in [
            Resource.DRIVER,
            Resource.DRIVER_DOCUMENT,
            Resource.PAY_POLICY,
            Resource.SALARY_RECORD,
            Resource.ADVANCE,
            Resource.SCORECARD,
            Resource.ROSTER,
            Resource.BONUS,
            Resource.USER,
            Resource.MEMBERSHIP,
        ]
        for a in [Action.CREATE, Action.READ, Action.UPDATE, Action.LIST]
    },
    Role.OPERATIONS: {
        Permission(r, a)
        for r in [
            Resource.TRANSPORT_ORDER,
            Resource.LORRY_RECEIPT,
            Resource.TRIP,
            Resource.DISPATCH_PLAN,
            Resource.DOCK,
            Resource.DOCK_APPOINTMENT,
            Resource.RETURN_LOAD,
            Resource.INCIDENT,
            Resource.SHIPMENT_LINK,
        ]
        for a in [Action.CREATE, Action.READ, Action.UPDATE, Action.LIST, Action.DISPATCH]
    },
    Role.COMPLIANCE: {
        Permission(r, a)
        for r in [
            Resource.EWAY_BILL,
            Resource.EINVOICE,
            Resource.GSTR,
            Resource.VAHAN,
            Resource.SARATHI,
            Resource.TDS_GST,
            Resource.COMPLIANCE_DOCUMENT,
            Resource.COMPLIANCE_ALERT,
            Resource.VEHICLE_DOCUMENT,
            Resource.DRIVER_DOCUMENT,
        ]
        for a in [Action.CREATE, Action.READ, Action.UPDATE, Action.LIST, Action.GENERATE, Action.VALIDATE]
    },
    Role.IT_ADMIN: {
        Permission(r, a)
        for r in [
            Resource.USER,
            Resource.ROLE,
            Resource.MEMBERSHIP,
            Resource.API_KEY,
            Resource.FEATURE_FLAG,
            Resource.AUDIT_LOG,
        ]
        for a in [Action.CREATE, Action.READ, Action.UPDATE, Action.DELETE, Action.LIST]
    },
    Role.VENDOR: {
        Permission(r, a)
        for r in [
            Resource.INVOICE,
            Resource.DOCUMENT,
            Resource.PAYOUT,
        ]
        for a in [Action.CREATE, Action.READ, Action.LIST, Action.UPLOAD]
    },
    Role.CUSTOMER: {
        Permission(r, a)
        for r in [
            Resource.SHIPMENT_LINK,
            Resource.LORRY_RECEIPT,
            Resource.INVOICE,
        ]
        for a in [Action.READ, Action.LIST, Action.DOWNLOAD, Action.PRINT]
    },
}


def get_permissions_for_role(role: Role, is_platform: bool = False) -> set[Permission]:
    """Get all permissions for a given role."""
    if is_platform:
        return PLATFORM_ROLE_PERMISSIONS.get(role, set())
    return TENANT_ROLE_PERMISSIONS.get(role, set())


def role_has_permission(role: Role, permission: Permission, is_platform: bool = False) -> bool:
    """Check if a role has a specific permission."""
    permissions = get_permissions_for_role(role, is_platform)
    return any(p.implies(permission) for p in permissions)


# =============================================================================
# Permission Constants for Common Use
# =============================================================================

# Finance permissions
INVOICE_CREATE = Permission(Resource.INVOICE, Action.CREATE)
INVOICE_READ = Permission(Resource.INVOICE, Action.READ)
INVOICE_UPDATE = Permission(Resource.INVOICE, Action.UPDATE)
INVOICE_DELETE = Permission(Resource.INVOICE, Action.DELETE)
INVOICE_LIST = Permission(Resource.INVOICE, Action.LIST)
INVOICE_APPROVE = Permission(Resource.INVOICE, Action.APPROVE)
INVOICE_EXPORT = Permission(Resource.INVOICE, Action.EXTRACT)

EXCEPTION_READ = Permission(Resource.EXCEPTION, Action.READ)
EXCEPTION_UPDATE = Permission(Resource.EXCEPTION, Action.UPDATE)
EXCEPTION_OVERRIDE = Permission(Resource.EXCEPTION, Action.OVERRIDE)

APPROVAL_CREATE = Permission(Resource.APPROVAL, Action.CREATE)
APPROVAL_APPROVE = Permission(Resource.APPROVAL, Action.APPROVE)
APPROVAL_REJECT = Permission(Resource.APPROVAL, Action.REJECT)

PAYOUT_CREATE = Permission.Resource.PAYOUT, Action.CREATE
PAYOUT_APPROVE = Permission.Resource.PAYOUT, Action.APPROVE
PAYOUT_PAY = Permission.Resource.PAYOUT, Action.PAY

# Fleet permissions
VEHICLE_CREATE = Permission(Resource.VEHICLE, Action.CREATE)
VEHICLE_READ = Permission(Resource.VEHICLE, Action.READ)
VEHICLE_UPDATE = Permission(Resource.VEHICLE, Action.UPDATE)
VEHICLE_DELETE = Permission(Resource.VEHICLE, Action.DELETE)

TRIP_CREATE = Permission(Resource.TRIP, Action.CREATE)
TRIP_READ = Permission(Resource.TRIP, Action.READ)
TRIP_UPDATE = Permission(Resource.TRIP, Action.UPDATE)
TRIP_DISPATCH = Permission(Resource.TRIP, Action.DISPATCH)
TRIP_START = Permission(Resource.TRIP, Action.START)
TRIP_COMPLETE = Permission(Resource.TRIP, Action.COMPLETE)

DISPATCH_CREATE = Permission(Resource.DISPATCH_PLAN, Action.CREATE)
DISPATCH_READ = Permission(Resource.DISPATCH_PLAN, Action.READ)
DISPATCH_EXECUTE = Permission(Resource.DISPATCH_PLAN, Action.EXECUTE)

DRIVER_READ = Permission(Resource.DRIVER, Action.READ)
DRIVER_UPDATE = Permission(Resource.DRIVER, Action.UPDATE)
DRIVER_SALARY = Permission(Resource.SALARY_RECORD, Action.CREATE)

# Tracking permissions
LOCATION_READ = Permission(Resource.LOCATION_SAMPLE, Action.READ)
GEOFENCE_CREATE = Permission(Resource.GEOFENCE, Action.CREATE)
GEOFENCE_READ = Permission(Resource.GEOFENCE, Action.READ)

# AI permissions
EXTRACTION_CREATE = Permission(Resource.EXTRACTION_JOB, Action.CREATE)
EXTRACTION_READ = Permission(Resource.EXTRACTION_JOB, Action.READ)
ANOMALY_READ = Permission(Resource.ANOMALY, Action.READ)
COPILOT_EXECUTE = Permission(Resource.COPILOT_SESSION, Action.EXECUTE)