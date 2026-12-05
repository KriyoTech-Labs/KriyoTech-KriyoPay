import csv
from io import BytesIO
from xml.sax.saxutils import escape

from django.http import HttpResponse


def report_tables(data):
    branch = data["branch"]["name"] if data["branch"] else "All authorized branches"
    comparison = data["previous"]
    metadata = [
        ("Organization", data["organization"]), ("Branch", branch), ("Role", data["role"]),
        ("Reporting period", f'{data["start"]} to {data["end"]}'),
        ("Comparison", f'{comparison["start"]} to {comparison["end"]}' if comparison else "Off"),
        ("Currency", data["currency"]), ("Timezone", data["timezone"]), ("Generated", data["as_of"]),
        ("Granularity", data["granularity"]),
    ]
    if data["dimension"]["value"]:
        metadata.append(("Business filter", f'{data["dimension"]["id"]}: {data["dimension"]["label"]}'))
    metrics = [("Section", "Metric", "Value", "Previous", "Definition")]
    timeline = [("Section", "Metric", "Bucket start", "Value")]
    categories = [("Section", "Distribution", "Category", "Count")]
    for section in data["sections"]:
        for metric in section["metrics"]:
            label = metric["label"] + (" (current)" if metric.get("snapshot") else "")
            current = f'{metric["value"]}%' if metric["unit"] == "percent" and metric["value"] is not None else metric["value"]
            metrics.append((section["label"], label, current, metric["previous"], metric["definition"]))
            if metric["records"]:
                timeline.extend((section["label"], label, point["date"], point["value"]) for point in metric["points"])
        breakdown = section["breakdown"]
        if breakdown:
            categories.extend((section["label"], breakdown["title"], item["label"], item["value"])
                              for item in breakdown["items"])
    actions = [("Severity", "Record", "Reason", "Date", "Record link")]
    actions.extend((row["severity"], row["title"], row["reason"], row["date"], row["href"]) for row in data["alerts"])
    tables = {"Report": metadata, "KPIs": metrics, "Timeline": timeline, "Distributions": categories, "Action center": actions}
    if data["recent"]:
        tables["Recent journal entries"] = [
            ("Entry", "Date", "Status", "Debits in scope", "Record link"),
            *((record["label"], record["date"], record["status"], record["amount"], record["href"]) for record in data["recent"]),
        ]
    if data["comparisons"]:
        tables["Comparisons"] = [
            ("Analysis", "Category", "Metric", "Value"),
            *((group["title"], row["label"], label, value) for group in data["comparisons"].values()
              for row in group["rows"] for label, value in row["values"].items()),
        ]
    if data["aging"]:
        aging = data["aging"]
        tables["Current aging"] = [
            ("Age", *aging["series"]),
            *((label, *(values[index] for values in aging["series"].values())) for index, label in enumerate(aging["labels"])),
        ]
    if data["calendar"]:
        tables["Daily activity"] = [
            ("Activity", "Date", "Records"),
            *((data["calendar"]["title"], point["date"], point["count"]) for point in data["calendar"]["days"]),
        ]
    forecast = data["forecast"]
    if forecast:
        tables["Forecast"] = [
            ("Period", "Estimated trips", "Observed-error range", "Backtest average error"),
            (f'{forecast["start"]} to {forecast["end"]}', forecast["estimate"],
             f'{forecast["low"]} to {forecast["high"]}', forecast["mae"]),
        ]
        tables["Forecast history"] = [("Week beginning", "Observed deliveries"),
                                      *((row["start"], row["actual"]) for row in forecast["history"])]
    if data["financial_forecasts"]:
        tables["Ledger forecasts"] = [
            ("Metric", "Forecast period", "Estimate", "Observed-error range", "Backtest average error"),
            *((row["title"], f'{row["start"]} to {row["end"]}', row["estimate"], f'{row["low"]} to {row["high"]}', row["mae"])
              for row in data["financial_forecasts"]),
        ]
    return tables


def csv_cell(value):
    if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
        # Preserve signed decimal amounts stored as strings by the analytics contract.
        import re
        if not re.fullmatch(r"-\d+\.\d{2}", value):
            return "'" + value
    return value


def export_response(data, kind):
    tables = report_tables(data)
    if kind == "csv":
        response = HttpResponse(content_type="text/csv; charset=utf-8")
        response.write("\ufeff")
        writer = csv.writer(response)
        for name, rows in tables.items():
            writer.writerow([name])
            writer.writerows([csv_cell(cell) for cell in row] for row in rows)
            writer.writerow([])
    elif kind == "xlsx":
        from openpyxl import Workbook
        from openpyxl.styles import Font, PatternFill

        output = BytesIO()
        workbook = Workbook()
        workbook.remove(workbook.active)
        for name, rows in tables.items():
            sheet = workbook.create_sheet(name)
            sheet.freeze_panes = "A2"
            for row in rows:
                sheet.append([str(cell) if hasattr(cell, "isoformat") else cell for cell in row])
                for cell in sheet[sheet.max_row]:
                    if isinstance(cell.value, str):
                        cell.data_type = "s"
                    if cell.row == 1:
                        cell.fill = PatternFill("solid", fgColor="16734A")
                        cell.font = Font(color="FFFFFF", bold=True)
            for column in sheet.columns:
                sheet.column_dimensions[column[0].column_letter].width = min(
                    62, max(16, max(len(str(cell.value or "")) for cell in column) + 2)
                )
        workbook.save(output)
        response = HttpResponse(output.getvalue(), content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    else:
        from reportlab.lib import colors
        from reportlab.lib.pagesizes import A4, landscape
        from reportlab.lib.styles import getSampleStyleSheet
        from reportlab.platypus import LongTable, Paragraph, SimpleDocTemplate, Spacer

        output = BytesIO()
        doc = SimpleDocTemplate(output, pagesize=landscape(A4), leftMargin=32, rightMargin=32,
                                title="KriyoConnect analytics")
        styles = getSampleStyleSheet()
        story = [Paragraph("KriyoConnect analytics", styles["Title"])]
        for name, rows in tables.items():
            if name != "Report" and len(rows) == 1:
                continue
            widths = {"Report": [0.24, 0.76], "KPIs": [0.15, 0.20, 0.13, 0.13, 0.39]}.get(
                name, [1 / len(rows[0])] * len(rows[0]))
            table = LongTable(
                [[Paragraph(escape(str(cell if cell is not None else "—")), styles["BodyText"]) for cell in row] for row in rows],
                colWidths=[doc.width * fraction for fraction in widths], repeatRows=0 if name == "Report" else 1,
                style=[("VALIGN", (0, 0), (-1, -1), "TOP"),
                       ("ROWBACKGROUNDS", (0, 0), (-1, -1), [colors.HexColor("#EDF5EE"), colors.white])],
            )
            story.extend([Paragraph(escape(name), styles["Heading2"]), table, Spacer(1, 10)])
        doc.build(story)
        response = HttpResponse(output.getvalue(), content_type="application/pdf")
    response["Content-Disposition"] = f'attachment; filename="kriyoconnect-analytics-{data["start"]}-{data["end"]}.{kind}"'
    return response
