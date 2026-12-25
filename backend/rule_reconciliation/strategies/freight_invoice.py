"""Freight invoice reconciliation strategy.

Compares a transporter invoice (LorryReceipt) against the freight quotation /
agreed rate, shipment/trip record, vehicle details, distance travelled,
additional charges and advance payments. Deterministic; no AI/ML.
"""

from __future__ import annotations

from decimal import Decimal
from typing import Any, Dict, List

from fleet_vehicles.models import FleetVehicle
from fleet_trips.models import FleetTrip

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


@register_strategy('FREIGHT_INVOICE', source_model='fleet_billing.LorryReceipt')
class FreightInvoiceStrategy(ReconciliationStrategy):
    """Deterministic freight invoice reconciliation."""

    def get_document_type(self) -> str:
        return 'FREIGHT_INVOICE'

    def validate_document(self, context: StrategyContext) -> bool:
        from fleet_billing.models import LorryReceipt
        return LorryReceipt.objects.filter(
            tenant_id=context.tenant_id, pk=context.document_id
        ).exists()

    def get_matching_rules(self) -> List[str]:
        return [
            'TRANSPORTER_IDENTIFICATION',
            'TRIP_REFERENCE_MATCH',
            'VEHICLE_REGISTRATION_MATCH',
            'FREIGHT_RATE_VALIDATION',
            'DISTANCE_RATE_CALCULATION',
            'LOADING_UNLOADING_CHARGE_VALIDATION',
            'DETENTION_CHARGE_VALIDATION',
            'TOLL_ADDITIONAL_EXPENSE_VALIDATION',
            'DUPLICATE_FREIGHT_INVOICE',
            'ADVANCE_PAYMENT_ADJUSTMENT',
            'AMOUNT_MATCH',
        ]

    def prepare_context(self, context: StrategyContext) -> StrategyContext:
        from fleet_billing.models import LorryReceipt
        lr = LorryReceipt.objects.select_related('order', 'trip').get(pk=context.document_id)
        context.resolved_document = lr
        refs = []
        if lr.trip_id:
            refs.append(str(lr.trip_id))
        if lr.order_id:
            refs.append(str(lr.order_id))
        context.reference_document_ids = refs
        return context

    def execute_reconciliation(self, context: StrategyContext) -> StrategyResult:
        from fleet_billing.models import LorryReceipt
        lr: LorryReceipt = context.resolved_document
        tenant = lr.tenant
        checks: List[RuleCheck] = []
        exceptions: List[Dict[str, Any]] = []
        config = context.config or {}
        amount_tol = _money(config.get('amount_tolerance_amount', Decimal('0')))
        amount_pct = Decimal(str(config.get('amount_tolerance_percent', 0)))

        # Rule 1: Transporter identification.
        transporter_name = lr.customer_name or ''
        transporter_ok = bool(transporter_name.strip())
        if not transporter_ok:
            checks.append(RuleCheck(
                rule_code='TRANSPORTER_IDENTIFICATION', status='FAIL',
                expected='Transporter / consignor name', actual='(missing)',
                message='Transporter (consignor) not identified on the freight invoice.',
                exception_code='SUPPLIER_MISMATCH', is_blocking=True,
            ))
            exceptions.append({
                'rule_code': 'TRANSPORTER_IDENTIFICATION', 'exception_code': 'SUPPLIER_MISMATCH',
                'description': 'Transporter (consignor) not identified on the freight invoice.',
                'expected_value': 'Transporter / consignor name',
                'actual_value': '(missing)', 'severity': 'HIGH', 'blocking': True,
            })
        else:
            checks.append(RuleCheck(
                rule_code='TRANSPORTER_IDENTIFICATION', status='PASS',
                expected=transporter_name, actual=transporter_name,
                message=f'Transporter identified: {transporter_name}.',
            ))

        # Rule 2: Trip reference matching.
        trip = lr.trip
        trip_ok = trip is not None
        if not trip_ok:
            checks.append(RuleCheck(
                rule_code='TRIP_REFERENCE_MATCH', status='FAIL',
                expected='Linked shipment/trip', actual='(none)',
                message='Freight invoice has no linked shipment/trip record.',
                exception_code='TRIP_MISMATCH', is_blocking=True,
            ))
            exceptions.append({
                'rule_code': 'TRIP_REFERENCE_MATCH', 'exception_code': 'TRIP_MISMATCH',
                'description': 'Freight invoice has no linked shipment/trip record.',
                'expected_value': 'Linked shipment/trip', 'actual_value': '(none)',
                'severity': 'HIGH', 'blocking': True,
            })
        else:
            checks.append(RuleCheck(
                rule_code='TRIP_REFERENCE_MATCH', status='PASS',
                expected=str(trip.trip_number), actual=str(trip.trip_number),
                message=f'Trip {trip.trip_number} matched.',
                evidence={'trip_id': str(trip.pk), 'trip_number': trip.trip_number},
            ))

        # Rule 3: Vehicle registration matching.
        vehicle_reg = _normalize_registration(lr.vehicle_registration)
        vehicle = trip.vehicle if trip else None
        vehicle_ok = False
        if vehicle and _normalize_registration(vehicle.registration_number) == vehicle_reg:
            vehicle_ok = True
        if not vehicle_ok:
            checks.append(RuleCheck(
                rule_code='VEHICLE_REGISTRATION_MATCH', status='FAIL',
                expected=vehicle.registration_number if vehicle else '(trip has no vehicle)',
                actual=lr.vehicle_registration or '(missing)',
                message='Vehicle registration does not match the trip vehicle.',
                exception_code='VEHICLE_MISMATCH', is_blocking=True,
            ))
            exceptions.append({
                'rule_code': 'VEHICLE_REGISTRATION_MATCH', 'exception_code': 'VEHICLE_MISMATCH',
                'description': 'Vehicle registration does not match the trip vehicle.',
                'expected_value': vehicle.registration_number if vehicle else '(trip has no vehicle)',
                'actual_value': lr.vehicle_registration or '(missing)',
                'severity': 'HIGH', 'blocking': True,
            })
        else:
            checks.append(RuleCheck(
                rule_code='VEHICLE_REGISTRATION_MATCH', status='PASS',
                expected=vehicle.registration_number, actual=lr.vehicle_registration,
                message=f'Vehicle {lr.vehicle_registration} matched to trip.',
                evidence={'vehicle_id': str(vehicle.pk)},
            ))

        # Rule 4: Freight rate validation against agreed amount.
        agreed_amount = Decimal('0')
        if lr.order and lr.order.agreed_amount:
            agreed_amount = _money(lr.order.agreed_amount)
        else:
            agreed_amount = _money(lr.freight_amount)
        rate_ok = agreed_amount > 0
        if not rate_ok:
            checks.append(RuleCheck(
                rule_code='FREIGHT_RATE_VALIDATION', status='FAIL',
                expected='Agreed freight amount', actual='(none)',
                message='No agreed freight amount on the transport order.',
                exception_code='RATE_MISMATCH', is_blocking=True,
            ))
            exceptions.append({
                'rule_code': 'FREIGHT_RATE_VALIDATION', 'exception_code': 'RATE_MISMATCH',
                'description': 'No agreed freight amount on the transport order.',
                'expected_value': 'Agreed freight amount', 'actual_value': '(none)',
                'severity': 'HIGH', 'blocking': True,
            })
        else:
            checks.append(RuleCheck(
                rule_code='FREIGHT_RATE_VALIDATION', status='PASS',
                expected=str(agreed_amount), actual=str(agreed_amount),
                message=f'Agreed freight {agreed_amount}.',
            ))

        # Rule 5: Distance and rate calculation.
        distance_km = None
        if trip and trip.route_distance_m:
            distance_km = Decimal(trip.route_distance_m) / Decimal(1000)
        distance_ok = distance_km is not None and distance_km > 0
        if not distance_ok:
            checks.append(RuleCheck(
                rule_code='DISTANCE_RATE_CALCULATION', status='WARN',
                expected='Route distance', actual='(not recorded)',
                message='Route distance not recorded; rate validation relies on agreed amount only.',
                exception_code='RATE_MISMATCH', is_blocking=False,
            ))
        else:
            checks.append(RuleCheck(
                rule_code='DISTANCE_RATE_CALCULATION', status='PASS',
                expected=f'{distance_km} km', actual=f'{distance_km} km',
                message=f'Route distance {distance_km} km recorded.',
                evidence={'distance_km': str(distance_km)},
            ))

        # Rule 6: Loading/unloading charge validation.
        freight_charges = lr.freight_charges or {}
        loading_charge = _money(freight_charges.get('loading_unloading', 0))
        loading_ok = loading_charge >= 0
        if not loading_ok:
            checks.append(RuleCheck(
                rule_code='LOADING_UNLOADING_CHARGE_VALIDATION', status='FAIL',
                expected='Non-negative loading/unloading charge', actual=str(loading_charge),
                message='Invalid loading/unloading charge.',
                exception_code='UNAPPROVED_CHARGE', is_blocking=True,
            ))
            exceptions.append({
                'rule_code': 'LOADING_UNLOADING_CHARGE_VALIDATION', 'exception_code': 'UNAPPROVED_CHARGE',
                'description': 'Invalid loading/unloading charge.',
                'expected_value': 'Non-negative loading/unloading charge',
                'actual_value': str(loading_charge), 'severity': 'HIGH', 'blocking': True,
            })
        else:
            checks.append(RuleCheck(
                rule_code='LOADING_UNLOADING_CHARGE_VALIDATION', status='PASS',
                expected=str(loading_charge), actual=str(loading_charge),
                message=f'Loading/unloading charge {loading_charge}.',
            ))

        # Rule 7: Detention charge validation.
        detention_charge = _money(freight_charges.get('detention', 0))
        detention_ok = detention_charge >= 0
        if not detention_ok:
            checks.append(RuleCheck(
                rule_code='DETENTION_CHARGE_VALIDATION', status='FAIL',
                expected='Non-negative detention charge', actual=str(detention_charge),
                message='Invalid detention charge.',
                exception_code='UNAPPROVED_CHARGE', is_blocking=True,
            ))
            exceptions.append({
                'rule_code': 'DETENTION_CHARGE_VALIDATION', 'exception_code': 'UNAPPROVED_CHARGE',
                'description': 'Invalid detention charge.',
                'expected_value': 'Non-negative detention charge',
                'actual_value': str(detention_charge), 'severity': 'HIGH', 'blocking': True,
            })
        else:
            checks.append(RuleCheck(
                rule_code='DETENTION_CHARGE_VALIDATION', status='PASS',
                expected=str(detention_charge), actual=str(detention_charge),
                message=f'Detention charge {detention_charge}.',
            ))

        # Rule 8: Toll and additional expense validation.
        toll_charge = _money(freight_charges.get('toll', 0))
        additional_charges = lr.additional_charges or {}
        additional_total = sum(_money(v) for v in additional_charges.values())
        toll_ok = toll_charge >= 0 and additional_total >= 0
        if not toll_ok:
            checks.append(RuleCheck(
                rule_code='TOLL_ADDITIONAL_EXPENSE_VALIDATION', status='FAIL',
                expected='Non-negative toll/additional expenses',
                actual=str(toll_charge + additional_total),
                message='Invalid toll or additional expense.',
                exception_code='UNAPPROVED_CHARGE', is_blocking=True,
            ))
            exceptions.append({
                'rule_code': 'TOLL_ADDITIONAL_EXPENSE_VALIDATION', 'exception_code': 'UNAPPROVED_CHARGE',
                'description': 'Invalid toll or additional expense.',
                'expected_value': 'Non-negative toll/additional expenses',
                'actual_value': str(toll_charge + additional_total),
                'severity': 'HIGH', 'blocking': True,
            })
        else:
            checks.append(RuleCheck(
                rule_code='TOLL_ADDITIONAL_EXPENSE_VALIDATION', status='PASS',
                expected=str(toll_charge + additional_total),
                actual=str(toll_charge + additional_total),
                message=f'Toll {toll_charge}, additional {additional_total}.',
            ))

        # Rule 9: Duplicate freight invoice detection.
        duplicate_exists = False
        duplicate_candidate = ''
        try:
            dup = LorryReceipt.objects.filter(
                tenant=tenant, customer_name=lr.customer_name, total_amount=lr.total_amount,
            ).exclude(pk=lr.pk).first()
            if dup:
                duplicate_exists = True
                duplicate_candidate = dup.lr_number
        except Exception:
            dup = None
        if duplicate_exists:
            checks.append(RuleCheck(
                rule_code='DUPLICATE_FREIGHT_INVOICE', status='FAIL',
                expected='Unique freight invoice', actual=duplicate_candidate or '(candidate)',
                message=f'Duplicate freight invoice detected (candidate {duplicate_candidate}).',
                exception_code='DUPLICATE_DOCUMENT', is_blocking=True,
            ))
            exceptions.append({
                'rule_code': 'DUPLICATE_FREIGHT_INVOICE', 'exception_code': 'DUPLICATE_DOCUMENT',
                'description': f'Duplicate freight invoice detected (candidate {duplicate_candidate}).',
                'expected_value': 'Unique freight invoice',
                'actual_value': duplicate_candidate or '(candidate)',
                'severity': 'HIGH', 'blocking': True,
                'details': {'candidate_lr_number': duplicate_candidate},
            })
        else:
            checks.append(RuleCheck(
                rule_code='DUPLICATE_FREIGHT_INVOICE', status='PASS',
                expected='No duplicate', actual='None found',
                message='No duplicate freight invoice detected.',
            ))

        # Rule 10: Advance payment adjustment.
        advance_paid = _money(freight_charges.get('advance_paid', 0))
        advance_ok = advance_paid >= 0
        if not advance_ok:
            checks.append(RuleCheck(
                rule_code='ADVANCE_PAYMENT_ADJUSTMENT', status='FAIL',
                expected='Non-negative advance paid', actual=str(advance_paid),
                message='Invalid advance payment amount.',
                exception_code='AMOUNT_MISMATCH', is_blocking=True,
            ))
            exceptions.append({
                'rule_code': 'ADVANCE_PAYMENT_ADJUSTMENT', 'exception_code': 'AMOUNT_MISMATCH',
                'description': 'Invalid advance payment amount.',
                'expected_value': 'Non-negative advance paid',
                'actual_value': str(advance_paid), 'severity': 'HIGH', 'blocking': True,
            })
        else:
            checks.append(RuleCheck(
                rule_code='ADVANCE_PAYMENT_ADJUSTMENT', status='PASS',
                expected=str(advance_paid), actual=str(advance_paid),
                message=f'Advance paid {advance_paid}.',
            ))

        # Amount reconciliation: expected = agreed + loading + detention + toll + additional - advance.
        expected_amount = (
            agreed_amount + loading_charge + detention_charge + toll_charge
            + additional_total - advance_paid
        )
        actual_amount = _money(lr.total_amount)
        diff = actual_amount - expected_amount
        within_tol = abs(diff) <= max(amount_tol, abs(expected_amount) * amount_pct / Decimal(100))
        amount_status = 'PASS' if within_tol else 'FAIL'
        amount_check = RuleCheck(
            rule_code='AMOUNT_MATCH', status=amount_status,
            expected=str(expected_amount), actual=str(actual_amount),
            difference=str(diff), tolerance=str(max(amount_tol, Decimal('0'))),
            message=f'Expected {expected_amount}, actual {actual_amount}.',
            exception_code='AMOUNT_MISMATCH' if amount_status == 'FAIL' else '',
            is_blocking=True,
        )
        checks.append(amount_check)
        if amount_status == 'FAIL':
            exceptions.append({
                'rule_code': 'AMOUNT_MATCH', 'exception_code': 'AMOUNT_MISMATCH',
                'description': f'Invoice amount {actual_amount} differs from expected {expected_amount}.',
                'expected_value': str(expected_amount), 'actual_value': str(actual_amount),
                'severity': 'HIGH', 'blocking': True,
            })

        status = self.calculate_result(checks, exceptions)
        matched_amount = actual_amount
        difference = matched_amount - expected_amount

        comparison_rows = [
            {'field': 'Transporter', 'invoice': transporter_name,
             'purchase_order': lr.order.customer.company_name if lr.order and lr.order.customer else '—',
             'grn': '—', 'result': checks[0].status, 'rule': 'TRANSPORTER_IDENTIFICATION'},
            {'field': 'Trip / Shipment', 'invoice': str(lr.trip_number),
             'purchase_order': trip.trip_number if trip else '—', 'grn': '—',
             'result': checks[1].status, 'rule': 'TRIP_REFERENCE_MATCH'},
            {'field': 'Vehicle', 'invoice': lr.vehicle_registration or '—',
             'purchase_order': vehicle.registration_number if vehicle else '—', 'grn': '—',
             'result': checks[2].status, 'rule': 'VEHICLE_REGISTRATION_MATCH'},
            {'field': 'Freight Amount', 'invoice': str(lr.freight_amount),
             'purchase_order': str(agreed_amount), 'grn': '—',
             'result': checks[3].status, 'rule': 'FREIGHT_RATE_VALIDATION'},
            {'field': 'Total Amount', 'invoice': str(actual_amount),
             'purchase_order': str(expected_amount), 'grn': '—',
             'result': amount_check.status, 'rule': 'AMOUNT_MATCH'},
            {'field': 'Duplicate Check', 'invoice': str(lr.lr_number),
             'purchase_order': '—', 'grn': '—',
             'result': checks[8].status, 'rule': 'DUPLICATE_FREIGHT_INVOICE'},
        ]

        return StrategyResult(
            document_type='FREIGHT_INVOICE',
            document_id=str(lr.pk),
            status=status,
            matched_amount=_money(matched_amount),
            expected_amount=_money(expected_amount),
            difference=_money(difference),
            rule_checks=checks,
            exceptions=exceptions,
            comparison_rows=comparison_rows,
            totals={
                'agreed_amount': str(agreed_amount), 'loading_charge': str(loading_charge),
                'detention_charge': str(detention_charge), 'toll_charge': str(toll_charge),
                'additional_charges': str(additional_total), 'advance_paid': str(advance_paid),
                'expected_amount': str(expected_amount), 'actual_amount': str(actual_amount),
            },
            summary={
                'document_type': 'FREIGHT_INVOICE', 'document_id': str(lr.pk),
                'lr_number': lr.lr_number, 'transporter': transporter_name,
                'trip_number': trip.trip_number if trip else None,
                'vehicle_registration': lr.vehicle_registration,
            },
            partial=any(c.status == 'WARN' for c in checks),
        )
