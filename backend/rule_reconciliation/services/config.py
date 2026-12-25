"""Rule configuration management for the reconciliation engine.

Handles activation, versioning and validation of rule configurations per
tenant/document type. Never executes arbitrary code stored in the database.
"""

from __future__ import annotations

from decimal import Decimal, InvalidOperation
from typing import Any, Dict, List, Optional

from django.db import transaction

from accounts.models import User
from tenants.models import Tenant

from rule_reconciliation.models import RuleConfig
from rule_reconciliation.strategies.registry import (
    document_registry,
    is_document_type_supported,
    rule_registry,
)


class ConfigError(ValueError):
    pass


class UnknownRuleCode(ConfigError):
    pass


def _decimal(value, default='0') -> Decimal:
    try:
        if value is None or value == '':
            return Decimal(default)
        if isinstance(value, Decimal):
            return value
        return Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError):
        return Decimal(default)


class RuleConfigurationService:
    """Service for managing rule configurations."""

    CANONICAL_RULES: Dict[str, List[Dict[str, Any]]] = {
        'SUPPLIER_INVOICE': [
            {'rule_code': 'INVOICE_MATCH', 'name': 'Invoice Identity', 'category': 'IDENTITY',
             'severity': 'HIGH', 'is_blocking': True, 'tolerance_amount': '0.00', 'tolerance_percent': '0.000',
             'execution_priority': 10,
             'description': 'Validates invoice number, date and processing state.'},
            {'rule_code': 'SUPPLIER_MATCH', 'name': 'Supplier Matching', 'category': 'PARTY',
             'severity': 'HIGH', 'is_blocking': True, 'tolerance_amount': '0.00', 'tolerance_percent': '0.000',
             'execution_priority': 20,
             'description': 'Resolves and validates the supplier/vendor.'},
            {'rule_code': 'GSTIN_VALIDATION', 'name': 'GSTIN Validation', 'category': 'PARTY',
             'severity': 'HIGH', 'is_blocking': True, 'tolerance_amount': '0.00', 'tolerance_percent': '0.000',
             'execution_priority': 30,
             'description': 'Validates GSTIN format and supplier GSTIN match.'},
            {'rule_code': 'PO_MATCH', 'name': 'Purchase Order Matching', 'category': 'REFERENCE',
             'severity': 'HIGH', 'is_blocking': True, 'tolerance_amount': '0.00', 'tolerance_percent': '0.000',
             'execution_priority': 40,
             'description': 'Matches PO number, supplier and line items.'},
            {'rule_code': 'GRN_THREE_WAY', 'name': '3-Way GRN Matching', 'category': 'REFERENCE',
             'severity': 'HIGH', 'is_blocking': True, 'tolerance_amount': '0.00', 'tolerance_percent': '0.000',
             'execution_priority': 50,
             'description': 'Validates ordered vs received vs invoiced quantities.'},
            {'rule_code': 'TAX_VALIDATION', 'name': 'Tax Validation', 'category': 'TAX',
             'severity': 'HIGH', 'is_blocking': True, 'tolerance_amount': '0.02', 'tolerance_percent': '0.000',
             'execution_priority': 60,
             'description': 'Validates CGST/SGST/IGST and grand-total arithmetic.'},
            {'rule_code': 'AMOUNT_MATCH', 'name': 'Amount Matching', 'category': 'AMOUNT',
             'severity': 'HIGH', 'is_blocking': True, 'tolerance_amount': '0.00', 'tolerance_percent': '0.000',
             'execution_priority': 70,
             'description': 'Compares invoice total vs expected within tolerance.'},
            {'rule_code': 'DUPLICATE_MATCH', 'name': 'Duplicate Detection', 'category': 'DUPLICATE',
             'severity': 'HIGH', 'is_blocking': True, 'tolerance_amount': '0.00', 'tolerance_percent': '0.000',
             'execution_priority': 80,
             'description': 'Detects duplicate supplier invoices.'},
        ],
        'FREIGHT_INVOICE': [
            {'rule_code': 'TRANSPORTER_IDENTIFICATION', 'name': 'Transporter Identification', 'category': 'PARTY',
             'severity': 'HIGH', 'is_blocking': True, 'tolerance_amount': '0.00', 'tolerance_percent': '0.000',
             'execution_priority': 10, 'description': 'Identifies the transporter/consignor.'},
            {'rule_code': 'TRIP_REFERENCE_MATCH', 'name': 'Trip Reference Match', 'category': 'REFERENCE',
             'severity': 'HIGH', 'is_blocking': True, 'tolerance_amount': '0.00', 'tolerance_percent': '0.000',
             'execution_priority': 20, 'description': 'Matches the shipment/trip record.'},
            {'rule_code': 'VEHICLE_REGISTRATION_MATCH', 'name': 'Vehicle Registration Match', 'category': 'PARTY',
             'severity': 'HIGH', 'is_blocking': True, 'tolerance_amount': '0.00', 'tolerance_percent': '0.000',
             'execution_priority': 30, 'description': 'Matches vehicle registration to trip.'},
            {'rule_code': 'FREIGHT_RATE_VALIDATION', 'name': 'Freight Rate Validation', 'category': 'RATE',
             'severity': 'HIGH', 'is_blocking': True, 'tolerance_amount': '0.00', 'tolerance_percent': '0.000',
             'execution_priority': 40, 'description': 'Validates agreed freight amount.'},
            {'rule_code': 'DISTANCE_RATE_CALCULATION', 'name': 'Distance & Rate Calculation', 'category': 'RATE',
             'severity': 'MEDIUM', 'is_blocking': False, 'tolerance_amount': '0.00', 'tolerance_percent': '0.000',
             'execution_priority': 50,
             'description': 'Validates route distance where pricing requires it.'},
            {'rule_code': 'LOADING_UNLOADING_CHARGE_VALIDATION', 'name': 'Loading/Unloading Charge', 'category': 'AMOUNT',
             'severity': 'MEDIUM', 'is_blocking': False, 'tolerance_amount': '0.00', 'tolerance_percent': '0.000',
             'execution_priority': 60, 'description': 'Validates loading/unloading charges.'},
            {'rule_code': 'DETENTION_CHARGE_VALIDATION', 'name': 'Detention Charge', 'category': 'AMOUNT',
             'severity': 'MEDIUM', 'is_blocking': False, 'tolerance_amount': '0.00', 'tolerance_percent': '0.000',
             'execution_priority': 70, 'description': 'Validates detention charges.'},
            {'rule_code': 'TOLL_ADDITIONAL_EXPENSE_VALIDATION', 'name': 'Toll & Additional Expenses',
             'category': 'AMOUNT', 'severity': 'MEDIUM', 'is_blocking': False,
             'tolerance_amount': '0.00', 'tolerance_percent': '0.000', 'execution_priority': 80,
             'description': 'Validates toll and additional expenses.'},
            {'rule_code': 'DUPLICATE_FREIGHT_INVOICE', 'name': 'Duplicate Freight Invoice', 'category': 'DUPLICATE',
             'severity': 'HIGH', 'is_blocking': True, 'tolerance_amount': '0.00', 'tolerance_percent': '0.000',
             'execution_priority': 90, 'description': 'Detects duplicate freight invoices.'},
            {'rule_code': 'ADVANCE_PAYMENT_ADJUSTMENT', 'name': 'Advance Payment Adjustment', 'category': 'AMOUNT',
             'severity': 'MEDIUM', 'is_blocking': False, 'tolerance_amount': '0.00', 'tolerance_percent': '0.000',
             'execution_priority': 100, 'description': 'Adjusts for advance payments.'},
        ],
        'FUEL_BILL': [
            {'rule_code': 'FUEL_SUPPLIER_VALIDATION', 'name': 'Fuel Supplier Validation', 'category': 'PARTY',
             'severity': 'HIGH', 'is_blocking': True, 'tolerance_amount': '0.00', 'tolerance_percent': '0.000',
             'execution_priority': 10, 'description': 'Validates fuel supplier/station.'},
            {'rule_code': 'VEHICLE_MATCH', 'name': 'Vehicle Match', 'category': 'PARTY',
             'severity': 'HIGH', 'is_blocking': True, 'tolerance_amount': '0.00', 'tolerance_percent': '0.000',
             'execution_priority': 20, 'description': 'Matches vehicle registration.'},
            {'rule_code': 'DRIVER_MATCH', 'name': 'Driver Match', 'category': 'PARTY',
             'severity': 'MEDIUM', 'is_blocking': False, 'tolerance_amount': '0.00', 'tolerance_percent': '0.000',
             'execution_priority': 30, 'description': 'Matches driver where available.'},
            {'rule_code': 'FUEL_QUANTITY_MATCH', 'name': 'Fuel Quantity Match', 'category': 'QUANTITY',
             'severity': 'HIGH', 'is_blocking': True, 'tolerance_amount': '0.00', 'tolerance_percent': '0.000',
             'execution_priority': 40, 'description': 'Validates fuel quantity against approved indent.'},
            {'rule_code': 'FUEL_PRICE_VALIDATION', 'name': 'Fuel Price Validation', 'category': 'RATE',
             'severity': 'HIGH', 'is_blocking': True, 'tolerance_amount': '0.00', 'tolerance_percent': '0.000',
             'execution_priority': 50, 'description': 'Validates fuel rate per litre.'},
            {'rule_code': 'FUEL_TOTAL_AMOUNT_CALCULATION', 'name': 'Fuel Total Amount', 'category': 'AMOUNT',
             'severity': 'HIGH', 'is_blocking': True, 'tolerance_amount': '0.01', 'tolerance_percent': '0.000',
             'execution_priority': 60, 'description': 'Validates quantity x rate = net amount.'},
            {'rule_code': 'DUPLICATE_FUEL_TRANSACTION', 'name': 'Duplicate Fuel Transaction', 'category': 'DUPLICATE',
             'severity': 'HIGH', 'is_blocking': True, 'tolerance_amount': '0.00', 'tolerance_percent': '0.000',
             'execution_priority': 70, 'description': 'Detects duplicate fuel transactions.'},
            {'rule_code': 'APPROVED_FUEL_EXPENSE_MATCHING', 'name': 'Approved Fuel Expense', 'category': 'REFERENCE',
             'severity': 'MEDIUM', 'is_blocking': False, 'tolerance_amount': '0.01', 'tolerance_percent': '0.000',
             'execution_priority': 80, 'description': 'Matches against approved fuel expense.'},
        ],
        'MAINTENANCE_INVOICE': [
            {'rule_code': 'VEHICLE_REGISTRATION_MATCH', 'name': 'Vehicle Registration Match', 'category': 'PARTY',
             'severity': 'HIGH', 'is_blocking': True, 'tolerance_amount': '0.00', 'tolerance_percent': '0.000',
             'execution_priority': 10, 'description': 'Matches vehicle registration.'},
            {'rule_code': 'SERVICE_PROVIDER_VALIDATION', 'name': 'Service Provider Validation', 'category': 'PARTY',
             'severity': 'HIGH', 'is_blocking': True, 'tolerance_amount': '0.00', 'tolerance_percent': '0.000',
             'execution_priority': 20, 'description': 'Validates service provider/workshop.'},
            {'rule_code': 'WORK_ORDER_MATCH', 'name': 'Work Order Match', 'category': 'REFERENCE',
             'severity': 'HIGH', 'is_blocking': True, 'tolerance_amount': '0.00', 'tolerance_percent': '0.000',
             'execution_priority': 30, 'description': 'Matches approved/completed work order.'},
            {'rule_code': 'SPARE_PARTS_QUANTITY_VALIDATION', 'name': 'Spare Parts Quantity', 'category': 'QUANTITY',
             'severity': 'HIGH', 'is_blocking': True, 'tolerance_amount': '0.00', 'tolerance_percent': '0.000',
             'execution_priority': 40, 'description': 'Validates spare parts quantity.'},
            {'rule_code': 'SPARE_PARTS_PRICE_VALIDATION', 'name': 'Spare Parts Price', 'category': 'RATE',
             'severity': 'HIGH', 'is_blocking': True, 'tolerance_amount': '0.00', 'tolerance_percent': '0.000',
             'execution_priority': 50, 'description': 'Validates spare parts price.'},
            {'rule_code': 'LABOUR_CHARGE_VALIDATION', 'name': 'Labour Charge', 'category': 'AMOUNT',
             'severity': 'HIGH', 'is_blocking': True, 'tolerance_amount': '0.00', 'tolerance_percent': '0.000',
             'execution_priority': 60, 'description': 'Validates labour charges.'},
            {'rule_code': 'TAX_CALCULATION', 'name': 'Tax Calculation', 'category': 'TAX',
             'severity': 'HIGH', 'is_blocking': True, 'tolerance_amount': '0.01', 'tolerance_percent': '0.000',
             'execution_priority': 70, 'description': 'Validates GST calculation.'},
            {'rule_code': 'TOTAL_MAINTENANCE_AMOUNT_VALIDATION', 'name': 'Total Maintenance Amount',
             'category': 'AMOUNT', 'severity': 'HIGH', 'is_blocking': True, 'tolerance_amount': '0.01',
             'tolerance_percent': '0.000', 'execution_priority': 80,
             'description': 'Validates total maintenance cost.'},
            {'rule_code': 'DUPLICATE_MAINTENANCE_INVOICE', 'name': 'Duplicate Maintenance Invoice',
             'category': 'DUPLICATE', 'severity': 'HIGH', 'is_blocking': True, 'tolerance_amount': '0.00',
             'tolerance_percent': '0.000', 'execution_priority': 90,
             'description': 'Detects duplicate maintenance invoices.'},
        ],
    }

    @classmethod
    def canonical_rules_for(cls, document_type: str) -> List[Dict[str, Any]]:
        return list(cls.CANONICAL_RULES.get(document_type, []))

    @classmethod
    def seed_rules(cls, tenant: Tenant, document_type: str, actor: Optional[User] = None) -> int:
        if not is_document_type_supported(document_type):
            raise ConfigError(f'Unsupported document type: {document_type}')
        created = 0
        for rule_def in cls.canonical_rules_for(document_type):
            obj, was_created = RuleConfig.objects.get_or_create(
                tenant=tenant,
                reuse_matching_setting=True,
                defaults={},
            )
            created += 1 if was_created else 0
        rule_registry.register_rules(document_type, cls.canonical_rules_for(document_type))
        return created

    @classmethod
    @transaction.atomic
    def create_configuration(
        cls, tenant: Tenant, document_type: str,
        rules: List[Dict[str, Any]], actor: Optional[User] = None,
    ) -> RuleConfig:
        if not is_document_type_supported(document_type):
            raise ConfigError(f'Unsupported document type: {document_type}')
        cls._validate_rules(document_type, rules)

        # RuleConfig is one-per-tenant; update in place with an incremented
        # version so history is represented by the version field.
        config, _ = RuleConfig.objects.get_or_create(tenant=tenant, defaults={'version': 1})
        config.rules = rules
        config.version = (config.version or 1) + 1
        config.save()
        rule_registry.register_rules(document_type, rules)
        return config

    @classmethod
    @transaction.atomic
    def update_configuration(
        cls, tenant: Tenant, document_type: str,
        rules: List[Dict[str, Any]], actor: Optional[User] = None,
    ) -> RuleConfig:
        return cls.create_configuration(tenant, document_type, rules, actor=actor)

    @classmethod
    def get_active_configuration(cls, tenant: Tenant, document_type: str) -> Optional[RuleConfig]:
        return RuleConfig.objects.filter(tenant=tenant).first()

    @classmethod
    def get_configuration_history(cls, tenant: Tenant, document_type: str):
        # Single config per tenant; return it as a one-item queryset-like list.
        config = RuleConfig.objects.filter(tenant=tenant).first()
        return [config] if config else []

    @classmethod
    def effective_config_dict(cls, config: RuleConfig) -> Dict[str, Any]:
        rules = config.rules or []
        effective: Dict[str, Any] = {
            'document_type': '', 'version': config.version, 'rules': rules,
            'amount_tolerance_amount': Decimal('0'), 'amount_tolerance_percent': Decimal('0'),
            'quantity_tolerance_amount': Decimal('0'), 'quantity_tolerance_percent': Decimal('0'),
            'rate_tolerance_amount': Decimal('0'), 'rate_tolerance_percent': Decimal('0'),
            'tax_tolerance_amount': Decimal('0.02'), 'tax_tolerance_percent': Decimal('0'),
            'allow_partial_delivery': True, 'allow_partial_invoicing': True,
            'require_grn': True, 'require_approved_vendor': True,
        }
        for entry in rules:
            if entry.get('enabled') is False:
                continue
            code = entry.get('rule_code')
            if code in {'AMOUNT_MATCH', 'FUEL_TOTAL_AMOUNT_CALCULATION',
                        'TOTAL_MAINTENANCE_AMOUNT_VALIDATION'}:
                effective['amount_tolerance_amount'] = _decimal(entry.get('tolerance_amount', '0'))
                effective['amount_tolerance_percent'] = _decimal(entry.get('tolerance_percent', '0'))
            if code in {'FUEL_QUANTITY_MATCH', 'SPARE_PARTS_QUANTITY_VALIDATION'}:
                effective['quantity_tolerance_amount'] = _decimal(entry.get('tolerance_amount', '0'))
                effective['quantity_tolerance_percent'] = _decimal(entry.get('tolerance_percent', '0'))
            if code in {'FUEL_PRICE_VALIDATION', 'FREIGHT_RATE_VALIDATION',
                        'SPARE_PARTS_PRICE_VALIDATION'}:
                effective['rate_tolerance_amount'] = _decimal(entry.get('tolerance_amount', '0'))
                effective['rate_tolerance_percent'] = _decimal(entry.get('tolerance_percent', '0'))
            if code in {'TAX_VALIDATION', 'TAX_CALCULATION'}:
                effective['tax_tolerance_amount'] = _decimal(entry.get('tolerance_amount', '0.02'))
                effective['tax_tolerance_percent'] = _decimal(entry.get('tolerance_percent', '0'))
        return effective

    @classmethod
    def _validate_rules(cls, document_type: str, rules: List[Dict[str, Any]]) -> None:
        known_codes = {r['rule_code'] for r in cls.canonical_rules_for(document_type)}
        enabled_blocking = 0
        for entry in rules:
            code = entry.get('rule_code')
            if not code:
                raise ConfigError('Each rule must have a rule_code.')
            if code not in known_codes:
                raise UnknownRuleCode(f'Unknown rule code {code} for {document_type}.')
            if entry.get('enabled') is False:
                continue
            severity = entry.get('severity', 'HIGH')
            if severity not in {'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'}:
                raise ConfigError(f'Invalid severity {severity} for rule {code}.')
            _decimal(entry.get('tolerance_amount', '0'))
            _decimal(entry.get('tolerance_percent', '0'))
            if entry.get('is_blocking', True):
                enabled_blocking += 1
        if enabled_blocking == 0 and rules:
            raise ConfigError('At least one blocking rule must be enabled.')
