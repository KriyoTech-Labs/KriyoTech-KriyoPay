from datetime import date
from decimal import Decimal
from io import BytesIO
from types import SimpleNamespace

import pytest
from django.core.files.base import ContentFile
from django.conf import settings
from django.test import override_settings
from openpyxl import Workbook

from accounts.models import User
from documents.models import Document
from invoices.extraction import extract_rule_invoice, queue_invoice_extraction
from invoices.models import DuplicateCheck, ExtractionResult, Invoice, InvoiceLine
from matching.services import run_matching
from procurement.models import GRN, GRNLine, PurchaseOrder, PurchaseOrderLine
from tenants.models import Tenant
from vendors.models import Vendor


@pytest.fixture
def invoice_with_evidence(db):
    tenant = Tenant.objects.create(name='Integration test', workspace_key='rule-integration-test')
    user = User.objects.create_user(username='rule-integration@example.test')
    vendor = Vendor.objects.create(tenant=tenant, name='Supplier', gstin='27AAECS1234F1Z5', approved=True)
    po = PurchaseOrder.objects.create(tenant=tenant, vendor=vendor, number='PO-1')
    po_line = PurchaseOrderLine.objects.create(
        tenant=tenant, purchase_order=po, line_no=1, item_code='A',
        description='Widget', quantity=10, rate=100, gst_rate=18,
    )
    grn = GRN.objects.create(tenant=tenant, vendor=vendor, purchase_order=po, number='GRN-1')
    GRNLine.objects.create(
        tenant=tenant, grn=grn, purchase_order_line=po_line,
        item_code='A', description='Widget', quantity_received=10,
    )
    invoice = Invoice.objects.create(
        tenant=tenant, uploaded_by=user, vendor=vendor, supplier_name=vendor.name, supplier_gstin=vendor.gstin,
        invoice_number='INV-1', invoice_date=date.today(), po_number=po.number,
        taxable_total=1000, gst_total=180, invoice_total=1180,
        status=Invoice.Status.REVIEW_REQUIRED,
    )
    InvoiceLine.objects.create(
        tenant=tenant, invoice=invoice, line_no=1, item_code='A', description='Widget',
        quantity=10, rate=100, taxable_value=1000, gst_rate=18, gst_amount=180,
    )
    return invoice


def test_existing_matching_uses_rule_results(invoice_with_evidence):
    invoice = invoice_with_evidence
    result = run_matching(invoice)
    assert result.outcome == 'MATCHED'
    assert invoice.status == Invoice.Status.MATCHED
    assert len(result.details['rules']) == 7
    assert invoice.rule_reconciliations.get().last_run.rule_results.count() == 7


def test_rate_variance_is_visible_in_existing_exceptions(invoice_with_evidence):
    invoice = invoice_with_evidence
    invoice.lines.update(rate=Decimal('110'), taxable_value=Decimal('1100'), gst_amount=Decimal('198'))
    result = run_matching(invoice)
    assert result.outcome == 'EXCEPTION'
    assert invoice.status == Invoice.Status.EXCEPTION
    assert invoice.exceptions.filter(code='RATE_VARIANCE', blocking=True).exists()


def test_duplicate_review_is_respected_on_rerun(invoice_with_evidence):
    original = invoice_with_evidence
    duplicate = Invoice.objects.create(
        tenant=original.tenant, uploaded_by=original.uploaded_by, vendor=original.vendor,
        supplier_name=original.supplier_name, supplier_gstin=original.supplier_gstin,
        invoice_number=original.invoice_number, invoice_date=original.invoice_date,
        po_number=original.po_number, taxable_total=1000, gst_total=180, invoice_total=1180,
        status=Invoice.Status.REVIEW_REQUIRED,
    )
    InvoiceLine.objects.create(
        tenant=original.tenant, invoice=duplicate, line_no=1, item_code='A', description='Widget',
        quantity=10, rate=100, taxable_value=1000, gst_rate=18, gst_amount=180,
    )
    assert run_matching(duplicate).outcome == 'EXCEPTION'
    DuplicateCheck.objects.filter(invoice=duplicate).update(decision=DuplicateCheck.Decision.NOT_DUPLICATE)
    assert run_matching(duplicate).outcome == 'MATCHED'
    assert not duplicate.exceptions.filter(code='DUPLICATE_INVOICE', status='OPEN').exists()


def test_rule_extraction_reads_existing_document():
    workbook = Workbook()
    sheet = workbook.active
    sheet.append(['Invoice number', 'INV-123'])
    sheet.append(['Taxable value', '1000.00'])
    sheet.append(['Grand total', '1180.00'])
    buffer = BytesIO()
    workbook.save(buffer)
    document = SimpleNamespace(file=ContentFile(buffer.getvalue(), name='invoice.xlsx'), media_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    result = extract_rule_invoice(document)
    assert result['provider'] == 'deterministic-excel'
    assert result['fields']['invoice_number'] == 'INV-123'


def test_rule_extraction_reads_text_pdf():
    canvas = pytest.importorskip('reportlab.pdfgen.canvas')
    buffer = BytesIO()
    pdf = canvas.Canvas(buffer)
    for index, line in enumerate([
        'Invoice No: INV-456', 'Invoice Date: 25/12/2026',
        'Taxable value: 1000.00', 'GST total: 180.00', 'Grand total: 1180.00',
    ]):
        pdf.drawString(50, 750 - index * 20, line)
    pdf.save()
    document = SimpleNamespace(file=ContentFile(buffer.getvalue(), name='invoice.pdf'), media_type='application/pdf')
    result = extract_rule_invoice(document)
    assert result['provider'] == 'deterministic-pdf'
    assert result['fields']['invoice_number'] == 'INV-456'
    assert result['fields']['invoice_total'] == '1180.00'


def test_product_grid_pdf_extracts_separate_parties_and_tax_columns():
    canvas = pytest.importorskip('reportlab.pdfgen.canvas')
    buffer = BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=(612, 792))
    pdf.setFont('Helvetica', 6)
    for x, y, value in [
        (96, 689, 'Example Supplier'), (96, 617, 'GSTIN:27AAECS1234F1Z5'),
        (96, 596, 'BUYER:'), (96, 583, 'Example Buyer'), (96, 538, 'GSTIN:27BBBCM5678G1Z9'),
        (347, 689, 'Invoice No.'), (347, 677, '#32'), (434, 689, 'Invoice Date:'),
        (434, 677, '19-11-2026'), (340, 596, 'P.O. No:'), (350, 583, '6100015187'),
        (120, 512, 'Name Of The Product'), (224, 512, 'HSN/SAC'), (267, 512, 'QTY'),
        (316, 512, 'RATE'), (340, 517, 'Taxable'), (390, 520, 'CGST'), (446, 520, 'SGST'),
        (82, 492, '1'), (96, 492, 'Widget'), (224, 492, '7318'), (267, 492, '10'),
        (292, 492, 'nos'), (316, 492, '100'), (340, 492, '1000'), (374, 492, '9%'),
        (398, 492, '90'), (430, 492, '9%'), (455, 492, '90'), (495, 492, '1180'),
    ]:
        pdf.drawString(x, y, value)
    pdf.save()
    document = SimpleNamespace(file=ContentFile(buffer.getvalue(), name='grid.pdf'), media_type='application/pdf')
    result = extract_rule_invoice(document)
    assert result['fields']['supplier_name'] == 'Example Supplier'
    assert result['fields']['buyer_gstin'] == '27BBBCM5678G1Z9'
    assert result['fields']['invoice_total'] == '1180.00'
    assert result['lines'][0]['cgst_amount'] == '90'
    assert result['lines'][0]['uom'] == 'nos'


def test_queued_rule_extraction_uses_existing_invoice(invoice_with_evidence, monkeypatch):
    from invoices.tasks import extract_invoice

    invoice = invoice_with_evidence
    workbook = Workbook()
    sheet = workbook.active
    sheet.append(['Invoice number', 'INV-1'])
    sheet.append(['Taxable value', '1000.00'])
    sheet.append(['GST total', '180.00'])
    sheet.append(['Grand total', '1200.00'])
    sheet.append(['Description', 'Quantity', 'Rate', 'Taxable value'])
    sheet.append(['Widget', 10, 100, 1000])
    buffer = BytesIO()
    workbook.save(buffer)
    monkeypatch.setattr('accounts.workspace_access.workspace_is_operational', lambda tenant: True)
    with override_settings(STORAGES={**settings.STORAGES, 'default': {'BACKEND': 'django.core.files.storage.InMemoryStorage'}}):
        document = Document.objects.create(
            tenant=invoice.tenant, uploaded_by=invoice.uploaded_by, filename='invoice.xlsx',
            media_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            size_bytes=len(buffer.getvalue()), checksum_sha256='test-document',
            file=ContentFile(buffer.getvalue(), name='invoice.xlsx'),
        )
        Invoice.objects.filter(pk=invoice.pk).update(document=document, status=Invoice.Status.EXTRACTING)
        extraction = ExtractionResult.objects.create(
            tenant=invoice.tenant, invoice=invoice, provider='rules', status='QUEUED',
        )
        result = extract_invoice.run(str(invoice.pk), str(extraction.pk))
    assert result['status'] == 'COMPLETED'
    invoice.refresh_from_db()
    extraction.refresh_from_db()
    assert invoice.status == Invoice.Status.REVIEW_REQUIRED
    assert invoice.invoice_total == Decimal('1180')
    assert extraction.output['fields']['invoice_total'] == '1200.00'
    assert extraction.output['warnings']
    assert invoice.lines.get().quantity == Decimal('10')
    assert extraction.output['lines'][0]['quantity'] == '10.000000'
    from invoices.policies import InvoiceStateConflict

    with pytest.raises(InvoiceStateConflict, match='Review the source totals'):
        run_matching(invoice)


@pytest.mark.parametrize('replace_old_job', [False, True])
def test_invoice_queue_runs_rules_without_a_worker(
    invoice_with_evidence, monkeypatch, django_capture_on_commit_callbacks, replace_old_job
):
    invoice = invoice_with_evidence
    workbook = Workbook()
    workbook.active.append(['Invoice number', 'INV-123'])
    workbook.active.append(['Taxable value', '1000.00'])
    workbook.active.append(['GST total', '180.00'])
    workbook.active.append(['Grand total', '1180.00'])
    buffer = BytesIO()
    workbook.save(buffer)
    monkeypatch.setattr('accounts.workspace_access.workspace_is_operational', lambda tenant: True)
    monkeypatch.setattr('invoices.tasks.extract_invoice.delay', lambda *args: pytest.fail('Rules must not use the broker'))
    with override_settings(
        INVOICE_EXTRACTION_PROVIDER='rules',
        STORAGES={**settings.STORAGES, 'default': {'BACKEND': 'django.core.files.storage.InMemoryStorage'}},
    ):
        document = Document.objects.create(
            tenant=invoice.tenant, uploaded_by=invoice.uploaded_by, filename='invoice.xlsx',
            media_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            size_bytes=len(buffer.getvalue()), checksum_sha256='queue-document',
            file=ContentFile(buffer.getvalue(), name='invoice.xlsx'),
        )
        invoice.document = document
        if replace_old_job:
            invoice.status = Invoice.Status.EXTRACTING
            old = ExtractionResult.objects.create(tenant=invoice.tenant, invoice=invoice, provider='nvidia', status='QUEUED')
        invoice.save()
        with django_capture_on_commit_callbacks(execute=True):
            job = queue_invoice_extraction(invoice)
    invoice.refresh_from_db()
    job.refresh_from_db()
    assert job.status == 'COMPLETED'
    assert job.provider == 'rules'
    assert job.output['provider'] == 'deterministic-excel'
    assert invoice.invoice_number == 'INV-123'
    assert invoice.status == Invoice.Status.REVIEW_REQUIRED
    if replace_old_job:
        old.refresh_from_db()
        assert old.status == 'FAILED'
