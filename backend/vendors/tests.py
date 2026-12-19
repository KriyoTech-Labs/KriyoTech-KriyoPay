import base64
import io
import json
from decimal import Decimal
from types import SimpleNamespace

import pytest
from django.test import override_settings
from PIL import Image
from reportlab.pdfgen.canvas import Canvas

from invoices.tasks import _calculated_extracted_line_total, _clean_line_data
from vendors.services import ManualExtractionProvider, NvidiaExtractionProvider, get_extraction_provider


class FakeResponse:
    def __init__(self, body):
        self.body = body

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def read(self):
        return json.dumps(self.body).encode()


class FakeDocumentFile:
    def __init__(self, data=b'invalid PDF'):
        self.data = data

    def open(self, _mode):
        return io.BytesIO(self.data)


def test_line_cleaning_keeps_cgst_sgst_and_igst_amounts_numeric():
    cleaned = _clean_line_data(
        {
            'cgst_rate': '9.0%',
            'cgst_amount': '36.00',
            'sgst_rate': '9.0%',
            'sgst_amount': '36.00',
            'igst_rate': '18%',
            'igst_amount': '72.00',
        },
        {'cgst_rate', 'cgst_amount', 'sgst_rate', 'sgst_amount', 'igst_rate', 'igst_amount'},
    )

    assert cleaned == {
        'cgst_rate': '9.0',
        'cgst_amount': '36.00',
        'sgst_rate': '9.0',
        'sgst_amount': '36.00',
        'igst_rate': '18',
        'igst_amount': '72.00',
    }


def test_invoice_35_line_total_counts_tax_once():
    lines = [
        {'taxable_value': '400.00', 'gst_amount': '72.00', 'cgst_amount': '36.00', 'sgst_amount': '36.00'},
        {'taxable_value': '990.00', 'gst_amount': '178.20', 'cgst_amount': '89.10', 'sgst_amount': '89.10'},
        {'taxable_value': '2240.00', 'gst_amount': '403.20', 'cgst_amount': '201.60', 'sgst_amount': '201.60'},
    ]

    assert _calculated_extracted_line_total(lines) == Decimal('4283.40')


@override_settings(
    EXTRACTION_PROVIDER='nvidia', NVIDIA_API_KEY='unit-test-key', NVIDIA_EXTRACTION_MODEL='nvidia-test-vision-model'
)
def test_nvidia_extraction_sends_document_and_returns_review_draft(monkeypatch):
    provider_text = json.dumps(
        {
            'fields': {
                'supplier_name': 'Northwind',
                'supplier_gstin': '27AAAAA0000A1Z5',
                'supplier_address': '1 Supplier Road, Pune',
                'buyer_name': 'Northwind Manufacturing Ltd',
                'buyer_gstin': '27BBBBB0000B1Z4',
                'buyer_address': '2 Buyer Road, Pune',
                'invoice_number': 'NW-42',
                'invoice_total': '118.00',
                'made_up_field': 'ignored',
            },
            'lines': [
                {
                    'description': 'Nirma',
                    'hsn_sac': '34029011',
                    'taxable_value': '400.00',
                    'gst_rate': '18',
                    'gst_amount': '72.00',
                    'cgst_rate': '9',
                    'cgst_amount': '36.00',
                    'sgst_rate': '9',
                    'sgst_amount': '36.00',
                    'untrusted': 'ignored',
                }
            ],
            'confidence': {'supplier_name': 0.91, 'invoice_total': 0.8, 'missing_field': 0.99},
            'warnings': ['Please confirm the supplier details'],
        }
    )
    captured = {}

    def fake_urlopen(request, timeout):
        captured['url'] = request.full_url
        captured['headers'] = request.headers
        captured['payload'] = json.loads(request.data.decode())
        captured['timeout'] = timeout
        return FakeResponse({'choices': [{'message': {'content': provider_text}}]})

    monkeypatch.setattr('vendors.services.urllib.request.urlopen', fake_urlopen)
    pdf = io.BytesIO()
    canvas = Canvas(pdf)
    canvas.drawString(100, 700, 'Synthetic invoice NW-42')
    canvas.showPage()
    canvas.drawString(100, 600, 'Synthetic invoice total 118.00')
    canvas.save()
    document = SimpleNamespace(media_type='application/pdf', file=FakeDocumentFile(pdf.getvalue()))
    output = NvidiaExtractionProvider().extract(document)

    assert 'integrate.api.nvidia.com/v1/chat/completions' in captured['url']
    assert captured['headers']['Authorization'] == 'Bearer unit-test-key'
    assert captured['payload']['model'] == 'nvidia-test-vision-model'
    prompt = captured['payload']['messages'][0]['content'][0]['text']
    assert 'supplier_gstin' in prompt and 'buyer_gstin' in prompt
    assert 'read the labeled seller/supplier/from and buyer/customer/bill-to sections separately' in prompt
    assert 'return both component rates and amounts' in prompt
    assert 'treat their printed per-line rates and amounts as required fields' in prompt
    assert 'cgst_amount="36"' in prompt and 'sgst_amount="36"' in prompt
    assert '"Total Amount with Tax" as invoice_total' in prompt
    assert 'add a warning describing the mismatch' in prompt
    pages = captured['payload']['messages'][0]['content'][1:]
    assert len(pages) == 2
    for page in pages:
        prefix, encoded = page['image_url']['url'].split(',', 1)
        assert prefix == 'data:image/jpeg;base64'
        with Image.open(io.BytesIO(base64.b64decode(encoded))) as image:
            assert image.format == 'JPEG'
            image.verify()
    assert output['fields'] == {
        'supplier_name': 'Northwind',
        'supplier_gstin': '27AAAAA0000A1Z5',
        'supplier_address': '1 Supplier Road, Pune',
        'buyer_name': 'Northwind Manufacturing Ltd',
        'buyer_gstin': '27BBBBB0000B1Z4',
        'buyer_address': '2 Buyer Road, Pune',
        'invoice_number': 'NW-42',
        'invoice_total': '118.00',
    }
    assert output['confidence'] == {'supplier_name': 0.91, 'invoice_total': 0.8}
    assert output['lines'] == [
        {
            'description': 'Nirma',
            'hsn_sac': '34029011',
            'taxable_value': '400.00',
            'gst_rate': '18',
            'gst_amount': '72.00',
            'cgst_rate': '9',
            'cgst_amount': '36.00',
            'sgst_rate': '9',
            'sgst_amount': '36.00',
        }
    ]
    assert output['warnings'] == ['Please confirm the supplier details']
    assert get_extraction_provider().__class__ is NvidiaExtractionProvider


@override_settings(EXTRACTION_PROVIDER='nvidia', NVIDIA_API_KEY='')
def test_nvidia_missing_key_fails_with_manual_entry_guidance():
    document = SimpleNamespace(media_type='application/pdf', file=FakeDocumentFile())
    with pytest.raises(RuntimeError, match='enter invoice fields manually'):
        NvidiaExtractionProvider().extract(document)


@override_settings(NVIDIA_API_KEY='unit-test-key')
def test_invalid_pdf_fails_before_contacting_provider(monkeypatch):
    def unexpected_request(*_args, **_kwargs):
        pytest.fail('Invalid PDF must stay local')

    monkeypatch.setattr('vendors.services.urllib.request.urlopen', unexpected_request)
    document = SimpleNamespace(media_type='application/pdf', file=FakeDocumentFile())
    with pytest.raises(RuntimeError, match='Could not render the PDF'):
        NvidiaExtractionProvider().extract(document)


@override_settings(
    EXTRACTION_PROVIDER='nvidia',
    NVIDIA_API_KEY='unit-test-key',
    NVIDIA_MODEL='nvidia/nemotron-3-ultra-550b-a55b',
    NVIDIA_EXTRACTION_MODEL='nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
)
def test_nvidia_extraction_falls_back_to_pdf_text_on_503(monkeypatch):
    import urllib.error

    calls = []

    def fake_urlopen(request, timeout):
        payload = json.loads(request.data.decode())
        calls.append(payload)
        if len(calls) == 1:
            raise urllib.error.HTTPError(request.full_url, 503, 'Service Unavailable', {}, io.BytesIO(b'{}'))
        return FakeResponse(
            {
                'choices': [
                    {
                        'message': {
                            'content': json.dumps(
                                {
                                    'fields': {'invoice_number': 'FB-100', 'invoice_total': '118.00'},
                                    'lines': [],
                                    'warnings': [],
                                }
                            )
                        }
                    }
                ]
            }
        )

    monkeypatch.setattr('vendors.services.urllib.request.urlopen', fake_urlopen)
    pdf = io.BytesIO()
    canvas = Canvas(pdf)
    canvas.drawString(100, 700, 'Synthetic Invoice FB-100 Total 118.00')
    canvas.save()
    document = SimpleNamespace(media_type='application/pdf', file=FakeDocumentFile(pdf.getvalue()))
    output = NvidiaExtractionProvider().extract(document)

    assert len(calls) == 2
    assert calls[0]['model'] == 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning'
    assert calls[1]['model'] == 'nvidia/nemotron-3-ultra-550b-a55b'
    assert 'FB-100' in calls[1]['messages'][0]['content']
    assert calls[1]['chat_template_kwargs'] == {'enable_thinking': False, 'reasoning_budget': 0}
    assert output['fields'] == {'invoice_number': 'FB-100', 'invoice_total': '118.00'}
    assert any('embedded PDF text' in w for w in output['warnings'])


@override_settings(
    EXTRACTION_PROVIDER='nvidia', NVIDIA_API_KEY='unit-test-key', NVIDIA_EXTRACTION_MODEL='nvidia-test-vision-model'
)
def test_nvidia_extraction_strips_markdown_json_fence(monkeypatch):
    fenced = '```json\n' + json.dumps({'fields': {'invoice_number': 'INV-9'}, 'lines': []}) + '\n```'

    def fake_urlopen(request, timeout):
        return FakeResponse({'choices': [{'message': {'content': fenced}}]})

    monkeypatch.setattr('vendors.services.urllib.request.urlopen', fake_urlopen)
    pdf = io.BytesIO()
    canvas = Canvas(pdf)
    canvas.drawString(100, 700, 'Invoice INV-9')
    canvas.save()
    document = SimpleNamespace(media_type='application/pdf', file=FakeDocumentFile(pdf.getvalue()))
    output = NvidiaExtractionProvider().extract(document)
    assert output['fields'] == {'invoice_number': 'INV-9'}
    assert output['lines'] == []


@override_settings(EXTRACTION_PROVIDER='manual')
def test_manual_extraction_provider_stays_available_as_fallback():
    assert isinstance(get_extraction_provider(), ManualExtractionProvider)
    assert get_extraction_provider().extract(None)['warnings'] == ['Manual review required']
