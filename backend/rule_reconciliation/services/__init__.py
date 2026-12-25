"""Deterministic rule-based invoice reconciliation services.

No AI, LLM, machine learning or external inference is used anywhere in this
package. All decisions come from normalization, Decimal arithmetic, configured
tolerances and explicit business rules.
"""

from .approval_service import approve_reconciliation, reject_reconciliation, submit_for_approval
from .dashboard_service import dashboard_data, filtered_queryset
from .exception_service import assign_exception, resolve_exception
from .invoice_parser_service import DocumentParseError, parse_invoice_file, validate_upload
from .invoice_service import (
    DuplicateInvoiceError,
    apply_reviewed_invoice,
    register_manual_invoice,
    upload_invoice_file,
)
from .reconciliation_engine_service import RULES_VERSION, run_reconciliation
from .universal_engine import (
    EngineError,
    ExceptionManager,
    ReconciliationEngine,
    ToleranceManager,
    UnsupportedDocumentType,
    DocumentNotFound,
)
from .config import (
    ConfigError,
    RuleConfigurationService,
    UnknownRuleCode,
)

__all__ = [
    'RULES_VERSION',
    'DocumentParseError',
    'DuplicateInvoiceError',
    'EngineError',
    'ExceptionManager',
    'ReconciliationEngine',
    'ToleranceManager',
    'UnsupportedDocumentType',
    'DocumentNotFound',
    'ConfigError',
    'RuleConfigurationService',
    'UnknownRuleCode',
    'apply_reviewed_invoice',
    'approve_reconciliation',
    'assign_exception',
    'dashboard_data',
    'filtered_queryset',
    'parse_invoice_file',
    'register_manual_invoice',
    'reject_reconciliation',
    'resolve_exception',
    'run_reconciliation',
    'submit_for_approval',
    'upload_invoice_file',
    'validate_upload',
]
