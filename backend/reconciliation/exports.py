"""Safe CSV/XLSX/PDF export helpers for reconciliation reports."""

import csv
from io import BytesIO
from xml.sax.saxutils import escape

from django.http import HttpResponse


def _csv_safe(value):
    if isinstance(value, str) and value.lstrip().startswith(('=', '+', '-', '@')):
        import re

        if not re.fullmatch(r'-\d+\.\d{2}', value):
            return "'" + value
    return value


def _rows(rows):
    if not rows:
        return [['No rows in the selected scope']]
    header = list(rows[0].keys())
    return [header, *[[row.get(column, '') for column in header] for row in rows]]


def report_response(rows, title, fmt, filename):
    table = _rows(rows)
    if fmt == 'csv':
        response = HttpResponse(content_type='text/csv; charset=utf-8')
        response.write('\ufeff')
        writer = csv.writer(response)
        writer.writerow([title])
        writer.writerows([_csv_safe(cell) for cell in row] for row in table)
    elif fmt == 'xlsx':
        from openpyxl import Workbook
        from openpyxl.styles import Font, PatternFill

        output = BytesIO()
        workbook = Workbook()
        sheet = workbook.active
        sheet.title = 'Report'
        sheet.append([title])
        for row in table:
            sheet.append([str(cell) if hasattr(cell, 'isoformat') else cell for cell in row])
            for cell in sheet[sheet.max_row]:
                if isinstance(cell.value, str):
                    cell.data_type = 's'
                if cell.row in (2,):
                    cell.fill = PatternFill('solid', fgColor='16734A')
                    cell.font = Font(color='FFFFFF', bold=True)
        for column in sheet.columns:
            sheet.column_dimensions[column[0].column_letter].width = min(
                60, max(14, max(len(str(cell.value or '')) for cell in column) + 2)
            )
        workbook.save(output)
        response = HttpResponse(
            output.getvalue(),
            content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        )
    else:
        from reportlab.lib import colors
        from reportlab.lib.pagesizes import A4, landscape
        from reportlab.lib.styles import getSampleStyleSheet
        from reportlab.platypus import LongTable, Paragraph, SimpleDocTemplate, Spacer

        output = BytesIO()
        doc = SimpleDocTemplate(output, pagesize=landscape(A4), leftMargin=32, rightMargin=32, title=title)
        styles = getSampleStyleSheet()
        table_data = [
            [Paragraph(escape(str(cell if cell is not None else '—')), styles['BodyText']) for cell in row]
            for row in table
        ]
        pdf_table = LongTable(
            table_data,
            colWidths=[doc.width / len(table[0])] * len(table[0]),
            repeatRows=1,
            style=[
                ('VALIGN', (0, 0), (-1, -1), 'TOP'),
                ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.HexColor('#EDF5EE'), colors.white]),
            ],
        )
        doc.build([Paragraph(title, styles['Title']), pdf_table, Spacer(1, 10)])
        response = HttpResponse(output.getvalue(), content_type='application/pdf')
    response['Content-Disposition'] = f'attachment; filename="{filename}.{fmt}"'
    response['Cache-Control'] = 'private, no-store'
    return response
