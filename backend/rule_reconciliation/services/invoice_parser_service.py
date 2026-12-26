"""Conventional, deterministic PDF/Excel invoice parsing.

Uses pypdfium2 (already a project dependency), openpyxl, and optional
PdfPlumber/PyMuPDF/Tesseract when installed. Never invokes an AI/LLM service.
Extracted values are returned for human review before reconciliation.
"""

import io
import re
from contextlib import closing
from datetime import date, datetime
from decimal import Decimal

from django.utils.dateparse import parse_date

from .invoice_ocr import InvoiceOCRError, read_scanned_image
from .normalization import is_valid_gstin, money, quantity, to_decimal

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
    """Rasterize scanned PDF pages and preserve OCR column spacing."""
    file.seek(0)
    try:
        with closing(pdfium.PdfDocument(file.read())) as pdf:
            parts = []
            for page_index in range(len(pdf)):
                with closing(pdf[page_index]) as page:
                    scale = min(3, 2600 / max(page.get_size()))
                    with closing(page.render(scale=scale)) as bitmap, bitmap.to_pil() as image:
                        parts.append(read_scanned_image(image))
            return '\n'.join(parts)
    except InvoiceOCRError as exc:
        raise DocumentParseError(str(exc)) from exc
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

    lines = []
    header_text = []
    for _sheet_title, rows in header_rows:
        sheet_lines = _extract_table_lines(rows)
        for line in sheet_lines:
            line['line_no'] = len(lines) + 1
            lines.append(line)
        header_text.extend(' | '.join(row) for row in rows if not _table_headers(row))
    text = '\n'.join(header_text)
    return {'fields': {**_extract_identifiers(text), **_extract_amounts(text)}, 'lines': lines, 'warnings': warnings}


def parse_invoice_file(file):
    """Parse a PDF or XLSX upload and return structured values for human review."""
    validate_upload(file)
    name = (getattr(file, 'name', '') or '').lower()
    if name.endswith('.xlsx'):
        result = parse_excel(file)
        result['provider'] = 'deterministic-excel'
        return finalize_extraction(result)

    layout_result = extract_product_grid_pdf(file)
    if layout_result:
        return finalize_extraction(layout_result)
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
                'No text was detected in the scanned PDF. Retry with a clearer scan or enter the invoice details manually.'
            )
    lines = extract_positioned_pdf_lines(file) if provider == 'deterministic-pdf' else []
    return parse_invoice_text(text, provider=provider, warnings=warnings, lines=lines)


def parse_invoice_text(text, *, provider, warnings=None, lines=None):
    return finalize_extraction({
        'fields': {**_extract_identifiers(text), **_extract_amounts(text)},
        'lines': lines or _extract_text_lines(text),
        'warnings': list(warnings or []),
        'provider': provider,
    })


def extract_positioned_pdf_lines(file):
    """Align item cells to PDF header coordinates, including blank cells."""
    if pdfium is None:
        return []
    file.seek(0)
    lines = []
    anchors = None
    headers = None
    try:
        with pdfium.PdfDocument(file.read()) as pdf:
            for page in pdf:
                with closing(page), closing(page.get_textpage()) as text_page:
                    characters = []
                    for index in range(text_page.count_chars()):
                        char = text_page.get_text_range(index, 1)
                        if not char or char.isspace():
                            continue
                        left, bottom, right, top = text_page.get_charbox(index, loose=True)
                        characters.append(((bottom + top) / 2, left, right, char))
                    rows = []
                    for center, left, right, char in sorted(characters, reverse=True):
                        if not rows or rows[-1][0] - center > 3:
                            rows.append((center, []))
                        rows[-1][1].append((left, right, char))
                    for _, row in rows:
                        cells = []
                        for left, right, char in sorted(row):
                            gap = left - cells[-1][1] if cells else 0
                            if not cells or gap > 9:
                                cells.append([left, right, char])
                            else:
                                cell = cells[-1]
                                cell[1] = max(cell[1], right)
                                cell[2] += (' ' if gap > 1.6 else '') + char
                        words = [cell[2] for cell in cells]
                        if new_headers := _table_headers(words):
                            headers = new_headers
                            anchors = [cell[0] - 4 for cell in cells]
                            continue
                        if headers is None:
                            continue
                        if words and FOOTER_RE.match(words[0]):
                            headers = anchors = None
                            continue
                        values = [''] * len(anchors)
                        for left, _, word in cells:
                            index = max((i for i, anchor in enumerate(anchors) if anchor <= left), default=0)
                            values[index] = ' '.join(filter(None, (values[index], word)))
                        if line := _parse_table_row(headers, values):
                            line['line_no'] = len(lines) + 1
                            lines.append(line)
    except (ValueError, RuntimeError, IndexError):
        return []
    finally:
        file.seek(0)
    return lines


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
                fields = {**_extract_identifiers(text), **_extract_amounts(text)}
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
                amount = r'[\d,.]+'
                row_pattern = re.compile(
                    rf'\d+\s+(.+?)\s+(\d{{4,8}})\s+({amount})\s+([A-Za-z]+)\s+'
                    rf'({amount})\s+({amount})\s+({amount}%)\s+({amount})\s+({amount}%)\s+({amount})\s+({amount})'
                )
                for match in re.finditer(r'(?m)^(\d+)\s+[^\r\n]+', text):
                    count = tp.count_rects(match.start(1), len(match.group(1)))
                    if not count:
                        continue
                    left, bottom, right, top = tp.get_rect(0)
                    y = (bottom + top) / 2 / sy
                    if not (79 <= left / sx < 94 and 285 < y < 500):
                        continue
                    row = row_pattern.fullmatch(match.group().strip())
                    if row:
                        values = row.groups()
                    else:
                        cells = [box(a, y - 5, b, y + 5).splitlines() for a, b in zip(columns, columns[1:])]
                        values = [cell[0].strip() if cell else '' for cell in cells]
                    description, hsn, qty, unit, rate, taxable, cr, ca, sr, sa, _total = values
                    if not description or not re.fullmatch(r'\d{4,8}', hsn) or not re.fullmatch(r'[\d,.]+', qty):
                        continue
                    def numeric(value):
                        return str(to_decimal(value.replace('%', '')))
                    lines.append({
                        'line_no': len(lines) + 1, 'description': description, 'hsn_sac': hsn,
                        'quantity': numeric(qty), 'uom': unit, 'rate': numeric(rate),
                        'taxable_value': numeric(taxable), 'cgst_rate': numeric(cr), 'cgst_amount': numeric(ca),
                        'sgst_rate': numeric(sr), 'sgst_amount': numeric(sa),
                        'gst_rate': str(to_decimal(numeric(cr)) + to_decimal(numeric(sr))),
                        'gst_amount': str(money(to_decimal(numeric(ca)) + to_decimal(numeric(sa)))),
                    })
                    value = to_decimal(_total, default=None)
                    if value is not None:
                        lines[-1]['printed_line_total'] = str(money(value))
                    reference = re.search(r'\(([A-Za-z0-9]{6,30})\)', box(94, y - 22, 218, y - 8))
                    if reference:
                        lines[-1]['item_code'] = reference.group(1)
                if not lines:
                    return None
                taxable_sum = sum((to_decimal(line['taxable_value']) for line in lines), Decimal('0'))
                cgst_sum = sum((to_decimal(line['cgst_amount']) for line in lines), Decimal('0'))
                sgst_sum = sum((to_decimal(line['sgst_amount']) for line in lines), Decimal('0'))
                fields.setdefault('taxable_total', money(taxable_sum))
                fields.setdefault('cgst_total', money(cgst_sum))
                fields.setdefault('sgst_total', money(sgst_sum))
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
                        printed = re.search(r'[\d,]+(?:\.\d+)?', box(483, bottom / sy - 4, 550, top / sy + 4))
                        if printed:
                            fields[key] = printed.group()
                return {'fields': fields, 'lines': lines, 'warnings': warnings, 'provider': 'deterministic-pdf-grid'}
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


def finalize_extraction(result):
    """Keep what was printed distinct from Decimal calculations and review flags."""
    fields = result['fields']
    lines = result['lines']
    warnings = result['warnings']
    needs_review = False

    def declared(key):
        return to_decimal(fields.get(key), default=None)

    def line_sum(key):
        values = [to_decimal(line.get(key), default=None) for line in lines]
        return money(sum(value for value in values if value is not None)) if any(value is not None for value in values) else None

    def compare(label, printed, calculated):
        nonlocal needs_review
        if printed is not None and calculated is not None and abs(printed - calculated) > Decimal('0.02'):
            needs_review = True
            warnings.append(f'{label}: printed {money(printed)} differs from calculated {money(calculated)}. Review the source.')

    line_taxable = line_sum('taxable_value')
    line_tax = line_sum('gst_amount')
    line_tds = line_sum('tds_amount')
    for line in lines:
        taxable_value = to_decimal(line.get('taxable_value'), default=None)
        qty = to_decimal(line.get('quantity'), default=None)
        rate = to_decimal(line.get('rate'), default=None)
        if qty is not None and rate is not None:
            expected = money(qty * rate - to_decimal(line.get('discount_amount')))
            compare(f'Line {line["line_no"]} taxable amount', taxable_value, expected)
        gst_rate = to_decimal(line.get('gst_rate'), default=None)
        gst_amount = to_decimal(line.get('gst_amount'), default=None)
        component_rates = [to_decimal(line.get(f'{key}_rate'), default=None) for key in ('cgst', 'sgst', 'igst')]
        if taxable_value is not None and any(value is not None for value in component_rates):
            expected_gst = sum(money(taxable_value * (rate or Decimal(0)) / Decimal(100)) for rate in component_rates)
            compare(f'Line {line["line_no"]} GST', gst_amount, expected_gst)
        elif taxable_value is not None and gst_rate is not None:
            compare(f'Line {line["line_no"]} GST', gst_amount, money(taxable_value * gst_rate / Decimal(100)))
    printed_taxable = declared('printed_taxable_total')
    if printed_taxable is None:
        printed_taxable = declared('taxable_total')
    if printed_taxable is not None:
        fields['printed_taxable_total'] = money(printed_taxable)
    compare('Taxable total', printed_taxable, line_taxable)
    if declared('taxable_total') is None:
        taxable = declared('subtotal')
        if line_taxable is not None:
            taxable = line_taxable
        if taxable is not None:
            fields['taxable_total'] = taxable

    header_components = [declared(key) for key in ('cgst_total', 'sgst_total', 'igst_total')]
    component_sum = money(sum(value for value in header_components if value is not None)) if any(value is not None for value in header_components) else None
    printed_gst = declared('gst_total')
    compare('GST total vs printed components', printed_gst, component_sum)
    header_gst = printed_gst if printed_gst is not None else component_sum
    if header_gst is not None and lines and all('gst_amount' in line for line in lines):
        compare('GST total vs line GST', header_gst, line_tax)
    if printed_gst is None and (header_gst is not None or line_tax is not None):
        fields['gst_total'] = header_gst if header_gst is not None else line_tax
    for component in ('cgst', 'sgst', 'igst'):
        if f'{component}_total' not in fields and (value := line_sum(f'{component}_amount')) is not None:
            fields[f'{component}_total'] = value
    if declared('tds_total') is None and line_tds is not None:
        fields['tds_total'] = line_tds
    elif line_tds is not None:
        compare('TDS total vs line deductions', declared('tds_total'), line_tds)

    taxable = declared('taxable_total')
    gst = declared('gst_total') or Decimal(0)
    tds = declared('tds_total') or Decimal(0)
    payable = declared('payable_total')
    printed_total = declared('printed_invoice_total')
    if printed_total is None:
        printed_total = declared('invoice_total')
    if printed_total is not None:
        fields['printed_invoice_total'] = money(printed_total)
    if payable is not None:
        fields['printed_payable_total'] = money(payable)
    if taxable is not None:
        base_gross = money(taxable + gst)
        base_payable = money(base_gross - tds)
        # These adjustments are evidence, not a new payable posting. Their
        # inclusion in the printed base must be confirmed before matching.
        adjustments = {
            key: value for key in ('discount_total', 'freight_total', 'other_charges_total', 'cess_total', 'round_off')
            if (value := declared(key))
        }
        if adjustments:
            needs_review = True
            warnings.append('The invoice contains discounts, charges, cess or rounding. Verify which adjustments are already included in the taxable value and payable.')
        if payable is not None:
            compare('Net payable', payable, money(base_payable + adjustments.get('round_off', Decimal(0))))
            if not adjustments and printed_total is not None and printed_total != payable:
                compare('Invoice total before withholding', printed_total, base_gross)
        elif printed_total is not None and not adjustments:
            # A gross invoice total before withholding is valid when it is
            # consistent with the source GST and TDS, as is a net total.
            if abs(printed_total - base_gross) > Decimal('0.02'):
                compare('Invoice total', printed_total, base_payable)
        fields['invoice_total'] = base_payable if payable is None and printed_total is None else (payable if payable is not None else printed_total)
        result['calculations'] = {
            'taxable_total': str(money(taxable)), 'gst_total': str(money(gst)),
            'tds_total': str(money(tds)), 'gross_total': str(base_gross),
            'net_payable': str(base_payable),
            'net_payable_after_round_off': str(money(base_payable + adjustments.get('round_off', Decimal(0)))),
            'line_taxable_total': str(line_taxable) if line_taxable is not None else None,
            'line_gst_total': str(line_tax) if line_tax is not None else None,
            'adjustments': {key: str(money(value)) for key, value in adjustments.items()},
        }
    elif payable is not None:
        fields['invoice_total'] = payable
    if not lines:
        warnings.append('No structured line items detected; review the source and enter its line items.')
        if result['provider'] == 'deterministic-ocr':
            needs_review = True
    result['requires_totals_review'] = needs_review
    result['fields'] = _clean_fields(fields)
    return _json_safe_result(result)


DATE_PATTERN = r'\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{1,2}[ -][A-Za-z]{3,9}[ -]\d{4}'
LABEL_DATE_RE = re.compile(rf'\b(?:invoice date|bill date|date of invoice|inv\.? date)\s*[:| -]*\s*({DATE_PATTERN})', re.I)
DUE_DATE_RE = re.compile(rf'\b(?:due date|payment due)\s*[:| -]*\s*({DATE_PATTERN})', re.I)
INVOICE_NO_RE = re.compile(r'\b(?:tax invoice|invoice|inv\.?|bill)[ _]*(?:no\.?|number|#)\s*[:|# -]*\s*([A-Za-z0-9][A-Za-z0-9\-_/]{0,99})', re.I)
PO_NO_RE = re.compile(r'\b(?:purchase order|p\.?\s*o\.?)[ _]*(?:no\.?|number|#)\s*[:|# -]*\s*([A-Za-z0-9][A-Za-z0-9\-_/]{0,99})', re.I)
GSTIN_TOKEN = re.compile(r'(?<![A-Z0-9])([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z])(?![A-Z0-9])')
NUMBER = r'(?:\(\s*[\d,]+(?:\.\d+)?\s*\)|[+−-]?(?:\d[\d,]*(?:\.\d+)?|\.\d+))'
AMOUNT_LABELS = (
    ('payable_total', r'(?:net|amount|balance|total)\s+(?:amount\s+)?(?:payable|due)|payable amount'),
    ('invoice_total', r'(?:grand|invoice|bill)\s+total|total\s+amount(?:\s+(?:with|including|incl\.?|after)\s+(?:gst|tax))?|net total'),
    ('taxable_total', r'(?:total\s+)?(?:taxable|assessable)\s+(?:value|amount|total)'),
    ('subtotal', r'sub[ -]?total|total before tax'),
    ('cgst_total', r'(?:total\s+)?cgst(?:\s+(?:amount|total|amt\.?))?'),
    ('sgst_total', r'(?:total\s+)?(?:sgst|utgst)(?:\s+(?:amount|total|amt\.?))?'),
    ('igst_total', r'(?:total\s+)?igst(?:\s+(?:amount|total|amt\.?))?'),
    ('gst_total', r'total\s+(?:gst|tax)|gst(?:\s+(?:amount|total|amt\.?))?'),
    ('tds_total', r'(?:total\s+)?tds(?:\s+(?:amount|total|amt\.?))?'),
    ('discount_total', r'(?:total\s+)?discount(?:\s+(?:amount|total))?'),
    ('freight_total', r'freight(?:\s+charges?)?|shipping(?:\s+charges?)?|delivery charges?'),
    ('other_charges_total', r'other charges?|packing(?:\s+charges?)?|handling(?:\s+charges?)?'),
    ('cess_total', r'(?:total\s+)?cess(?:\s+(?:amount|total))?'),
    ('round_off', r'round\s*[- ]?\s*(?:off|ing)(?:\s+amount)?'),
)
AMOUNT_LABEL_RE = re.compile(
    r'^\s*(?:\|\s*)?(?:(?P<direction>add|less)\s*[:| -]*\s*)?(?:'
    + '|'.join(f'(?P<{key}>{pattern})' for key, pattern in AMOUNT_LABELS)
    + r')(?=\s|[:|=]|$)', re.I,
)
NUMBER_RE = re.compile(NUMBER)
PERCENT_RE = re.compile(rf'{NUMBER}\s*%')
FOOTER_RE = re.compile(r'^\s*(?:sub[ -]?total|total|grand total|invoice total|net (?:total|payable)|amount (?:in words|due)|balance due|terms(?: and conditions)?|bank details)\b', re.I)


def _parse_date(value):
    if not value:
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    text = str(value).strip()
    formats = ('%d-%m-%Y', '%d/%m/%Y', '%d.%m.%Y', '%Y-%m-%d', '%Y/%m/%d', '%d-%m-%y', '%d/%m/%y', '%d.%m.%y', '%d %b %Y', '%d %B %Y', '%d-%b-%Y', '%d-%B-%Y')
    for fmt in formats:
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    try:
        return parse_date(text)
    except ValueError:
        return None


def _extract_identifiers(text):
    fields = {}
    for field, pattern in (
        ('invoice_number', INVOICE_NO_RE), ('po_number', PO_NO_RE),
        ('invoice_date', LABEL_DATE_RE), ('due_date', DUE_DATE_RE),
    ):
        match = pattern.search(text)
        if match:
            fields[field] = _parse_date(match[1]) if field.endswith('_date') else match[1].strip()

    party = None
    unlabelled = []
    for raw in text.splitlines():
        line = raw.strip().strip('|').strip()
        if not line:
            continue
        gstin = GSTIN_TOKEN.search(line.upper())
        explicit_gstin = re.match(r'^(supplier|vendor|seller|buyer|customer|recipient)\s+(?:gstin|gst no)', line, re.I)
        if explicit_gstin and gstin:
            key = 'buyer' if explicit_gstin[1].lower() in {'buyer', 'customer', 'recipient'} else 'supplier'
            fields.setdefault(f'{key}_gstin', gstin[1])
            continue

        label = re.match(
            r'^(?P<party>supplier|vendor|seller|sold\s+by|bill(?:ed)?\s+from|from|buyer|customer|recipient|bill(?:ed)?\s+to)'
            r'(?:\s+name)?\s*(?:[:|]\s*|$)(?P<name>.*)$', line, re.I,
        )
        if label:
            party = 'buyer' if label['party'].lower().startswith(('buyer', 'customer', 'recipient')) or label['party'].lower().endswith('to') else 'supplier'
            candidate = label['name'].strip(' |:-')
            if candidate and not gstin:
                fields.setdefault(f'{party}_name', candidate[:200])
        elif re.match(r'^(?:invoice|purchase order|p\.?o\.? |date|due date|ship(?:ping)? to|place of supply|hsn|qty|description)\b', line, re.I) or AMOUNT_LABEL_RE.match(line):
            party = None
        elif re.match(r'^(?:supplier|vendor|seller|buyer|customer|recipient)\s+address\b', line, re.I):
            label, *values = re.split(r'[:|]', line, maxsplit=1)
            if values:
                key = label.split()[0]
                role = 'buyer' if key.lower() in {'buyer', 'customer', 'recipient'} else 'supplier'
                fields.setdefault(f'{role}_address', values[0].strip(' |:-'))
        elif party and not gstin and re.search(r'[A-Za-z]', line) and not re.match(r'^(?:gst|mobile|phone|email|pan|state code)', line, re.I):
            name_key = f'{party}_name'
            address_key = f'{party}_address'
            if name_key not in fields:
                fields[name_key] = line[:200]
            else:
                fields[address_key] = '\n'.join(filter(None, (fields.get(address_key), line)))
        if gstin:
            if party:
                fields.setdefault(f'{party}_gstin', gstin[1])
            else:
                unlabelled.append(gstin[1])
    # Keep the original unlabelled supplier fallback without assigning a buyer's known GSTIN to the supplier.
    if 'supplier_gstin' not in fields:
        candidate = next((value for value in unlabelled if value != fields.get('buyer_gstin')), None)
        if candidate:
            fields['supplier_gstin'] = candidate
    return fields


def _extract_amounts(text):
    fields = {}
    for line in text.splitlines():
        cells = re.split(r'\s{2,}|\|', line.strip())
        starts = [index for index, cell in enumerate(cells) if AMOUNT_LABEL_RE.match(cell)]
        if not starts or starts[0] != 0:
            continue
        for start, end in zip(starts, [*starts[1:], len(cells)]):
            segment = ' '.join(cells[start:end])
            match = AMOUNT_LABEL_RE.match(segment)
            key = next(name for name, _ in AMOUNT_LABELS if match[name] is not None)
            values = NUMBER_RE.findall(PERCENT_RE.sub('', segment[match.end():]))
            if not values:
                continue
            value = to_decimal(values[-1], default=None)
            if value is not None:
                if key == 'round_off' and (match['direction'] or '').lower() == 'less':
                    value = -abs(value)
                fields[key] = money(value)
    return fields


def _header(value):
    text = str(value or '').casefold().strip()
    return ' '.join(re.sub(r'[^\w%]+', ' ', text.replace('_', ' ')).split())


def _table_headers(row):
    headers = [_header(cell) for cell in row]
    return headers if (
        any(cell in {'qty', 'quantity', 'qty unit', 'quantity unit', 'qty uom', 'quantity uom'} for cell in headers)
        and any(cell in {'rate', 'price', 'unit price', 'unit rate', 'rate per unit'} for cell in headers)
    ) else None


def _parse_table_row(headers, row):
    if not row or FOOTER_RE.match(next((str(cell).strip() for cell in row if cell), '')):
        return None

    def pick(*names):
        for name in names:
            for header, value in zip(headers, row):
                if header == name and value is not None and str(value).strip():
                    return str(value).strip()
        return ''

    description = pick('description', 'description of goods', 'name of the product', 'product name', 'item name', 'particulars', 'product', 'item', 'service description')
    qty_cell = pick('qty', 'quantity', 'qty unit', 'quantity unit', 'qty uom', 'quantity uom')
    qty_match = re.fullmatch(rf'({NUMBER})(?:\s+([A-Za-z][\w./ -]{{0,28}}))?', qty_cell)
    qty = to_decimal(qty_match[1], default=None) if qty_match else None
    rate = to_decimal(pick('unit rate', 'unit price', 'rate per unit', 'rate', 'price'), default=None)
    if qty is None or rate is None or not (description or pick('sku', 'item code', 'hsn sac', 'hsn', 'sac')):
        return None

    def numeric(*names):
        return to_decimal(pick(*names).rstrip('%').strip(), default=None)

    taxable = numeric('taxable', 'taxable value', 'taxable amount', 'assessable value', 'assessable amount', 'line subtotal')
    discount_cell = pick('discount')
    discount = numeric('discount amount', 'discount amt')
    discount_rate = numeric('discount %', 'discount rate')
    if discount_cell.endswith('%') and discount_rate is None:
        discount_rate = to_decimal(discount_cell[:-1], default=None)
    elif discount is None:
        discount = to_decimal(discount_cell, default=None)
    if discount is None and discount_rate is not None:
        discount = money(qty * rate * discount_rate / Decimal(100))
    if taxable is None:
        taxable = money(qty * rate - (discount or Decimal(0)))
    line = {
        'item_code': pick('sku', 'item code', 'product code', 'code'),
        'description': description or pick('sku', 'item code', 'hsn sac', 'hsn', 'sac'),
        'hsn_sac': pick('hsn sac', 'hsn', 'sac', 'hsn code', 'sac code'),
        'uom': pick('uom', 'unit', 'units', 'unit of measure') or (qty_match[2] or ''),
        'quantity': quantity(qty),
        'rate': rate,
        'taxable_value': money(taxable),
    }
    if discount is not None:
        line['discount_amount'] = money(discount)
    for component in ('cgst', 'sgst', 'igst', 'tds', 'cess'):
        tax_rate = numeric(f'{component} %', f'{component} rate', f'{component} rate %')
        generic = pick(component)
        amount = numeric(f'{component} amount', f'{component} amt')
        if generic.endswith('%') and tax_rate is None:
            tax_rate = to_decimal(generic[:-1], default=None)
        elif amount is None:
            amount = to_decimal(generic, default=None)
        if tax_rate is not None:
            line[f'{component}_rate'] = tax_rate
            if amount is None:
                amount = money(taxable * tax_rate / Decimal(100))
        if amount is not None:
            line[f'{component}_amount'] = money(amount)
    rate_total = numeric('gst %', 'gst rate', 'gst rate %', 'tax %', 'tax rate')
    generic_gst = pick('gst')
    reported_gst = numeric('gst amount', 'gst amt', 'tax amount')
    if generic_gst.endswith('%') and rate_total is None:
        rate_total = to_decimal(generic_gst[:-1], default=None)
    elif reported_gst is None:
        reported_gst = to_decimal(generic_gst, default=None)
    component_rates = [line[f'{kind}_rate'] for kind in ('cgst', 'sgst', 'igst') if f'{kind}_rate' in line]
    component_amounts = [line[f'{kind}_amount'] for kind in ('cgst', 'sgst', 'igst') if f'{kind}_amount' in line]
    if rate_total is not None or component_rates:
        line['gst_rate'] = rate_total if rate_total is not None else sum(component_rates)
    if reported_gst is not None:
        line['gst_amount'] = money(reported_gst)
    elif component_amounts:
        line['gst_amount'] = money(sum(component_amounts))
    elif rate_total is not None:
        line['gst_amount'] = money(taxable * rate_total / Decimal(100))
    gross = numeric('line total', 'total amount', 'gross amount', 'total with tax', 'amount', 'total')
    if gross is not None:
        line['printed_line_total'] = money(gross)
    return line


def _extract_table_lines(rows):
    lines = []
    headers = None
    for row in rows:
        if header := _table_headers(row):
            headers = header
            continue
        if not headers:
            continue
        first_value = next((str(cell).strip() for cell in row if cell), '')
        if FOOTER_RE.match(first_value):
            headers = None
            continue
        if line := _parse_table_row(headers, row):
            line['line_no'] = len(lines) + 1
            lines.append(line)
    return lines


def _extract_text_lines(text):
    """Only accept numeric rows under an identifiable item table header."""
    return _extract_table_lines(
        re.split(r'\s{2,}|\t|\s*\|\s*', raw.strip()) for raw in text.splitlines() if raw.strip()
    )


def _clean_fields(fields):
    return {
        key: value.isoformat() if isinstance(value, date) else str(value).strip()
        for key, value in fields.items() if value is not None and value != ''
    }
