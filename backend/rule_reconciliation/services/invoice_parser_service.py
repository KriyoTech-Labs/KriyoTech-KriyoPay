"""Conventional, deterministic PDF/Excel invoice parsing.

Uses pypdfium2 (already a project dependency), openpyxl, and optional
PdfPlumber/PyMuPDF/Tesseract when installed. Never invokes an AI/LLM service.
Extracted values are returned for human review before reconciliation.
"""

import io
import re
from datetime import date, datetime
from decimal import Decimal

from django.utils.dateparse import parse_date

from .normalization import GSTIN_RE, is_valid_gstin, money, quantity, to_decimal

MAX_UPLOAD_BYTES = 25 * 1024 * 1024
ALLOWED_EXTENSIONS = {'.pdf', '.xlsx'}
ALLOWED_CONTENT_TYPES = {
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/octet-stream',
}

try:
    import pypdfium2 as pdfium
except ImportError:  # pragma: no cover - pypdfium2 is in requirements.txt
    pdfium = None

try:
    import pdfplumber
except ImportError:
    pdfplumber = None

try:
    import fitz  # PyMuPDF (optional)
except ImportError:
    fitz = None

try:
    import pytesseract
    from PIL import Image
except ImportError:
    pytesseract = None
    Image = None


class DocumentParseError(ValueError):
    """Raised for invalid, unsupported or unreadable invoice uploads."""


def validate_upload(file):
    """Validate filename, content type, size and magic bytes before parsing."""
    name = (getattr(file, 'name', '') or '').lower()
    if not any(name.endswith(ext) for ext in ALLOWED_EXTENSIONS):
        raise DocumentParseError('Upload a PDF (.pdf) or Excel (.xlsx) invoice.')
    content_type = (getattr(file, 'content_type', '') or '').split(';')[0].strip().lower()
    if content_type and content_type not in ALLOWED_CONTENT_TYPES:
        raise DocumentParseError('Unsupported file content type. Upload a PDF or XLSX invoice.')
    size = getattr(file, 'size', None)
    if size is None:
        position = file.tell()
        file.seek(0, io.SEEK_END)
        size = file.tell()
        file.seek(position)
    if size > MAX_UPLOAD_BYTES:
        raise DocumentParseError('File exceeds 25 MB.')
    file.seek(0)
    head = file.read(8)
    file.seek(0)
    if name.endswith('.pdf') and not head.startswith(b'%PDF-'):
        raise DocumentParseError('File is not a valid PDF document.')
    if name.endswith('.xlsx') and not head.startswith(b'PK'):
        raise DocumentParseError('File is not a valid XLSX workbook.')


def extract_pdf_text(file):
    """Extract embedded text with pypdfium2, with optional pdfplumber/PyMuPDF fallback."""
    file.seek(0)
    data = file.read()
    file.seek(0)
    text = ''
    if pdfium is not None:
        try:
            pdf = pdfium.PdfDocument(data)
            parts = []
            for page_index in range(len(pdf)):
                page = pdf[page_index]
                textpage = page.get_textpage()
                parts.append(textpage.get_text_range())
                textpage.close()
                page.close()
            pdf.close()
            text = '\n'.join(parts)
        except Exception as exc:
            raise DocumentParseError(f'Unable to read PDF: {exc}') from exc
    if not text.strip() and pdfplumber is not None:
        try:
            with pdfplumber.open(io.BytesIO(data)) as pdf:
                text = '\n'.join(page.extract_text() or '' for page in pdf.pages)
        except Exception:
            pass
    if not text.strip() and fitz is not None:
        try:
            with fitz.open(stream=data, filetype='pdf') as pdf:
                text = '\n'.join(page.get_text() for page in pdf)
        except Exception:
            pass
    return text


def extract_pdf_text_with_ocr(file):
    """Optional Tesseract OCR for scanned PDFs (only when pytesseract is installed)."""
    if pytesseract is None or Image is None or pdfium is None:
        return ''
    file.seek(0)
    try:
        pdf = pdfium.PdfDocument(file.read())
        parts = []
        for page_index in range(len(pdf)):
            bitmap = pdf[page_index].render(scale=2).to_pil()
            parts.append(pytesseract.image_to_string(bitmap))
        pdf.close()
        return '\n'.join(parts)
    except Exception:
        return ''
    finally:
        file.seek(0)


def parse_excel(file):
    """Parse an XLSX invoice using openpyxl with deterministic header matching."""
    from openpyxl import load_workbook

    file.seek(0)
    try:
        workbook = load_workbook(file, read_only=True, data_only=True, keep_links=False)
    except Exception as exc:
        raise DocumentParseError(f'Unable to read XLSX workbook: {exc}') from exc
    warnings = []
    header_rows = []
    try:
        for sheet in workbook.worksheets:
            rows = []
            for row in sheet.iter_rows(values_only=True):
                if row is None:
                    continue
                values = ['' if cell is None else str(cell).strip() for cell in row]
                if any(values):
                    rows.append(values)
                if len(rows) >= 500:
                    warnings.append('Only the first 500 rows of each sheet were inspected.')
                    break
            header_rows.append((sheet.title, rows))
    finally:
        workbook.close()

    fields = {}
    lines = []
    for _sheet_title, rows in header_rows:
        for index, row in enumerate(rows[:40]):
            joined = ' | '.join(cell for cell in row if cell)
            for label, key in (
                ('invoice_no', 'invoice_number'),
                ('invoice no', 'invoice_number'),
                ('invoice number', 'invoice_number'),
                ('bill no', 'invoice_number'),
                ('po_no', 'po_number'),
                ('po number', 'po_number'),
                ('purchase order', 'po_number'),
                ('supplier', 'supplier_name'),
                ('vendor', 'supplier_name'),
                ('gstin', 'supplier_gstin'),
                ('invoice_date', 'invoice_date'),
                ('invoice date', 'invoice_date'),
                ('due_date', 'due_date'),
                ('due date', 'due_date'),
            ):
                if key in fields:
                    continue
                label_match = re.match(rf'^{re.escape(label)}\b', joined, re.IGNORECASE)
                if not label_match:
                    continue
                after = joined[label_match.end():].lstrip(' :.-|')
                candidate = re.split(r'\s{2,}|\t|\|', after.strip(), maxsplit=1)[0].strip(' :#-')
                if not candidate:
                    candidate = after.strip(' :#-').split()[0] if after.strip() else ''
                if key in {'invoice_date', 'due_date'}:
                    parsed = _parse_date(candidate)
                    if parsed:
                        fields[key] = parsed
                elif key == 'supplier_gstin':
                    found = GSTIN_RE.search(re.sub(r'\s+', '', joined).upper())
                    if found:
                        fields[key] = found.group(0)
                elif candidate:
                    fields[key] = candidate

        for index, row in enumerate(rows):
            headers = [cell.casefold() for cell in row]
            if any('qty' in h or 'quantity' in h for h in headers) and any('rate' in h or 'price' in h for h in headers):
                for data_row in rows[index + 1:]:
                    parsed_line = _parse_table_row(headers, data_row)
                    if parsed_line:
                        parsed_line['line_no'] = len(lines) + 1
                        lines.append(parsed_line)
                break

    # Fallback: key-value totals anywhere in the sheet.
    all_text = '\n'.join(' | '.join(row) for _name, rows in header_rows for row in rows)
    fields.update(_extract_amounts(all_text))
    fields = {**_extract_identifiers(all_text), **fields}
    if not lines:
        warnings.append('No structured line items detected; add or review line items manually.')
    return {'fields': _clean_fields(fields), 'lines': lines, 'warnings': warnings}


def parse_invoice_file(file):
    """Parse a PDF or XLSX upload and return structured values for human review."""
    validate_upload(file)
    name = (getattr(file, 'name', '') or '').lower()
    if name.endswith('.xlsx'):
        result = parse_excel(file)
        result['provider'] = 'deterministic-excel'
        return _json_safe_result(result)

    layout_result = extract_product_grid_pdf(file)
    if layout_result:
        return _json_safe_result(layout_result)
    text = extract_pdf_text(file)
    warnings = []
    provider = 'deterministic-pdf'
    if not text.strip():
        text = extract_pdf_text_with_ocr(file)
        if text.strip():
            provider = 'deterministic-ocr'
            warnings.append('Embedded PDF text was absent; Tesseract OCR was used. Review all values carefully.')
        else:
            raise DocumentParseError(
                'No selectable text found in PDF and OCR is unavailable. Enter invoice details manually.'
            )
    fields = {}
    fields.update(_extract_identifiers(text))
    fields.update(_extract_amounts(text))
    lines = _extract_text_lines(text)
    if not lines:
        warnings.append('No structured line items detected; add or review line items manually.')
    return _json_safe_result({'fields': _clean_fields(fields), 'lines': lines, 'warnings': warnings, 'provider': provider})


def extract_product_grid_pdf(file):
    """Read a ruled product invoice grid using PDF coordinates when its headers match.

    This layout places supplier and buyer blocks beside invoice and PO labels,
    with separate CGST/SGST rate and amount columns. Other layouts use text parsing.
    """
    if pdfium is None:
        return None
    file.seek(0)
    try:
        pdf = pdfium.PdfDocument(file.read())
        try:
            if len(pdf) != 1:
                return None
            page = pdf[0]
            width, height = page.get_size()
            tp = page.get_textpage()
            try:
                text = tp.get_text_range()
                required = ('Name Of The Product', 'HSN/SAC', 'QTY', 'CGST', 'SGST', 'Taxable')
                if not all(label.casefold() in text.casefold() for label in required):
                    return None
                sx, sy = width / 612, height / 792

                def box(left, bottom, right, top):
                    return tp.get_text_bounded(left * sx, bottom * sy, right * sx, top * sy).strip()

                # Verify the grid is in the expected position before using its columns.
                if 'HSN/SAC' not in box(218, 502, 260, 525) or 'QTY' not in box(260, 502, 287, 525):
                    return None
                supplier = box(94, 600, 335, 700).splitlines()
                buyer = box(94, 530, 335, 600).splitlines()
                number = box(338, 650, 425, 685).splitlines()
                date_lines = box(426, 650, 520, 685).splitlines()
                po = box(338, 565, 520, 600).splitlines()
                if not supplier or len(number) < 1 or not date_lines:
                    return None
                fields = {}
                fields['supplier_name'] = supplier[0].strip()
                fields['supplier_gstin'] = next((m.group(1) for line in supplier if (m := re.search(r'GSTIN\s*:\s*([A-Z0-9]{15})', line, re.I))), '')
                fields['supplier_address'] = '\n'.join(line for line in supplier[1:] if not re.match(r'(Mobile|Mail|GSTIN)', line, re.I))
                if buyer:
                    if buyer[0].strip().rstrip(':').upper() == 'BUYER':
                        buyer = buyer[1:]
                    if buyer:
                        fields['buyer_name'] = buyer[0].strip()
                        fields['buyer_gstin'] = next((m.group(1) for line in buyer if (m := re.search(r'GSTIN\s*:\s*([A-Z0-9]{14,15})\b', line, re.I))), '')
                        fields['buyer_address'] = '\n'.join(line for line in buyer[1:] if not line.upper().startswith('GSTIN'))
                fields['invoice_number'] = number[-1].strip()
                parsed_date = _parse_date(date_lines[-1])
                if parsed_date:
                    fields['invoice_date'] = parsed_date
                if len(po) > 1:
                    fields['po_number'] = po[-1].strip()

                columns = [94, 218, 260, 287, 312, 336, 369, 394, 425, 450, 483, 523]
                lines = []
                for match in re.finditer(r'(?m)^(\d+)\s+[^\r\n]+', text):
                    count = tp.count_rects(match.start(1), len(match.group(1)))
                    if not count:
                        continue
                    left, bottom, right, top = tp.get_rect(0)
                    y = (bottom + top) / 2 / sy
                    if not (79 <= left / sx < 94 and 285 < y < 500):
                        continue
                    cells = [box(a, y - 7, b, y + 7).splitlines() for a, b in zip(columns, columns[1:])]
                    values = [cell[0].strip() if cell else '' for cell in cells]
                    description, hsn, qty, unit, rate, taxable, cr, ca, sr, sa, _total = values
                    if not description or not re.fullmatch(r'\d{4,8}', hsn) or not re.fullmatch(r'[\d,.]+', qty):
                        continue
                    numeric = lambda value: str(to_decimal(value.replace('%', '')))
                    lines.append({
                        'line_no': len(lines) + 1, 'description': description, 'hsn_sac': hsn,
                        'quantity': numeric(qty), 'uom': unit, 'rate': numeric(rate),
                        'taxable_value': numeric(taxable), 'cgst_rate': numeric(cr), 'cgst_amount': numeric(ca),
                        'sgst_rate': numeric(sr), 'sgst_amount': numeric(sa),
                        'gst_rate': str(to_decimal(numeric(cr)) + to_decimal(numeric(sr))),
                        'gst_amount': str(money(to_decimal(numeric(ca)) + to_decimal(numeric(sa)))),
                    })
                    reference = re.search(r'\(([A-Za-z0-9]{6,30})\)', box(94, y - 22, 218, y - 8))
                    if reference:
                        lines[-1]['item_code'] = reference.group(1)
                if not lines:
                    return None
                taxable_sum = sum((to_decimal(line['taxable_value']) for line in lines), Decimal('0'))
                cgst_sum = sum((to_decimal(line['cgst_amount']) for line in lines), Decimal('0'))
                sgst_sum = sum((to_decimal(line['sgst_amount']) for line in lines), Decimal('0'))
                fields['taxable_total'] = str(money(taxable_sum))
                fields['cgst_total'] = str(money(cgst_sum))
                fields['sgst_total'] = str(money(sgst_sum))
                fields['gst_total'] = str(money(cgst_sum + sgst_sum))
                fields['invoice_total'] = str(money(taxable_sum + cgst_sum + sgst_sum))
                warnings = ['Product grid amounts were calculated from line values. Verify printed totals against the source.']
                table_total = re.search(r'(?m)^Total\s+([\d,.]+)', text, re.I)
                if table_total:
                    fields['printed_taxable_total'] = table_total.group(1)
                    if to_decimal(table_total.group(1)) != taxable_sum:
                        warnings.append(f'Printed taxable total {table_total.group(1)} differs from line sum {money(taxable_sum)}. Review before approval.')
                if fields.get('buyer_gstin') and not is_valid_gstin(fields['buyer_gstin']):
                    warnings.append('The printed buyer GSTIN has an invalid format. Verify it against the source.')
                for label, key in ((r'Total Amount with Tax:', 'printed_invoice_total'),):
                    found = re.search(label, text, re.I)
                    if found and tp.count_rects(found.start(), len(found.group())):
                        _, bottom, _, top = tp.get_rect(0)
                        printed = box(483, bottom / sy - 4, 523, top / sy + 4)
                        if printed:
                            fields[key] = printed
                            if to_decimal(printed) != to_decimal(fields['invoice_total']):
                                warnings.append(f'Printed total with tax {printed} differs from line-based total {fields["invoice_total"]}. Review before approval.')
                return {'fields': _clean_fields(fields), 'lines': lines, 'warnings': warnings, 'provider': 'deterministic-pdf-grid'}
            finally:
                tp.close()
                page.close()
        finally:
            pdf.close()
    except (ValueError, RuntimeError, IndexError):
        return None
    finally:
        file.seek(0)


def _json_safe_result(result):
    result['lines'] = [
        {key: str(value) if isinstance(value, Decimal) else value for key, value in line.items()}
        for line in result['lines']
    ]
    return result


LABEL_DATE_RE = re.compile(
    r'(?:invoice\s*date|bill\s*date|date\s*of\s*invoice|inv\s*date)\s*[:\-]?\s*(\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{4}-\d{2}-\d{2})',
    re.IGNORECASE,
)
DUE_DATE_RE = re.compile(
    r'(?:due\s*date|payment\s*due)\s*[:\-]?\s*(\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{4}-\d{2}-\d{2})',
    re.IGNORECASE,
)
INVOICE_NO_RE = re.compile(
    r'(?:tax\s*invoice|invoice|bill)\s*(?:no\.?|number|#)\s*[:\-#]?\s*([A-Za-z0-9][A-Za-z0-9\-_/]{1,40})',
    re.IGNORECASE,
)
PO_NO_RE = re.compile(
    r'(?:purchase\s*order|p\.?\s*o\.?)\s*(?:no\.?|number|#)\s*[:\-#]?\s*([A-Za-z0-9][A-Za-z0-9\-_/]{1,40})',
    re.IGNORECASE,
)
AMOUNT_LABELS = (
    ('taxable_total', (r'taxable\s*(?:value|amount|total)', r'assets?\s*value', r'sub\s*total')),
    ('cgst_total', (r'cgst',)),
    ('sgst_total', (r'sgst',)),
    ('igst_total', (r'igst',)),
    ('gst_total', (r'(?<!c)(?<!s)(?<!i)gst\s*(?:total|amount)|total\s*gst',)),
    ('tds_total', (r'tds',)),
    ('invoice_total', (r'(?:invoice|grand|net)\s*total|total\s*(?:payable|due|amount)',)),
)


def _parse_date(value):
    if not value:
        return None
    text = str(value).strip()
    for fmt in ('%d-%m-%Y', '%d/%m/%Y', '%Y-%m-%d', '%d-%m-%y', '%d/%m/%y', '%d %b %Y', '%d %B %Y'):
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    parsed = parse_date(text)
    return parsed


def _extract_identifiers(text):
    fields = {}
    invoice_match = INVOICE_NO_RE.search(text)
    if invoice_match:
        fields['invoice_number'] = invoice_match.group(1).strip()
    po_match = PO_NO_RE.search(text)
    if po_match:
        fields['po_number'] = po_match.group(1).strip()
    date_match = LABEL_DATE_RE.search(text)
    if date_match:
        fields['invoice_date'] = _parse_date(date_match.group(1))
    due_match = DUE_DATE_RE.search(text)
    if due_match:
        fields['due_date'] = _parse_date(due_match.group(1))
    gstin_pattern = r'(?<![A-Z0-9])([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z])(?![A-Z0-9])'
    gstin_match = re.search(gstin_pattern, text.upper())
    if gstin_match and is_valid_gstin(gstin_match.group(0)):
        fields['supplier_gstin'] = gstin_match.group(0)
    lines = text.splitlines()
    for index, line in enumerate(lines):
        lowered = line.casefold()
        if ('supplier' in lowered or 'vendor' in lowered or 'from' in lowered) and 'gstin' not in lowered:
            candidate = re.split(r'\s{2,}|\t|\|', line.strip(), maxsplit=1)
            if len(candidate) > 1:
                name = candidate[-1].strip(' :#-')
                if 2 <= len(name) <= 200 and not any(ch.isdigit() for ch in name):
                    fields['supplier_name'] = name
                    break
        if 'supplier_gstin' not in fields and 'gstin' in lowered:
            found = re.search(gstin_pattern, line.upper())
            if found:
                fields['supplier_gstin'] = found.group(0)
    return fields


def _extract_amounts(text):
    fields = {}
    amount_re = re.compile(r'(?:₹|INR|Rs\.?)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)|\b([0-9][0-9,]*(?:\.[0-9]{1,2}){2})\b')
    for key, patterns in AMOUNT_LABELS:
        for pattern in patterns:
            match = re.search(r'(?:' + pattern + r')[^\n]{0,80}', text, re.IGNORECASE)
            if not match:
                continue
            segment = match.group(0)
            numbers = amount_re.findall(segment)
            candidates = [num for pair in numbers for num in pair if num]
            if candidates:
                fields[key] = money(to_decimal(candidates[-1].replace(',', '')))
                break
            # Plain decimal number without currency symbol (e.g. "10000.00")
            plain = re.findall(r'\b([0-9][0-9,]*(?:\.[0-9]{1,2})?)\b', segment)
            if plain:
                fields[key] = money(to_decimal(plain[-1].replace(',', '')))
                break
    return fields


def _parse_table_row(headers, row):
    if not row or not any(str(cell or '').strip() for cell in row):
        return None

    def pick(*keywords, exact=False):
        for keyword in keywords:
            for header, value in zip(headers, row):
                if header == keyword or (not exact and header.startswith(f'{keyword} ')):
                    if value is not None and str(value).strip():
                        return str(value).strip()
        return ''

    description = pick('description', 'product name', 'item name', 'particulars', 'product', 'item')
    qty = to_decimal(pick('qty', 'quantity'))
    rate = to_decimal(pick('unit rate', 'unit price', 'rate', 'price'))
    taxable = to_decimal(pick('taxable', 'assessable', 'amount', 'total'))
    if not qty and not rate:
        return None
    if not taxable and qty and rate:
        taxable = money(qty * rate)
    line = {
        'item_code': pick('sku', 'item code', 'item_code', 'code'),
        'description': description or 'Imported line item',
        'hsn_sac': pick('hsn/sac', 'hsn', 'sac'),
        'uom': pick('uom', 'unit'),
        'quantity': quantity(qty),
        'rate': rate,
        'taxable_value': money(taxable),
        'gst_rate': to_decimal(pick('gst %', 'gst rate', 'tax rate').rstrip('%')),
        'cgst_rate': to_decimal(pick('cgst %', 'cgst rate').rstrip('%')),
        'sgst_rate': to_decimal(pick('sgst %', 'sgst rate').rstrip('%')),
        'igst_rate': to_decimal(pick('igst %', 'igst rate').rstrip('%')),
    }
    for component in ('cgst', 'sgst', 'igst'):
        amount = pick(f'{component} amount', f'{component} amt') or pick(component, exact=True)
        line[f'{component}_amount'] = money(to_decimal(amount))
    reported_gst = pick('gst amount', 'gst amt') or pick('gst', exact=True)
    line['gst_amount'] = (
        money(to_decimal(reported_gst)) if reported_gst
        else sum(line[f'{component}_amount'] for component in ('cgst', 'sgst', 'igst'))
    )
    if not line['gst_rate']:
        line['gst_rate'] = sum(line[f'{component}_rate'] for component in ('cgst', 'sgst', 'igst'))
    return line


def _extract_text_lines(text):
    """Best-effort deterministic parsing of table-like PDF line rows."""
    lines = []
    for raw in text.splitlines():
        row = ' '.join(raw.split())
        if not row:
            continue
        numbers = re.findall(r'\b\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?\b|\b\d+(?:\.\d{1,2})?\b', row)
        if len(numbers) < 3:
            continue
        values = [to_decimal(n.replace(',', '')) for n in numbers]
        # Prefer rows with a plausible quantity/rate/total triple.
        if any(v > 0 for v in values[:3]) and any(v > 0 for v in values[-2:]):
            qty = values[0]
            rate = values[1] if len(values) > 2 else to_decimal(0)
            taxable = money(qty * rate) if rate else money(values[-1])
            description = re.split(r'\s{2,}|\t', row, maxsplit=1)[0].strip()
            if len(description) > 120:
                description = description[:120]
            lines.append(
                {
                    'line_no': len(lines) + 1,
                    'description': description or 'Imported line item',
                    'quantity': quantity(qty),
                    'rate': rate,
                    'taxable_value': taxable,
                }
            )
        if len(lines) >= 200:
            break
    return lines


def _clean_fields(fields):
    cleaned = {}
    for key, value in fields.items():
        if value is None or value == '':
            continue
        if key in {'invoice_date', 'due_date'}:
            cleaned[key] = value.isoformat() if isinstance(value, date) else str(value)
        elif key in {
            'taxable_total',
            'cgst_total',
            'sgst_total',
            'igst_total',
            'gst_total',
            'tds_total',
            'invoice_total',
        }:
            cleaned[key] = str(money(value))
        else:
            cleaned[key] = str(value).strip()
    return cleaned
