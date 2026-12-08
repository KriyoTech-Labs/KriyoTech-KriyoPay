import csv
import hashlib
import io
import uuid
import zipfile
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation

from django.core.files.base import ContentFile
from django.db import IntegrityError, transaction
from django.db.models import Q, Sum
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import HasTenantMembership
from audit.models import AuditLog
from config.branch_scope import selected_branch_ids, scope_to_selected_branch
from invoices.models import Invoice
from payments.models import CreditDebitNote, Payment
from .models import SupplierStatement, SupplierStatementLine


def can_review(request):
    return getattr(request.membership, 'role', '') in ('OWNER', 'FINANCE')


def visible_statements(tenant, branches):
    rows = SupplierStatement.objects.filter(tenant=tenant).select_related('vendor')
    return rows if branches is None else rows.filter(branch_id__in=branches)


def line_data(line):
    return {
        'id': str(line.id), 'statement_id': str(line.statement_id), 'vendor': line.statement.vendor.name,
        'date': line.transaction_date.isoformat(), 'reference': line.reference, 'description': line.description,
        'amount': str(line.amount), 'status': line.status, 'target_type': line.target_type,
        'target_id': str(line.target_id) if line.target_id else None, 'review_note': line.review_note,
    }


def statement_summary(statement):
    lines = statement.lines
    def amount_for(status):
        total = lines.filter(status=status).aggregate(total=Sum('amount'))['total']
        return str(total or Decimal('0.00'))
    return {
        'line_count': lines.count(),
        'matched_count': lines.filter(status='MATCHED').count(),
        'unmatched_count': lines.filter(status='UNMATCHED').count(),
        'disputed_count': lines.filter(status='DISPUTED').count(),
        'matched_amount': amount_for('MATCHED'),
        'unmatched_amount': amount_for('UNMATCHED'),
        'disputed_amount': amount_for('DISPUTED'),
    }


def safe_csv_cell(value):
    text = str(value or '')
    if text.lstrip(' \t\r\n')[:1] in {'=', '+', '-', '@'} or text[:1] in {'\t', '\r'}:
        return "'" + text
    return text


def statement_rows(upload, raw):
    extension = upload.name.rsplit('.', 1)[-1].lower() if '.' in upload.name else ''
    if extension == 'csv':
        reader = csv.DictReader(io.StringIO(raw.decode('utf-8-sig')))
        fields = [str(field or '').strip() for field in (reader.fieldnames or [])]
        if len(set(fields)) != len(fields) or not all(fields):
            raise ValueError('CSV headers must be present and unique')
        reader.fieldnames = fields
        return fields, reader
    if extension != 'xlsx':
        raise ValueError('Upload a supplier statement CSV or XLSX file')
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        entries = archive.infolist()
        if len(entries) > 200 or sum(item.file_size for item in entries) > 50 * 1024 * 1024:
            raise ValueError('Excel workbook expands beyond the 50 MB safety limit')
    from openpyxl import load_workbook
    workbook = load_workbook(io.BytesIO(raw), read_only=True, data_only=True, keep_links=False)
    try:
        sheet = workbook.active
        if (sheet.max_row and sheet.max_row > 50001) or (sheet.max_column and sheet.max_column > 100):
            raise ValueError('Excel statement is limited to 50,000 transactions and 100 columns')
        iterator = sheet.iter_rows(values_only=True)
        fields = [str(value).strip() if value is not None else '' for value in next(iterator, ())]
        if not fields or len(set(fields)) != len(fields) or not all(fields):
            raise ValueError('Excel headers must be present and unique in the first row')
        rows = [dict(zip(fields, values, strict=False)) for values in iterator if any(value is not None for value in values)]
        return fields, rows
    finally:
        workbook.close()


def parse_statement_date(value):
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    date_text = str(value or '').strip()
    for fmt in ('%Y-%m-%d', '%d/%m/%Y', '%d-%m-%Y', '%m/%d/%Y'):
        try:
            return datetime.strptime(date_text, fmt).date()
        except ValueError:
            continue
    return None


def candidates(line, branches):
    vendor = line.statement.vendor
    amount = abs(line.amount)
    day_from, day_to = line.transaction_date - timedelta(days=45), line.transaction_date + timedelta(days=45)
    invoices = Invoice.objects.filter(tenant=line.tenant, vendor=vendor,
        invoice_date__range=(day_from, day_to)).exclude(payment_status='CANCELLED')
    payments = Payment.objects.filter(tenant=line.tenant, vendor=vendor,
        paid_at__range=(day_from, day_to), cancelled_at__isnull=True)
    notes = CreditDebitNote.objects.filter(tenant=line.tenant, status='APPROVED',
        created_at__date__range=(day_from, day_to)).filter(Q(invoice__vendor=vendor) | Q(grn__vendor=vendor))
    if line.statement.branch_id:
        invoices = invoices.filter(branch_id=line.statement.branch_id)
        payments = payments.filter(branch_id=line.statement.branch_id)
        notes = notes.filter(branch_id=line.statement.branch_id)
    if branches is not None:
        invoices = invoices.filter(branch_id__in=branches)
        payments = payments.filter(branch_id__in=branches)
        notes = notes.filter(branch_id__in=branches)
    result = []
    for kind, rows in [('INVOICE', invoices), ('PAYMENT', payments), ('FINANCIAL_NOTE', notes)]:
        for item in rows[:100]:
            if kind == 'INVOICE':
                reference, day, label = item.invoice_number, item.invoice_date, item.supplier_name or vendor.name
                target_id = item.id
            elif kind == 'PAYMENT':
                reference, day, label = item.reference_number, item.paid_at, item.vendor.name
                target_id = item.id
            else:
                reference, day, label = item.note_number, item.created_at.date(), f'{item.kind} note'
                target_id = item.id
            ref_hit = bool(line.reference and reference and ''.join(c.casefold() for c in line.reference if c.isalnum()) == ''.join(c.casefold() for c in reference if c.isalnum()))
            target_amount = Decimal(item.invoice_total if kind == 'INVOICE' else item.amount)
            difference = abs(amount - target_amount)
            if difference > max(amount, target_amount) * Decimal('0.05') and not ref_hit:
                continue
            date_delta = abs((day - line.transaction_date).days)
            used = SupplierStatementLine.objects.filter(tenant=line.tenant, target_type=kind, target_id=target_id,
                status='MATCHED').exclude(pk=line.pk).exists()
            result.append({'target_type': kind, 'target_id': str(target_id), 'reference': reference or '',
                'date': day.isoformat(), 'amount': str(target_amount), 'amount_difference': str(difference),
                'date_difference_days': date_delta, 'exact_amount': difference == 0,
                'description': label, 'note_kind': item.kind if kind == 'FINANCIAL_NOTE' else None,
                'reference_match': ref_hit, 'already_linked': used,
                'reasons': (['Exact reference'] if ref_hit else []) + (['Exact amount'] if difference == 0 else ['Amount differs']) + [f'Date is {date_delta} day(s) apart']})
    result.sort(key=lambda item: (item['already_linked'], not item['reference_match'], not item['exact_amount'],
        item['date_difference_days'], item['target_type']))
    return result


class SupplierStatements(APIView):
    permission_classes = [HasTenantMembership]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request):
        branches = selected_branch_ids(request)
        if request.query_params.get('export_for'):
            statement = get_object_or_404(visible_statements(request.tenant, branches), pk=request.query_params['export_for'])
            response = HttpResponse(content_type='text/csv; charset=utf-8')
            response['Content-Disposition'] = f'attachment; filename="supplier-reconciliation-{statement.id}.csv"'
            writer = csv.writer(response)
            writer.writerow(['Supplier', 'Statement file', 'Line', 'Date', 'Reference', 'Description', 'Statement amount', 'Status', 'Matched record type', 'Matched record ID', 'Review note'])
            for line in statement.lines.select_related('statement__vendor').order_by('line_number').iterator(chunk_size=1000):
                writer.writerow([safe_csv_cell(statement.vendor.name), safe_csv_cell(statement.filename), line.line_number, line.transaction_date.isoformat(), safe_csv_cell(line.reference),
                    safe_csv_cell(line.description), str(line.amount), line.status, safe_csv_cell(line.target_type), str(line.target_id or ''), safe_csv_cell(line.review_note)])
            return response
        if request.query_params.get('candidates_for'):
            if not can_review(request):
                return Response({'error': 'Finance role required'}, status=403)
            line = get_object_or_404(SupplierStatementLine.objects.select_related('statement__vendor'),
                pk=request.query_params['candidates_for'], tenant=request.tenant,
                statement__in=visible_statements(request.tenant, branches))
            return Response({'line': line_data(line), 'candidates': candidates(line, branches)})
        rows = visible_statements(request.tenant, branches).order_by('-imported_at')[:100]
        return Response({'statements': [{'id': str(row.id), 'vendor': row.vendor.name, 'filename': row.filename,
            'imported_at': row.imported_at, **statement_summary(row),
            'lines': [line_data(line) for line in row.lines.select_related('statement__vendor').order_by('line_number')[:500]]}
            for row in rows]})

    @transaction.atomic
    def post(self, request):
        if not can_review(request):
            return Response({'error': 'Finance role required'}, status=403)
        upload = request.FILES.get('file')
        if not upload or not upload.name.lower().endswith(('.csv', '.xlsx')):
            return Response({'error': 'Upload a supplier statement CSV or XLSX file'}, status=400)
        raw = upload.read(10 * 1024 * 1024 + 1)
        if len(raw) > 10 * 1024 * 1024:
            return Response({'error': 'Statement file exceeds the 10 MB limit'}, status=400)
        digest = hashlib.sha256(raw).hexdigest()
        existing = SupplierStatement.objects.filter(tenant=request.tenant, content_hash=digest).first()
        if existing:
            return Response({'id': str(existing.id), 'duplicate_import': True, 'imported_rows': existing.lines.count()})
        try:
            fields, rows = statement_rows(upload, raw)
            columns = {key: request.data.get(f'{key}_column', key) for key in ('date', 'reference', 'description', 'amount')}
            if not {columns['date'], columns['description'], columns['amount']} <= set(fields):
                return Response({'error': 'CSV must include mapped date, description and amount columns'}, status=400)
            parsed = []
            for number, row in enumerate(rows, start=2):
                if number > 50001:
                    raise ValueError('Supplier statement is limited to 50,000 rows')
                tx_date = parse_statement_date(row.get(columns['date']))
                amount = Decimal(str(row.get(columns['amount'], '')).replace(',', '').replace('₹', '').strip())
                description = str(row.get(columns['description']) or '').strip()
                reference = str(row.get(columns['reference']) or '').strip() if columns['reference'] in fields else ''
                if not tx_date or not description or not amount.is_finite() or amount == 0 or abs(amount) > Decimal('9999999999999999.99') or amount != amount.quantize(Decimal('.01')):
                    raise ValueError(f'Invalid statement row {number}')
                parsed.append((tx_date, reference[:120], description[:255], amount))
        except (UnicodeDecodeError, csv.Error, InvalidOperation, ValueError, zipfile.BadZipFile, KeyError) as error:
            return Response({'error': str(error) or 'Invalid supplier statement'}, status=400)
        if not parsed:
            return Response({'error': 'The supplier statement has no transaction rows'}, status=400)
        from vendors.models import Vendor
        vendor = scope_to_selected_branch(Vendor.objects.filter(tenant=request.tenant), request).filter(pk=request.data.get('vendor_id')).first()
        if not vendor:
            return Response({'error': 'Supplier not found in this workspace'}, status=404)
        branches = selected_branch_ids(request)
        branch_id = None
        if branches is not None:
            branch_id = request.data.get('branch_id')
            if not branch_id or str(branch_id) not in {str(value) for value in branches}:
                return Response({'error': 'Select a branch you can access'}, status=403)
        statement = SupplierStatement.objects.create(tenant=request.tenant, vendor=vendor, branch_id=branch_id,
            filename=upload.name[:255], content_hash=digest, imported_by=request.user)
        for number, (tx_date, reference, description, amount) in enumerate(parsed, start=2):
            SupplierStatementLine.objects.create(tenant=request.tenant, statement=statement, line_number=number,
                transaction_date=tx_date, reference=reference, description=description, amount=amount)
        statement.original_file.save(f'{digest}.{upload.name.rsplit(".", 1)[-1].lower()}', ContentFile(raw), save=True)
        AuditLog.objects.create(tenant=request.tenant, actor=request.user, action='SUPPLIER_STATEMENT_IMPORTED',
            object_type='SupplierStatement', object_id=str(statement.id), metadata={'vendor_id': str(vendor.id), 'rows': len(parsed)})
        return Response({'id': str(statement.id), 'duplicate_import': False, 'imported_rows': len(parsed)}, status=201)

    @transaction.atomic
    def patch(self, request):
        if not can_review(request):
            return Response({'error': 'Finance role required'}, status=403)
        branches = selected_branch_ids(request)
        line = get_object_or_404(SupplierStatementLine.objects.select_for_update().select_related('statement__vendor'),
            pk=request.data.get('line_id'), tenant=request.tenant, statement__in=visible_statements(request.tenant, branches))
        action, reason = request.data.get('action'), str(request.data.get('reason', '')).strip()[:500]
        if action == 'dispute':
            if len(reason) < 3:
                return Response({'error': 'Enter a reason for the dispute'}, status=400)
            line.status, line.review_note = 'DISPUTED', reason
        elif action == 'unmatch':
            if line.status != 'MATCHED' or len(reason) < 3:
                return Response({'error': 'A matched line and a correction reason are required'}, status=400)
            line.status, line.target_type, line.target_id, line.review_note = 'UNMATCHED', '', None, reason
        elif action == 'reopen':
            if line.status != 'DISPUTED' or len(reason) < 3:
                return Response({'error': 'A disputed line and a reopening reason are required'}, status=400)
            line.status, line.review_note = 'UNMATCHED', reason
        elif action == 'match':
            kind, target_id = request.data.get('target_type'), request.data.get('target_id')
            try: target_id = uuid.UUID(str(target_id))
            except (ValueError, TypeError): return Response({'error': 'Invalid record ID'}, status=400)
            target = None
            if kind == 'INVOICE':
                target = Invoice.objects.filter(pk=target_id, tenant=request.tenant, vendor=line.statement.vendor, invoice_total=abs(line.amount)).first()
            elif kind == 'PAYMENT':
                target = Payment.objects.filter(pk=target_id, tenant=request.tenant, vendor=line.statement.vendor, amount=abs(line.amount), cancelled_at__isnull=True).first()
            elif kind == 'FINANCIAL_NOTE':
                target = CreditDebitNote.objects.filter(pk=target_id, tenant=request.tenant, amount=abs(line.amount), status='APPROVED').filter(Q(invoice__vendor=line.statement.vendor) | Q(grn__vendor=line.statement.vendor)).first()
            if target and line.statement.branch_id and getattr(target, 'branch_id', None) != line.statement.branch_id:
                target = None
            if not target:
                return Response({'error': 'Record does not match this supplier and statement amount'}, status=409)
            if SupplierStatementLine.objects.filter(tenant=request.tenant, target_type=kind, target_id=target_id, status='MATCHED').exclude(pk=line.pk).exists():
                return Response({'error': 'This record is already matched to another statement line'}, status=409)
            line.status, line.target_type, line.target_id, line.review_note = 'MATCHED', kind, target_id, reason
        else:
            return Response({'error': 'Action must be match, dispute, unmatch, or reopen'}, status=400)
        line.reviewed_by, line.reviewed_at = request.user, timezone.now()
        try:
            with transaction.atomic():
                line.save(update_fields=['status', 'target_type', 'target_id', 'review_note', 'reviewed_by', 'reviewed_at'])
        except IntegrityError:
            return Response({'error': 'This record has just been matched to another statement line'}, status=409)
        AuditLog.objects.create(tenant=request.tenant, actor=request.user, action=f'SUPPLIER_STATEMENT_{action.upper()}',
            object_type='SupplierStatementLine', object_id=str(line.id), metadata={'target_type': line.target_type, 'target_id': str(line.target_id) if line.target_id else None, 'reason': reason})
        return Response(line_data(line))
