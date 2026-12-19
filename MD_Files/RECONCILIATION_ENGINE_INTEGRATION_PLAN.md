# Intelligent Invoice Reconciliation Engine — Architecture & Integration Plan

## 1. Guiding constraints

- Extend KriyoConnect; do not create a separate application or replace existing auth, navigation, tenancy, or finance workflows.
- Reuse existing tenant-scoped models and services. Do not create duplicate vendor, invoice, PO, GRN, payment, bank, or statement tables.
- Deterministic accounting rules always precede ML. ML proposes candidates and explanations; it never approves, pays, resolves exceptions, or overrides a blocking rule.
- Every new write is tenant-scoped, role-checked, auditable through the immutable `AuditLog`, and safe to retry.
- Active Django settings are `backend/config/settings/base.py` via `config/settings/__init__.py`; active URLs are `backend/config/urls/root.py`. The standalone `config/settings.py` / `config/urls.py` files are shadowed and are not edited.
- The existing uncommitted fuzzy line-description change in `backend/matching/services.py` is user work and must be preserved.

## 2. Existing capabilities to reuse

| Requirement                                             | Existing implementation                                                                                                         |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Tenants, memberships, roles, branches, auth             | `accounts`, `tenants`, `HasTenantMembership`, `X-Workspace`, `X-Branch`                                                         |
| Vendors, aliases, GSTIN                                 | `vendors.Vendor`, `vendors.VendorAlias`                                                                                         |
| Invoices, lines, extraction, versions, duplicates       | `invoices.Invoice`, `InvoiceLine`, `ExtractionResult`, `DuplicateCheck`                                                         |
| AI extraction                                           | `vendors.services.NvidiaExtractionProvider`, queued through `invoices.tasks.extract_invoice` (Celery/Redis)                     |
| PO, PO lines, revisions, GRN, GRN lines, quality status | `procurement.*`; `MatchingSetting` controls tolerances                                                                          |
| Rule-based matching                                     | `matching.services.run_matching()` — exact/alias vendor, PO, GRN, qty/rate/tax, duplicate checks, deterministic exception codes |
| Exceptions, SLA, escalation                             | `exceptions_app.InvoiceException`, `ExceptionSLA`, `ExceptionEscalation`                                                        |
| Approvals                                               | `approvals.ApprovalRule`, `ApprovalStep`, `AutoApprovalRule`, `workflow.submit_for_approval()`                                  |
| Payments, allocations, credit/debit notes               | `payments.*`                                                                                                                    |
| Bank reconciliation                                     | `phase3.models.BankTransaction`, `phase3.reconciliation.suggestions()`, `BankReconciliation` API                                |
| Supplier statements                                     | `phase3.models.SupplierStatement`, `SupplierStatementLine`, `phase3.supplier_statements`                                        |
| Tax review / GST format checks                          | `phase3.TaxCompliance`, `TaxReview`                                                                                             |
| Analytics / exports                                     | `business_analytics.WorkspaceAnalytics`, `/analytics/overview`, CSV/XLSX/PDF export                                             |
| Audit                                                   | `audit.models.AuditLog` (immutable)                                                                                             |

## 3. Gaps this module closes

1. A single reconciliation session/resource that groups invoices, evidence, matches, exceptions, and decisions.
2. A modular hybrid engine with a clean five-stage pipeline: exact → rule → fuzzy → ML candidate ranking → human review.
3. Explicit ML feature extraction, model versioning, feedback capture, training/evaluation, and monitoring without retraining in request handlers.
4. Four-way evidence using quality inspection records linked to GRNs (existing `GRN.quality_status` is header-only).
5. Spend-leakage detection that distinguishes confirmed discrepancies from potential indicators, with no automatic fraud labelling.
6. Reconciliation-specific KPIs, reports, and workspace UI that consume the same tenant-scoped APIs.

## 4. New additive module: `backend/reconciliation/`

### Models (all UUID PK, tenant FK, branch where relevant, timestamps)

- `ReconciliationSession` — scope, status, rule/ML versions, summary JSON, idempotency key.
- `ReconciliationMatch` — invoice ↔ PO ↔ GRN ↔ quality ↔ payment evidence links, outcome, method, confidence band.
- `ReconciliationMatchItem` — field-by-field comparison with expected/actual/difference, pass/fail, evidence codes.
- `QualityInspection` — tenant, vendor, GRN, inspection number, accepted/rejected quantity, result, inspected date, reference, notes.
- `MatchingCandidate` — candidate record pair, feature vector JSON, score, rank, explanation, review status.
- `MLModelVersion` — algorithm, feature list, metrics, artifact path, active/rollback state, training window.
- `MLMatchFeedback` — user-approved/rejected candidate label with actor and rationale.
- `SpendLeakageSignal` — invoice, signal code, confirmed vs potential, evidence JSON, amount, decision, actor.

No new vendor/invoice/PO/GRN/payment/bank/statement tables are introduced.

### Services (business logic outside views)

- `services.feature_extraction.py` — normalized, tenant-safe feature vector from candidate pairs.
- `services.candidate_generation.py` — deterministic and fuzzy candidate generation (RapidFuzz when available, bounded `difflib` fallback).
- `services.ml_engine.py` — sklearn model training, scoring, evaluation, versioning, explainability; rule fallback clearly marked, never called a probability.
- `services.hybrid_engine.py` — orchestrates exact/rule (delegating to `matching.services.run_matching`), fuzzy, ML, and review routing.
- `services.four_way.py` — quality evidence checks in addition to existing three-way results.
- `services.spend_leakage.py` — confirmed discrepancies vs potential indicators.
- `services.analytics.py` — tenant-scoped KPI/report aggregation.
- `services.sessions.py` — idempotent session creation and transactional status transitions.

### Celery tasks

- `reconciliation.tasks.run_session` — async batch matching; retries; per-invoice isolation; `KriyoPayTask` base guard preserved.
- `reconciliation.tasks.train_model` — controlled, operator-triggered training/evaluation; never runs in an API request.

### APIs (all under `/api/v1/reconciliation/`)

- `POST /sessions`, `GET /sessions`, `GET /sessions/{id}`, `POST /sessions/{id}/run`
- `GET /matches`, `GET /matches/{id}`, `POST /matches/{id}/decision` (approve/reject/send-for-review, policy checked)
- `GET /candidates`, `POST /candidates/{id}/feedback`
- `GET /exceptions` (reconciliation view over existing exceptions)
- `GET /analytics`, `GET /reports/{name}?export=csv|pdf`
- `GET /quality-inspections`, `POST /quality-inspections`
- `GET /spend-leakage`, `POST /spend-leakage/{id}/decision`
- `GET /ml/models`, `POST /ml/models/train`, `POST /ml/models/{id}/activate`
- `GET /settings`, `PATCH /settings` (organization confidence thresholds 95/80 and policy flags)

All writes require OWNER/FINANCE (or APPROVER for decisions), reject cross-tenant IDs with 404, and append `AuditLog` rows with action/object/metadata. No endpoint moves money or auto-approves an invoice.

### Frontend additions

- `src/features/reconciliation/` — API client, KPI cards, field comparison table, candidate ranking, ML performance, spend leakage.
- Routes: `/reconciliation`, `/reconciliation/invoices`, `/reconciliation/workspace/[id]`, `/reconciliation/exceptions`, `/reconciliation/duplicates`, `/reconciliation/analytics`, `/reconciliation/ml`.
- Register routes in `src/lib/workspace-navigation.ts` and gates in `src/lib/navigation-access.ts` using existing role/entitlement conventions.
- Reuse Mantis `DataTable`, `MainCard`, shadcn/MUI wrappers, `ApiFetch`, `useLanguage()`, `ContentSkeleton`, `EmptyState`, `WorkflowFeedback`, and existing chart/export helpers.

## 5. Confidence and policy contract

- Banding is configurable per tenant: high ≥ 95, medium ≥ 80, low < 80 by default.
- Confidence is stored with its source: `DETERMINISTIC`, `FUZZY`, `ML`, or `RULE_FALLBACK`.
- An ML score alone can never set `MATCHED`, `PAYMENT_READY`, resolve an exception, or release payment.
- A suggestion can only become a decision through `POST /matches/{id}/decision`, which rechecks blocking exceptions, duplicate review, invoice version, and the actor’s approval permission.
- Any invoice edit invalidates prior reconciliation decisions for that version.

## 6. Data integrity and security

- Money uses `DecimalField`; quantities/rates use fixed-precision decimals; no floats for financial values.
- Candidate scores/confidences are dimensionless probabilities only when produced by a trained, versioned model.
- Signed document access continues through `/api/v1/invoices/{id}/source`; no public file URLs are added.
- Upload/import validation remains in existing invoice/procurement/statement paths.
- Model artifacts are stored under private media/storage, never exposed via API.
- Audit metadata excludes raw document bytes, API keys, and sensitive financial values not needed for traceability.

## 7. Delivery phases

1. **Foundation**: new app, models, migrations, settings, URLs, permissions, audit helpers, tests.
2. **Engine**: feature extraction, candidate generation, hybrid orchestration, four-way checks, sessions, Celery task, API, tests.
3. **ML lifecycle**: feedback, controlled training/evaluation, version activation/rollback, monitoring API, tests with synthetic authorized data.
4. **Financial automation**: spend-leakage signals, duplicate/statement/payment views, decision workflow, reports.
5. **Enterprise UI**: workspace pages, comparison interface, charts, exports, navigation, typecheck and E2E smoke tests.

## 8. Verification gates

- `python manage.py check`
- `python manage.py makemigrations --check --dry-run`
- focused pytest suites for reconciliation, matching, invoices, phase3
- `npm run typecheck`
- tenant-isolation, no-auto-approval, idempotency, and ML-feedback tests
- deployment note documenting `EXTRACTION_PROVIDER`, Redis/Celery, and optional ML dependencies
