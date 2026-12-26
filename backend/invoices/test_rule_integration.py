from datetime import date
from decimal import Decimal
from io import BytesIO
import os
import shutil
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
    assert result['lines'] == []


def test_pdf_rule_extraction_aligns_columns_without_treating_dates_or_totals_as_items():
    canvas = pytest.importorskip('reportlab.pdfgen.canvas')
    buffer = BytesIO()
    pdf = canvas.Canvas(buffer)
    pdf.setFont('Helvetica', 10)
    for y, text in (
        (780, 'Invoice No: GST/42'), (764, 'Invoice Date: 2026-12-25'),
        (748, 'Supplier: Sample Parts Pvt Ltd'), (733, 'Supplier GSTIN: 27AAECS1234F1Z5'),
        (718, 'Buyer: Example Logistics'), (703, 'Buyer GSTIN: 29BBBCM5678G1Z9'),
        (615, 'Taxable value: 1000.00'), (600, 'IGST 18%: 180.00'),
        (585, 'Invoice Total: 1180.00'), (570, 'TDS: 10.00'), (555, 'Net Payable: 1170.00'),
    ):
        pdf.drawString(45, y, text)
    positions = (45, 210, 270, 310, 360, 445, 515)
    for x, heading, value in zip(positions,
        ('Description', 'HSN/SAC', 'Qty', 'Rate', 'Taxable Value', 'IGST %', 'IGST Amount'),
        ('ISO 9001 Filter kit', '8421', '2', '500', '1000.00', '18%', '180.00'),
    ):
        pdf.drawString(x, 674, heading)
        pdf.drawString(x, 652, value)
    pdf.save()
    document = SimpleNamespace(file=ContentFile(buffer.getvalue(), name='parts.pdf'), media_type='application/pdf')
    result = extract_rule_invoice(document)
    assert result['fields']['invoice_date'] == '2026-12-25'
    assert result['fields']['supplier_name'] == 'Sample Parts Pvt Ltd'
    assert result['fields']['buyer_gstin'] == '29BBBCM5678G1Z9'
    assert result['fields']['printed_invoice_total'] == '1180.00'
    assert result['fields']['invoice_total'] == '1170.00'
    assert result['calculations']['net_payable'] == '1170.00'
    assert result['requires_totals_review'] is False, result
    assert len(result['lines']) == 1
    line = result['lines'][0]
    assert line['description'] == 'ISO 9001 Filter kit'
    assert line['hsn_sac'] == '8421'
    assert Decimal(line['quantity']) == 2
    assert Decimal(line['igst_amount']) == 180


def test_excel_rule_extraction_calculates_discount_and_gst_without_double_counting():
    workbook = Workbook()
    sheet = workbook.active
    for row in (
        ('Invoice No', 'INV-EXCEL-42'), ('Bill To', 'Example Logistics'),
        ('Description', 'Qty', 'Unit Price', 'Discount %', 'CGST %', 'SGST %', 'Line Total'),
        ('Widgets', 3, '100.00', '10%', '9%', '9%', '318.60'),
        ('Total', 3, '100.00', '10%', '9%', '9%', '318.60'),
        ('TDS', '1.00'),
        ('Round Off', '(0.10)'),
    ):
        sheet.append(row)
    buffer = BytesIO()
    workbook.save(buffer)
    document = SimpleNamespace(file=ContentFile(buffer.getvalue(), name='invoice.xlsx'), media_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    result = extract_rule_invoice(document)
    assert len(result['lines']) == 1
    line = result['lines'][0]
    assert line['taxable_value'] == '270.00'
    assert line['discount_amount'] == '30.00'
    assert line['gst_amount'] == '48.60'
    assert line['cgst_amount'] == line['sgst_amount'] == '24.30'
    assert result['fields']['gst_total'] == '48.60'
    assert result['calculations']['gross_total'] == '318.60'
    assert result['calculations']['net_payable'] == '317.60'
    assert result['calculations']['net_payable_after_round_off'] == '317.50'
    assert result['requires_totals_review'] is True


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
        (390, 440, 'Total Amount with Tax:'), (495, 440, '1180.00'),
    ]:
        pdf.drawString(x, y, value)
    pdf.save()
    document = SimpleNamespace(file=ContentFile(buffer.getvalue(), name='grid.pdf'), media_type='application/pdf')
    result = extract_rule_invoice(document)
    assert result['fields']['supplier_name'] == 'Example Supplier'
    assert result['fields']['buyer_gstin'] == '27BBBCM5678G1Z9'
    assert result['fields']['invoice_total'] == '1180.00'
    assert result['fields']['printed_invoice_total'] == '1180.00'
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


@pytest.mark.parametrize(('suffix', 'media_type', 'printed_payable'), [
    ('pdf', 'application/pdf', '1798.00'),
    ('png', 'image/png', '1808.00'),
])
def test_raster_invoice_ocr_through_extraction_queue(
    invoice_with_evidence, monkeypatch, django_capture_on_commit_callbacks, suffix, media_type, printed_payable,
):
    if not shutil.which(os.getenv('TESSERACT_CMD') or 'tesseract'):
        pytest.skip('Tesseract executable required for real OCR integration test')
    from PIL import Image, ImageDraw, ImageFont

    image = Image.new('RGB', (1800, 1100), 'white')
    draw = ImageDraw.Draw(image)
    font = ImageFont.truetype('DejaVuSans.ttf', 34) if os.name != 'nt' else ImageFont.truetype('arial.ttf', 34)
    for index, line in enumerate((
        'Invoice No: SCAN-123', 'Invoice Date: 25/12/2026', 'Supplier: Sample Parts',
        'Taxable Value: 1550.00', 'CGST Total: 139.50', 'SGST Total: 139.50',
        'GST Total: 279.00', 'Invoice Total: 1829.00', 'TDS: 31.00', f'Net Payable: {printed_payable}',
    )):
        y = 55 + index * 55 if index < 3 else 525 + (index - 3) * 60
        draw.text((55, y), line, font=font, fill='black')
    for y, row in (
        (250, ('Description', 'HSN/SAC', 'Qty', 'Rate', 'Taxable Value', 'CGST %', 'SGST %')),
        (320, ('Filter Kit', '8421', '2', '500.00', '1000.00', '9%', '9%')),
        (390, ('Steel Bracket', '7326', '5', '110.00', '550.00', '9%', '9%')),
    ):
        for x, value in zip((55, 400, 620, 760, 970, 1280, 1520), row):
            draw.text((x, y), value, font=font, fill='black')
    buffer = BytesIO()
    image.save(buffer, format=suffix.upper())

    invoice = invoice_with_evidence
    monkeypatch.setattr('accounts.workspace_access.workspace_is_operational', lambda tenant: True)
    with override_settings(
        INVOICE_EXTRACTION_PROVIDER='rules',
        STORAGES={**settings.STORAGES, 'default': {'BACKEND': 'django.core.files.storage.InMemoryStorage'}},
    ):
        filename = f'scan.{suffix}'
        invoice.document = Document.objects.create(
            tenant=invoice.tenant, uploaded_by=invoice.uploaded_by, filename=filename,
            media_type=media_type, size_bytes=buffer.tell(), checksum_sha256='ocr-document',
            file=ContentFile(buffer.getvalue(), name=filename),
        )
        invoice.save()
        with django_capture_on_commit_callbacks(execute=True):
            job = queue_invoice_extraction(invoice)

    invoice.refresh_from_db()
    job.refresh_from_db()
    assert job.status == 'COMPLETED', job.output
    assert job.output['provider'] == 'deterministic-ocr'
    assert list(invoice.lines.order_by('line_no').values_list('description', 'taxable_value', 'gst_amount')) == [
        ('Filter Kit', Decimal('1000'), Decimal('180')),
        ('Steel Bracket', Decimal('550'), Decimal('99')),
    ]
    assert invoice.invoice_number == 'SCAN-123'
    assert invoice.gst_total == Decimal('279')
    assert invoice.tds_total == Decimal('31')
    assert invoice.invoice_total == Decimal('1798')
    assert job.output['fields']['printed_invoice_total'] == '1829.00'
    assert job.output['fields']['printed_payable_total'] == printed_payable
    assert job.output['calculations']['net_payable'] == '1798.00'
    assert job.output['requires_totals_review'] == (printed_payable != '1798.00'), job.output
