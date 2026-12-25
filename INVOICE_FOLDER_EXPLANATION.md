# Invoice Folder Backend Explanation

This document explains every file in the `backend/invoices/` directory of the KriyoTech-CollectFlow project. The invoices module handles the complete lifecycle of invoice processing, from upload through extraction, matching, approval, and payment.

---

## Core Model & Database Layer

### `models.py` (283 lines)
**Primary invoice data model and related entities.**

**Key classes:**
- **`Invoice`** - Main invoice model with status tracking (UPLOADED → EXTRACTING → REVIEW_REQUIRED → MATCHED/EXCEPTION → APPROVAL_PENDING → APPROVED → PAYMENT_READY → EXPORTED)
- **`InvoiceLine`** - Individual line items with HSN/SAC codes, quantities, rates, and tax breakdown (CGST/SGST/IGST)
- **`ExtractionResult`** - Stores OCR extraction output, provider, confidence scores, and status history
- **`DuplicateCheck`** - Duplicate detection records with FILE/EXACT/NEARE kinds and PENDING/CONFIRM_DUPLICATE/NOT_DUPLICATE decisions
- **`CustomFieldDefinition`** - User-defined custom fields for invoices (TEXT, NUMBER, DATE, BOOLEAN, CHOICE types)
- **`InvoiceCustomFieldValue`** - Values for custom fields on specific invoices
- **`VendorFollowUpDraft`** - Draft follow-up emails to vendors for clarification
- **`UnifiedReconciliation`** - Aggregated reconciliation status across internal, bank, GST, and TDS domains

**Core functionality:**
- `clean()` method validates that `taxable_total + gst_total - tds_total == invoice_total` within 0.02 tolerance
- `save()` auto-locks financial fields when invoice reaches APPROVED/PAYMENT_READY/EXPORTED status
- Quota enforcement on invoice creation per tenant subscription

### `apps.py` (9 lines)
**Django AppConfig** - Configures the invoices app, imports signals module on ready.

### `tests.py` (test utilities)
Use `python manage.py check_invoice_reconciliation --all` from `backend/` for invoice reconciliation diagnostics.

---

## API & Views Layer

### `views.py` (1049 lines)
**Main InvoiceViewSet and supporting API views.**

**Key functionality:**
- **`InvoiceViewSet`** - Main ModelViewSet with branching, extraction queuing, matching, and approval workflow
- **`Me`** - Returns current user/tenant info
- **`MyWorkspaces`** - User's tenant memberships
- **`Branches`** - Branch management (create, assign, modify)
- **`TenantSettings`** - Matching tolerances and workflow configuration
- **`InvoiceViewSet` actions:**
  - `extract` - Queue extraction provider (NVIDIA or manual)
  - `resume-automation` - Restart automated workflow
  - `resolve-missing-supplier` - Link/change vendor
  - `confirm-extraction` - Run matching after extraction
  - `submit-for-approval` - Submit to approval workflow
  - `approve` / `reject` - Cast approval votes
  - `source` - Download source document
  - `create` - Handle file upload with duplicate detection
  - Various status transition actions

### `urls.py` (196 lines)
**URL routing for all invoice endpoints.**

**Major endpoint groups:**
- `/invoices/` - Main invoice CRUD and list
- `/invoices/{id}/extract` - Manual extraction trigger
- `/invoices/{id}/source` - Download source document
- `/invoices/{id}/reconciliation-status` - Reconciliation status API
- `/invoices/{id}/ml-suggestions` - GL coding and duplicate status
- `/invoices/{id}/feedback` - ML feedback submission
- `/invoices/reconciliation-status/` - Summary reconciliation status
- Payment, approval, duplicate, custom field, and vendor portal endpoints

### `serializers.py` (128 lines)
**DRF serializers for Invoice and InvoiceLine.**

**Key features:**
- `InvoiceSerializer` - Handles create/update with vendor/document branch filtering
- `InvoiceLineSerializer` - Line item serialization
- Extraction confidence display and warnings
- Vendor/branch scope filtering
- Read-only fields for status, version, financial locks

### `dashboard.py` (73 lines)
**Dashboard analytics aggregation.**

- `dashboard_analytics()` - Generates daily upload counts and payment aging buckets
- Filters by status (APPROVED, PAYMENT_READY, EXPORTED) for financial calculations
- Returns daily upload history, previous period comparison, and payable aging

### `cash_flow.py` (336 lines)
**Cash flow forecasting engine for Accounts Payable.**

- `get_cash_flow_forecast()` - Generates 90-day (configurable) forecast
- Calculates total outstanding, weekly/monthly outflows
- Vendor-wise outstanding amounts
- Aging analysis (current, 1-30, 31-60, 61-90, 90+ days)
- Early payment discount analysis (detects 2/10 net 30, 1% 10 net 30 patterns)
- `get_vendor_outstanding()` - Specific vendor outstanding amount

---

## Extraction & Automation Layer

### `extraction.py` (108 lines)
**Extraction queue management.**

- `queue_invoice_extraction()` - Creates extraction result record, queues Celery task
- `recover_stalled_extractions()` - Releases abandoned extraction jobs for retry
- Handles EXTRACTION_PROVIDER configuration (nvidia vs manual)
- Ensures document tenant matching

### `tasks.py` (599 lines)
**Celery tasks for extraction and workflow advancement.**

- `extract_invoice()` - Main extraction task that:
  - Calls NVIDIA provider or handles manual mode
  - Saves extracted fields to invoice model
  - Creates InvoiceLine records from extracted data
  - Runs matching workflow after extraction
  - Handles retries on transient failures
  - Sends notifications on success/failure
- `maintain_extraction_queue()` - Heartbeat and stale job recovery
- `escalate_overdue_invoice_exceptions()` - SLA-driven exception escalation
- `advance_invoice()` - Advance workflow state machine
- `maintain_invoice_workflows()` - Resume interrupted workflows

### `phase2.py` (419 lines) & `phase2_extended.py` (1169 lines)
**Approval workflow, matching rules, and business logic.**

**phase2.py key features:**
- `DuplicateReview` - UI for confirming/rejecting duplicate invoices
- `MatchingControls` - Configure tolerance percentages (rate, quantity, tax)
- `VendorAliasCollection` - Vendor name alias management
- `PaymentRegister` - Payment recording and allocation
- `CreditDebitNoteCollection/Decision` - Credit/debit note processing

**phase2_extended.py key features:**
- `IntakeToken` - Email intake token for webhook authentication
- `EmailIngestionWebhook` - Email-based invoice intake from Gmail/Whitelist
- `ApprovalRules` - Configurable maker-checker approval workflows with conditions
- `ApprovalDelegations` - Temporary approval delegation with time limits (90 days max)
- `AutoApprovalRules` - Auto-approval by vendor and amount limits
- `ExceptionSLASettings` - SLA configuration for invoice exceptions
- `OverdueExceptions` - View and escalate overdue exceptions
- `FollowUps` - Vendor follow-up drafts and email sending
- `CustomFields` - Custom field definition management
- `InvoiceCustomValues` - Per-invoice custom field values

### `quota.py` (47 lines)
**Invoice upload quota enforcement.**

- `current_invoice_limit()` - Returns monthly invoice limit from subscription/plan
- `enforce_invoice_quota()` - Serializes invoice creation, rejects if quota exceeded

---

## Machine Learning & Intelligence Layer

### `ml_api.py` (406 lines)
**REST API endpoints for ML predictions.**

- `MLInvoiceSuggestions` - GET `/invoices/{id}/ml-suggestions/` - Predicts GL code and cost center
- `DuplicateInvoiceStatus` - GET `/invoices/{id}/duplicate-status/` - Duplicate detection status
- `CashFlowForecast` - GET `/invoices/cash-flow/forecast/` - Cash flow forecast
- `VendorOutstanding` - GET `/invoices/cash-flow/vendor-outstanding/{vendor_id}/` - Vendor outstanding
- `MLInvoiceFeedback` - POST `/invoices/{id}/feedback/` - Record user corrections
- `PendingFeedbackList` / `ValidFeedbackList` - Feedback management
- `CheckRetrainStatus` - Check model retraining eligibility

### `ml_feedback.py` (335 lines)
**ML feedback and continuous improvement.**

- `FEEDBACK_TYPES` - GL_CODE_CORRECTION, COST_CENTER_CORRECTION, DUPLICATE_DECISION, EXTRACTION_CORRECTION, APPROVAL_DECISION
- `MLFeedback` model - Tracks corrections with status (PENDING_REVIEW/APPROVED/REJECTED)
- `record_feedback()` - Creates PENDING_REVIEW feedback entry
- `get_pending_feedback()` / `get_valid_feedback()` - Feedback query utilities
- `can_retrain_model()` / `get_retraining_dataset()` - Retraining eligibility and dataset generation
- `check_and_initiate_retraining()` - Retraining pipeline wrapper

### `gl_coding.py` (537 lines)
**Machine learning engine for GL account coding and duplicate detection.**

- `predict_gl_code()` - Predicts GL account code using historical patterns + fuzzy matching
- `predict_cost_center()` - Predicts cost center using vendor history + fuzzy matching
- `detect_duplicate()` - Detects exact and near-duplicate invoices using multiple heuristics:
  - Exact invoice number match
  - Vendor + amount + date proximity
  - Description similarity (RapidFuzz)
  - Document fingerprint matching
- `_build_gl_features()` - Feature vector construction from invoice data
- `_calculate_duplicate_score()` - Weighted scoring (count 30%, amount 25%, date 20%, description 25%)
- Fuzzy matching using `rapidfuzz` library

### `reconciliation_audit.py` (222 lines)
**Reconciliation audit logging utilities.**

- `log_reconciliation_check()` - Audit log for reconciliation checks
- `log_reconciliation_discrepancy()` - Log discrepancies with severity levels
- `log_reconciliation_unlock()` - Log financial unlock events
- `log_reconciliation_status_change()` - Log status changes due to reconciliation
- `validate_and_log()` - Validate totals and log result

---

## Workflow & Automation Layer

### `automation.py` (not explicitly listed but referenced)
**Workflow automation orchestration.**

- `queue_invoice_workflow()` - Queue full invoice workflow (matching → approval → payment)
- `_state()` / `_dispatch()` - Workflow state machine
- `_state` manages: NEEDS_ATTENTION → RUNNING → RETRY → QUEUED → COMPLETED/FAILED

### `signals.py` (imported in apps.py.ready)
**Django signals** - Connects various events to invoice lifecycle hooks.

---

## Supporting Files

### `utils/reconciliation_audit.py`
Already covered above in reconciliation_audit.py.

### `test_domain_unification.py` (797 lines)
**Domain unification test suite.**

Tests for:
- `invoice.clean()` validation (valid/invalid/ boundary totals)
- Reconciliation Status API (single and summary)
- Dashboard domain status inclusion
- Financial unlock mechanism
- Management commands (check_domain_reconciliation, check_invoice_reconciliation, unlock_single_invoice)
- UnifiedReconciliation model creation and methods
- ReconciliationCoordinator full pipeline
- Multiple invoice reconciliation rate calculation
- Clean method with GST/TDS values

### `test_extraction_reliability.py` (125 lines)
**Extraction task reliability tests.**

Tests for:
- Transient failure retries with exponential backoff
- Retry budget (max 4 attempts)
- Duplicate delivery prevention
- Processing job claim prevention
- Stalled job recovery with stale worker detection
- Permanent error handling without exposing provider details

### `test_financial_controls.py` (537 lines)
**Financial control regression tests.**

Tests for:
- Foreign invoice relationship rejection (vendor/document from other tenant)
- Payment state requirements (PAYMENT_READY needed)
- Blocking exceptions preventing payment
- Payment validation errors (invalid amounts, keys)
- Partial payment replay and conflict handling
- Duplicate invoice allocation combination
- Protected invoice editing/deletion/reextraction prevention
- Financial lock survival across status changes
- Fleet alerts and customer billing
- Concurrent payment serialization (PostgreSQL row locks)
- Branch finance payment reports and reconciliation

### `test_workspace_command_center.py` (102 lines)
**Workspace command center tests.**

Tests for:
- Search bounds with tenant/branch/feature rules
- Approval preview counting
- Notification scoping and bulk read

---

## Data Flow Summary

### 1. **Invoice Upload**
- User uploads PDF/image → `views.py::create` creates Document + Invoice (status: REVIEW_REQUIRED)
- SHA-256 duplicate detection → Creates DuplicateCheck + InvoiceException if duplicate
- `queue_invoice_extraction()` queues Celery task if EXTRACTION_PROVIDER ≠ manual

### 2. **Extraction**
- `extract_invoice` task calls NVIDIA provider → saves extracted fields to Invoice model
- Creates InvoiceLine records from extracted data
- Sets invoice status to REVIEW_REQUIRED
- Queues `queue_invoice_workflow`

### 3. **Matching**
- User confirms extraction → `confirm_extraction` → `run_matching`
- Matches invoice lines against PO/GRN using configured tolerances
- Sets invoice status to MATCHED or EXCEPTION based on outcomes

### 4. **Approval**
- `submit_for_approval` → approval workflow with maker-checker rules
- `approve`/`reject` actions with delegated approvals
- Status transitions: APPROVAL_PENDING → APPROVED/REJECTED → PAYMENT_READY/REVIEW_REQUIRED

### 5. **Payment**
- Invoice with PAYMENT_READY status eligible for payment recording
- Payment allocation respects branch scoping and quotas
- Blocking exceptions prevent payment

### 6. **Reconciliation**
- `ReconciliationCoordinator` runs internal + bank + GST + TDS checks
- Creates `UnifiedReconciliation` record
- Logs discrepancies and suggests actions

### 7. **ML & Continuous Improvement**
- User provides feedback on GL codes, duplicate decisions, extractions
- Feedback goes through PENDING_REVIEW → APPROVED cycle
- Approved feedback used for model retraining when minimum threshold met

---

## Configuration

### Environment Settings (`.env`)
- `EXTRACTION_PROVIDER` - `nvidia` | `manual`
- `NVIDIA_API_KEY` - Required for automatic extraction
- `NVIDIA_MODEL` - Model name for extraction
- `GL_CODING_MIN_CONFIDENCE` - Minimum confidence for GL predictions
- `GL_CODING_FUZZY_THRESHOLD` - Fuzzy match threshold
- `MIN_FEEDBACK_FOR_RETRAIN` - Minimum approved feedback for model retraining (default: 20)
- `EXTRACTION_STALE_SECONDS` - Stale extraction timeout (default: 300)

### Matching Settings (per tenant)
- `rate_tolerance_percent` / `rate_tolerance_amount`
- `quantity_tolerance_percent` / `quantity_tolerance_amount`
- `tax_tolerance_percent`
- `over_receipt_tolerance_percent`
- `matching_priority` - GSTIN/NAME/ALIAS/EMAIL_DOMAIN order
- `allow_partial_grn` / `require_service_acceptance`

### Approval Rules (per tenant)
- Customizable maker-checker workflows with:
  - Conditions (amount ranges, vendor IDs, categories)
  - Steps (roles/users, due dules 1-8760 hours)
  - Auto-activation or deactivation

---

## Key Dependencies

- **Django REST Framework** - API views and serializers
- **Celery** - Background task processing for extraction and workflows
- **Redis** - Celery broker/result backend
- **NVIDIA API** - OCR extraction provider
- **RapidFuzz** - Fuzzy matching for GL coding and duplicate detection
- **PostgreSQL** - Primary database (row-level locking for concurrent operations)
- **Redis** - Quota tracking and heartbeat monitoring
