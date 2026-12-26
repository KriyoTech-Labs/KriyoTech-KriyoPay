"""Automated tests for the universal rule-based reconciliation engine.

Deterministic, rule-based only. No AI/ML.
"""

from datetime import date
from decimal import Decimal

import pytest

from accounts.models import Membership, User
from audit.models import AuditLog
from invoices.models import Invoice, InvoiceLine
from procurement.models import GRN, GRNLine, PurchaseOrder, PurchaseOrderLine
from rule_reconciliation.models import RuleConfig, RuleReconciliation, RuleResult, RuleRun
from rule_reconciliation.services import (
    ReconciliationEngine,
    RuleConfigurationService,
    ToleranceManager,
)
from rule_reconciliation.strategies.registry import (
    is_document_type_supported,
    supported_document_types,
)
from tenants.models import Tenant
from vendors.models import Vendor

SUPPLIER_GSTIN = '27AAECS1234F1Z5'
BUYER_GSTIN = '27BBBCM5678G1Z9'


def make_tenant(prefix='ur'):
    Tenant.objects.filter(workspace_key=prefix).delete()
    tenant = Tenant.objects.create(name=prefix.title(), workspace_key=prefix)
    user = User.objects.create_user(
        username=f'{prefix}@example.test', email=f'{prefix}@example.test', password='test-pass'
    )
    Membership.objects.create(tenant=tenant, user=user, role=Membership.Role.OWNER)
    return tenant, user


def make_vendor(tenant, gstin=SUPPLIER_GSTIN, name='Approved Supplier', approved=True):
    return Vendor.objects.create(tenant=tenant, name=name, gstin=gstin, approved=approved)


def make_po_and_grn(tenant, vendor, qty=Decimal('10'), rate=Decimal('100'), received=None, po_number='PO-100'):
    po = PurchaseOrder.objects.create(tenant=tenant, vendor=vendor, number=po_number, order_date=date.today())
    po_line = PurchaseOrderLine.objects.create(
        tenant=tenant, purchase_order=po, line_no=1, item_code='SKU-1',
        description='Widget', quantity=qty, uom='EA', rate=rate, gst_rate=Decimal('18'),
    )
    grn = GRN.objects.create(tenant=tenant, vendor=vendor, purchase_order=po, number='GRN-100', received_at=date.today())
    GRNLine.objects.create(
        tenant=tenant, grn=grn, purchase_order_line=po_line, item_code='SKU-1',
        description='Widget', quantity_received=qty if received is None else received, uom='EA',
    )
    return po, po_line, grn


def make_invoice(tenant, user, vendor=None, po_number='PO-100', invoice_number='INV-100',
                 qty=Decimal('10'), rate=Decimal('100'), declared_grand=None,
                 supplier_gstin=SUPPLIER_GSTIN, gst_total=None):
    from invoices.models import Invoice, InvoiceLine
    taxable = qty * rate
    gst = gst_total if gst_total is not None else Decimal('180')
    invoice = Invoice.objects.create(
        tenant=tenant, uploaded_by=user, vendor=vendor,
        invoice_number=invoice_number, invoice_date=date.today(), due_date=date.today(),
        po_number=po_number, supplier_name=vendor.name if vendor else 'Test Supplier',
        supplier_gstin=supplier_gstin, buyer_gstin=BUYER_GSTIN, taxable_total=taxable,
        gst_total=gst, tds_total=Decimal('0'),
        invoice_total=declared_grand if declared_grand is not None else taxable + gst,
        status='REVIEW_REQUIRED',
    )
    InvoiceLine.objects.create(
        tenant=tenant, invoice=invoice, line_no=1, item_code='SKU-1',
        description='Widget', quantity=qty, rate=rate, taxable_value=taxable,
        gst_rate=Decimal('18'), gst_amount=gst,
        cgst_rate=Decimal('9'), cgst_amount=gst / 2,
        sgst_rate=Decimal('9'), sgst_amount=gst / 2,
        igst_rate=Decimal('0'), igst_amount=Decimal('0'),
    )
    return invoice


@pytest.mark.django_db
def test_document_types_supported():
    types = supported_document_types()
    assert 'SUPPLIER_INVOICE' in types
    assert 'FREIGHT_INVOICE' in types
    assert 'FUEL_BILL' in types
    assert 'MAINTENANCE_INVOICE' in types
    assert is_document_type_supported('SUPPLIER_INVOICE')
    assert not is_document_type_supported('NOT_A_TYPE')


@pytest.mark.django_db
def test_tolerance_manager():
    assert ToleranceManager.amount_within_tolerance(Decimal('100'), Decimal('100.50'), Decimal('1'), Decimal('0')) is True
    assert ToleranceManager.amount_within_tolerance(Decimal('100'), Decimal('105'), Decimal('1'), Decimal('0')) is False
    assert ToleranceManager.amount_within_tolerance(Decimal('1000'), Decimal('1050'), Decimal('0'), Decimal('10')) is True


@pytest.mark.django_db
def test_config_seed_and_versioning():
    tenant, user = make_tenant('ur-cfg')
    count = RuleConfigurationService.seed_rules(tenant, 'SUPPLIER_INVOICE')
    assert count >= 1
    assert RuleConfig.objects.filter(tenant=tenant).exists()

    rules = [{'rule_code': 'AMOUNT_MATCH', 'enabled': True, 'severity': 'HIGH',
              'tolerance_amount': '5.00', 'tolerance_percent': '0', 'execution_priority': 70,
              'is_blocking': True}]
    config = RuleConfigurationService.create_configuration(tenant, 'SUPPLIER_INVOICE', rules, actor=user)
    assert config.version >= 1
    effective = RuleConfigurationService.effective_config_dict(config)
    assert effective['amount_tolerance_amount'] == Decimal('5.00')

    rules[0]['tolerance_amount'] = '10.00'
    config2 = RuleConfigurationService.update_configuration(tenant, 'SUPPLIER_INVOICE', rules, actor=user)
    assert config2.version > config.version
    history = RuleConfigurationService.get_configuration_history(tenant, 'SUPPLIER_INVOICE')
    assert len(history) >= 1


@pytest.mark.django_db
def test_config_validation_rejects_unknown_code():
    tenant, user = make_tenant('ur-cfg-val')
    with pytest.raises(Exception):
        RuleConfigurationService.create_configuration(
            tenant, 'SUPPLIER_INVOICE',
            [{'rule_code': 'NON_EXISTENT_RULE', 'enabled': True}], actor=user,
        )


@pytest.mark.django_db
def test_engine_supplier_invoice_exact_match():
    tenant, user = make_tenant('ur-exact')
    vendor = make_vendor(tenant)
    make_po_and_grn(tenant, vendor)
    invoice = make_invoice(tenant, user, vendor=vendor)
    RuleConfigurationService.seed_rules(tenant, 'SUPPLIER_INVOICE')

    record, run, result = ReconciliationEngine.execute(
        document_type='SUPPLIER_INVOICE', document_id=invoice.pk, tenant=tenant, user=user,
    )

    assert isinstance(record, RuleReconciliation)
    assert isinstance(run, RuleRun)
    assert isinstance(result, object)
    assert run.status == 'MATCHED', result.exceptions
    assert record.status == 'MATCHED'
    assert record.document_type == 'SUPPLIER_INVOICE'
    assert result.matched_amount == invoice.invoice_total
    assert run.rule_results.count() == len(result.rule_checks)
    assert run.rule_results.filter(rule_code='TAX_VALIDATION', status='PASS').exists()
    assert all(r.status == 'PASS' for r in run.rule_results.all())
    assert AuditLog.objects.filter(tenant=tenant, action='RECONCILIATION_RUN').exists()


@pytest.mark.django_db
def test_engine_supplier_invoice_gstin_mismatch():
    tenant, user = make_tenant('ur-gstin')
    vendor = make_vendor(tenant)
    make_po_and_grn(tenant, vendor)
    invoice = make_invoice(tenant, user, vendor=vendor, supplier_gstin='27ZZZZZ9999A1Z1')
    RuleConfigurationService.seed_rules(tenant, 'SUPPLIER_INVOICE')

    record, run, result = ReconciliationEngine.execute(
        document_type='SUPPLIER_INVOICE', document_id=invoice.pk, tenant=tenant, user=user,
    )
    assert run.status == 'MISMATCHED'
    assert run.rule_results.filter(rule_code='GSTIN_VALIDATION', status='FAIL').exists()


@pytest.mark.django_db
def test_engine_supplier_invoice_duplicate():
    tenant, user = make_tenant('ur-dup')
    vendor = make_vendor(tenant)
    make_po_and_grn(tenant, vendor)
    invoice1 = make_invoice(tenant, user, vendor=vendor, invoice_number='INV-DUP-1')
    RuleConfigurationService.seed_rules(tenant, 'SUPPLIER_INVOICE')
    ReconciliationEngine.execute(
        document_type='SUPPLIER_INVOICE', document_id=invoice1.pk, tenant=tenant, user=user,
    )
    invoice2 = make_invoice(tenant, user, vendor=vendor, invoice_number='INV-DUP-1')
    record, run, result = ReconciliationEngine.execute(
        document_type='SUPPLIER_INVOICE', document_id=invoice2.pk, tenant=tenant, user=user,
    )
    assert run.status == 'DUPLICATE'


@pytest.mark.django_db
def test_engine_freight_invoice_matched():
    tenant, user = make_tenant('ur-freight')
    from fleet_billing.models import LorryReceipt
    from fleet_trips.models import FleetTrip
    from fleet_vehicles.models import FleetVehicle

    vehicle = FleetVehicle.objects.create(
        tenant=tenant, registration_number='KA01AB1234', normalized_registration='KA01AB1234',
        make_model='Truck', powertrain_type='DIESEL',
    )
    trip = FleetTrip.objects.create(
        tenant=tenant, trip_number='TRIP-100', vehicle=vehicle,
        status='COMPLETED', route_distance_m=100000,
    )
    lr = LorryReceipt.objects.create(
        tenant=tenant, lr_number='LR-100', lr_date=date.today(),
        customer_name='Transporter X', trip=trip, vehicle_registration='KA01AB1234',
        freight_amount=Decimal('15000'), freight_charges={
            'loading_unloading': Decimal('1000'), 'detention': Decimal('0'), 'toll': Decimal('0'),
        }, additional_charges={}, total_amount=Decimal('16000'),
        gst_rate=Decimal('0'), total_tax=Decimal('0'), status='ISSUED',
    )
    RuleConfigurationService.seed_rules(tenant, 'FREIGHT_INVOICE')

    record, run, result = ReconciliationEngine.execute(
        document_type='FREIGHT_INVOICE', document_id=lr.pk, tenant=tenant, user=user,
    )
    assert run.status == 'MATCHED'
    assert result.matched_amount == Decimal('16000')
    codes = set(run.rule_results.values_list('rule_code', flat=True))
    assert 'TRANSPORTER_IDENTIFICATION' in codes
    assert 'VEHICLE_REGISTRATION_MATCH' in codes
    assert 'AMOUNT_MATCH' in codes


@pytest.mark.django_db
def test_engine_freight_invoice_vehicle_mismatch():
    tenant, user = make_tenant('ur-freight-vm')
    from fleet_billing.models import LorryReceipt
    from fleet_vehicles.models import FleetVehicle

    vehicle = FleetVehicle.objects.create(
        tenant=tenant, registration_number='KA01AB1234', normalized_registration='KA01AB1234',
        make_model='Truck', powertrain_type='DIESEL',
    )
    lr = LorryReceipt.objects.create(
        tenant=tenant, lr_number='LR-200', lr_date=date.today(),
        customer_name='Transporter X', vehicle_registration='KA01ZZ9999',
        freight_amount=Decimal('15000'), freight_charges={}, additional_charges={},
        total_amount=Decimal('15000'), gst_rate=Decimal('0'), total_tax=Decimal('0'),
        status='ISSUED',
    )
    RuleConfigurationService.seed_rules(tenant, 'FREIGHT_INVOICE')

    record, run, result = ReconciliationEngine.execute(
        document_type='FREIGHT_INVOICE', document_id=lr.pk, tenant=tenant, user=user,
    )
    assert run.status == 'MISMATCHED'
    assert run.rule_results.filter(rule_code='VEHICLE_REGISTRATION_MATCH', status='FAIL').exists()


@pytest.mark.django_db
def test_engine_fuel_bill_exact_match():
    tenant, user = make_tenant('ur-fuel')
    from fleet_fuel.models import FleetFuelCardTransaction
    from fleet_vehicles.models import FleetVehicle

    vehicle = FleetVehicle.objects.create(
        tenant=tenant, registration_number='KA01CD5678', normalized_registration='KA01CD5678',
        make_model='Truck', powertrain_type='DIESEL',
    )
    txn = FleetFuelCardTransaction.objects.create(
        tenant=tenant, vehicle=vehicle, card_provider='HPCL', card_number='1234',
        transaction_id='FUEL-TXN-1', station_name='HPCL Station', station_code='S1',
        station_address='Bangalore', fuel_type='DIESEL', quantity_litres=Decimal('100'),
        rate_per_litre=Decimal('95'), gross_amount=Decimal('9500'),
        discount_amount=Decimal('0'), tax_amount=Decimal('0'), net_amount=Decimal('9500'),
        transaction_datetime=date.today(), vehicle_registration='KA01CD5678',
        match_status='UNMATCHED',
    )
    RuleConfigurationService.seed_rules(tenant, 'FUEL_BILL')

    record, run, result = ReconciliationEngine.execute(
        document_type='FUEL_BILL', document_id=txn.pk, tenant=tenant, user=user,
    )
    assert run.status == 'MATCHED'
    assert result.matched_amount == Decimal('9500')
    codes = set(run.rule_results.values_list('rule_code', flat=True))
    assert 'FUEL_QUANTITY_MATCH' in codes
    assert 'FUEL_PRICE_VALIDATION' in codes


@pytest.mark.django_db
def test_engine_fuel_bill_quantity_mismatch():
    tenant, user = make_tenant('ur-fuel-qty')
    from fleet_fuel.models import FleetFuelCardTransaction
    from fleet_vehicles.models import FleetVehicle

    vehicle = FleetVehicle.objects.create(
        tenant=tenant, registration_number='KA01CD5678', normalized_registration='KA01CD5678',
        make_model='Truck', powertrain_type='DIESEL',
    )
    txn = FleetFuelCardTransaction.objects.create(
        tenant=tenant, vehicle=vehicle, card_provider='HPCL', card_number='1234',
        transaction_id='FUEL-TXN-2', station_name='HPCL Station', station_code='S1',
        station_address='Bangalore', fuel_type='DIESEL', quantity_litres=Decimal('120'),
        rate_per_litre=Decimal('95'), gross_amount=Decimal('11400'),
        discount_amount=Decimal('0'), tax_amount=Decimal('0'), net_amount=Decimal('11400'),
        transaction_datetime=date.today(), vehicle_registration='KA01CD5678',
        match_status='UNMATCHED',
    )
    RuleConfigurationService.seed_rules(tenant, 'FUEL_BILL')

    record, run, result = ReconciliationEngine.execute(
        document_type='FUEL_BILL', document_id=txn.pk, tenant=tenant, user=user,
    )
    assert run.status == 'MISMATCHED'


@pytest.mark.django_db
def test_engine_fuel_bill_duplicate_transaction():
    tenant, user = make_tenant('ur-fuel-dup')
    from fleet_fuel.models import FleetFuelCardTransaction
    from fleet_vehicles.models import FleetVehicle

    vehicle = FleetVehicle.objects.create(
        tenant=tenant, registration_number='KA01CD5678', normalized_registration='KA01CD5678',
        make_model='Truck', powertrain_type='DIESEL',
    )
    FleetFuelCardTransaction.objects.create(
        tenant=tenant, vehicle=vehicle, card_provider='HPCL', card_number='1234',
        transaction_id='FUEL-DUP-1', station_name='HPCL Station', station_code='S1',
        station_address='Bangalore', fuel_type='DIESEL', quantity_litres=Decimal('100'),
        rate_per_litre=Decimal('95'), gross_amount=Decimal('9500'),
        discount_amount=Decimal('0'), tax_amount=Decimal('0'), net_amount=Decimal('9500'),
        transaction_datetime=date.today(), vehicle_registration='KA01CD5678',
        match_status='UNMATCHED',
    )
    txn2 = FleetFuelCardTransaction.objects.create(
        tenant=tenant, vehicle=vehicle, card_provider='HPCL', card_number='1234',
        transaction_id='FUEL-DUP-1', station_name='HPCL Station', station_code='S1',
        station_address='Bangalore', fuel_type='DIESEL', quantity_litres=Decimal('100'),
        rate_per_litre=Decimal('95'), gross_amount=Decimal('9500'),
        discount_amount=Decimal('0'), tax_amount=Decimal('0'), net_amount=Decimal('9500'),
        transaction_datetime=date.today(), vehicle_registration='KA01CD5678',
        match_status='UNMATCHED',
    )
    RuleConfigurationService.seed_rules(tenant, 'FUEL_BILL')

    record, run, result = ReconciliationEngine.execute(
        document_type='FUEL_BILL', document_id=txn2.pk, tenant=tenant, user=user,
    )
    assert run.status == 'DUPLICATE'


@pytest.mark.django_db
def test_engine_maintenance_invoice_exact_match():
    tenant, user = make_tenant('ur-maint')
    from fleet_vehicles.models import FleetVehicle, FleetMaintenanceRecord, FleetMaintenanceWorkOrder

    vehicle = FleetVehicle.objects.create(
        tenant=tenant, registration_number='KA01EF9012', normalized_registration='KA01EF9012',
        make_model='Truck', powertrain_type='DIESEL',
    )
    record_maint = FleetMaintenanceRecord.objects.create(
        tenant=tenant, vehicle=vehicle, category='SERVICE', description='KA01EF9012',
        service_date=date.today(), cost=Decimal('8260'), vendor='Workshop A',
    )
    FleetMaintenanceWorkOrder.objects.create(
        tenant=tenant, vehicle=vehicle, source_service=record_maint,
        description='Service WO', due_odometer_km=Decimal('10000'),
        trigger_odometer_km=Decimal('9000'), status='COMPLETED', workshop='Workshop A',
    )
    RuleConfigurationService.seed_rules(tenant, 'MAINTENANCE_INVOICE')

    record, run, result = ReconciliationEngine.execute(
        document_type='MAINTENANCE_INVOICE', document_id=record_maint.pk, tenant=tenant, user=user,
    )
    assert run.status == 'MATCHED'
    assert result.matched_amount == Decimal('8260')


@pytest.mark.django_db
def test_rerun_preserves_history():
    tenant, user = make_tenant('ur-rerun')
    vendor = make_vendor(tenant)
    make_po_and_grn(tenant, vendor)
    invoice = make_invoice(tenant, user, vendor=vendor)
    RuleConfigurationService.seed_rules(tenant, 'SUPPLIER_INVOICE')
    record, run1, _ = ReconciliationEngine.execute(
        document_type='SUPPLIER_INVOICE', document_id=invoice.pk, tenant=tenant, user=user,
    )
    assert run1.run_number == 1
    record2, run2, _ = ReconciliationEngine.rerun(record=record, user=user)
    assert run2.run_number == 2
    assert RuleRun.objects.filter(reconciliation=record).count() == 2


@pytest.mark.django_db
def test_multi_tenant_isolation():
    tenant_a, user_a = make_tenant('ur-a')
    tenant_b, user_b = make_tenant('ur-b')
    vendor_a = make_vendor(tenant_a, name='Vendor A')
    vendor_b = make_vendor(tenant_b, name='Vendor B')
    make_po_and_grn(tenant_a, vendor_a)
    make_po_and_grn(tenant_b, vendor_b)
    inv_a = make_invoice(tenant_a, user_a, vendor=vendor_a, invoice_number='INV-A')
    inv_b = make_invoice(tenant_b, user_b, vendor=vendor_b, invoice_number='INV-B')
    RuleConfigurationService.seed_rules(tenant_a, 'SUPPLIER_INVOICE')
    RuleConfigurationService.seed_rules(tenant_b, 'SUPPLIER_INVOICE')

    rec_a, _, _ = ReconciliationEngine.execute(
        document_type='SUPPLIER_INVOICE', document_id=inv_a.pk, tenant=tenant_a, user=user_a,
    )
    rec_b, _, _ = ReconciliationEngine.execute(
        document_type='SUPPLIER_INVOICE', document_id=inv_b.pk, tenant=tenant_b, user=user_b,
    )
    assert RuleReconciliation.objects.filter(tenant=tenant_a).count() == 1
    assert RuleReconciliation.objects.filter(tenant=tenant_b).count() == 1


@pytest.mark.django_db
def test_unsupported_document_type_rejected():
    tenant, user = make_tenant('ur-unsup')
    with pytest.raises(Exception):
        ReconciliationEngine.execute(
            document_type='NOT_A_REAL_TYPE', document_id='123', tenant=tenant, user=user,
        )
