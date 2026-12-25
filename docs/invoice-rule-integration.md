# Invoice rule integration

The existing Invoices & Billing workspace uses the deterministic invoice parser and matching rules.

1. Open **Invoices & Billing → Supplier invoices** and upload a document.
2. Review extracted fields and lines in the existing invoice review form.
3. Run matching to check the supplier, invoice identity, PO, GRN, tax, amounts and duplicates.
4. Review the latest checks in the invoice form and use the existing exceptions and approval workflows.

Matching tolerances are available under **Invoices & Billing → Matching rules**. Existing rule runs and audit records remain in the database.

## Extraction

Invoice extraction defaults to `INVOICE_EXTRACTION_PROVIDER=rules`. Set it to `manual` for manual entry. Other invoice provider values use local rules, and queued AI extraction jobs are disabled. The general `EXTRACTION_PROVIDER` setting continues to serve other document workflows.

Local rules run after the upload transaction commits. Extracted invoices remain in review until a user saves reviewed fields. Saving then follows the existing matching and approval workflow. The parser name and warnings are stored in the extraction result.

Rules support text PDFs and XLSX files. Scanned PDFs and images require Tesseract and the Python OCR dependencies. When a printed total conflicts with the header arithmetic, the extraction record retains the printed value and the review form displays the calculated total with a warning.

Run the Django migrations for the rule reconciliation app if they have not already been applied. The existing Celery worker and broker are required for queued extraction.
