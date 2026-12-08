import csv
import io
from datetime import date
from decimal import Decimal
from http import HTTPStatus

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from openpyxl import Workbook
from rest_framework.test import APIClient

from audit.models import AuditLog
from accounts.models import Membership, User
from invoices.models import Invoice
from payments.models import CreditDebitNote, Payment
from tenants.models import Tenant
from vendors.models import Vendor

URL = '/api/v1/supplier-statements'


@pytest.fixture
def supplier_statement_client(db):
    tenant = Tenant.objects.create(name='Supplier Statement Pilot', workspace_key='supplier-statement-pilot')
    user = User.objects.create_user(username='statement.finance@test.local', email='statement.finance@test.local')
    Membership.objects.create(tenant=tenant, user=user, role='FINANCE')
    vendor = Vendor.objects.create(tenant=tenant, name='Test Supplier', approved=True)
    client = APIClient()
    client.force_authenticate(user=user)
    today = timezone.localdate()
    return {'tenant': tenant, 'user': user, 'vendor': vendor, 'client': client, 'today': today}


def upload_csv(client, vendor, name, body, **columns):
    return client.post(URL, {
        'vendor_id': str(vendor.id),
        'file': SimpleUploadedFile(name, body.encode('utf-8'), content_type='text/csv'),
        **columns,
    }, format='multipart')


def test_csv_matches_notes_and_payments_tracks_corrections_and_exports(supplier_statement_client):
    ctx = supplier_statement_client
    today = ctx['today']
    invoice = Invoice.objects.create(tenant=ctx['tenant'], vendor=ctx['vendor'], invoice_number='INV-001',
        supplier_name=ctx['vendor'].name, invoice_date=today, invoice_total=Decimal('118.00'))
    payment = Payment.objects.create(tenant=ctx['tenant'], vendor=ctx['vendor'], amount=Decimal('50.00'),
        paid_at=today, reference_number='PAY-050')
    note = CreditDebitNote.objects.create(tenant=ctx['tenant'], kind=CreditDebitNote.Kind.CREDIT, invoice=invoice,
        note_number='CN-010', amount=Decimal('10.00'), reason=CreditDebitNote.Reason.DISCOUNT,
        status=CreditDebitNote.Status.APPROVED)
    statement_date = today.isoformat()
    csv_body = (
        'date,reference,description,amount\n'
        f'{statement_date},INV-001,Invoice charge,118.00\n'
        f'{statement_date},PAY-050,Payment received,-50.00\n'
        f'{statement_date},CN-010,Credit note,-10.00\n'
        f'{statement_date},MISSING-1,Unmatched adjustment,77.00\n'
    )
    imported = upload_csv(ctx['client'], ctx['vendor'], 'supplier.csv', csv_body)
    assert imported.status_code == HTTPStatus.CREATED, imported.data
    statement_id = imported.data['id']
    duplicate = upload_csv(ctx['client'], ctx['vendor'], 'copy.csv', csv_body)
    assert duplicate.status_code == HTTPStatus.OK and duplicate.data['duplicate_import'] is True

    statement_list = ctx['client'].get(URL)
    assert statement_list.status_code == HTTPStatus.OK
    statement = statement_list.data['statements'][0]
    lines = {line['reference']: line for line in statement['lines']}

    expected_targets = {
        'INV-001': ('INVOICE', invoice.id),
        'PAY-050': ('PAYMENT', payment.id),
        'CN-010': ('FINANCIAL_NOTE', note.id),
    }
    for reference, (target_type, target_id) in expected_targets.items():
        line = lines[reference]
        suggestions = ctx['client'].get(f'{URL}?candidates_for={line["id"]}')
        assert suggestions.status_code == HTTPStatus.OK, suggestions.data
        candidate = next(row for row in suggestions.data['candidates'] if row['target_id'] == str(target_id))
        assert candidate['exact_amount'] is True
        matched = ctx['client'].patch(URL, {
            'line_id': line['id'], 'action': 'match', 'target_type': target_type, 'target_id': str(target_id),
        }, format='json')
        assert matched.status_code == HTTPStatus.OK, matched.data
        assert matched.data['status'] == 'MATCHED'

    # A reference hit exposes amount differences for review but cannot be accepted as an exact match.
    near = Invoice.objects.create(tenant=ctx['tenant'], vendor=ctx['vendor'], invoice_number='INV-NEAR',
        supplier_name=ctx['vendor'].name, invoice_date=today, invoice_total=Decimal('120.00'))
    near_line = lines['INV-001']
    near_suggestions = ctx['client'].get(f'{URL}?candidates_for={near_line["id"]}').data['candidates']
    assert any(item['target_id'] == str(near.id) and item['exact_amount'] is False for item in near_suggestions)
    blocked_near = ctx['client'].patch(URL, {
        'line_id': near_line['id'], 'action': 'match', 'target_type': 'INVOICE', 'target_id': str(near.id),
    }, format='json')
    assert blocked_near.status_code == HTTPStatus.CONFLICT

    disputed = ctx['client'].patch(URL, {
        'line_id': lines['MISSING-1']['id'], 'action': 'dispute', 'reason': 'Supplier balance is not supported',
    }, format='json')
    assert disputed.status_code == HTTPStatus.OK and disputed.data['status'] == 'DISPUTED'
    reopened = ctx['client'].patch(URL, {
        'line_id': lines['MISSING-1']['id'], 'action': 'reopen', 'reason': 'Requested a corrected statement',
    }, format='json')
    assert reopened.status_code == HTTPStatus.OK and reopened.data['status'] == 'UNMATCHED'
    undone = ctx['client'].patch(URL, {
        'line_id': lines['PAY-050']['id'], 'action': 'unmatch', 'reason': 'Payment belongs to another period',
    }, format='json')
    assert undone.status_code == HTTPStatus.OK and undone.data['status'] == 'UNMATCHED'

    refreshed = ctx['client'].get(URL).data['statements'][0]
    assert refreshed['line_count'] == 4
    assert refreshed['matched_count'] == 2
    assert refreshed['unmatched_count'] == 2
    assert refreshed['disputed_count'] == 0
    assert Decimal(refreshed['matched_amount']) == Decimal('108.00')
    assert Decimal(refreshed['unmatched_amount']) == Decimal('27.00')
    export = ctx['client'].get(f'{URL}?export_for={statement_id}')
    assert export.status_code == HTTPStatus.OK
    exported = list(csv.DictReader(io.StringIO(export.content.decode('utf-8-sig'))))
    assert len(exported) == 4
    assert {row['Status'] for row in exported} == {'MATCHED', 'UNMATCHED'}
    assert any(row['Review note'] == 'Payment belongs to another period' for row in exported)
    assert AuditLog.objects.filter(tenant=ctx['tenant'], action='SUPPLIER_STATEMENT_MATCH').count() == 3
    assert AuditLog.objects.filter(tenant=ctx['tenant'], action='SUPPLIER_STATEMENT_UNMATCH').count() == 1


def test_xlsx_header_mapping_and_unsafe_workbook_rejection(supplier_statement_client):
    ctx = supplier_statement_client
    workbook = Workbook()
    sheet = workbook.active
    sheet.append(['Txn date', 'Document ref', 'Narrative', 'Amount INR'])
    sheet.append([date(2026, 12, 1), 'SUP-123', 'Monthly supplier invoice', 123.45])
    output = io.BytesIO()
    workbook.save(output)
    response = ctx['client'].post(URL, {
        'vendor_id': str(ctx['vendor'].id),
        'file': SimpleUploadedFile('supplier.xlsx', output.getvalue(),
            content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
        'date_column': 'Txn date', 'reference_column': 'Document ref',
        'description_column': 'Narrative', 'amount_column': 'Amount INR',
    }, format='multipart')
    assert response.status_code == HTTPStatus.CREATED, response.data
    line = ctx['client'].get(URL).data['statements'][0]['lines'][0]
    assert line['date'] == '2026-12-01'
    assert line['reference'] == 'SUP-123'
    assert Decimal(line['amount']) == Decimal('123.45')

    invalid = ctx['client'].post(URL, {
        'vendor_id': str(ctx['vendor'].id),
        'file': SimpleUploadedFile('broken.xlsx', b'not a workbook', content_type='application/octet-stream'),
    }, format='multipart')
    assert invalid.status_code == HTTPStatus.BAD_REQUEST
