"""
Domain Exceptions for KriyoConnect.

Standardized exception hierarchy for domain-level errors.
All services should use these exceptions for consistent error handling.
"""

from __future__ import annotations

from typing import Any


class DomainException(Exception):
    """
    Base exception for all domain errors.

    Provides structured error information for API responses.
    """

    def __init__(
        self,
        message: str,
        code: str | None = None,
        details: dict[str, Any] | None = None,
    ):
        super().__init__(message)
        self.message = message
        self.code = code or self.__class__.__name__.upper().replace("ERROR", "")
        self.details = details or {}

    def to_dict(self) -> dict[str, Any]:
        """Convert to dictionary for API response."""
        return {
            "error": self.code,
            "message": self.message,
            "details": self.details,
        }

    def __str__(self) -> str:
        return f"[{self.code}] {self.message}"


class ValidationError(DomainException):
    """Raised when input validation fails."""

    def __init__(
        self,
        message: str = "Validation failed",
        field_errors: dict[str, list[str]] | None = None,
        **kwargs,
    ):
        details = {"field_errors": field_errors or {}}
        details.update(kwargs.get("details", {}))
        super().__init__(message, code="VALIDATION_ERROR", details=details)
        self.field_errors = field_errors or {}


class NotFoundError(DomainException):
    """Raised when a requested resource is not found."""

    def __init__(
        self,
        resource: str,
        identifier: str | None = None,
        message: str | None = None,
        **kwargs,
    ):
        msg = message or f"{resource} not found"
        if identifier:
            msg += f": {identifier}"
        details = {"resource": resource}
        if identifier:
            details["identifier"] = identifier
        details.update(kwargs.get("details", {}))
        super().__init__(msg, code="NOT_FOUND", details=details)


class ConflictError(DomainException):
    """Raised when a resource conflict occurs (e.g., duplicate)."""

    def __init__(
        self,
        message: str = "Resource conflict",
        conflicting_resource: str | None = None,
        conflicting_field: str | None = None,
        **kwargs,
    ):
        details = {}
        if conflicting_resource:
            details["resource"] = conflicting_resource
        if conflicting_field:
            details["field"] = conflicting_field
        details.update(kwargs.get("details", {}))
        super().__init__(message, code="CONFLICT", details=details)


class AuthorizationError(DomainException):
    """Raised when authorization fails."""

    def __init__(
        self,
        message: str = "Access denied",
        required_permission: str | None = None,
        resource: str | None = None,
        **kwargs,
    ):
        details = {}
        if required_permission:
            details["required_permission"] = required_permission
        if resource:
            details["resource"] = resource
        details.update(kwargs.get("details", {}))
        super().__init__(message, code="AUTHORIZATION_ERROR", details=details)


class AuthenticationError(DomainException):
    """Raised when authentication fails."""

    def __init__(
        self,
        message: str = "Authentication failed",
        reason: str | None = None,
        **kwargs,
    ):
        details = {}
        if reason:
            details["reason"] = reason
        details.update(kwargs.get("details", {}))
        super().__init__(message, code="AUTHENTICATION_ERROR", details=details)


class BusinessRuleViolation(DomainException):
    """Raised when a business rule is violated."""

    def __init__(
        self,
        message: str,
        rule: str | None = None,
        **kwargs,
    ):
        details = {}
        if rule:
            details["rule"] = rule
        details.update(kwargs.get("details", {}))
        super().__init__(message, code="BUSINESS_RULE_VIOLATION", details=details)


class ConcurrencyError(DomainException):
    """Raised when optimistic locking fails."""

    def __init__(
        self,
        message: str = "Resource was modified by another process",
        resource: str | None = None,
        **kwargs,
    ):
        details = {}
        if resource:
            details["resource"] = resource
        details.update(kwargs.get("details", {}))
        super().__init__(message, code="CONCURRENCY_ERROR", details=details)


class RateLimitError(DomainException):
    """Raised when rate limit is exceeded."""

    def __init__(
        self,
        message: str = "Rate limit exceeded",
        limit: int | None = None,
        window_seconds: int | None = None,
        retry_after: int | None = None,
        **kwargs,
    ):
        details = {}
        if limit:
            details["limit"] = limit
        if window_seconds:
            details["window_seconds"] = window_seconds
        if retry_after:
            details["retry_after"] = retry_after
        details.update(kwargs.get("details", {}))
        super().__init__(message, code="RATE_LIMIT_EXCEEDED", details=details)


class ExternalServiceError(DomainException):
    """Raised when an external service call fails."""

    def __init__(
        self,
        message: str = "External service error",
        service: str | None = None,
        status_code: int | None = None,
        response_body: str | None = None,
        **kwargs,
    ):
        details = {}
        if service:
            details["service"] = service
        if status_code:
            details["status_code"] = status_code
        if response_body:
            details["response_body"] = response_body
        details.update(kwargs.get("details", {}))
        super().__init__(message, code="EXTERNAL_SERVICE_ERROR", details=details)


class ConfigurationError(DomainException):
    """Raised when there's a configuration issue."""

    def __init__(
        self,
        message: str = "Configuration error",
        setting: str | None = None,
        **kwargs,
    ):
        details = {}
        if setting:
            details["setting"] = setting
        details.update(kwargs.get("details", {}))
        super().__init__(message, code="CONFIGURATION_ERROR", details=details)


class TenantIsolationError(DomainException):
    """Raised when tenant isolation is violated."""

    def __init__(
        self,
        message: str = "Cross-tenant access denied",
        attempted_tenant_id: str | None = None,
        current_tenant_id: str | None = None,
        **kwargs,
    ):
        details = {}
        if attempted_tenant_id:
            details["attempted_tenant_id"] = attempted_tenant_id
        if current_tenant_id:
            details["current_tenant_id"] = current_tenant_id
        details.update(kwargs.get("details", {}))
        super().__init__(message, code="TENANT_ISOLATION_ERROR", details=details)


class BranchScopeError(DomainException):
    """Raised when branch scope access is violated."""

    def __init__(
        self,
        message: str = "Branch scope access denied",
        attempted_branch_id: str | None = None,
        allowed_branch_ids: list[str] | None = None,
        **kwargs,
    ):
        details = {}
        if attempted_branch_id:
            details["attempted_branch_id"] = attempted_branch_id
        if allowed_branch_ids:
            details["allowed_branch_ids"] = allowed_branch_ids
        details.update(kwargs.get("details", {}))
        super().__init__(message, code="BRANCH_SCOPE_ERROR", details=details)


class QuotaExceededError(DomainException):
    """Raised when a quota limit is exceeded."""

    def __init__(
        self,
        message: str = "Quota exceeded",
        quota_name: str | None = None,
        limit: int | None = None,
        current_usage: int | None = None,
        reset_at: str | None = None,
        **kwargs,
    ):
        details = {}
        if quota_name:
            details["quota_name"] = quota_name
        if limit:
            details["limit"] = limit
        if current_usage:
            details["current_usage"] = current_usage
        if reset_at:
            details["reset_at"] = reset_at
        details.update(kwargs.get("details", {}))
        super().__init__(message, code="QUOTA_EXCEEDED", details=details)


class FeatureNotEnabledError(DomainException):
    """Raised when a feature is not enabled for the tenant."""

    def __init__(
        self,
        message: str = "Feature not enabled",
        feature_key: str | None = None,
        required_plan: str | None = None,
        **kwargs,
    ):
        details = {}
        if feature_key:
            details["feature_key"] = feature_key
        if required_plan:
            details["required_plan"] = required_plan
        details.update(kwargs.get("details", {}))
        super().__init__(message, code="FEATURE_NOT_ENABLED", details=details)


class InvoiceProcessingError(BusinessRuleViolation):
    """Raised when invoice processing fails due to business rules."""

    def __init__(
        self,
        message: str,
        invoice_id: str | None = None,
        stage: str | None = None,
        **kwargs,
    ):
        details = {}
        if invoice_id:
            details["invoice_id"] = invoice_id
        if stage:
            details["stage"] = stage
        details.update(kwargs.get("details", {}))
        super().__init__(message, rule="invoice_processing", details=details)


class MatchingError(BusinessRuleViolation):
    """Raised when 3-way matching fails."""

    def __init__(
        self,
        message: str,
        invoice_id: str | None = None,
        po_id: str | None = None,
        grn_id: str | None = None,
        mismatch_type: str | None = None,
        **kwargs,
    ):
        details = {}
        if invoice_id:
            details["invoice_id"] = invoice_id
        if po_id:
            details["po_id"] = po_id
        if grn_id:
            details["grn_id"] = grn_id
        if mismatch_type:
            details["mismatch_type"] = mismatch_type
        details.update(kwargs.get("details", {}))
        super().__init__(message, rule="matching", details=details)


class ApprovalError(BusinessRuleViolation):
    """Raised when approval workflow fails."""

    def __init__(
        self,
        message: str,
        approval_id: str | None = None,
        step: str | None = None,
        **kwargs,
    ):
        details = {}
        if approval_id:
            details["approval_id"] = approval_id
        if step:
            details["step"] = step
        details.update(kwargs.get("details", {}))
        super().__init__(message, rule="approval", details=details)


class PaymentError(BusinessRuleViolation):
    """Raised when payment processing fails."""

    def __init__(
        self,
        message: str,
        payment_id: str | None = None,
        reason: str | None = None,
        **kwargs,
    ):
        details = {}
        if payment_id:
            details["payment_id"] = payment_id
        if reason:
            details["reason"] = reason
        details.update(kwargs.get("details", {}))
        super().__init__(message, rule="payment", details=details)


class ComplianceError(BusinessRuleViolation):
    """Raised when compliance validation fails."""

    def __init__(
        self,
        message: str,
        document_type: str | None = None,
        document_id: str | None = None,
        **kwargs,
    ):
        details = {}
        if document_type:
            details["document_type"] = document_type
        if document_id:
            details["document_id"] = document_id
        details.update(kwargs.get("details", {}))
        super().__init__(message, rule="compliance", details=details)