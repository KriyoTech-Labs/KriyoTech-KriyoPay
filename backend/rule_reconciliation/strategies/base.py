"""Abstract base interface for document-type reconciliation strategies.

Every strategy implements the same interface so a single shared engine can
execute supplier invoices, freight invoices, fuel bills and maintenance
invoices without duplicating reconciliation logic. All logic is deterministic:
normalization, Decimal arithmetic and explicit business rules. No AI/ML.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from decimal import Decimal
from typing import Any, Dict, List, Optional


@dataclass
class RuleCheck:
    """Result of one validation rule."""

    rule_code: str
    status: str  # PASS / FAIL / WARN / SKIP
    severity: str = 'HIGH'
    expected: str = ''
    actual: str = ''
    difference: str = ''
    tolerance: str = ''
    message: str = ''
    evidence: Dict[str, Any] = field(default_factory=dict)
    exception_code: str = ''
    is_blocking: bool = True

    def to_dict(self) -> Dict[str, Any]:
        return {
            'rule_code': self.rule_code,
            'status': self.status,
            'severity': self.severity,
            'expected': str(self.expected),
            'actual': str(self.actual),
            'difference': str(self.difference),
            'tolerance': str(self.tolerance),
            'message': self.message,
            'evidence': self.evidence,
            'exception_code': self.exception_code,
            'is_blocking': self.is_blocking,
        }


@dataclass
class StrategyContext:
    """Execution context shared by every strategy."""

    document_type: str
    document_id: str
    tenant_id: str
    branch_id: Optional[str] = None
    user_id: Optional[str] = None
    config: Dict[str, Any] = field(default_factory=dict)
    reference_document_ids: List[str] = field(default_factory=list)
    resolved_document: Optional[Any] = None


@dataclass
class StrategyResult:
    """Standardized outcome returned by every strategy."""

    document_type: str
    document_id: str
    status: str  # MATCHED / PARTIALLY_MATCHED / MISMATCHED / DUPLICATE / UNDER_REVIEW
    matched_amount: Decimal = Decimal('0.00')
    expected_amount: Decimal = Decimal('0.00')
    difference: Decimal = Decimal('0.00')
    rule_checks: List[RuleCheck] = field(default_factory=list)
    exceptions: List[Dict[str, Any]] = field(default_factory=list)
    comparison_rows: List[Dict[str, Any]] = field(default_factory=list)
    totals: Dict[str, Any] = field(default_factory=dict)
    summary: Dict[str, Any] = field(default_factory=dict)
    partial: bool = False

    @property
    def passed_rules(self) -> int:
        return sum(1 for c in self.rule_checks if c.status == 'PASS')

    @property
    def failed_rules(self) -> int:
        return sum(1 for c in self.rule_checks if c.status == 'FAIL')

    @property
    def warned_rules(self) -> int:
        return sum(1 for c in self.rule_checks if c.status == 'WARN')

    @property
    def total_rules(self) -> int:
        return len(self.rule_checks)


class ReconciliationStrategy(ABC):
    """Interface every document-type strategy must implement."""

    @abstractmethod
    def get_document_type(self) -> str:
        """Return the document type code this strategy handles."""

    @abstractmethod
    def validate_document(self, context: StrategyContext) -> bool:
        """Return True if the source document exists and is reconcilable."""

    @abstractmethod
    def get_matching_rules(self) -> List[str]:
        """Return rule codes applicable to this document type, in execution order."""

    @abstractmethod
    def prepare_context(self, context: StrategyContext) -> StrategyContext:
        """Resolve the source document and enrich the context before execution."""

    @abstractmethod
    def execute_reconciliation(self, context: StrategyContext) -> StrategyResult:
        """Run all applicable rules and produce a standardized result."""

    def calculate_result(
        self, rule_checks: List[RuleCheck], exceptions: List[Dict[str, Any]]
    ) -> str:
        """Derive the execution status from rule checks and exceptions."""
        codes = {c.rule_code: c.status for c in rule_checks}
        if any(c.status == 'FAIL' and c.exception_code == 'DUPLICATE_INVOICE' for c in rule_checks):
            return 'DUPLICATE'
        blocking_failures = [
            c for c in rule_checks if c.status == 'FAIL' and c.is_blocking
        ]
        if blocking_failures:
            return 'MISMATCHED'
        if any(c.status == 'WARN' for c in rule_checks):
            return 'PARTIALLY_MATCHED'
        if any(c.status == 'SKIP' for c in rule_checks):
            return 'UNDER_REVIEW'
        return 'MATCHED'

    def generate_exceptions(self, rule_checks: List[RuleCheck]) -> List[Dict[str, Any]]:
        """Build exception records from failed or warned rule checks."""
        exceptions: List[Dict[str, Any]] = []
        seen = set()
        for check in rule_checks:
            if check.status in {'PASS', 'SKIP'}:
                continue
            key = (check.rule_code, check.exception_code or check.rule_code)
            if key in seen:
                continue
            seen.add(key)
            exceptions.append({
                'rule_code': check.rule_code,
                'exception_code': check.exception_code or check.rule_code,
                'description': check.message,
                'expected_value': str(check.expected),
                'actual_value': str(check.actual),
                'severity': check.severity,
                'blocking': check.is_blocking,
                'details': {'evidence': check.evidence},
            })
        return exceptions
