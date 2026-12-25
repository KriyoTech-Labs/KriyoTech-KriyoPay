"""Automated tests for the deterministic rule-based invoice reconciliation engine."""

import io
from datetime import date
from decimal import Decimal

import pytest
from openpyxl import Workbook

from accounts.models import Membership, User
from audit.models import AuditLog
from exceptions_app.models import InvoiceException
from invoices.models import Invoice, InvoiceLine
from procurement.models import GRN, GRNLine, PurchaseOrder, PurchaseOrderLine
from rule_reconciliation.models import (
    InvoiceIdentity,
    RuleConfig,
    RuleReconciliation,
    RuleResult,
    RuleRun,
)
from rule_reconciliation.services import (
    DuplicateInvoiceError,
    apply_reviewed_invoice,
    approve_reconciliation,
    assign_exception,
    register_manual_invoice,
    reject_reconciliation,
    resolve_exception,
    run_reconciliation,
    submit_for_approval,
)
from rule_reconciliation.services import dashboard_service
from rule_reconciliation.services.invoice_parser_service import DocumentParseError, parse_invoice_file
from rule_reconciliation.services.normalization import is_valid_gstin, normalize_invoice_number, within_tolerance
from tenants.models import Tenant
from vendors.models import Vendor

SUPPLIER_GSTIN = '27AAECS1234F1Z5'
BUYER_GSTIN = '27BBBCM5678G1Z9'
OTHER_GSTIN = '27ZZZZZ9999A1Z1'


def make_tenant(prefix='rr'):
    Tenant.objects.filter(workspace_key=prefix).delete()
    tenant = Tenant.objects.create(name=prefix.title(), workspace_key=prefix)
    user = User.objects.create_user(username=f'{prefix}@example.test', email=f'{prefix}@example.test', password='test-pass')
    Membership.objects.create(tenant=tenant, user=user, role=Membership.Role.OWNER)
    return tenant, user


def make_vendor(tenant, gstin=SUPPLIER_GSTIN, name='Approved Supplier', approved=True):
    return Vendor.objects.create(tenant=tenant, name=name, gstin=gstin, approved=approved)


def make_po_and_grn(tenant, vendor, qty=Decimal('10'), rate=Decimal('100'), received=None, po_number='PO-100'):
    po = PurchaseOrder.objects.create(tenant=tenant, vendor=vendor, number=po_number, order_date=date.today())
    po_line = PurchaseOrderLine.objects.create(
        tenant=tenant,
        purchase_order=po,
        line_no=1,
        item_code='SKU-1',
        description='Widget',
        quantity=qty,
        uom='EA',
        rate=rate,
        gst_rate=Decimal('18'),
    )
    grn = GRN.objects.create(tenant=tenant, vendor=vendor, purchase_order=po, number=f'GRN-{po_number}', received_at=date.today())
    GRNLine.objects.create(
        tenant=tenant,
        grn=grn,
        purchase_order_line=po_line,
        item_code='SKU-1',
        description='Widget',
        quantity_received=qty if received is None else received,
        uom='EA',
    )
    return po, po_line, grn


def make_invoice(
    tenant,
    vendor,
    po_number='PO-100',
    invoice_number='INV-100',
    qty=Decimal('10'),
    rate=Decimal('100'),
    cgst_rate=Decimal('9'),
    sgst_rate=Decimal('9'),
    igst_rate=Decimal('0'),
    gst_rate=Decimal('18'),
    cgst_amount=None,
    sgst_amount=None,
    igst_amount=None,
    gst_amount=None,
    declared_grand=None,
    invoice_date=None,
    supplier_gstin=SUPPLIER_GSTIN,
):
    taxable = Decimal(qty) * Decimal(rate)
    cgst = taxable * cgst_rate / Decimal('100') if cgst_amount is None else cgst_amount
    sgst = taxable * sgst_rate / Decimal('100') if sgst_amount is None else sgst_amount
    igst = taxable * igst_rate / Decimal('100') if igst_amount is None else igst_amount
    gst = cgst + sgst + igst if gst_amount is None else gst_amount
    invoice = Invoice.objects.create(
        tenant=tenant,
        uploaded_by=Membership.objects.select_related('user').filter(tenant=tenant).first().user,
        vendor=vendor,
        invoice_number=invoice_number,
        invoice_date=invoice_date or date.today(),
        due_date=date.today(),
        po_number=po_number,
        supplier_name=vendor.name,
        supplier_gstin=supplier_gstin,
        buyer_gstin=BUYER_GSTIN,
        taxable_total=taxable,
        gst_total=gst,
        tds_total=Decimal('0'),
        invoice_total=taxable + gst,
        status=Invoice.Status.REVIEW_REQUIRED,
    )
    if declared_grand is not None:
        Invoice.objects.filter(pk=invoice.pk).update(invoice_total=declared_grand)
        invoice.refresh_from_db()
    line = InvoiceLine.objects.create(
        tenant=tenant,
        invoice=invoice,
        line_no=1,
        item_code='SKU-1',
        description='Widget',
        quantity=qty,
        rate=rate,
        taxable_value=taxable,
        gst_rate=gst_rate,
        gst_amount=gst,
        cgst_rate=cgst_rate,
        cgst_amount=cgst,
        sgst_rate=sgst_rate,
        sgst_amount=sgst,
        igst_rate=igst_rate,
        igst_amount=igst,
    )
    return invoice, line


def rule_status(run, code):
    return run.rule_results.get(rule_code=code).status


def rule_codes(run):
    return list(run.rule_results.values_list('rule_code', flat=True))


@pytest.mark.django_db
def test_normalization_helpers():
    assert normalize_invoice_number(' inv-2026/04 ') == 'INV202604'
    assert is_valid_gstin(SUPPLIER_GSTIN)
    assert not is_valid_gstin('27INVALID')
    passed, diff, tol = within_tolerance(Decimal('100.00'), Decimal('100.50'), Decimal('1.00'), Decimal('0'))
    assert passed and diff == Decimal('0.50') and tol == Decimal('1.00')


@pytest.mark.django_db
def test_exact_three_way_match_passes_all_seven_rules():
    tenant, user = make_tenant('rr-exact')
    vendor = make_vendor(tenant)
    make_po_and_grn(tenant, vendor)
    invoice, _ = make_invoice(tenant, vendor)

    reconciliation, run = run_reconciliation(invoice, actor=user)

    assert run.status == RuleRun.Status.MATCHED
    assert reconciliation.status == RuleReconciliation.Status.MATCHED
    assert set(rule_codes(run)) == {
        'INVOICE_MATCH', 'SUPPLIER_MATCH', 'PO_MATCH', 'GRN_THREE_WAY',
        'TAX_VALIDATION', 'AMOUNT_MATCH', 'DUPLICATE_MATCH',
    }
    assert all(r.status == 'PASS' for r in run.rule_results.all())
    assert len(run.comparison_rows) >= 10
    assert all(row['result'] == 'PASS' for row in run.comparison_rows)
    assert not InvoiceException.objects.filter(tenant=tenant, invoice=invoice).exists()
    assert AuditLog.objects.filter(tenant=tenant, action='RULE_RECONCILIATION_RUN').count() == 1
    invoice.refresh_from_db()
    assert invoice.status == Invoice.Status.MATCHED


@pytest.mark.django_db
def test_supplier_and_gstin_mismatch_is_flagged():
    tenant, user = make_tenant('rr-supplier')
    vendor = make_vendor(tenant)
    make_po_and_grn(tenant, vendor)
    invoice, _ = make_invoice(tenant, vendor, supplier_gstin=OTHER_GSTIN)

    reconciliation, run = run_reconciliation(invoice, actor=user)

    assert run.status == RuleRun.Status.MISMATCHED
    assert rule_status(run, 'SUPPLIER_MATCH') == 'FAIL'
    codes = set(InvoiceException.objects.filter(invoice=invoice).values_list('code', flat=True))
    assert 'GSTIN_MISMATCH' in codes


@pytest.mark.django_db
def test_po_quantity_and_rate_mismatch_is_flagged():
    tenant, user = make_tenant('rr-po')
    vendor = make_vendor(tenant)
    make_po_and_grn(tenant, vendor)
    invoice, _ = make_invoice(tenant, vendor, qty=Decimal('12'), rate=Decimal('110'))

    _reconciliation, run = run_reconciliation(invoice, actor=user)

    assert run.status == RuleRun.Status.MISMATCHED
    assert rule_status(run, 'PO_MATCH') == 'FAIL'
    codes = set(InvoiceException.objects.filter(invoice=invoice).values_list('code', flat=True))
    assert {'QTY_OVER_INVOICE', 'RATE_VARIANCE', 'AMOUNT_MISMATCH'}.issubset(codes)


@pytest.mark.django_db
def test_partial_delivery_and_partial_invoicing_are_not_mismatched():
    tenant, user = make_tenant('rr-partial')
    vendor = make_vendor(tenant)
    make_po_and_grn(tenant, vendor, qty=Decimal('10'), received=Decimal('6'))
    invoice, _ = make_invoice(tenant, vendor, qty=Decimal('6'), rate=Decimal('100'))

    reconciliation, run = run_reconciliation(invoice, actor=user)

    assert run.status == RuleRun.Status.PARTIALLY_MATCHED
    assert reconciliation.status == RuleReconciliation.Status.PARTIALLY_MATCHED
    assert rule_status(run, 'GRN_THREE_WAY') == 'WARN'
    assert run.summary['partial'] is True


@pytest.mark.django_db
def test_tax_validation_detects_wrong_math_and_cgst_sgst_igst_combination():
    tenant, user = make_tenant('rr-tax')
    vendor = make_vendor(tenant)
    make_po_and_grn(tenant, vendor)
    invoice, _ = make_invoice(
        tenant, vendor,
        cgst_rate=Decimal('9'), sgst_rate=Decimal('9'), igst_rate=Decimal('18'),
        gst_rate=Decimal('36'), cgst_amount=Decimal('91'), sgst_amount=Decimal('90'), igst_amount=Decimal('180'),
        gst_amount=Decimal('361'), declared_grand=Decimal('1361'),
    )

    _reconciliation, run = run_reconciliation(invoice, actor=user)

    assert run.status == RuleRun.Status.MISMATCHED
    assert rule_status(run, 'TAX_VALIDATION') == 'FAIL'
    codes = set(InvoiceException.objects.filter(invoice=invoice).values_list('code', flat=True))
    assert 'INVALID_GST_COMBINATION' in codes
    assert 'INCORRECT_GST_CALCULATION' in codes


@pytest.mark.django_db
def test_inter_state_igst_invoice_passes_without_cgst_sgst():
    tenant, user = make_tenant('rr-igst')
    vendor = make_vendor(tenant, gstin='27AAECS1234F1Z5')
    make_po_and_grn(tenant, vendor)
    invoice, _ = make_invoice(
        tenant, vendor,
        cgst_rate=Decimal('0'), sgst_rate=Decimal('0'), igst_rate=Decimal('18'),
        gst_rate=Decimal('18'), cgst_amount=Decimal('0'), sgst_amount=Decimal('0'), igst_amount=Decimal('180'),
        gst_amount=Decimal('180'),
    )
    invoice.buyer_gstin = '09BBBCM5678G1Z9'
    invoice.save(update_fields=['buyer_gstin', 'updated_at'])

    _reconciliation, run = run_reconciliation(invoice, actor=user)

    assert rule_status(run, 'TAX_VALIDATION') == 'PASS'
    assert run.status == RuleRun.Status.MATCHED


@pytest.mark.django_db
def test_amount_tolerance_accepts_small_variance_and_blocks_large_variance():
    tenant, user = make_tenant('rr-tolerance')
    vendor = make_vendor(tenant)
    make_po_and_grn(tenant, vendor)
    config = RuleConfig.objects.create(
        tenant=tenant, reuse_matching_setting=False, amount_tolerance_amount=Decimal('5.00'),
        tax_tolerance_amount=Decimal('1.00'),
    )
    invoice, line = make_invoice(
        tenant, vendor,
        cgst_amount=Decimal('90.90'), sgst_amount=Decimal('90.90'), gst_amount=Decimal('181.80'),
        declared_grand=Decimal('1181.80'),
    )
    line.gst_amount = Decimal('181.80')
    line.cgst_amount = Decimal('90.90')
    line.sgst_amount = Decimal('90.90')
    line.save()

    _reconciliation, run = run_reconciliation(invoice, actor=user, config=config)
    assert rule_status(run, 'AMOUNT_MATCH') == 'PASS'
    assert run.status == RuleRun.Status.MATCHED

    invoice2, _ = make_invoice(
        tenant, vendor, invoice_number='INV-101',
        cgst_amount=Decimal('120.00'), sgst_amount=Decimal('120.00'), gst_amount=Decimal('240.00'),
        declared_grand=Decimal('1240.00'),
    )
    _rec2, run2 = run_reconciliation(invoice2, actor=user, config=config)
    assert rule_status(run2, 'AMOUNT_MATCH') == 'FAIL'
    assert run2.status == RuleRun.Status.MISMATCHED
    assert InvoiceException.objects.filter(invoice=invoice2, code='AMOUNT_MISMATCH').exists()


@pytest.mark.django_db
def test_duplicate_registration_enforced_at_db_and_rule_level():
    tenant, user = make_tenant('rr-duplicate')
    vendor = make_vendor(tenant)
    make_po_and_grn(tenant, vendor)
    payload = {
        'supplier_name': vendor.name,
        'supplier_gstin': SUPPLIER_GSTIN,
        'invoice_number': 'INV-DUP/2026',
        'invoice_date': date.today().isoformat(),
        'po_number': 'PO-100',
        'taxable_total': '1000.00',
        'cgst_total': '90.00',
        'sgst_total': '90.00',
        'igst_total': '0.00',
        'gst_total': '180.00',
        'tds_total': '0.00',
        'invoice_total': '1180.00',
        'lines': [{'item_code': 'SKU-1', 'description': 'Widget', 'quantity': '10', 'rate': '100', 'taxable_value': '1000.00'}],
    }
    invoice, reconciliation = register_manual_invoice(tenant, None, user, payload)
    assert InvoiceIdentity.objects.filter(invoice=invoice).exists()

    with pytest.raises(DuplicateInvoiceError):
        register_manual_invoice(tenant, None, user, payload)

    # A second invoice created outside registration (bypassing identity) is still caught by rule 7.
    second = Invoice.objects.create(
        tenant=tenant,
        vendor=vendor,
        invoice_number='inv dup 2026',
        invoice_date=date.today(),
        po_number='PO-100',
        supplier_gstin=SUPPLIER_GSTIN,
        taxable_total=Decimal('1000.00'),
        gst_total=Decimal('180.00'),
        invoice_total=Decimal('1180.00'),
    )
    _rec2, run2 = run_reconciliation(second, actor=user)
    assert rule_status(run2, 'DUPLICATE_MATCH') == 'FAIL'
    assert run2.status == RuleRun.Status.DUPLICATE
    assert InvoiceException.objects.filter(invoice=second, code='DUPLICATE_INVOICE').exists()


@pytest.mark.django_db
def test_missing_grn_is_blocking():
    tenant, user = make_tenant('rr-nogrn')
    vendor = make_vendor(tenant)
    po = PurchaseOrder.objects.create(tenant=tenant, vendor=vendor, number='PO-NO-GRN', order_date=date.today())
    PurchaseOrderLine.objects.create(
        tenant=tenant, purchase_order=po, line_no=1, item_code='SKU-1', description='Widget',
        quantity=Decimal('10'), rate=Decimal('100'), gst_rate=Decimal('18'),
    )
    invoice, _ = make_invoice(tenant, vendor, po_number='PO-NO-GRN')

    _reconciliation, run = run_reconciliation(invoice, actor=user)

    assert run.status == RuleRun.Status.MISMATCHED
    assert rule_status(run, 'GRN_THREE_WAY') == 'FAIL'
    assert InvoiceException.objects.filter(invoice=invoice, code='MISSING_GRN', blocking=True).exists()


@pytest.mark.django_db
def test_manual_resolution_requires_justification_and_audit_trail():
    tenant, user = make_tenant('rr-resolve')
    vendor = make_vendor(tenant)
    make_po_and_grn(tenant, vendor)
    invoice, _ = make_invoice(tenant, vendor, rate=Decimal('105'))  # rate variance
    reconciliation, run = run_reconciliation(invoice, actor=user)
    assert run.status == RuleRun.Status.MISMATCHED
    exc = InvoiceException.objects.filter(invoice=invoice, code='RATE_VARIANCE').first()
    assert exc is not None and Decimal(exc.expected_value) == 100 and Decimal(exc.actual_value) == 105

    with pytest.raises(ValueError):
        resolve_exception(tenant, user, exc, 'ACCEPT_VARIANCE', '')

    exc = assign_exception(tenant, user, exc, user)
    assert exc.status == InvoiceException.Status.ASSIGNED
    exc = resolve_exception(tenant, user, exc, 'ACCEPT_VARIANCE', 'Approved by purchase head under price-lock variation.')
    assert exc.status == InvoiceException.Status.OVERRIDDEN
    assert exc.override_reason.startswith('Approved by')
    reconciliation.refresh_from_db()
    assert reconciliation.status == RuleReconciliation.Status.UNDER_REVIEW
    assert AuditLog.objects.filter(tenant=tenant, action='RULE_EXCEPTION_RESOLVED', object_id=str(exc.pk)).exists()

    # Re-running after accepting variance clears the stale exception only until next run detects it again.
    _reconciliation, run2 = run_reconciliation(invoice, actor=user)
    assert run2.run_number == run.run_number + 1
    assert InvoiceException.objects.filter(invoice=invoice, code='RATE_VARIANCE', status='OPEN').exists()


@pytest.mark.django_db
def test_approval_permissions_and_status_transitions():
    tenant, user = make_tenant('rr-approval')
    vendor = make_vendor(tenant)
    make_po_and_grn(tenant, vendor)
    invoice, _ = make_invoice(tenant, vendor)
    reconciliation, _ = run_reconciliation(invoice, actor=user)

    with pytest.raises(ValueError):
        approve_reconciliation(tenant, user, reconciliation, 'skip submit')

    reconciliation = submit_for_approval(tenant, user, reconciliation)
    assert reconciliation.approval_status == RuleReconciliation.ApprovalStatus.PENDING
    reconciliation = approve_reconciliation(tenant, user, reconciliation, 'Verified 3-way match.')
    assert reconciliation.status == RuleReconciliation.Status.APPROVED
    assert reconciliation.approval_status == RuleReconciliation.ApprovalStatus.APPROVED
    assert reconciliation.approved_by_id == user.pk
    invoice.refresh_from_db()
    assert invoice.status == Invoice.Status.APPROVED

    with pytest.raises(ValueError):
        approve_reconciliation(tenant, user, reconciliation, 'double approve')
    with pytest.raises(ValueError):
        reject_reconciliation(tenant, user, reconciliation, '')

    from invoices.policies import InvoiceStateConflict

    with pytest.raises(InvoiceStateConflict):
        run_reconciliation(invoice, actor=user)
    invoice2, _ = make_invoice(tenant, vendor, invoice_number='INV-REJECT', invoice_date=date(2025, 1, 1))
    reconciliation2, _ = run_reconciliation(invoice2, actor=user)
    reconciliation2 = submit_for_approval(tenant, user, reconciliation2)
    reconciliation2 = reject_reconciliation(tenant, user, reconciliation2, 'Duplicate payment risk.')
    assert reconciliation2.status == RuleReconciliation.Status.REJECTED
    assert reconciliation2.rejection_reason == 'Duplicate payment risk.'


@pytest.mark.django_db
def test_transaction_rollback_on_run_error():
    tenant, user = make_tenant('rr-rollback')
    vendor = make_vendor(tenant)
    make_po_and_grn(tenant, vendor)
    invoice, _ = make_invoice(tenant, vendor)
    reconciliation, run = run_reconciliation(invoice, actor=user)

    # Simulate a failure mid-run: patching RuleResult.save to raise must roll back all writes.
    from unittest.mock import patch

    with patch('rule_reconciliation.services.reconciliation_engine_service.RuleResult.objects.create', side_effect=RuntimeError('boom')):
        with pytest.raises(RuntimeError):
            run_reconciliation(invoice, actor=user)

    reconciliation.refresh_from_db()
    assert reconciliation.run_number == run.run_number
    assert RuleRun.objects.filter(reconciliation=reconciliation).count() == 1
    assert RuleResult.objects.filter(run=run).count() == 7
    assert AuditLog.objects.filter(tenant=tenant, action='RULE_RECONCILIATION_RUN').count() == 1


@pytest.mark.django_db
def test_deterministic_excel_parser_and_upload_validation():
    wb = Workbook()
    ws = wb.active
    ws.append(['Invoice No', 'INV-XLS-1'])
    ws.append(['PO Number', 'PO-900'])
    ws.append(['Supplier', 'Excel Vendor'])
    ws.append(['GSTIN', SUPPLIER_GSTIN])
    ws.append(['Invoice Date', '24/12/2026'])
    ws.append(['Taxable Total', '1000.00'])
    ws.append(['CGST', '90.00'])
    ws.append(['SGST', '90.00'])
    ws.append(['Invoice Total', '1180.00'])
    ws.append([])
    ws.append(['Item Code', 'Description', 'Qty', 'Rate', 'Taxable'])
    ws.append(['SKU-1', 'Widget', '10', '100', '1000.00'])
    buffer = io.BytesIO()
    wb.save(buffer)
    buffer.seek(0)
    buffer.name = 'invoice.xlsx'
    buffer.content_type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

    parsed = parse_invoice_file(buffer)
    assert parsed['fields']['invoice_number'] == 'INV-XLS-1'
    assert parsed['fields']['supplier_gstin'] == SUPPLIER_GSTIN
    assert parsed['fields']['invoice_total'] == '1180.00'
    assert len(parsed['lines']) == 1
    assert Decimal(parsed['lines'][0]['quantity']) == Decimal('10')

    bad = io.BytesIO(b'not a pdf')
    bad.name = 'bad.pdf'
    bad.content_type = 'application/pdf'
    with pytest.raises(DocumentParseError):
        parse_invoice_file(bad)


@pytest.mark.django_db
def test_api_endpoints_upload_review_run_dashboard_and_approve():
    tenant, user = make_tenant('rr-api')
    vendor = make_vendor(tenant)
    make_po_and_grn(tenant, vendor)

    wb = Workbook()
    ws = wb.active
    ws.append(['Invoice No', 'INV-API-1'])
    ws.append(['PO Number', 'PO-100'])
    ws.append(['Supplier', vendor.name])
    ws.append(['GSTIN', SUPPLIER_GSTIN])
    ws.append(['Invoice Date', '24/12/2026'])
    ws.append(['Taxable Total', '1000.00'])
    ws.append(['CGST', '90.00'])
    ws.append(['SGST', '90.00'])
    ws.append(['GST Total', '180.00'])
    ws.append(['Invoice Total', '1180.00'])
    ws.append([])
    ws.append(['Item Code', 'Description', 'Qty', 'Rate', 'Taxable', 'GST amount', 'GST rate'])
    ws.append(['SKU-1', 'Widget', '10', '100', '1000.00', '180.00', '18'])
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    buf.name = 'invoice.xlsx'

    from rest_framework.test import APIClient

    api = APIClient()
    api.force_authenticate(user=user)
    api.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)

    upload = api.post('/api/v1/rule-reconciliation/invoices/upload', {'file': buf}, format='multipart')
    assert upload.status_code == 201, upload.content
    rec_id = upload.data['reconciliation']['id']
    assert upload.data['extraction']['provider'] == 'deterministic-excel'

    review = api.patch(
        f'/api/v1/rule-reconciliation/invoices/{rec_id}',
        {'supplier_gstin': SUPPLIER_GSTIN, 'buyer_gstin': BUYER_GSTIN},
        format='json',
    )
    assert review.status_code == 200, review.content

    run_resp = api.post(f'/api/v1/rule-reconciliation/invoices/{rec_id}/run')
    assert run_resp.status_code == 200, run_resp.content
    assert run_resp.data['status'] == RuleRun.Status.MATCHED, run_resp.data

    dash = api.get('/api/v1/rule-reconciliation/dashboard')
    assert dash.status_code == 200, dash.content
    assert dash.data['kpis']['total_invoices'] == 1
    assert dash.data['kpis']['matched'] == 1
    assert dash.data['kpis']['total_value'] == '1180.00'

    submit = api.post(f'/api/v1/rule-reconciliation/invoices/{rec_id}/submit-for-approval')
    assert submit.status_code == 200, submit.content
    approval = api.post(f'/api/v1/rule-reconciliation/invoices/{rec_id}/approve', {'note': 'Verified'}, format='json')
    assert approval.status_code == 200, approval.content
    assert approval.data['approval_status'] == RuleReconciliation.ApprovalStatus.APPROVED

    cfg = api.get('/api/v1/rule-reconciliation/config')
    assert cfg.status_code == 200
    assert 'amount_tolerance_amount' in cfg.data

    audit_resp = api.get('/api/v1/rule-reconciliation/audit-logs')
    assert audit_resp.status_code == 200
    assert any(a['action'] == 'RULE_INVOICE_APPROVED' for a in audit_resp.data['results'])


@pytest.mark.django_db
def test_api_role_enforcement_for_approvals_and_read_only_auditor():
    tenant, owner = make_tenant('rr-rbac')
    vendor = make_vendor(tenant)
    make_po_and_grn(tenant, vendor)
    invoice, _ = make_invoice(tenant, vendor)
    reconciliation, _ = run_reconciliation(invoice, actor=owner)

    approver = User.objects.create_user(username='approver@rr.test', email='approver@rr.test', password='test-pass')
    Membership.objects.create(tenant=tenant, user=approver, role=Membership.Role.APPROVER)
    auditor = User.objects.create_user(username='auditor@rr.test', email='auditor@rr.test', password='test-pass')
    Membership.objects.create(tenant=tenant, user=auditor, role=Membership.Role.AUDITOR)

    from rest_framework.test import APIClient

    api = APIClient()
    api.force_authenticate(user=auditor)
    api.credentials(HTTP_X_WORKSPACE=tenant.workspace_key)
    assert api.get('/api/v1/rule-reconciliation/dashboard').status_code == 200
    assert api.post(f'/api/v1/rule-reconciliation/invoices/{reconciliation.pk}/run').status_code == 403

    api.force_authenticate(user=approver)
    assert api.get('/api/v1/rule-reconciliation/dashboard').status_code == 200
    assert api.post(f'/api/v1/rule-reconciliation/invoices/{reconciliation.pk}/run').status_code == 403
    api.force_authenticate(user=owner)
    assert api.post(f'/api/v1/rule-reconciliation/invoices/{reconciliation.pk}/submit-for-approval').status_code == 200
    api.force_authenticate(user=approver)
    assert api.post(f'/api/v1/rule-reconciliation/invoices/{reconciliation.pk}/approve', {'note': 'OK'}, format='json').status_code == 200


@pytest.mark.django_db
def test_dashboard_filters_and_chart_series():
    tenant, user = make_tenant('rr-dash')
    vendor = make_vendor(tenant)
    make_po_and_grn(tenant, vendor)
    invoice, _ = make_invoice(tenant, vendor)
    run_reconciliation(invoice, actor=user)

    make_po_and_grn(tenant, vendor, po_number='PO-200')
    invoice2, _ = make_invoice(tenant, vendor, po_number='PO-200', invoice_number='INV-200', rate=Decimal('110'))
    run_reconciliation(invoice2, actor=user)

    data = dashboard_service.dashboard_data(tenant, {})
    assert data['kpis']['total_invoices'] == 2
    assert data['kpis']['matched'] == 1
    assert data['kpis']['mismatched'] == 1
    assert len(data['charts']['monthly_trend']) == 1
    assert data['charts']['supplier_breakdown'][0]['supplier'] == vendor.name

    filtered = dashboard_service.dashboard_data(tenant, {'status': 'MATCHED'})
    assert filtered['kpis']['total_invoices'] == 1
    assert filtered['kpis']['matched'] == 1

    searched = dashboard_service.dashboard_data(tenant, {'search': 'INV-200'})
    assert searched['kpis']['total_invoices'] == 1
    assert searched['kpis']['mismatched'] == 1
