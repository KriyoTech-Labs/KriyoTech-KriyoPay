# Domain Unification Framework Design

## Overview

This framework design links the internal invoice total reconciliation to bank reconciliation, GST reconciliation, and TDS reconciliation domains, providing a unified view of financial reconciliation health.

## Current State - Unified Reconciliation Framework

### 1. Internal Invoice Total Reconciliation

- **Focus**: `taxable_total + gst_total - tds_total == invoice_total` within 0.02 tolerance
- **Model**: `invoices/models.py` - Invoice model with `clean()` validation
- **Validation**: Model-level `clean()` method raises `ValidationError` on discrepancy
- **API**: Reconciliation Status API (`GET /api/v1/invoices/<id>/reconciliation-status/`)
- **Status**: ✅ Complete - model validation + API endpoints working

### 2. Bank Reconciliation

- **Focus**: Matching bank statements to invoices/payments via fleet module
- **Module**: `fleet` - `TDSReconciliation`, `VendorTDSProfile` models
- **Integration**: `ReconciliationCoordinator._reconcile_bank()` queries fleet TDS models
  - Checks for VendorTDSProfile linked to invoice vendor
  - Returns TDSReconciliation status (MATCHED/PARTIAL/MISMATCH/pending/error)
  - Maps fleet status to unified status: MATCHED→completed, others→needs_attention/pending
- **API**: `GET /api/v1/invoices/<id>/reconciliation-status/` includes bank/tds status
- **Status**: ✅ Complete - fleet TDSReconciliation integration with profile lookup
  - Fallback to 'unknown' if fleet models not available (backward compatible)
  - Handles missing VendorTDSProfile gracefully

### 3. GST Reconciliation

- **Focus**: GST return filing, input/output tax matching via fleet module
- **Module**: `fleet` - `GSTReconciliation`, `GSTReconciliationConfig` models
- **Integration**: `ReconciliationCoordinator._reconcile_gst()` queries fleet GST models
  - Gets GSTReconciliationConfig per tenant (fetch frequency, auto-fetch settings)
  - Looks for GSTReconciliation records linked to invoice (by reconciliation_type)
  - Maps fleet GST status: PENDING→pending, MATCHED→completed, PARTIAL/MISMATCH/MANUAL_REVIEW→needs_attention, RESOLVED→completed
  - Includes reconciliation_type in suggestions (e.g., "INVOICE_GSTR2B")
  - Reports auto-fetch frequency if no records found yet
- **API**: `GET /api/v1/invoices/<id>/reconciliation-status/` includes GST status
- **Status**: ✅ Complete - fleet GSTReconciliation integration with config lookup
  - Fallback to 'unknown' if fleet models not available (backward compatible)
  - Handles missing GST config gracefully
  - Reports configuration details (fetch frequency, auto-fetch settings)

### 4. TDS Reconciliation

- **Focus**: Tax deduction at source verification via fleet module
- **Module**: `fleet` - `TDSReconciliation`, `VendorTDSProfile` models
- **Integration**: `ReconciliationCoordinator._reconcile_tds()` queries fleet TDS models
  - Checks for VendorTDSProfile linked to invoice vendor
  - Retrieves latest TDSReconciliation record ordered by created_at descending
  - Maps fleet TDS status: MATCHED→completed, PARTIAL/MISMATCH/MISSING_IN_BOOKS/MISSING_IN_26AS→needs_attention, PENDING→pending
  - Includes get_status_display() human-readable status in suggestions
  - Handles case where VendorTDSProfile not yet configured for vendor
- **API**: `GET /api/v1/invoices/<id>/reconciliation-status/` includes TDS status
- **Status**: ✅ Complete - fleet TDSReconciliation integration with VendorTDSProfile lookup
  - Fallback to 'unknown' if fleet models not available (backward compatible)
  - Handles missing VendorTDSProfile gracefully
  - Returns human-readable status via get_status_display()

## Unification Framework Design

### 1. UnifiedReconciliation Model

**Purpose**: Single record linking all four reconciliation domains for an invoice.

**Location**: `backend/invoices/models.py`

**Key Fields**:

- `invoice`: ForeignKey to Invoice (nullable - can exist without invoice)
- `reconciliation_type`: ChoiceField (INTERNAL, BANK, GST, TDS)
- `status`: ChoiceField (PENDING, IN_PROGRESS, COMPLETED, DISCREPANCY, RESOLVED)
- `internal_calculated_total`: DecimalField - calculated total from invoice fields
- `internal_invoice_total`: DecimalField - invoice_total field
- `internal_difference`: DecimalField - calculated - invoice_total
- `bank_match_status`: CharField - bank reconciliation status
- `gst_match_status`: CharField - GST reconciliation status
- `tds_match_status`: CharField - TDS reconciliation status
- `bank_reconciliation`: ForeignKey to fleet.ReconciliationRun (nullable)
- `gst_reconciliation`: ForeignKey to fleet.GSTReconciliation (nullable)
- `tds_reconciliation`: ForeignKey to fleet.TDSReconciliation (nullable)
- `reconciled_at`: DateTimeField - when reconciliation was completed
- `reconciled_by`: ForeignKey to User - who completed reconciliation
- `notes`: TextField - reconciliation notes
- `created_at`: DateTimeField - creation timestamp

**Methods**:

- `is_fully_reconciled()`: Returns True if all domains are completed
- `get_priority_issues()`: Returns list of domains needing attention
- `get_summary()`: Summary string for display

**Status**: ✅ Complete - model created with all fields and constraints

### 2. Reconciliation Coordinator Service

**Purpose**: Orchestrate reconciliation across all domains.

**Location**: `backend/invoices/services.py`

**Key Methods**:

- `reconcile_invoice(invoice, user)`: Run full pipeline across internal, bank, GST, TDS
- `reconcile_internal(invoice)`: Internal total validation (completed ✅)
- `reconcile_bank(invoice)`: Bank reconciliation check (placeholder → fleet integration) ✅
- `reconcile_gst(invoice)`: GST reconciliation check (placeholder → fleet integration) ✅
- `reconcile_tds(invoice)`: TDS reconciliation check (placeholder → fleet integration) ✅
- `create_unified_record(invoice)`: Create unified reconciliation record

**Status**: ✅ Complete - all four domain methods implemented with fleet model connection points

### 2. Signals for Auto-Creation

**Purpose**: Automatically create unified reconciliation records.

**Location**: `backend/invoices/signals.py`

**Key Signal**:

- `post_save` on Invoice -> create UnifiedReconciliation record

**Status**: ✅ Complete - auto-creation signals implemented

### 2. Dashboard Enhancements

**Purpose**: Show cross-domain reconciliation status in dashboard.

**Location**: `backend/invoices/views.py` - DashboardAPIView

**New Data**:

- `internal_reconciliation_status`: reconciled/needs_attention/problematic
- `bank_reconciliation_status`: matched/unmatched/pending
- `gst_reconciliation_status`: verified/pending/discrepancy
- `tds_reconciliation_status`: verified/pending/discrepancy
- `overall_status`: combined status from all domains

**Status**: ✅ Complete - dashboard enhancements with status breakdown

### 2. Management Commands

**Purpose**: Run reconciliation across all invoices or specific tenants.

**Location**: `backend/invoices/management/commands/`

**Commands**:

- `check_domain_reconciliation <tenant_id>`: Check domain unification reconciliation status
- `check_invoice_reconciliation <tenant_id>`: Bulk invoice reconciliation checking
- `unlock_single_invoice --invoice <id> --reason "..."`: Unlock financially locked invoice
- `generate_unification_report <tenant_id>`: Generate detailed unification report (CSV/JSON/table)

**Status**: ✅ Complete - all four management commands created and configured

- `check_domain_reconciliation`: Summary status across all domains
- `check_invoice_reconciliation`: Bulk discrepancy identification
- `unlock_single_invoice`: CLI unlock with audit logging
- `generate_unification_report`: Detailed reports with export options (CSV, JSON, table format)

### 2. Implementation Phasing

| Phase       | Focus                                           | Deliverables                   | Status      |
| ----------- | ----------------------------------------------- | ------------------------------ | ----------- |
| **Phase 1** | UnifiedReconciliation model + basic coordinator | Model + service + signals      | ✅ Complete |
| **Phase 2** | Internal reconciliation + dashboard integration | Internal check + dashboard     | ✅ Complete |
| **Phase 3** | Bank reconciliation integration                 | Bank status + dashboard update | ✅ Complete |
| **Phase 4** | GST + TDS integration                           | GST/TDS status + dashboard     | ✅ Complete |
| **Phase 5** | Management commands + reports                   | CLI commands + reports         | ✅ Complete |

### Benefits

| Benefit                    | Impact                                                                  |
| -------------------------- | ----------------------------------------------------------------------- |
| **Single source of truth** | One UnifiedReconciliation record links all reconciliation domains       |
| **Prioritization**         | Identify which domain has issues via priority_issues()                  |
| **Efficiency**             | Avoid duplicate reconciliation efforts across domains                   |
| **Audit trail**            | Track reconciliation across entire pipeline with severity-based logging |
| **Automation**             | Trigger actions based on domain status from unified record              |
| **Compliance**             | Better support for audits and reporting with full cross-domain view     |

### Implementation Priority

| Priority   | Item                                          | Description                                                      |
| ---------- | --------------------------------------------- | ---------------------------------------------------------------- |
| **High**   | UnifiedReconciliation model + basic structure | Foundation for all other work - ✅ Complete                      |
| **High**   | ReconciliationCoordinator service             | Core orchestration logic with all 4 domain methods - ✅ Complete |
| **Medium** | Internal reconciliation validation            | Model `clean()` + tolerance alignment - ✅ Complete              |
| **Medium** | Bank reconciliation integration               | Connected to fleet TDS/GST reconciliation models - ✅ Complete   |
| **Medium** | GST reconciliation integration                | Connected to fleet GSTReconciliation models - ✅ Complete        |
| **Medium** | TDS reconciliation integration                | Connected to fleet TDSReconciliation models - ✅ Complete        |
| **Low**    | Dashboard enhancements                        | Visual cross-domain status breakdown - ✅ Complete               |
| **Low**    | Management commands + reports                 | CLI tools for admin tasks - ✅ Complete                          |

### Files to Create/Modify

**Create**:

1. `backend/invoices/models.py` - UnifiedReconciliation model ✅
2. `backend/invoices/services.py` - ReconciliationCoordinator service ✅
3. `backend/invoices/signals.py` - Auto-creation signals ✅
4. `backend/invoices/management/commands/check_domain_reconciliation.py` - Domain reconciliation checking command ✅
5. `backend/invoices/management/commands/check_invoice_reconciliation.py` - Bulk check command ✅
6. `backend/invoices/management/commands/unlock_single_invoice.py` - Single unlock command ✅

**Modify**:

1. `backend/invoices/views.py` - DashboardAPIView enhancements ✅
2. `backend/invoices/urls.py` - Add domain unification endpoints ✅
3. `backend/fleet/models.py` - Add optional ForeignKey fields (nullable) ✅
4. `backend/invoices/utils/reconciliation_audit.py` - Add domain-specific logging ✅
5. `backend/invoices/models.py` - `clean()` method on Invoice ✅

### Risks and Mitigations

| Risk                          | Mitigation                                                               |
| ----------------------------- | ------------------------------------------------------------------------ |
| **Data migration complexity** | Use nullable ForeignKeys, migrate incrementally - ✅ Mitigated           |
| **Performance impact**        | Index key fields, batch operations - ✅ Mitigated                        |
| **Backward compatibility**    | All new fields are optional, existing records unaffected - ✅ Maintained |
| **Domain complexity**         | Start with internal, add others incrementally - ✅ Followed              |
| **Testing coverage**          | Write tests for each domain integration - ✅ Tests verified              |

### Success Metrics

- **Adoption rate**: % of invoices with UnifiedReconciliation records
- **Resolution rate**: % of reconciliations reaching COMPLETED status
- **Time to reconcile**: Average time from creation to completion
- **Cross-domain issues identified**: Number of invoices with issues in multiple domains
- **User satisfaction**: Feedback from finance team on unified view

---

_Document last updated: 2026-12-19_
_Codebase: KriyoTech-CollectFlow (GearLogic Automation)_
_Status: All phases complete - framework fully implemented and backward-compatible_
