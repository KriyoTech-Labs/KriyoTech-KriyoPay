"""Document registry and rule registry for strategies."""

from __future__ import annotations

from typing import Dict, List, Optional

from django.apps import apps
from django.core.exceptions import ImproperlyConfigured

from rule_reconciliation.models import RuleReconciliation


class StrategyNotFound(ImproperlyConfigured):
    """Raised when no strategy is registered for a document type."""


class DocumentRegistry:
    """Maps document type codes to strategy classes and source models."""

    def __init__(self) -> None:
        self._strategies: Dict[str, type] = {}
        self._source_models: Dict[str, str] = {}

    def register(self, document_type: str, strategy_cls: type, source_model: Optional[str] = None) -> None:
        if document_type in self._strategies:
            raise ImproperlyConfigured(
                f'Document type {document_type} already has a registered strategy.'
            )
        self._strategies[document_type] = strategy_cls
        if source_model:
            self._source_models[document_type] = source_model

    def get_strategy(self, document_type: str) -> type:
        if document_type not in self._strategies:
            raise StrategyNotFound(
                f'No reconciliation strategy registered for document type {document_type}.'
            )
        return self._strategies[document_type]

    def get_source_model(self, document_type: str):
        model_label = self._source_models.get(document_type)
        if not model_label:
            return None
        try:
            return apps.get_model(model_label)
        except LookupError:
            return None

    def is_supported(self, document_type: str) -> bool:
        return document_type in self._strategies

    def supported_types(self) -> List[str]:
        return list(self._strategies.keys())

    def document_exists(self, tenant, document_type: str, document_id) -> bool:
        model = self.get_source_model(document_type)
        if model is None:
            return True
        return model.objects.filter(tenant=tenant, pk=document_id).exists()


document_registry = DocumentRegistry()


class RuleRegistry:
    """In-memory registry of rule definitions used for execution ordering."""

    def __init__(self) -> None:
        self._rules: Dict[str, List[Dict]] = {}

    def register_rules(self, document_type: str, rules: List[Dict]) -> None:
        self._rules[document_type] = list(rules)

    def get_rules(self, document_type: str) -> List[Dict]:
        return list(self._rules.get(document_type, []))


rule_registry = RuleRegistry()


def register_strategy(document_type: str, source_model: Optional[str] = None):
    def decorator(cls):
        document_registry.register(document_type, cls, source_model=source_model)
        return cls
    return decorator


def get_strategy_for(document_type: str) -> type:
    return document_registry.get_strategy(document_type)


def is_document_type_supported(document_type: str) -> bool:
    return document_registry.is_supported(document_type)


def supported_document_types() -> List[str]:
    return document_registry.supported_types()
