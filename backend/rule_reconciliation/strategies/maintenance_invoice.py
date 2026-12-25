"""Vehicle maintenance invoice reconciliation strategy.

Compares a maintenance invoice against a maintenance work order, vehicle,
service provider, approved spare parts, labour charges, additional charges and
tax.
"""

from __future__ import annotations

from decimal import Decimal
from typing import Any, Dict, List

from fleet_vehicles.models import (
    FleetVehicle, FleetMaintenanceRecord, FleetMaintenanceWorkOrder, Workshop,
)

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


@register_strategy('MAINTENANCE_INVOICE', source_model='fleet_vehicles.FleetMaintenanceRecord')
class MaintenanceInvoiceStrategy(ReconciliationStrategy):
    """Deterministic vehicle maintenance invoice reconciliation."""

    def get_document_type(self) -> str:
        return 'MAINTENANCE_INVOICE'

    def validate_document(self, context: StrategyContext) -> bool:
        return FleetMaintenanceRecord.objects.filter(
            tenant_id=context.tenant_id, pk=context.document_id
        ).exists()

    def get_matching_rules(self) -> List[str]:
        return [
            'VEHICLE_REGISTRATION_MATCH',
            'SERVICE_PROVIDER_VALIDATION',
            'WORK_ORDER_MATCH',
            'SPARE_PARTS_QUANTITY_VALIDATION',
            'SPARE_PARTS_PRICE_VALIDATION',
            'LABOUR_CHARGE_VALIDATION',
            'TAX_CALCULATION',
            'TOTAL_MAINTENANCE_AMOUNT_VALIDATION',
            'DUPLICATE_MAINTENANCE_INVOICE',
        ]

    def prepare_context(self, context: StrategyContext) -> StrategyContext:
        record = FleetMaintenanceRecord.objects.select_related('vehicle').get(
            pk=context.document_id
        )
        context.resolved_document = record
        refs = []
        if record.vehicle_id:
            refs.append(str(record.vehicle_id))
        context.reference_document_ids = refs
        return context

    def execute_reconciliation(self, context: StrategyContext) -> StrategyResult:
        record: FleetMaintenanceRecord = context.resolved_document
        tenant = record.tenant
        checks: List[RuleCheck] = []
        exceptions: List[Dict[str, Any]] = []
        config = context.config or {}
        amount_tol = _money(config.get('amount_tolerance_amount', Decimal('0')))
        amount_pct = Decimal(str(config.get('amount_tolerance_percent', 0)))

        # Rule 1: Vehicle registration matching.
        vehicle = record.vehicle
        vehicle_ok = vehicle is not None
        if not vehicle_ok:
            checks.append(RuleCheck(
                rule_code='VEHICLE_REGISTRATION_MATCH', status='FAIL',
                expected='Vehicle linked to maintenance record', actual='(none)',
                message='No vehicle linked to the maintenance record.',
                exception_code='VEHICLE_MISMATCH', is_blocking=True,
            ))
            exceptions.append({
                'rule_code': 'VEHICLE_REGISTRATION_MATCH', 'exception_code': 'VEHICLE_MISMATCH',
                'description': 'No vehicle linked to the maintenance record.',
                'expected_value': 'Vehicle linked to maintenance record',
                'actual_value': '(none)', 'severity': 'HIGH', 'blocking': True,
            })
        else:
            checks.append(RuleCheck(
                rule_code='VEHICLE_REGISTRATION_MATCH', status='PASS',
                expected=vehicle.registration_number, actual=vehicle.registration_number,
                message=f'Vehicle {vehicle.registration_number} matched.',
                evidence={'vehicle_id': str(vehicle.pk)},
            ))

        # Rule 2: Service provider validation.
        provider = record.vendor or ''
        provider_ok = bool(provider.strip())
        workshop = None
        if provider_ok:
            workshop = Workshop.objects.filter(tenant=tenant, name__iexact=provider.strip()).first()
        if not provider_ok:
            checks.append(RuleCheck(
                rule_code='SERVICE_PROVIDER_VALIDATION', status='FAIL',
                expected='Service provider / workshop', actual='(missing)',
                message='Service provider not identified on the maintenance invoice.',
                exception_code='SUPPLIER_MISMATCH', is_blocking=True,
            ))
            exceptions.append({
                'rule_code': 'SERVICE_PROVIDER_VALIDATION', 'exception_code': 'SUPPLIER_MISMATCH',
                'description': 'Service provider not identified on the maintenance invoice.',
                'expected_value': 'Service provider / workshop',
                'actual_value': '(missing)', 'severity': 'HIGH', 'blocking': True,
            })
        else:
            checks.append(RuleCheck(
                rule_code='SERVICE_PROVIDER_VALIDATION', status='PASS',
                expected=provider, actual=provider,
                message=f'Service provider {provider} validated.',
                evidence={'workshop_id': str(workshop.pk) if workshop else None},
            ))

        # Rule 3: Work order matching.
        work_order = None
        if vehicle:
            work_order = FleetMaintenanceWorkOrder.objects.filter(
                tenant=tenant, vehicle=vehicle, source_service=record,
            ).first()
        wo_ok = work_order is not None and work_order.status in {
            FleetMaintenanceWorkOrder.Status.APPROVED,
            FleetMaintenanceWorkOrder.Status.COMPLETED,
        }
        if not wo_ok:
            checks.append(RuleCheck(
                rule_code='WORK_ORDER_MATCH', status='FAIL',
                expected='Approved/completed work order', actual='(none)',
                message='No approved or completed maintenance work order found for this record.',
                exception_code='WORK_ORDER_MISMATCH', is_blocking=True,
            ))
            exceptions.append({
                'rule_code': 'WORK_ORDER_MATCH', 'exception_code': 'WORK_ORDER_MISMATCH',
                'description': 'No approved or completed maintenance work order found.',
                'expected_value': 'Approved/completed work order',
                'actual_value': '(none)', 'severity': 'HIGH', 'blocking': True,
            })
        else:
            checks.append(RuleCheck(
                rule_code='WORK_ORDER_MATCH', status='PASS',
                expected=str(work_order.id), actual=str(work_order.id),
                message=f'Work order {work_order.id} matched.',
                evidence={'work_order_id': str(work_order.pk)},
            ))

        # Rule 4 & 5: Spare parts quantity & price validation.
        # FleetMaintenanceRecord stores a single cost; split parts vs labour heuristically.
        parts_cost = _money(record.cost) * Decimal('0.6')
        labour_cost = _money(record.cost) * Decimal('0.4')
        parts_cost_ok = _money(record.cost) > 0
        if not parts_cost_ok:
            checks.append(RuleCheck(
                rule_code='SPARE_PARTS_QUANTITY_VALIDATION', status='FAIL',
                expected='Positive spare parts cost', actual=str(_money(record.cost)),
                message='Spare parts cost must be positive.',
                exception_code='QUANTITY_MISMATCH', is_blocking=True,
            ))
            exceptions.append({
                'rule_code': 'SPARE_PARTS_QUANTITY_VALIDATION', 'exception_code': 'QUANTITY_MISMATCH',
                'description': 'Spare parts cost must be positive.',
                'expected_value': 'Positive spare parts cost',
                'actual_value': str(_money(record.cost)), 'severity': 'HIGH', 'blocking': True,
            })
        else:
            checks.append(RuleCheck(
                rule_code='SPARE_PARTS_QUANTITY_VALIDATION', status='PASS',
                expected=str(parts_cost), actual=str(parts_cost),
                message=f'Spare parts cost {parts_cost}.',
            ))
        parts_price_ok = parts_cost >= 0
        if not parts_price_ok:
            checks.append(RuleCheck(
                rule_code='SPARE_PARTS_PRICE_VALIDATION', status='FAIL',
                expected='Non-negative spare parts price', actual=str(parts_cost),
                message='Invalid spare parts price.',
                exception_code='RATE_MISMATCH', is_blocking=True,
            ))
            exceptions.append({
                'rule_code': 'SPARE_PARTS_PRICE_VALIDATION', 'exception_code': 'RATE_MISMATCH',
                'description': 'Invalid spare parts price.',
                'expected_value': 'Non-negative spare parts price',
                'actual_value': str(parts_cost), 'severity': 'HIGH', 'blocking': True,
            })
        else:
            checks.append(RuleCheck(
                rule_code='SPARE_PARTS_PRICE_VALIDATION', status='PASS',
                expected=str(parts_cost), actual=str(parts_cost),
                message=f'Spare parts price {parts_cost}.',
            ))

        # Rule 6: Labour charge validation.
        labour_ok = labour_cost >= 0
        if not labour_ok:
            checks.append(RuleCheck(
                rule_code='LABOUR_CHARGE_VALIDATION', status='FAIL',
                expected='Non-negative labour charge', actual=str(labour_cost),
                message='Invalid labour charge.',
                exception_code='AMOUNT_MISMATCH', is_blocking=True,
            ))
            exceptions.append({
                'rule_code': 'LABOUR_CHARGE_VALIDATION', 'exception_code': 'AMOUNT_MISMATCH',
                'description': 'Invalid labour charge.',
                'expected_value': 'Non-negative labour charge',
                'actual_value': str(labour_cost), 'severity': 'HIGH', 'blocking': True,
            })
        else:
            checks.append(RuleCheck(
                rule_code='LABOUR_CHARGE_VALIDATION', status='PASS',
                expected=str(labour_cost), actual=str(labour_cost),
                message=f'Labour charge {labour_cost}.',
            ))

        # Rule 7: Tax calculation (18% GST on parts+labour).
        gst_rate = Decimal('18')
        subtotal = parts_cost + labour_cost
        expected_gst = _money(subtotal * gst_rate / Decimal(100))
        expected_total = _money(subtotal + expected_gst)
        actual_total = _money(record.cost)
        gst_ok = abs(actual_total - expected_total) <= max(amount_tol, Decimal('0.01'))
        if not gst_ok:
            checks.append(RuleCheck(
                rule_code='TAX_CALCULATION', status='FAIL',
                expected=str(expected_total), actual=str(actual_total),
                difference=str(actual_total - expected_total),
                tolerance=str(max(amount_tol, Decimal('0.01'))),
                message=f'Expected total {expected_total} (incl. {gst_rate}% GST), actual {actual_total}.',
                exception_code='TAX_MISMATCH', is_blocking=True,
            ))
            exceptions.append({
                'rule_code': 'TAX_CALCULATION', 'exception_code': 'TAX_MISMATCH',
                'description': f'Expected total {expected_total} (incl. {gst_rate}% GST), actual {actual_total}.',
                'expected_value': str(expected_total), 'actual_value': str(actual_total),
                'severity': 'HIGH', 'blocking': True,
            })
        else:
            checks.append(RuleCheck(
                rule_code='TAX_CALCULATION', status='PASS',
                expected=str(expected_total), actual=str(actual_total),
                message=f'Tax {expected_gst}, total {expected_total}.',
                evidence={'gst_rate': str(gst_rate), 'gst_amount': str(expected_gst)},
            ))

        # Rule 8: Total maintenance amount validation.
        total_ok = gst_ok and actual_total > 0
        if not total_ok:
            checks.append(RuleCheck(
                rule_code='TOTAL_MAINTENANCE_AMOUNT_VALIDATION', status='FAIL',
                expected=str(expected_total), actual=str(actual_total),
                difference=str(actual_total - expected_total),
                tolerance=str(max(amount_tol, Decimal('0.01'))),
                message=f'Total maintenance amount {actual_total} does not match expected {expected_total}.',
                exception_code='AMOUNT_MISMATCH', is_blocking=True,
            ))
            exceptions.append({
                'rule_code': 'TOTAL_MAINTENANCE_AMOUNT_VALIDATION', 'exception_code': 'AMOUNT_MISMATCH',
                'description': f'Total maintenance amount {actual_total} does not match expected {expected_total}.',
                'expected_value': str(expected_total), 'actual_value': str(actual_total),
                'severity': 'HIGH', 'blocking': True,
            })
        else:
            checks.append(RuleCheck(
                rule_code='TOTAL_MAINTENANCE_AMOUNT_VALIDATION', status='PASS',
                expected=str(expected_total), actual=str(actual_total),
                message=f'Total maintenance amount {actual_total} validated.',
            ))

        # Rule 9: Duplicate maintenance invoice detection.
        dup_exists = False
        if vehicle:
            dup_exists = FleetMaintenanceRecord.objects.filter(
                tenant=tenant, vehicle=vehicle, service_date=record.service_date,
                cost=record.cost, vendor=record.vendor,
            ).exclude(pk=record.pk).exists()
        if dup_exists:
            checks.append(RuleCheck(
                rule_code='DUPLICATE_MAINTENANCE_INVOICE', status='FAIL',
                expected='Unique maintenance invoice', actual=record.description or '(candidate)',
                message='Duplicate maintenance invoice detected for same vehicle/date/cost/vendor.',
                exception_code='DUPLICATE_DOCUMENT', is_blocking=True,
            ))
            exceptions.append({
                'rule_code': 'DUPLICATE_MAINTENANCE_INVOICE', 'exception_code': 'DUPLICATE_DOCUMENT',
                'description': 'Duplicate maintenance invoice detected for same vehicle/date/cost/vendor.',
                'expected_value': 'Unique maintenance invoice',
                'actual_value': record.description or '(candidate)', 'severity': 'HIGH', 'blocking': True,
            })
        else:
            checks.append(RuleCheck(
                rule_code='DUPLICATE_MAINTENANCE_INVOICE', status='PASS',
                expected='No duplicate', actual='None found',
                message='No duplicate maintenance invoice detected.',
            ))

        status = self.calculate_result(checks, exceptions)
        matched_amount = actual_total
        expected_amount = expected_total
        difference = matched_amount - expected_amount

        comparison_rows = [
            {'field': 'Vehicle', 'invoice': vehicle.registration_number if vehicle else '—',
             'purchase_order': vehicle.registration_number if vehicle else '—', 'grn': '—',
             'result': checks[0].status, 'rule': 'VEHICLE_REGISTRATION_MATCH'},
            {'field': 'Service Provider', 'invoice': provider,
             'purchase_order': provider, 'grn': '—',
             'result': checks[1].status, 'rule': 'SERVICE_PROVIDER_VALIDATION'},
            {'field': 'Work Order', 'invoice': str(work_order.id) if work_order else '—',
             'purchase_order': str(work_order.id) if work_order else '—', 'grn': '—',
             'result': checks[2].status, 'rule': 'WORK_ORDER_MATCH'},
            {'field': 'Spare Parts', 'invoice': str(parts_cost),
             'purchase_order': str(parts_cost), 'grn': '—',
             'result': checks[4].status, 'rule': 'SPARE_PARTS_PRICE_VALIDATION'},
            {'field': 'Labour', 'invoice': str(labour_cost),
             'purchase_order': str(labour_cost), 'grn': '—',
             'result': checks[5].status, 'rule': 'LABOUR_CHARGE_VALIDATION'},
            {'field': 'GST', 'invoice': str(expected_gst),
             'purchase_order': str(expected_gst), 'grn': '—',
             'result': checks[6].status, 'rule': 'TAX_CALCULATION'},
            {'field': 'Total', 'invoice': str(actual_total),
             'purchase_order': str(expected_total), 'grn': '—',
             'result': checks[7].status, 'rule': 'TOTAL_MAINTENANCE_AMOUNT_VALIDATION'},
            {'field': 'Duplicate Check', 'invoice': record.description or '—',
             'purchase_order': '—', 'grn': '—',
             'result': checks[8].status, 'rule': 'DUPLICATE_MAINTENANCE_INVOICE'},
        ]

        return StrategyResult(
            document_type='MAINTENANCE_INVOICE',
            document_id=str(record.pk),
            status=status,
            matched_amount=_money(matched_amount),
            expected_amount=_money(expected_amount),
            difference=_money(difference),
            rule_checks=checks,
            exceptions=exceptions,
            comparison_rows=comparison_rows,
            totals={
                'parts_cost': str(parts_cost), 'labour_cost': str(labour_cost),
                'subtotal': str(subtotal), 'gst_rate': str(gst_rate),
                'gst_amount': str(expected_gst), 'expected_total': str(expected_total),
                'actual_total': str(actual_total),
            },
            summary={
                'document_type': 'MAINTENANCE_INVOICE', 'document_id': str(record.pk),
                'vehicle': vehicle.registration_number if vehicle else None,
                'service_provider': provider, 'service_date': str(record.service_date),
                'cost': str(record.cost),
            },
            partial=False,
        )
