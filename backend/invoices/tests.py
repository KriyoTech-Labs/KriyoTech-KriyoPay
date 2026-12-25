import hashlib
from datetime import date, timedelta
from decimal import Decimal
from http import HTTPStatus

import pytest
from django.core.exceptions import ValidationError
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import BranchMembership, Invitation, Membership, User
from exceptions_app.models import ExceptionEscalation, ExceptionSLA, InvoiceException
from exports_app.services import create_tally_csv
from invoices.models import DuplicateCheck, Invoice
from notifications.models import Notification
from tenants.models import Branch, Tenant
from vendors.models import Vendor


@pytest.mark.django_db
def test_tenant_membership_and_export_state():
    tenant = Tenant.objects.create(name='Company', workspace_key='company')
    user = User.objects.create_user(username='owner@test', email='owner@test', password='example-pass')
    Membership.objects.create(tenant=tenant, user=user, role='OWNER')
    vendor = Vendor.objects.create(tenant=tenant, name='Vendor', approved=True)
    invoice = Invoice.objects.create(
        tenant=tenant,
        vendor=vendor,
        invoice_number='INV',
        status=Invoice.Status.PAYMENT_READY,
        taxable_total=Decimal('100'),
        invoice_total=Decimal('100'),
    )
    job, body = create_tally_csv(tenant, [invoice], user)
    invoice.refresh_from_db()
    assert invoice.status == Invoice.Status.EXPORTED
    assert job.debit_total == job.credit_total == Decimal('100')
    assert 'Voucher Type,Invoice Number' in body
    stale_invoice = Invoice.objects.get(pk=invoice.pk)
    with pytest.raises(ValidationError):
        create_tally_csv(tenant, [stale_invoice], user)


@pytest.mark.django_db
def test_invoice_list_is_scoped_to_authenticated_membership():
    first = Tenant.objects.create(name='First', workspace_key='first')
    second = Tenant.objects.create(name='Second', workspace_key='second')
    user = User.objects.create_user(username='member@test', email='member@test', password='example-pass')
    Membership.objects.create(tenant=first, user=user, role='FINANCE')
    Invoice.objects.create(tenant=first, invoice_number='VISIBLE')
    Invoice.objects.create(tenant=second, invoice_number='HIDDEN')
    client = APIClient()
    client.force_authenticate(user=user)
    response = client.get('/api/v1/invoices/', HTTP_X_WORKSPACE='first')
    assert response.status_code == HTTPStatus.OK
    assert [row['invoice_number'] for row in response.data['results']] == ['VISIBLE']
    denied = client.get('/api/v1/invoices/', HTTP_X_WORKSPACE='second')
    assert denied.status_code == HTTPStatus.FORBIDDEN


@pytest.mark.django_db
def test_branch_finance_invoice_list_detail_and_create_are_scoped():
    tenant = Tenant.objects.create(name='Branch Finance', workspace_key='branch-finance')
    north = Branch.objects.create(tenant=tenant, name='North', code='north')
    south = Branch.objects.create(tenant=tenant, name='South', code='south')
    user = User.objects.create_user(username='north-finance@test', email='north-finance@test', password='example-pass')
    membership = Membership.objects.create(tenant=tenant, user=user, role='FINANCE', branch_scope_enabled=True)
    BranchMembership.objects.create(membership=membership, branch=north, is_active=True)
    visible = Invoice.objects.create(tenant=tenant, branch=north, invoice_number='NORTH-1')
    hidden = Invoice.objects.create(tenant=tenant, branch=south, invoice_number='SOUTH-1')
    client = APIClient()
    client.force_authenticate(user=user)

    response = client.get('/api/v1/invoices/', HTTP_X_WORKSPACE='branch-finance')
    assert response.status_code == HTTPStatus.OK
    assert [row['invoice_number'] for row in response.data['results']] == ['NORTH-1']
    assert client.get(f'/api/v1/invoices/{visible.id}/', HTTP_X_WORKSPACE='branch-finance').status_code == HTTPStatus.OK
    assert (
        client.get(f'/api/v1/invoices/{hidden.id}/', HTTP_X_WORKSPACE='branch-finance').status_code
        == HTTPStatus.NOT_FOUND
    )

    created = client.post(
        '/api/v1/invoices/', {'invoice_number': 'NORTH-2'}, format='json', HTTP_X_WORKSPACE='branch-finance'
    )
    assert created.status_code == HTTPStatus.CREATED, created.data
    assert Invoice.objects.get(invoice_number='NORTH-2').branch_id == north.id
    rejected = client.post(
        '/api/v1/invoices/',
        {'invoice_number': 'WRONG-BRANCH', 'branch': str(south.id)},
        format='json',
        HTTP_X_WORKSPACE='branch-finance',
    )
    assert rejected.status_code == HTTPStatus.BAD_REQUEST
    assert not Invoice.objects.filter(invoice_number='WRONG-BRANCH').exists()


@pytest.mark.django_db
def test_automated_invoice_sla_escalation_is_deduplicated_and_reschedules():
    from invoices.tasks import escalate_overdue_invoice_exceptions

    tenant = Tenant.objects.create(name='SLA Company', workspace_key='sla-company')
    user = User.objects.create_user(username='sla-owner@test', email='sla-owner@test', password='example-pass')
    Membership.objects.create(tenant=tenant, user=user, role='OWNER')
    invoice = Invoice.objects.create(tenant=tenant, invoice_number='SLA-1')
    exception = InvoiceException.objects.create(
        tenant=tenant,
        invoice=invoice,
        code='MISSING_RECEIPT',
        sla_due_at=timezone.now() - timedelta(minutes=2),
    )
    ExceptionSLA.objects.create(
        tenant=tenant, exception_code='MISSING_RECEIPT', due_after_hours=4, escalation_roles=['OWNER']
    )

    assert escalate_overdue_invoice_exceptions() == {'escalated': 1}
    exception.refresh_from_db()
    assert exception.escalation_level == 1
    assert exception.sla_due_at > timezone.now()
    assert ExceptionEscalation.objects.filter(exception=exception, level=1).count() == 1
    assert (
        Notification.objects.filter(tenant=tenant, recipient=user, payload__title='AP exception escalated').count() == 1
    )
    assert escalate_overdue_invoice_exceptions() == {'escalated': 0}
    assert ExceptionEscalation.objects.filter(exception=exception).count() == 1


@pytest.mark.django_db
def test_last_active_owner_cannot_be_demoted():
    tenant = Tenant.objects.create(name='Owners', workspace_key='owners')
    owner = User.objects.create_user(username='owner-1@test', email='owner-1@test', password='example-pass')
    Membership.objects.create(tenant=tenant, user=owner, role='OWNER')
    client = APIClient()
    client.force_authenticate(user=owner)
    denied = client.patch(
        f'/api/v1/users/{owner.id}/role', {'role': 'FINANCE'}, format='json', HTTP_X_WORKSPACE='owners'
    )
    assert denied.status_code == HTTPStatus.CONFLICT
    assert Membership.objects.get(tenant=tenant, user=owner).role == 'OWNER'

    token = 'existing-owner-role-change'
    Invitation.objects.create(
        tenant=tenant,
        email=owner.email,
        role='FINANCE',
        token_hash=hashlib.sha256(token.encode()).hexdigest(),
        expires_at=timezone.now() + timedelta(days=1),
    )
    invited = client.post('/api/v1/auth/accept-invitation', {'token': token, 'password': 'example-pass'}, format='json')
    assert invited.status_code == HTTPStatus.CONFLICT
    assert Membership.objects.get(tenant=tenant, user=owner).role == 'OWNER'

    second_owner = User.objects.create_user(username='owner-2@test', email='owner-2@test', password='example-pass')
    Membership.objects.create(tenant=tenant, user=second_owner, role='OWNER')
    allowed = client.patch(
        f'/api/v1/users/{owner.id}/role', {'role': 'FINANCE'}, format='json', HTTP_X_WORKSPACE='owners'
    )
    assert allowed.status_code == HTTPStatus.OK


@pytest.mark.django_db
def test_auditor_can_read_but_cannot_create_invoice():
    tenant = Tenant.objects.create(name='Audit Company', workspace_key='audit-company')
    user = User.objects.create_user(username='auditor@test', email='auditor@test', password='example-pass')
    Membership.objects.create(tenant=tenant, user=user, role='AUDITOR')
    client = APIClient()
    client.force_authenticate(user=user)
    response = client.post(
        '/api/v1/invoices/', {'invoice_number': 'NOPE'}, format='json', HTTP_X_WORKSPACE='audit-company'
    )
    assert response.status_code == HTTPStatus.FORBIDDEN


@pytest.mark.django_db
def test_duplicate_review_is_tenant_scoped_and_audited():
    from audit.models import AuditLog

    tenant = Tenant.objects.create(name='Review Company', workspace_key='review-company')
    user = User.objects.create_user(username='finance@test', email='finance@test', password='example-pass')
    Membership.objects.create(tenant=tenant, user=user, role='FINANCE')
    current = Invoice.objects.create(tenant=tenant, invoice_number='CURRENT')
    candidate = Invoice.objects.create(tenant=tenant, invoice_number='OLDER')
    check = DuplicateCheck.objects.create(
        tenant=tenant, invoice=current, candidate_invoice=candidate, kind='EXACT', score=1
    )
    client = APIClient()
    client.force_authenticate(user=user)
    response = client.post(
        f'/api/v1/duplicate-checks/{check.id}/decision',
        {'decision': 'NOT_DUPLICATE', 'note': 'Different period'},
        format='json',
        HTTP_X_WORKSPACE='review-company',
    )
    assert response.status_code == HTTPStatus.OK
    check.refresh_from_db()
    current.refresh_from_db()
    assert check.decision == 'NOT_DUPLICATE'
    assert current.duplicate_review_complete is True
    assert AuditLog.objects.filter(tenant=tenant, action='DUPLICATE_REVIEWED').count() == 1


@pytest.mark.django_db
def test_matching_controls_validate_and_persist_changes():
    tenant = Tenant.objects.create(name='Controls Company', workspace_key='controls')
    user = User.objects.create_user(
        username='owner@controls.test', email='owner@controls.test', password='example-pass'
    )
    Membership.objects.create(tenant=tenant, user=user, role='OWNER')
    client = APIClient()
    client.force_authenticate(user=user)
    path = '/api/v1/matching/settings'
    good = client.patch(
        path,
        {'rate_tolerance_percent': '2.5', 'matching_priority': ['GSTIN', 'ALIAS']},
        format='json',
        HTTP_X_WORKSPACE='controls',
    )
    bad = client.patch(path, {'tax_tolerance_percent': '101'}, format='json', HTTP_X_WORKSPACE='controls')
    assert good.status_code == HTTPStatus.OK and Decimal(str(good.data['rate_tolerance_percent'])) == Decimal('2.5')
    assert bad.status_code == HTTPStatus.BAD_REQUEST


@pytest.mark.django_db
def test_payment_requires_exact_allocation_and_updates_invoice_balance():
    tenant = Tenant.objects.create(name='Payments Company', workspace_key='payments')
    user = User.objects.create_user(username='pay@company.test', email='pay@company.test', password='example-pass')
    Membership.objects.create(tenant=tenant, user=user, role='FINANCE')
    vendor = Vendor.objects.create(tenant=tenant, name='Vendor', approved=True)
    invoice = Invoice.objects.create(
        tenant=tenant,
        vendor=vendor,
        invoice_number='PAY-1',
        taxable_total=Decimal('100'),
        invoice_total=Decimal('100'),
        status=Invoice.Status.PAYMENT_READY,
    )
    client = APIClient()
    client.force_authenticate(user=user)
    payload = {
        'vendor': str(vendor.id),
        'amount': '100.00',
        'paid_at': '2026-10-18',
        'mode': 'BANK_TRANSFER',
        'reference_number': 'UTR-1',
        'allocations': [{'invoice': str(invoice.id), 'amount': '100.00'}],
    }
    response = client.post('/api/v1/payments', payload, format='json', HTTP_X_WORKSPACE='payments')
    assert response.status_code == HTTPStatus.CREATED, response.data
    invoice.refresh_from_db()
    assert invoice.payment_status == 'PAID'
    assert invoice.payment_allocations.count() == 1


@pytest.mark.django_db(transaction=True)
def test_invoice_upload_extraction_approval_and_payment_workflow(tmp_path, monkeypatch):
    from django.core.files.uploadedfile import SimpleUploadedFile

    from invoices.models import ExtractionResult
    from matching.models import MatchResult
    from payments.models import Payment

    tenant = Tenant.objects.create(name='Invoice workflow', workspace_key='invoice-workflow')
    finance = User.objects.create_user(
        username='upload@workflow.test', email='upload@workflow.test', password='example-pass'
    )
    approver = User.objects.create_user(
        username='approve@workflow.test', email='approve@workflow.test', password='example-pass'
    )
    Membership.objects.create(tenant=tenant, user=finance, role='FINANCE')
    Membership.objects.create(tenant=tenant, user=approver, role='APPROVER')
    vendor = Vendor.objects.create(tenant=tenant, name='Workflow Vendor', approved=True)
    client = APIClient()
    client.force_authenticate(user=finance)

    from io import BytesIO

    from openpyxl import Workbook
    from procurement.models import GRN, GRNLine, PurchaseOrder, PurchaseOrderLine
    from settlements.models import SourceAccount

    po = PurchaseOrder.objects.create(tenant=tenant, vendor=vendor, number='PO-1')
    po_line = PurchaseOrderLine.objects.create(
        tenant=tenant, purchase_order=po, line_no=1, item_code='SKU-1',
        description='Widget', quantity=1, rate=100, gst_rate=18,
    )
    grn = GRN.objects.create(tenant=tenant, vendor=vendor, purchase_order=po, number='GRN-1')
    GRNLine.objects.create(tenant=tenant, grn=grn, purchase_order_line=po_line, item_code='SKU-1', quantity_received=1)
    bank_account = SourceAccount.objects.create(
        tenant=tenant, scope='TENANT', kind='BANK', provider='BANK',
        name='Test bank', external_reference='workflow-bank', currency='INR',
    )
    workbook = Workbook()
    for row in [
        ['Invoice number', 'WF-INV-1'], ['Invoice date', '01/10/2026'],
        ['Supplier', vendor.name], ['PO number', po.number],
        ['Taxable total', 100], ['GST total', 18], ['Grand total', 118],
        ['SKU', 'Description', 'Quantity', 'Rate', 'Taxable', 'GST amount', 'GST rate'],
        ['SKU-1', 'Widget', 1, 100, 100, 18, 18],
    ]:
        workbook.active.append(row)
    source = BytesIO()
    workbook.save(source)
    tenant.settings = {'automatic_invoice_workflow_enabled': False}
    tenant.save(update_fields=['settings'])
    monkeypatch.setattr('admin_console.services.has_feature', lambda tenant, feature: True)
    monkeypatch.setattr('accounts.workspace_access.workspace_is_operational', lambda tenant: True)
    headers = {'HTTP_X_WORKSPACE': tenant.workspace_key}
    with override_settings(
        INVOICE_EXTRACTION_PROVIDER='rules',
        EXTRACTION_PROVIDER='nvidia',
        MEDIA_ROOT=tmp_path,
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
    ):
        uploaded = client.post(
            '/api/v1/invoices/',
            {'file': SimpleUploadedFile('workflow.xlsx', source.getvalue(),
                content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')},
            format='multipart',
            **headers,
        )
        assert uploaded.status_code == HTTPStatus.CREATED, uploaded.data
        invoice_id = uploaded.data['id']
        extraction = ExtractionResult.objects.get(invoice_id=invoice_id)
        assert extraction.provider == 'rules' and extraction.status == 'COMPLETED'
        invoice = Invoice.objects.get(id=invoice_id)
        assert invoice.status == Invoice.Status.REVIEW_REQUIRED
        assert invoice.invoice_number == 'WF-INV-1' and invoice.invoice_total == Decimal('118.00')
        matched = client.post(f'/api/v1/invoices/{invoice_id}/confirm-extraction/', {}, format='json', **headers)
        assert matched.status_code == HTTPStatus.OK, matched.data
        assert matched.data['match_result']['outcome'] == 'MATCHED', matched.data
        assert MatchResult.objects.get(invoice=invoice).details['rule_run_id']

        submitted = client.post(
            f'/api/v1/invoices/{invoice_id}/submit-for-approval/',
            {},
            format='json',
            HTTP_X_WORKSPACE=tenant.workspace_key,
        )
        assert submitted.status_code == HTTPStatus.OK and submitted.data['status'] == Invoice.Status.APPROVAL_PENDING, (
            submitted.data
        )
        approver_client = APIClient()
        approver_client.force_authenticate(user=approver)
        approved = approver_client.post(
            f'/api/v1/invoices/{invoice_id}/approve/', {}, format='json', HTTP_X_WORKSPACE=tenant.workspace_key
        )
        assert approved.status_code == HTTPStatus.OK and approved.data['status'] == Invoice.Status.PAYMENT_READY, (
            approved.data
        )
        paid = client.post(
            '/api/v1/payments',
            {
                'vendor': str(vendor.id),
                'amount': '118.00',
                'paid_at': '2026-10-19',
                'mode': 'BANK_TRANSFER',
                'reference_number': 'WF-UTR-1',
                'source_account': str(bank_account.pk),
                'allocations': [{'invoice': str(invoice_id), 'amount': '118.00'}],
            },
            format='json',
            HTTP_X_WORKSPACE=tenant.workspace_key,
        )
        assert paid.status_code == HTTPStatus.CREATED, paid.data
        invoice.refresh_from_db()
        assert invoice.payment_status == 'PAID'
        payment = Payment.objects.get(tenant=tenant, allocations__invoice=invoice)
        bank_url = '/api/v1/bank-reconciliation'
        statement_upload = client.post(bank_url, {
            'account_id': str(bank_account.pk),
            'file': SimpleUploadedFile('statement.csv',
                b'date,description,amount,reference\n2026-10-19,Workflow supplier,-118,WF-UTR-1\n'),
        }, format='multipart', **headers)
        assert statement_upload.status_code == HTTPStatus.CREATED, statement_upload.data
        from phase3.models import BankStatement

        bank_row = BankStatement.objects.get(pk=statement_upload.data['id']).transactions.get()
        matched_bank = client.patch(bank_url, {
            'action': 'match', 'transaction_id': str(bank_row.pk),
            'target_type': 'VENDOR_PAYMENT', 'target_id': str(payment.pk),
        }, format='json', **headers)
        assert matched_bank.status_code == HTTPStatus.OK, matched_bank.data
        reconciled = client.patch(bank_url, {
            'action': 'reconcile', 'transaction_id': str(bank_row.pk),
        }, format='json', **headers)
        assert reconciled.status_code == HTTPStatus.OK, reconciled.data
        assert reconciled.data['status'] == 'RECONCILED'
        bank_row.refresh_from_db()
        assert bank_row.payment_id == payment.pk


@pytest.mark.django_db
def test_inbound_email_is_authenticated_and_idempotent():
    from django.core.files.uploadedfile import SimpleUploadedFile

    from inbound_email.models import EmailIngestionLog

    tenant = Tenant.objects.create(name='Inbox Company', workspace_key='inbox', invoice_intake_token='intake-token')
    path = '/api/v1/email-ingestion/inbox'
    client = APIClient()
    denied = client.post(path, {'message_id': 'msg-1'}, format='multipart')
    assert denied.status_code == HTTPStatus.UNAUTHORIZED
    file = SimpleUploadedFile('invoice.pdf', b'%PDF fake test bytes', content_type='application/pdf')
    response = client.post(
        path,
        {'message_id': 'msg-1', 'sender': 'ap@supplier.test', 'attachments': file},
        format='multipart',
        HTTP_X_INVOICE_INTAKE_TOKEN='intake-token',
    )
    assert response.status_code == HTTPStatus.ACCEPTED
    repeat = client.post(path, {'message_id': 'msg-1'}, format='multipart', HTTP_X_INVOICE_INTAKE_TOKEN='intake-token')
    assert repeat.status_code == HTTPStatus.OK and repeat.data['duplicate_delivery'] is True
    assert EmailIngestionLog.objects.filter(tenant=tenant, message_id='msg-1').count() == 1
    assert Invoice.objects.filter(tenant=tenant, source_email__message_id='msg-1').count() == 1


@pytest.mark.django_db
def test_inbound_email_accepts_multiple_supported_files_and_quarantines_unsupported_file():
    from django.core.files.uploadedfile import SimpleUploadedFile

    from documents.models import Document
    from inbound_email.models import EmailIngestionLog

    tenant = Tenant.objects.create(
        name='Multi Attachment Co', workspace_key='multi-inbox', invoice_intake_token='secret-intake'
    )
    client = APIClient()
    response = client.post(
        '/api/v1/email-ingestion/multi-inbox',
        {
            'message_id': 'multi-1',
            'attachments': [
                SimpleUploadedFile('invoice.pdf', b'%PDF one', content_type='application/pdf'),
                SimpleUploadedFile('invoice.jpg', b'fake jpeg', content_type='image/jpeg'),
                SimpleUploadedFile('payload.exe', b'not an invoice', content_type='application/octet-stream'),
            ],
        },
        format='multipart',
        HTTP_X_INVOICE_INTAKE_TOKEN='secret-intake',
    )
    assert response.status_code == HTTPStatus.ACCEPTED, response.data
    assert response.data['status'] == EmailIngestionLog.Status.PARTIAL
    assert len(response.data['attachments']) == 3
    assert sum(row['status'] != 'QUARANTINED' for row in response.data['attachments']) == 2
    assert sum(row['status'] == 'QUARANTINED' for row in response.data['attachments']) == 1
    assert Document.objects.filter(tenant=tenant).count() == 2
    assert Invoice.objects.filter(tenant=tenant, source_email__message_id='multi-1').count() == 2


@pytest.mark.django_db
def test_rule_driven_approval_requires_each_ordered_step():
    from matching.models import MatchResult

    tenant = Tenant.objects.create(name='Rules Company', workspace_key='rules')
    submitter = User.objects.create_user(
        username='submit@rules.test', email='submit@rules.test', password='example-pass'
    )
    approver = User.objects.create_user(
        username='approver@rules.test', email='approver@rules.test', password='example-pass'
    )
    finance = User.objects.create_user(
        username='finance@rules.test', email='finance@rules.test', password='example-pass'
    )
    Membership.objects.create(tenant=tenant, user=submitter, role='FINANCE')
    Membership.objects.create(tenant=tenant, user=approver, role='APPROVER')
    Membership.objects.create(tenant=tenant, user=finance, role='FINANCE')
    vendor = Vendor.objects.create(tenant=tenant, name='Rules Supplier', approved=True)
    invoice = Invoice.objects.create(
        tenant=tenant,
        vendor=vendor,
        invoice_number='RULE-1',
        taxable_total=Decimal('50'),
        invoice_total=Decimal('50'),
        status=Invoice.Status.MATCHED,
        uploaded_by=submitter,
    )
    MatchResult.objects.create(tenant=tenant, invoice=invoice, run_number=1, outcome='MATCHED')
    from approvals.models import ApprovalRule

    ApprovalRule.objects.create(
        tenant=tenant, name='Two eyes', conditions={}, steps=[{'role': 'APPROVER'}, {'role': 'FINANCE'}]
    )
    client = APIClient()
    client.force_authenticate(user=submitter)
    submitted = client.post(
        f'/api/v1/invoices/{invoice.id}/submit-for-approval/', {}, format='json', HTTP_X_WORKSPACE='rules'
    )
    assert submitted.status_code == HTTPStatus.OK
    client.force_authenticate(user=approver)
    first = client.post(f'/api/v1/invoices/{invoice.id}/approve/', {}, format='json', HTTP_X_WORKSPACE='rules')
    assert first.status_code == HTTPStatus.OK and first.data['status'] == 'APPROVAL_PENDING'
    client.force_authenticate(user=finance)
    second = client.post(f'/api/v1/invoices/{invoice.id}/approve/', {}, format='json', HTTP_X_WORKSPACE='rules')
    assert second.status_code == HTTPStatus.OK and second.data['status'] == 'PAYMENT_READY'


@pytest.mark.django_db
def test_bulk_exception_action_requires_preview_token_and_audit():
    from audit.models import AuditLog
    from exceptions_app.models import InvoiceException

    tenant = Tenant.objects.create(name='Bulk Company', workspace_key='bulk')
    user = User.objects.create_user(username='finance@bulk.test', email='finance@bulk.test', password='example-pass')
    Membership.objects.create(tenant=tenant, user=user, role='FINANCE')
    invoice = Invoice.objects.create(tenant=tenant, invoice_number='B-1', status=Invoice.Status.EXCEPTION)
    exc = InvoiceException.objects.create(tenant=tenant, invoice=invoice, code='RATE_VARIANCE')
    client = APIClient()
    client.force_authenticate(user=user)
    preview = client.post(
        '/api/v1/bulk-jobs',
        {
            'operation': 'RESOLVE_EXCEPTIONS',
            'ids': [str(exc.id)],
            'resolution_note': 'Verified against supplier amendment',
        },
        format='json',
        HTTP_X_WORKSPACE='bulk',
    )
    assert preview.status_code == HTTPStatus.CREATED
    committed = client.post(
        f'/api/v1/bulk-jobs/{preview.data["id"]}/commit',
        {'preview_token': preview.data['preview_token']},
        format='json',
        HTTP_X_WORKSPACE='bulk',
    )
    assert committed.status_code == HTTPStatus.OK
    exc.refresh_from_db()
    invoice.refresh_from_db()
    assert exc.status == 'RESOLVED' and invoice.status == 'MATCHED'
    assert AuditLog.objects.filter(tenant=tenant, action='BULK_RESOLVE_EXCEPTIONS').count() == 1


@pytest.mark.django_db
def test_exception_sla_applies_deadline_and_overdue_escalation_notifies_owner():

    from exceptions_app.models import ExceptionSLA, InvoiceException
    from notifications.models import Notification

    tenant = Tenant.objects.create(name='SLA Company', workspace_key='sla')
    user = User.objects.create_user(username='owner@sla.test', email='owner@sla.test', password='example-pass')
    Membership.objects.create(tenant=tenant, user=user, role='OWNER')
    ExceptionSLA.objects.create(
        tenant=tenant, exception_code='RATE_VARIANCE', due_after_hours=1, priority='HIGH', escalation_roles=['OWNER']
    )
    invoice = Invoice.objects.create(tenant=tenant, invoice_number='SLA-1')
    exc = InvoiceException.objects.create(tenant=tenant, invoice=invoice, code='RATE_VARIANCE')
    exc.refresh_from_db()
    assert exc.sla_due_at is not None
    InvoiceException.objects.filter(id=exc.id).update(sla_due_at=timezone.now() - timedelta(minutes=1))
    client = APIClient()
    client.force_authenticate(user=user)
    response = client.post('/api/v1/exceptions/escalate-overdue', {}, format='json', HTTP_X_WORKSPACE='sla')
    assert response.status_code == HTTPStatus.OK and response.data['escalated'] == 1
    assert Notification.objects.filter(tenant=tenant, recipient=user, payload__title='Exception escalated').exists()


@pytest.mark.django_db
def test_custom_field_values_validate_types_and_are_tenant_scoped():
    from invoices.models import CustomFieldDefinition

    tenant = Tenant.objects.create(name='Fields Company', workspace_key='fields')
    user = User.objects.create_user(username='owner@fields.test', email='owner@fields.test', password='example-pass')
    Membership.objects.create(tenant=tenant, user=user, role='OWNER')
    invoice = Invoice.objects.create(tenant=tenant, invoice_number='F-1')
    field = CustomFieldDefinition.objects.create(
        tenant=tenant,
        name='Cost centre',
        key='cost_centre',
        field_type='CHOICE',
        options=['OPS', 'SALES'],
        required=True,
    )
    client = APIClient()
    client.force_authenticate(user=user)
    path = f'/api/v1/invoices/{invoice.id}/custom-fields'
    valid = client.patch(path, {field.key: 'OPS'}, format='json', HTTP_X_WORKSPACE='fields')
    invalid = client.patch(path, {field.key: 'FINANCE'}, format='json', HTTP_X_WORKSPACE='fields')
    assert valid.status_code == HTTPStatus.OK and valid.data[field.key]['value'] == 'OPS'
    assert invalid.status_code == HTTPStatus.BAD_REQUEST


@pytest.mark.django_db
def test_credit_note_cannot_reduce_payable_below_allocated_payment():

    from invoices.phase2 import invoice_net_payable
    from payments.models import CreditDebitNote, Payment, PaymentAllocation

    tenant = Tenant.objects.create(name='Notes Company', workspace_key='notes')
    creator = User.objects.create_user(username='maker@notes.test', email='maker@notes.test', password='example-pass')
    approver = User.objects.create_user(
        username='checker@notes.test', email='checker@notes.test', password='example-pass'
    )
    Membership.objects.create(tenant=tenant, user=creator, role='FINANCE')
    Membership.objects.create(tenant=tenant, user=approver, role='OWNER')
    invoice = Invoice.objects.create(tenant=tenant, invoice_number='N-1', taxable_total=100, invoice_total=100)
    payment = Payment.objects.create(tenant=tenant, amount=Decimal('80'), paid_at=date.today(), created_by=creator)
    PaymentAllocation.objects.create(tenant=tenant, payment=payment, invoice=invoice, amount=Decimal('80'))
    note = CreditDebitNote.objects.create(
        tenant=tenant,
        invoice=invoice,
        kind='CREDIT',
        note_number='CN-1',
        amount=Decimal('30'),
        reason='DISCOUNT',
        created_by=creator,
    )
    client = APIClient()
    client.force_authenticate(user=approver)
    response = client.post(
        f'/api/v1/credit-debit-notes/{note.id}/decision',
        {'decision': 'APPROVED'},
        format='json',
        HTTP_X_WORKSPACE='notes',
    )
    assert response.status_code == HTTPStatus.CONFLICT
    assert invoice_net_payable(invoice) == Decimal('100')


@pytest.mark.django_db(transaction=True)
def test_duplicate_invoice_file_stays_in_exception_review(tmp_path, monkeypatch):
    from django.core.files.uploadedfile import SimpleUploadedFile

    from invoices.models import ExtractionResult

    tenant = Tenant.objects.create(name='Duplicate invoice upload', workspace_key='duplicate-invoice-upload')
    finance = User.objects.create_user(username='duplicate@upload.test', email='duplicate@upload.test')
    Membership.objects.create(tenant=tenant, user=finance, role='FINANCE')
    client = APIClient()
    client.force_authenticate(user=finance)
    monkeypatch.setattr('admin_console.services.has_feature', lambda tenant, feature: True)
    monkeypatch.setattr('accounts.workspace_access.workspace_is_operational', lambda tenant: True)
    source = b'%PDF-1.4 duplicate invoice fixture'

    with override_settings(INVOICE_EXTRACTION_PROVIDER='rules', MEDIA_ROOT=tmp_path):
        first = client.post('/api/v1/invoices/', {
            'file': SimpleUploadedFile('first.pdf', source, content_type='application/pdf'),
        }, format='multipart', HTTP_X_WORKSPACE=tenant.workspace_key)
        assert first.status_code == HTTPStatus.CREATED, first.data
        first_invoice = Invoice.objects.get(pk=first.data['id'])
        assert first_invoice.status == Invoice.Status.EXTRACTION_FAILED

        duplicate = client.post('/api/v1/invoices/', {
            'file': SimpleUploadedFile('duplicate.pdf', source, content_type='application/pdf'),
        }, format='multipart', HTTP_X_WORKSPACE=tenant.workspace_key)
        assert duplicate.status_code == HTTPStatus.CREATED, duplicate.data
        duplicate_invoice = Invoice.objects.get(pk=duplicate.data['id'])
        assert duplicate_invoice.status == Invoice.Status.EXCEPTION
        assert duplicate_invoice.exceptions.filter(code='DUPLICATE_INVOICE').exists()
        check = DuplicateCheck.objects.get(invoice=duplicate_invoice)
        assert check.candidate_invoice_id == first_invoice.id
        assert ExtractionResult.objects.filter(invoice=first_invoice).count() == 1
        assert not ExtractionResult.objects.filter(invoice=duplicate_invoice).exists()
