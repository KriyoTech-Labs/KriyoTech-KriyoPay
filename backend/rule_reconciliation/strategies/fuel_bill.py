"""Fuel bill reconciliation strategy.

Compares a fuel supplier invoice against a fuel purchase transaction (fuel card
transaction / fuel indent). Validates supplier, vehicle, driver, quantity, rate
and total amount. Consumption analytics (GPS fuel consumption) are intentionally
NOT part of purchase reconciliation.
"""

from __future__ import annotations

from decimal import Decimal
from typing import Any, Dict, List

from fleet_fuel.models import FleetFuelCardTransaction
from fleet_vehicles.models import FleetVehicle

from rule_reconciliation.strategies.base import (
    ReconciliationStrategy,
    RuleCheck,
    StrategyContext,
    StrategyResult,
)
from rule_reconciliation.strategies.registry import register_strategy


def _money(value) -> Decimal:
    try:
        return Decimal(str(value or '0'))
    except Exception:
        return Decimal('0')


def _normalize_registration(value: str) -> str:
    return ''.join(ch for ch in str(value or '').upper() if ch.isalnum())


@register_strategy('FUEL_BILL', source_model='fleet_fuel.FleetFuelCardTransaction')
class FuelBillStrategy(ReconciliationStrategy):
    """Deterministic fuel bill reconciliation (purchase vs transaction)."""

    def get_document_type(self) -> str:
        return 'FUEL_BILL'

    def validate_document(self, context: StrategyContext) -> bool:
        return FleetFuelCardTransaction.objects.filter(
            tenant_id=context.tenant_id, pk=context.document_id
        ).exists()

    def get_matching_rules(self) -> List[str]:
        return [
            'FUEL_SUPPLIER_VALIDATION',
            'VEHICLE_MATCH',
            'DRIVER_MATCH',
            'FUEL_QUANTITY_MATCH',
            'FUEL_PRICE_VALIDATION',
            'FUEL_TOTAL_AMOUNT_CALCULATION',
            'DUPLICATE_FUEL_TRANSACTION',
            'APPROVED_FUEL_EXPENSE_MATCHING',
            'AMOUNT_MATCH',
        ]

    def prepare_context(self, context: StrategyContext) -> StrategyContext:
        txn = FleetFuelCardTransaction.objects.select_related(
            'vehicle', 'driver', 'indent'
        ).get(pk=context.document_id)
        context.resolved_document = txn
        refs = []
        if txn.vehicle_id:
            refs.append(str(txn.vehicle_id))
        if txn.driver_id:
            refs.append(str(txn.driver_id))
        if txn.indent_id:
            refs.append(str(txn.indent_id))
        context.reference_document_ids = refs
        return context

    def execute_reconciliation(self, context: StrategyContext) -> StrategyResult:
        txn: FleetFuelCardTransaction = context.resolved_document
        tenant = txn.tenant
        checks: List[RuleCheck] = []
        exceptions: List[Dict[str, Any]] = []
        config = context.config or {}
        qty_tol = _money(config.get('quantity_tolerance_amount', Decimal('0')))
        qty_pct = Decimal(str(config.get('quantity_tolerance_percent', 0)))
        rate_tol = _money(config.get('rate_tolerance_amount', Decimal('0')))
        rate_pct = Decimal(str(config.get('rate_tolerance_percent', 0)))
        amount_tol = _money(config.get('amount_tolerance_amount', Decimal('0')))

        # Rule 1: Fuel supplier validation (card provider / station).
        station = txn.station_name or ''
        provider = txn.card_provider or ''
        supplier_ok = bool(station.strip()) or bool(provider.strip())
        if not supplier_ok:
            checks.append(RuleCheck(
                rule_code='FUEL_SUPPLIER_VALIDATION', status='FAIL',
                expected='Fuel supplier / station', actual='(missing)',
                message='Fuel supplier or station not identified.',
                exception_code='SUPPLIER_MISMATCH', is_blocking=True,
            ))
            exceptions.append({
                'rule_code': 'FUEL_SUPPLIER_VALIDATION', 'exception_code': 'SUPPLIER_MISMATCH',
                'description': 'Fuel supplier or station not identified.',
                'expected_value': 'Fuel supplier / station',
                'actual_value': '(missing)', 'severity': 'HIGH', 'blocking': True,
            })
        else:
            checks.append(RuleCheck(
                rule_code='FUEL_SUPPLIER_VALIDATION', status='PASS',
                expected=f'{provider} / {station}', actual=f'{provider} / {station}',
                message=f'Fuel supplier identified: {station} ({provider}).',
                evidence={'station': station, 'provider': provider},
            ))

        # Rule 2: Vehicle matching.
        txn_reg = _normalize_registration(txn.vehicle_registration)
        vehicle = txn.vehicle
        vehicle_ok = vehicle is not None and bool(txn_reg) and txn_reg == _normalize_registration(
            vehicle.registration_number
        )
        if not vehicle_ok:
            checks.append(RuleCheck(
                rule_code='VEHICLE_MATCH', status='FAIL',
                expected=vehicle.registration_number if vehicle else '(no fleet vehicle)',
                actual=txn.vehicle_registration or '(missing)',
                message='Vehicle registration on fuel transaction does not match the fleet vehicle.',
                exception_code='VEHICLE_MISMATCH', is_blocking=True,
            ))
            exceptions.append({
                'rule_code': 'VEHICLE_MATCH', 'exception_code': 'VEHICLE_MISMATCH',
                'description': 'Vehicle registration on fuel transaction does not match the fleet vehicle.',
                'expected_value': vehicle.registration_number if vehicle else '(no fleet vehicle)',
                'actual_value': txn.vehicle_registration or '(missing)',
                'severity': 'HIGH', 'blocking': True,
            })
        else:
            checks.append(RuleCheck(
                rule_code='VEHICLE_MATCH', status='PASS',
                expected=vehicle.registration_number, actual=txn.vehicle_registration,
                message=f'Vehicle {txn.vehicle_registration} matched.',
                evidence={'vehicle_id': str(vehicle.pk)},
            ))

        # Rule 3: Driver matching where available.
        driver = txn.driver
        driver_ok = driver is not None
        if not driver_ok:
            checks.append(RuleCheck(
                rule_code='DRIVER_MATCH', status='WARN',
                expected='Driver', actual='(not recorded)',
                message='Driver not recorded on the fuel transaction; driver check skipped.',
                exception_code='VEHICLE_MISMATCH', is_blocking=False,
            ))
            exceptions.append({
                'rule_code': 'DRIVER_MATCH', 'exception_code': 'VEHICLE_MISMATCH',
                'description': 'Driver not recorded on the fuel transaction.',
                'expected_value': 'Driver', 'actual_value': '(not recorded)',
                'severity': 'MEDIUM', 'blocking': False,
            })
        else:
            checks.append(RuleCheck(
                rule_code='DRIVER_MATCH', status='PASS',
                expected=driver.name, actual=driver.name,
                message=f'Driver {driver.name} matched.', evidence={'driver_id': str(driver.pk)},
            ))

        # Rule 4: Quantity validation (against approved indent quantity).
        indent = txn.indent
        approved_qty = _money(indent.approved_quantity_litres) if indent and indent.approved_quantity_litres else None
        qty = _money(txn.quantity_litres)
        qty_status = 'PASS'
        qty_msg = f'Quantity {qty} litres.'
        if approved_qty is not None:
            within_qty = abs(qty - approved_qty) <= max(
                qty_tol, abs(approved_qty) * qty_pct / Decimal(100)
            )
            qty_status = 'PASS' if within_qty else 'FAIL'
            qty_msg = f'Quantity {qty} litres vs approved {approved_qty} litres.'
        if qty_status == 'FAIL':
            checks.append(RuleCheck(
                rule_code='FUEL_QUANTITY_MATCH', status='FAIL',
                expected=str(approved_qty), actual=str(qty),
                difference=str(qty - (approved_qty or Decimal('0'))),
                tolerance=str(max(qty_tol, Decimal('0'))),
                message=qty_msg, exception_code='QUANTITY_MISMATCH', is_blocking=True,
            ))
            exceptions.append({
                'rule_code': 'FUEL_QUANTITY_MATCH', 'exception_code': 'QUANTITY_MISMATCH',
                'description': qty_msg, 'expected_value': str(approved_qty),
                'actual_value': str(qty), 'severity': 'HIGH', 'blocking': True,
            })
        else:
            checks.append(RuleCheck(
                rule_code='FUEL_QUANTITY_MATCH', status=qty_status,
                expected=str(approved_qty or qty), actual=str(qty), message=qty_msg,
            ))

        # Rule 5: Fuel price validation.
        approved_rate = None
        if indent and indent.estimated_amount and indent.approved_quantity_litres:
            try:
                approved_rate = _money(indent.estimated_amount) / _money(indent.approved_quantity_litres)
            except Exception:
                approved_rate = None
        rate = _money(txn.rate_per_litre)
        rate_status = 'PASS'
        rate_msg = f'Rate {rate}/litre.'
        if approved_rate is not None:
            within_rate = abs(rate - approved_rate) <= max(
                rate_tol, abs(approved_rate) * rate_pct / Decimal(100)
            )
            rate_status = 'PASS' if within_rate else 'FAIL'
            rate_msg = f'Rate {rate}/litre vs approved {approved_rate}/litre.'
        if rate_status == 'FAIL':
            checks.append(RuleCheck(
                rule_code='FUEL_PRICE_VALIDATION', status='FAIL',
                expected=str(approved_rate), actual=str(rate),
                difference=str(rate - approved_rate),
                tolerance=str(max(rate_tol, Decimal('0'))),
                message=rate_msg, exception_code='RATE_MISMATCH', is_blocking=True,
            ))
            exceptions.append({
                'rule_code': 'FUEL_PRICE_VALIDATION', 'exception_code': 'RATE_MISMATCH',
                'description': rate_msg, 'expected_value': str(approved_rate),
                'actual_value': str(rate), 'severity': 'HIGH', 'blocking': True,
            })
        else:
            checks.append(RuleCheck(
                rule_code='FUEL_PRICE_VALIDATION', status=rate_status,
                expected=str(approved_rate or rate), actual=str(rate), message=rate_msg,
            ))

        # Rule 6: Total amount calculation (quantity x rate vs net amount).
        calc_amount = _money(qty * rate)
        net_amount = _money(txn.net_amount)
        amount_ok = abs(net_amount - calc_amount) <= max(amount_tol, Decimal('0.01'))
        amount_status = 'PASS' if amount_ok else 'FAIL'
        if not amount_ok:
            checks.append(RuleCheck(
                rule_code='FUEL_TOTAL_AMOUNT_CALCULATION', status='FAIL',
                expected=str(calc_amount), actual=str(net_amount),
                difference=str(net_amount - calc_amount),
                tolerance=str(max(amount_tol, Decimal('0.01'))),
                message=f'Calculated {calc_amount} vs net {net_amount}.',
                exception_code='AMOUNT_MISMATCH', is_blocking=True,
            ))
            exceptions.append({
                'rule_code': 'FUEL_TOTAL_AMOUNT_CALCULATION', 'exception_code': 'AMOUNT_MISMATCH',
                'description': f'Calculated {calc_amount} vs net {net_amount}.',
                'expected_value': str(calc_amount), 'actual_value': str(net_amount),
                'severity': 'HIGH', 'blocking': True,
            })
        else:
            checks.append(RuleCheck(
                rule_code='FUEL_TOTAL_AMOUNT_CALCULATION', status='PASS',
                expected=str(calc_amount), actual=str(net_amount),
                message=f'Calculated {calc_amount} vs net {net_amount}.',
            ))

        # Rule 7: Duplicate fuel transaction detection.
        dup_exists = FleetFuelCardTransaction.objects.filter(
            tenant=tenant, card_provider=txn.card_provider, transaction_id=txn.transaction_id,
        ).exclude(pk=txn.pk).exists()
        if dup_exists:
            checks.append(RuleCheck(
                rule_code='DUPLICATE_FUEL_TRANSACTION', status='FAIL',
                expected='Unique fuel transaction', actual=txn.transaction_id,
                message=f'Duplicate fuel transaction {txn.transaction_id} detected.',
                exception_code='DUPLICATE_DOCUMENT', is_blocking=True,
            ))
            exceptions.append({
                'rule_code': 'DUPLICATE_FUEL_TRANSACTION', 'exception_code': 'DUPLICATE_DOCUMENT',
                'description': f'Duplicate fuel transaction {txn.transaction_id} detected.',
                'expected_value': 'Unique fuel transaction',
                'actual_value': txn.transaction_id, 'severity': 'HIGH', 'blocking': True,
            })
        else:
            checks.append(RuleCheck(
                rule_code='DUPLICATE_FUEL_TRANSACTION', status='PASS',
                expected='No duplicate', actual='None found',
                message='No duplicate fuel transaction detected.',
            ))

        # Rule 8: Approved fuel expense matching.
        indent_ok = indent is not None and indent.status == 'APPROVED'
        expense_amount = _money(indent.approved_amount) if indent and indent.approved_amount else net_amount
        if not indent_ok:
            checks.append(RuleCheck(
                rule_code='APPROVED_FUEL_EXPENSE_MATCHING', status='WARN',
                expected='Approved fuel indent', actual='(none or not approved)',
                message='No approved fuel indent found; expense matched to transaction total.',
                exception_code='REFERENCE_NOT_FOUND', is_blocking=False,
            ))
            exceptions.append({
                'rule_code': 'APPROVED_FUEL_EXPENSE_MATCHING', 'exception_code': 'REFERENCE_NOT_FOUND',
                'description': 'No approved fuel indent found.',
                'expected_value': 'Approved fuel indent',
                'actual_value': '(none or not approved)',
                'severity': 'MEDIUM', 'blocking': False,
            })
        else:
            within_amt = abs(net_amount - expense_amount) <= max(amount_tol, Decimal('0.01'))
            if not within_amt:
                checks.append(RuleCheck(
                    rule_code='APPROVED_FUEL_EXPENSE_MATCHING', status='FAIL',
                    expected=str(expense_amount), actual=str(net_amount),
                    difference=str(net_amount - expense_amount),
                    tolerance=str(max(amount_tol, Decimal('0.01'))),
                    message=f'Net amount {net_amount} differs from approved {expense_amount}.',
                    exception_code='AMOUNT_MISMATCH', is_blocking=True,
                ))
                exceptions.append({
                    'rule_code': 'APPROVED_FUEL_EXPENSE_MATCHING', 'exception_code': 'AMOUNT_MISMATCH',
                    'description': f'Net amount {net_amount} differs from approved {expense_amount}.',
                    'expected_value': str(expense_amount), 'actual_value': str(net_amount),
                    'severity': 'HIGH', 'blocking': True,
                })
            else:
                checks.append(RuleCheck(
                    rule_code='APPROVED_FUEL_EXPENSE_MATCHING', status='PASS',
                    expected=str(expense_amount), actual=str(net_amount),
                    message=f'Net amount {net_amount} matches approved {expense_amount}.',
                ))

        status = self.calculate_result(checks, exceptions)
        expected_amount = expense_amount if indent_ok else calc_amount
        matched_amount = net_amount
        difference = matched_amount - expected_amount

        comparison_rows = [
            {'field': 'Fuel Supplier / Station', 'invoice': station,
             'purchase_order': provider, 'grn': '—',
             'result': checks[0].status, 'rule': 'FUEL_SUPPLIER_VALIDATION'},
            {'field': 'Vehicle', 'invoice': txn.vehicle_registration,
             'purchase_order': vehicle.registration_number if vehicle else '—', 'grn': '—',
             'result': checks[1].status, 'rule': 'VEHICLE_MATCH'},
            {'field': 'Driver', 'invoice': driver.name if driver else '—',
             'purchase_order': driver.name if driver else '—', 'grn': '—',
             'result': checks[2].status, 'rule': 'DRIVER_MATCH'},
            {'field': 'Quantity (litres)', 'invoice': str(qty),
             'purchase_order': str(approved_qty or qty), 'grn': '—',
             'result': checks[3].status, 'rule': 'FUEL_QUANTITY_MATCH'},
            {'field': 'Rate (/litre)', 'invoice': str(rate),
             'purchase_order': str(approved_rate or rate), 'grn': '—',
             'result': checks[4].status, 'rule': 'FUEL_PRICE_VALIDATION'},
            {'field': 'Total Amount', 'invoice': str(net_amount),
             'purchase_order': str(expected_amount), 'grn': '—',
             'result': checks[5].status, 'rule': 'FUEL_TOTAL_AMOUNT_CALCULATION'},
            {'field': 'Duplicate Check', 'invoice': txn.transaction_id,
             'purchase_order': '—', 'grn': '—',
             'result': checks[6].status, 'rule': 'DUPLICATE_FUEL_TRANSACTION'},
        ]

        return StrategyResult(
            document_type='FUEL_BILL',
            document_id=str(txn.pk),
            status=status,
            matched_amount=_money(matched_amount),
            expected_amount=_money(expected_amount),
            difference=_money(difference),
            rule_checks=checks,
            exceptions=exceptions,
            comparison_rows=comparison_rows,
            totals={
                'quantity_litres': str(qty), 'rate_per_litre': str(rate),
                'calculated_amount': str(calc_amount),
                'gross_amount': str(_money(txn.gross_amount)),
                'net_amount': str(net_amount),
                'discount_amount': str(_money(txn.discount_amount)),
                'tax_amount': str(_money(txn.tax_amount)),
                'approved_quantity': str(approved_qty or Decimal('0')),
                'approved_rate': str(approved_rate or Decimal('0')),
                'approved_amount': str(expense_amount),
            },
            summary={
                'document_type': 'FUEL_BILL', 'document_id': str(txn.pk),
                'transaction_id': txn.transaction_id, 'station': station,
                'provider': provider, 'vehicle_registration': txn.vehicle_registration,
                'fuel_type': txn.fuel_type,
            },
            partial=any(c.status == 'WARN' for c in checks),
        )
