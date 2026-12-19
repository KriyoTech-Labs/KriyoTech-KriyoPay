# Invoice Reconciliation: Gaps and Improvements Analysis

## Executive Summary

This analysis identifies gaps and opportunities for improvement in the Invoice Reconciliation flow within the KriyoTech-CollectFlow platform. The reconciliation involves ensuring invoice financial totals (`taxable_total + gst_total - tds_total`) match `invoice_total` before ERP export and payment processing.

---

## Current Reconciliation Flow

### 1. Invoice Model Fields

The `Invoice` model (`backend/invoices/models.py`) stores four key financial fields:

- `taxable_total` - The taxable amount (DecimalField, default=0)
- `gst_total` - The GST amount (DecimalField, default=0)
- `tds_total` - The TDS (Tax Deducted at Source) amount (DecimalField, default=0)
- `invoice_total` - The total invoice amount (DecimalField, default=0)

### 2. Automation Workflow Check

In `backend/invoices/automation.py` (lines 198-208), during the `advance_workflow` function:

```python
line_total = sum((line.taxable_value + line.gst_amount - line.tds_amount for line in lines), Decimal('0'))
if abs(line_total - invoice.invoice_total) > Decimal('0.02') or any(
    abs(line.quantity * line.rate - line.taxable_value) > Decimal('0.02')
    or abs(line.taxable_value * line.gst_rate / 100 - line.gst_amount) > Decimal('0.02')
    for line in lines
):
    return _state(invoice, 'NEEDS_ATTENTION', 'Invoice totals or tax calculations differ from the line items. Review discounts, rounding and taxes.')
```

- Uses **0.02 tolerance** for comparing line total vs invoice total
- Also validates individual line item calculations (quantity*rate vs taxable_value, taxable_value*gst_rate vs gst_amount)

### 3. ERP Export Reconciliation Check

In `backend/erp/views.py` (lines 350-357), before exporting an invoice to ERP:

```python
if resource == 'invoices':
    if (
        local.status != 'PAYMENT_READY'
        or local.exceptions.filter(blocking=True).exclude(status__in=['RESOLVED', 'OVERRIDDEN']).exists()
    ):
        raise ERPError('Only payment-ready invoices without blocking exceptions can be prepared.')
    if local.taxable_total + local.gst_total - local.tds_total != local.invoice_total:
        raise ERPError('Invoice totals must reconcile before ERP export.')
```

- **No tolerance** - requires exact match: `taxable_total + gst_total - tds_total == invoice_total`
- Also checks for blocking exceptions

### 4. Invoice Status Progression

Invoices progress through statuses: `UPLOADED` → `EXTRACTING` → `REVIEW_REQUIRED` → `MATCHED` → `APPROVAL_PENDING`/`APPROVED` → `PAYMENT_READY` → `EXPORTED`

The `PAYMENT_READY` status is set when:

- Invoice number, date, and positive total are valid
- Line items exist and are valid
- Vendor is approved and matched (via GSTIN)
- Matching exceptions are resolved
- GL coding and duplicate detection are complete
- Approval workflow is submitted

---

## identified Gaps and Improvements

### Gap 1: Inconsistent Tolerance Between Automation and ERP Export

**Problem**:

- Automation workflow allows 0.02 tolerance: `abs(line_total - invoice.invoice_total) > Decimal('0.02')`
- ERP export requires exact match: `local.taxable_total + local.gst_total - local.tds_total != local.invoice_total`

**Impact**:

- Invoices that pass the automation workflow may fail during ERP export
- Conversely, invoices manually adjusted to match exactly may fail the automation tolerance check
- Creates confusion about which check is "correct"

**Recommendation**:

- Align both checks to use the same tolerance (0.02 or document why they differ)
- Consider making the ERP export check also use tolerance for practical flexibility
- Add a configuration setting for the reconciliation tolerance

### Gap 2: No Automatic Reconciliation Validation on Invoice Save

**Problem**:

- The four financial fields (`taxable_total`, `gst_total`, `tds_total`, `invoice_total`) are stored independently
- No model validation or signal ensures `taxable_total + gst_total - tds_total == invoice_total`
- Discrepancies can go undetected until ERP export attempt

**Impact**:

- Data integrity issues may remain hidden
- Harder to debug reconciliation failures late in the workflow

**Recommendation**:

- Add a `clean()` method or Django signal that validates the reconciliation equation
- Provide a management command `python manage.py check_invoice_reconciliation` to identify problematic invoices
- Add a `reconciliation_status` field to track reconciliation state

### Gap 3: No Reconciliation Feedback/Dashboard

**Problem**:

- When totals don't match, users receive generic errors:
  - "Invoice totals must reconcile before ERP export."
  - "Invoice totals or tax calculations differ from the line items. Review discounts, rounding and taxes."
- No dashboard showing which invoices have reconciliation issues
- No guidance on which field to adjust to fix the discrepancy

**Impact**:

- Users cannot quickly identify and fix reconciliation problems
- Increased support overhead for reconciliation-related issues

**Recommendation**:

- Add an API endpoint `GET /api/v1/invoices/reconciliation-status/` that returns reconciliation health for all invoices
- Add a dashboard view showing reconciliation status per invoice
- Include specific feedback in error messages (e.g., "taxable_total differs by X, gst_total differs by Y")

### Gap 4: ERP Reconciliation Note Requirements

**Problem**:

- `RecordReconcile` view (`backend/erp/views.py` lines 510-541) requires both `external_id` and `note`:

```python
if (
    record.direction != 'OUTBOUND'
    or record.status not in {'UNKNOWN', 'SENDING', 'NEEDS_REVIEW'}
    or not external_id
    or len(external_id) > 200
    or not note
):
    raise ERPError('Supply the verified remote ID and reconciliation note for an unresolved outbound record.')
```

- No validation on note content/meaningfulness
- No help text guiding users on what should be in the note

**Impact**:

- Users may provide meaningless notes just to satisfy the requirement
- Audit trail quality suffers if notes are not useful

**Recommendation**:

- Add validation that note has minimum length (e.g., 10 characters)
- Add help text/placeholder guiding users on note content
- Add note category/type field (e.g., "MANUAL_ADJUSTMENT", "THREE_WAY_MATCH", "DISCREPANCY_RESOLVED")

### Gap 5: Financial Lock Prevents Reconciliation Corrections

**Problem**:

- When invoice status changes to `APPROVED`, `PAYMENT_READY`, or `EXPORTED`, `financial_locked_at` is automatically set (models.py lines 93-97)
- No mechanism to unlock for reconciliation corrections
- The only workaround is to set `financial_locked_at=None` via database directly (test-only)

**Impact**:

- If reconciliation issues are discovered after financial locking, users cannot fix them
- Creates a "dead end" where problematic invoices must be manually intervened

**Recommendation**:

- Add an API endpoint to reset `financial_locked_at` for approved users (Owner/Finance)
- Add a "Reopen for Reconciliation" action in the UI
- Document the unlock process and requirements

### Gap 6: No Reconciliation Audit Trail

**Problem**:

- No tracking of when invoice totals were last reconciled
- No audit log of reconciliation attempts, discrepancies found, or corrections made
- The `AuditLog` model exists but is not used for reconciliation tracking

**Impact**:

- Inability to answer "when was this invoice last checked for reconciliation?"
- No accountability for reconciliation actions
- Harder to track recurring reconciliation issues

**Recommendation**:

- Add `reconciled_at` field to Invoice model
- Add audit log entries when reconciliation is checked/attempted/completed
- Add reconciliation notes/results to automation state

### Gap 7: Separate Reconciliation Domains Without Cross-References

**Problem**:

- **Internal invoice total reconciliation**: `taxable_total + gst_total - tds_total == invoice_total`
- **Bank reconciliation**: Matching bank statements to invoices/payments (phase3 module)
- **GST reconciliation**: GST return filing (fleet module, `gst_reconciliation.py`)
- **TDS reconciliation**: Tax deduction verification (fleet module, `tds_automation.py`)
- These domains are currently siloed with no cross-referencing

**Impact**:

- Duplicate data entry across reconciliation domains
- Inconsistent reconciliation states
- Missing holistic view of financial health

**Recommendation**:

- Create a unified reconciliation reference linking invoice internal reconciliation to bank/GST/TDS reconciliations
- Add foreign key from Payment/Reconciliation models to Invoice
- Build a "Reconciliation Summary" dashboard combining all domains

---

## Priority Recommendations

### High Priority (Immediate Impact)

1. **Align tolerance** between automation and ERP export checks
2. **Add model validation** for `taxable_total + gst_total - tds_total == invoice_total`
3. **Add reconciliation status API** and dashboard

### Medium Priority (User Experience)

4. **Improve error messages** with specific field discrepancies
5. **Add note validation and guidance** for ERP reconciliation
6. **Add financial unlock mechanism** for approved users

### Lower Priority (Long-term)

7. **Unify reconciliation domains** with cross-references
8. **Add management commands** for bulk reconciliation checking
9. **Add reconciliation audit logging** throughout the workflow

---

## Code Changes Required

### 1. Invoice Model Validation (`backend/invoices/models.py`)

Add a `clean()` method:

```python
def clean(self):
    super().clean()
    calculated = self.taxable_total + self.gst_total - self.tds_total
    if calculated != self.invoice_total:
        raise ValidationError(
            f'Invoice totals do not reconcile: calculated={calculated}, invoice_total={self.invoice_total}. '
            f'Difference: {calculated - self.invoice_total}'
        )
```

### 2. Consistent Tolerance Configuration (`backend/invoices/settings.py` or `automation.py`)

```python
INVOICE_TOTAL_TOLERANCE = Decimal('0.02')  # or make configurable
```

### 3. ERP Export Check Improvement (`backend/erp/views.py`)

Either:

- Add tolerance to ERP check: `abs(taxable_total + gst_total - tds_total - invoice_total) > tolerance`
- Or document why exact match is required and ensure automation always produces exact matches

### 4. ERP Reconciliation Note Enhancement (`backend/erp/views.py`)

- Add minimum note length validation
- Add help text for note content
- Consider adding note type/category

### 5. Financial Unlock API (`backend/erp/views.py` or new endpoint)

- POST `/api/v1/erp/invoices/{id}/unlock/` for Owner/Finance to reset `financial_locked_at`

### 6. Reconciliation Status API (`backend/invoices/views.py`)

- GET endpoint returning reconciliation health for invoices
- Include: reconciliation status, last checked, discrepancies, suggestions

---

## Testing Considerations

1. Add tests for invoice `clean()` validation
2. Test tolerance consistency between automation and ERP export
3. Test reconciliation status API endpoints
4. Test ERP reconcile note validation
5. Test financial unlock functionality
6. Existing tests in `test_financial_controls.py` should continue to pass

---

## Reconciliation Status API (New High-Priority Feature)

### Endpoint Design

- **Single invoice**: `GET /api/v1/invoices/<invoice_id>/reconciliation-status/`
- **All invoices summary**: `GET /api/v1/invoices/reconciliation-status/`
- **Permission**: Owner or Finance role required

### Single Invoice Response

```json
{
  "invoice_id": "uuid",
  "invoice_number": "INV-1234",
  "reconciliation_status": "reconciled|needs_attention|problematic",
  "calculated_total": "118.00",
  "invoice_total": "118.00",
  "difference": "0.00",
  "difference_percentage": "0.00",
  "last_checked": "2026-12-18T10:30:00Z",
  "suggestions": ["Review line items if discrepancy found"],
  "status": "PAYMENT_READY",
  "vendor": "vendor-uuid",
  "payment_status": "UNPAID"
}
```

**Status Values**:

- `reconciled`: `|calculated - invoice_total| <= 0.02`
- `needs_attention`: Discrepancy found and invoice not financially locked
- `problematic`: Discrepancy found in financially locked invoice (APPROVED/PAYMENT_READY/EXPORTED)

**Suggestions Generation**:

- If `|difference| > 0.02`: "Review and adjust invoice total or tax calculations to match line items"
- If no vendor linked: "Link a valid supplier to the invoice"
- If blocking exceptions exist: "Resolve blocking exceptions before proceeding"
- If no line items: "Ensure invoice has line items with valid quantities and rates"

### Summary Response (All Invoices)

```json
{
  "summary": {
    "total_invoices": 150,
    "reconciled": 120,
    "needs_attention": 25,
    "problematic": 5,
    "reconciliation_rate": 80.0
  },
  "invoices": [
    {
      "invoice_id": "uuid",
      "invoice_number": "INV-1",
      "status": "PAYMENT_READY",
      "reconciliation_status": "reconciled",
      "calculated_total": "118.00",
      "invoice_total": "118.00",
      "difference": "0.00",
      "payment_status": "UNPAID",
      "vendor": "vendor-uuid"
    }
  ],
  "top_discrepancies": [
    {
      "invoice_id": "uuid",
      "invoice_number": "INV-567",
      "difference": 25.75,
      "calculated": "145.50",
      "invoice_total": "119.75"
    }
  ]
}
```

**Summary Counts Calculation**:

- `total_invoices`: Total count of invoices in tenant
- `reconciled`: Invoices where `|taxable_total + gst_total - tds_total - invoice_total| <= 0.02`
- `needs_attention`: Invoices with discrepancy but not financially locked
- `problematic`: Invoices with discrepancy AND financially locked (APPROVED/PAYMENT_READY/EXPORTED)
- `reconciliation_rate`: `reconciled / total_invoices * 100`

**Top Discrepancies**: Top 10 invoices with largest `|difference|`, showing calculated total, invoice total, and difference amount.

### How to Use the API

#### cURL Examples

```bash
# Single invoice status (Owner/Finance required)
curl -H "Authorization: Bearer <token>" \
  http://localhost:8000/api/v1/invoices/<invoice_id>/reconciliation-status/

# All invoices summary
curl -H "Authorization: Bearer <token>" \
  http://localhost:8000/api/v1/invoices/reconciliation-status/
```

#### Django Shell Example

```python
from rest_framework.test import APIClient
from django.urls import reverse
from django.contrib.auth import get_user_model

User = get_user_model()
client = APIClient()
client.force_authenticate(user=User.objects.get(email='finance@test.com'))

# Single invoice
response = client.get('/api/v1/invoices/123e4567-e89b-12d3-a456-426614174000/reconciliation-status/')
print("Status:", response.data['reconciliation_status'])
print("Suggestions:", response.data['suggestions'])

# All invoices summary
response = client.get('/api/v1/invoices/reconciliation-status/')
summary = response.data['summary']
print(f"Total: {summary['total_invoices']}, Reconciled: {summary['reconciled']}")
print(f"Rate: {summary['reconciliation_rate']}%")
print("Top discrepancies:")
for disc in response.data['top_discrepancies'][:3]:
    print(f"  {disc['invoice_number']}: ${disc['difference']}")
```

#### Integration with Frontend

```javascript
// Get reconciliation status for a specific invoice
fetch("/api/v1/invoices/123/reconciliation-status", {
  headers: { Authorization: "Bearer " + token },
})
  .then((response) => response.json())
  .then((data) => {
    console.log("Reconciliation status:", data.reconciliation_status);
    console.log("Suggestions:", data.suggestions);
    // Update UI based on status
    if (data.reconciliation_status === "reconciled") {
      $("#status-badge")
        .removeClass("warning danger")
        .addClass("success")
        .text("OK");
    } else if (data.reconciliation_status === "needs_attention") {
      $("#status-badge")
        .removeClass("success danger")
        .addClass("warning")
        .text("Needs Attention");
      data.suggestions.forEach((s) =>
        $("#suggestions").append(`<li>${s}</li>`),
      );
    }
  });
```

---

### Benefits of the API

1. **Monitoring**: Finance team can quickly assess overall reconciliation health
2. **Prioritization**: Top discrepancies highlight which invoices need immediate attention
3. **Automation**: Can trigger automated workflows for problematic invoices
4. **Audit Trail**: Provides snapshot of reconciliation state at any point in time
5. **Dashboard Fuel**: Data can power dashboards showing reconciliation KPIs

### Usage Workflow Example

**Scenario**: Finance manager wants to assess invoice reconciliation health before month-end close.

1. **Get summary**: `GET /api/v1/invoices/reconciliation-status/`
   - See: 150 total invoices, 80% reconciled rate
   - Identify 5 problematic invoices in financially locked state

2. **Identify problem invoices**: Review `top_discrepancies`
   - Invoice INV-567 has $25.75 difference - highest priority

3. **Check specific invoice**: `GET /api/v1/invoices/INV-567/reconciliation-status/`
   - See detailed calculated/invoice totals
   - Get specific suggestions for fixes

4. **Take action**:
   - Unlock invoice for corrections (if needed)
   - Adjust tax calculations
   - Link/replace supplier
   - Resolve exceptions

5. **Re-check**: After fixes, re-call API to confirm `reconciliation_status: "reconciled"`

---

## Financial Unlock Mechanism (New High-Priority Feature)

### Problem

When invoices reach `APPROVED`, `PAYMENT_READY`, or `EXPORTED` status, they become financially locked (`financial_locked_at` is automatically set). Previously, there was no mechanism to unlock these invoices for reconciliation corrections. Users had to manually set `financial_locked_at=None` via database direct intervention (test-only workaround).

### Solution

Added a new API endpoint that allows Owner and Finance role users to safely unlock financially locked invoices for editing and reconciliation correction.

### Endpoint Design

- **URL**: `POST /api/v1/erp/records/{record_id}/unlock/`
- **Permission**: Owner or Finance role required
- **Authentication**: Bearer token

### How It Works

1. **User initiates unlock**: `POST /api/v1/erp/records/{erp_record_id}/unlock/`
   - Bearer token with Owner/Finance role

2. **System validates**:
   - User has Owner or Finance role (403 if not)
   - ERP record exists and belongs to tenant (404 if not)
   - ERP record resource is 'invoices' (400 if different resource)
   - Linked Invoice exists via `local_id` (404 if not)
   - Invoice is in locked status: APPROVED, PAYMENT_READY, or EXPORTED (409 if not)
   - Invoice is not already unlocked (409 if already unlocked)
   - Invoice is not currently being processed via `ensure_invoice_editable()` (409 if problematic)

3. **System unlocks**:
   - Sets `invoice.financial_locked_at = None`
   - Saves invoice with `update_fields=['financial_locked_at', 'updated_at']`
   - Creates audit log entry: `INVOICE_FINANCIAL_UNLOCK`
   - Logs the action via ERP audit log

4. **User can now**:
   - Edit invoice fields (vendor, tax calculations, etc.)
   - Re-run automation workflow
   - Attempt ERP export again
   - Save the corrected invoice

### API Response

**Success**:

```json
{
  "status": "UNLOCKED",
  "invoice_id": "uuid",
  "invoice_number": "INV-1234",
  "erp_record_id": "uuid",
  "previous_status": "PAYMENT_READY",
  "note": "Invoice is now unlocked and can be edited for reconciliation corrections."
}
```

**Error Responses**:

- **403 Permission Denied**: User lacks Owner/Finance role
- **404 Not Found**: ERP record or linked invoice not found
- **400 Validation Error**: ERP record is not an invoice resource
- **409 State Conflict**: Invoice not in locked status, already unlocked, or being processed

### Usage Workflow Example

**Scenario**: Finance manager discovers an invoice in PAYMENT_READY status has a tax calculation error that needs correction.

1. **Identify the issue**: Reconciliation Status API shows `reconciliation_status: "problematic"` with a significant difference

2. **Unlock the invoice**:

   ```bash
   curl -X POST -H "Authorization: Bearer <token>" \
     http://localhost:8000/api/v1/erp/records/<erp_record_id>/unlock/
   ```

   Response: `{"status": "UNLOCKED", "invoice_number": "INV-567", "previous_status": "PAYMENT_READY"}`

3. **Edit the invoice**:
   - Update `taxable_total`, `gst_total`, or `tds_total` via API
   - Or edit through the admin interface

4. **Re-run automation** (optional):

   ```bash
   POST /api/v1/invoices/<id>/resume-automation/
   ```

5. **Verify the fix**:

   ```bash
   GET /api/v1/invoices/<id>/reconciliation-status/
   ```

   Now shows `reconciliation_status: "reconciled"`

6. **Re-attempt ERP export**:
   The invoice should now pass the ERP export check with the corrected totals

### Security Considerations

- **Role restriction**: Only Owner and Finance can unlock invoices
- **Tenant isolation**: Users can only unlock invoices in their own tenant
- **Audit trail**: Every unlock creates an audit log entry with:
  - Previous status
  - User who unlocked
  - Reason (from request data or default "Reconciliation correction")
  - ERP record ID
- **Processing guard**: `ensure_invoice_editable()` prevents unlock if invoice is currently being extracted or processed
- **No data loss**: Unlock only resets `financial_locked_at`; all invoice data is preserved

### Integration with Existing Features

The unlock mechanism works harmoniously with existing features:

- **Resume automation**: After unlock, `POST /api/v1/invoices/{id}/resume-automation/` can restart the workflow
- **Reconciliation Status API**: Immediately reflects the unlocked status and can show suggested fixes
- **ERP export**: After correction and re-validation, invoices pass the tolerance-based export check
- **Exception resolution**: Unlock can be combined with `ExceptionResolve` to fix blocking exceptions first

### Backward Compatibility

- **No breaking changes**: Existing functionality unchanged
- **Optional feature**: Unlock is opt-in; invoices not needing correction don't need to use it
- **Database safe**: Uses Django's `update_fields`; no raw SQL or dangerous operations
- **Audit preserved**: All unlock actions are logged for compliance and debugging

---

## Lower-Priority Items (Completed)

### 1. Bulk Reconciliation Checking Management Command

**File**: `backend/invoices/management/commands/check_invoice_reconciliation.py`

**Usage**:

```bash
# Check specific tenant
python manage.py check_invoice_reconciliation <tenant_id>

# Check all tenants
python manage.py check_invoice_reconciliation --all

# Output as CSV for reporting
python manage.py check_invoice_reconciliation --all --output csv --file /path/to/report.csv

# Limit number of invoices checked
python manage.py check_invoice_reconciliation <tenant_id> --limit 100

# Export financially locked invoices for correction
python manage.py check_invoice_reconciliation <tenant_id> --export
```

**Output**:

- Summary statistics: total invoices, reconciled count, needs_attention count, problematic count, reconciliation rate (%)
- Top 10 discrepancies with invoice numbers, calculated totals, invoice totals, difference amounts, and priority levels (HIGH/MEDIUM/LOW based on difference amount)
- CSV/JSON export options for reporting and dashboard integration

**Benefits**:

- Enables finance teams to quickly assess reconciliation health across all invoices
- Provides prioritized list of invoices needing correction
- CSV/JSON output integrates with BI tools and dashboards
- `--export` flag generates unlock statements for financially locked invoices

### 2. Single Invoice Unlock Management Command

**File**: `backend/invoices/management/commands/unlock_single_invoice.py`

**Usage**:

```bash
python manage.py unlock_single_invoice --invoice <invoice_id>
python manage.py unlock_single_invoice --invoice <invoice_id> --reason "Tax calculation error"
```

**Functionality**:

- Validates invoice is in a financially locked status (APPROVED/PAYMENT_READY/EXPORTED)
- Resets `financial_locked_at = None`
- Creates audit log entry (`INVOICE_FINANCIAL_UNLOCK`)
- Provides confirmation and next steps

**Benefits**:

- Command-line alternative to API unlock for administrative tasks
- Consistent audit logging with the API endpoint
- Can be used in automation scripts and scheduled jobs

### 3. Reconciliation Audit Logging Utilities

**File**: `backend/invoices/utils/reconciliation_audit.py`

**Functions**:

- `validate_and_log(invoice, user)` - Validate totals and log result
- `log_reconciliation_check(invoice, calculated_total, invoice_total, difference, user, action)` - Log reconciliation checks
- `log_reconciliation_discrepancy(invoice, difference, severity, user, details)` - Log discrepancies with severity levels
- `log_reconciliation_unlock(invoice, previous_status, user, reason)` - Log invoice unlocks
- `log_reconciliation_status_change(invoice, old_status, new_status, user)` - Log status changes due to reconciliation

**Severity Levels**:

- `low`: Small difference (< 1.00), minor rounding
- `medium`: Moderate difference (1.00 - 10.00), needs attention
- `high`: Large difference (> 10.00), high priority correction

**Benefits**:

- Comprehensive audit trail for all reconciliation actions
- Severity-based logging enables prioritized follow-up
- Centralized utility functions ensure consistent logging across the codebase
- Supports compliance and debugging requirements

---

## High-Priority Improvement: ERP Reconciliation Note Validation (Added 2026-12-18)

### Problem

The `RecordReconcile` view required both `external_id` and `note` but only validated that `note` was non-empty. Users could enter minimal or meaningless notes just to satisfy the requirement, degrading audit trail quality and making it difficult to understand reconciliation decisions later.

### Solution

Enhanced the validation in `backend/erp/views.py` (RecordReconcile.post) to require:

- Note has minimum length of 10 characters
- Clear error message guiding users on note content
- Example notes provided in the error message

### Implementation

**File**: `backend/erp/views.py` (RecordReconcile class, line 522-529)

**Before**:

```python
if (
    record.direction != 'OUTBOUND'
    or record.status not in {'UNKNOWN', 'SENDING', 'NEEDS_REVIEW'}
    or not external_id
    or len(external_id) > 200
    or not note
):
    raise ERPError('Supply the verified remote ID and reconciliation note for an unresolved outbound record.')
```

**After**:

```python
if (
    record.direction != 'OUTBOUND'
    or record.status not in {'UNKNOWN', 'SENDING', 'NEEDS_REVIEW'}
    or not external_id
    or len(external_id) > 200
    or not note
    or len(note) < 10
):
    raise ERPError('Supply the verified remote ID and a reconciliation note (minimum 10 characters). '
                   'The note should describe the reconciliation reason, e.g. "Three-way match confirmed", '
                   '"Tax calculations adjusted", "Duplicate invoice resolved", etc.')
```

### Benefits

- **Improved audit quality**: Ensures reconciliation notes have sufficient detail
- **Clear guidance**: Error message examples help users understand expected note content
- **Consistency**: Standardized note requirements across all reconciliations
- **Compliance**: Better support for audit and compliance requirements

### Usage Example

```bash
# Valid - note has 10+ characters
curl -X POST -H "Authorization: Bearer <token>" \
  -d '{"external_id": "inv-123", "note": "Three-way match confirmed"}' \
  http://localhost:8000/api/v1/erp/records/<id>/reconcile/

# Invalid - note too short (less than 10 characters)
curl -X POST -H "Authorization: Bearer <token>" \
  -d '{"external_id": "inv-123", "note": "ok"}' \
  http://localhost:8000/api/v1/erp/records/<id>/reconcile/
# Returns 400 with: "Supply the verified remote ID and a reconciliation note (minimum 10 characters). The note should describe the reconciliation reason, e.g. "Three-way match confirmed", "Tax calculations adjusted", "Duplicate invoice resolved", etc."
```

---

_Analysis performed on: 2026-12-18_
_Codebase: KriyoTech-CollectFlow (GearLogic Automation)_
_Changes implemented: 2026-12-18_
_Changes implemented: 2026-12-18_
_Changes implemented: 2026-12-18_

_Analysis performed on: 2026-12-18_
_Codebase: KriyoTech-CollectFlow (GearLogic Automation)_
_Changes implemented: 2026-12-18_
