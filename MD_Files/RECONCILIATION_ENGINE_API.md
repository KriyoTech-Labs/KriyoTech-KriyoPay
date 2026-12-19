# Reconciliation Engine — API and Operations

Base path: `/api/v1/reconciliation/`. All endpoints require an authenticated
KriyoConnect workspace member. Access is tenant-scoped and branch-aware; the
`X-Workspace` and optional `X-Branch` headers follow existing app conventions.

## Policy contract

- Exact/rule matching from `matching.services.run_matching()` is authoritative.
- Fuzzy candidate generation and optional ML ranking are advisory only.
- The engine never approves an invoice, releases a payment, or resolves an
  exception. Approval requires the existing finance/approver workflow.
- Confidence bands default to HIGH ≥ 0.95, MEDIUM ≥ 0.80, LOW < 0.80 and can
  be changed per tenant through `PATCH /policy`.
- `MLModelVersion` training is operator-triggered. Without an active artifact,
  candidate scores are labelled `RULE_FALLBACK` and `probability=false`.

## Endpoints

| Method    | Path                            | Purpose                                                    | Roles                                      |
| --------- | ------------------------------- | ---------------------------------------------------------- | ------------------------------------------ |
| GET       | `/overview`                     | KPIs and chart data                                        | Finance readers, Purchase, Approver, Store |
| POST      | `/sessions`                     | Create a scoped run; supports `idempotency_key`            | Finance/Owner                              |
| GET       | `/sessions`                     | List sessions                                              | Finance readers, Purchase, Approver, Store |
| POST      | `/sessions/{id}/run`            | Queue (`synchronous=false`) or run inline                  | Finance/Owner                              |
| GET       | `/matches`                      | List match evidence, items, and decisions                  | Finance readers, Purchase, Approver, Store |
| POST      | `/matches/{id}/decision`        | Record `APPROVED`/`REJECTED`/`SENT_FOR_REVIEW`             | Approver/Finance/Owner                     |
| GET       | `/candidates?invoice_id=`       | Advisory candidate ranking                                 | Finance readers, Purchase, Approver, Store |
| POST      | `/candidates/{id}/decision`     | Accept/reject candidate and record feedback                | Approver/Finance/Owner                     |
| GET       | `/extraction-corrections`       | Human correction history                                   | Finance readers, Purchase, Approver, Store |
| POST      | `/extraction-corrections`       | Record correction; optionally apply to an editable invoice | Finance/Owner                              |
| GET       | `/quality-inspections`          | Fourth-way acceptance evidence                             | Finance readers, Purchase, Approver, Store |
| POST      | `/quality-inspections`          | Record accepted/rejected quantity for a GRN                | Finance/Owner                              |
| GET       | `/leakage`                      | Confirmed and potential leakage signals                    | Finance readers, Purchase, Approver, Store |
| POST      | `/leakage/{id}/decision`        | Accept, dismiss, or resolve a signal                       | Approver/Finance/Owner                     |
| GET       | `/reports`                      | Report metadata via POST payload (see below)               | Finance readers, Purchase, Approver, Store |
| GET       | `/policy`                       | Tenant confidence and review policy                        | Finance readers, Purchase, Approver, Store |
| PATCH/PUT | `/policy`                       | Update tenant policy                                       | Finance/Owner                              |
| GET       | `/engine-status`                | Rules version, bands, ML availability                      | Finance readers, Purchase, Approver, Store |
| GET       | `/invoice-options?search=`      | Invoice picker for session scope                           | Finance readers, Purchase, Approver, Store |
| GET       | `/model-versions`               | Trained/active model history                               | Finance readers, Purchase, Approver, Store |
| POST      | `/model-versions/{id}/activate` | Activate an advisory model version                         | Finance/Owner                              |
| POST      | `/models/train`                 | Queue training from human feedback                         | Finance/Owner                              |

### Create a session

```json
{
  "name": "December supplier run",
  "invoice_ids": ["<uuid>"],
  "branch_ids": [],
  "policy": {},
  "idempotency_key": "december-run-1"
}
```

Leaving `invoice_ids` empty runs all invoices in the caller's accessible
branch scope. Empty `branch_ids` means the selected/all authorized branches.

### Reports

`POST /reports` accepts:

```json
{
  "name": "price-variance",
  "format": "xlsx",
  "from_date": "2026-12-01",
  "to_date": "2026-12-31",
  "vendor_id": null,
  "branch_id": null
}
```

`format` may be `json`, `csv`, `xlsx`, or `pdf`. Exports include a BOM for CSV,
safe cell typing for Excel, and `Cache-Control: private, no-store`.

Supported report names: `vendor-spend`, `price-variance`, `quantity-variance`,
`duplicate-invoice`, `gst-discrepancy`, `unmatched-transactions`,
`pending-approval`, `reconciliation-summary`.

## ML lifecycle

1. Reviewers accept or reject candidates through `/candidates/{id}/decision`.
   Rejections create immutable `MLMatchFeedback` rows.
2. `POST /models/train` queues `reconciliation.train_model`, which trains and
   evaluates LogisticRegression, RandomForest, and GradientBoosting candidates
   and records precision, recall, F1, false-positive and false-negative rates.
3. `POST /model-versions/{id}/activate` archives the current active version and
   activates the new one. A corrupt/expired artifact falls back to
   deterministic evidence scoring.
4. Training requires `scikit-learn` and `joblib` on the Celery worker. Without
   them, the endpoint returns a clear validation error and scoring continues
   with the labelled deterministic fallback. `rapidfuzz` is optional acceleration.

## Deployment notes

- Apply migrations: `python manage.py migrate reconciliation` (or full `migrate`).
- New tables: sessions, matches, match items, candidates, extraction corrections,
  quality inspections, ML versions/feedback, spend leakage signals, tenant policy.
- Artifacts are written under `PRIVATE_MEDIA_ROOT/reconciliation_models/`. Keep
  this directory private and out of public media URLs; include it in backups.
- Celery workers must use the same private media volume as the web process so
  trained artifacts are visible to scoring.
- All reconciliation writes append `AuditLog` rows with tenant, branch, actor,
  action, object, and metadata. Retain logs according to existing policy.

## Verification

```bash
cd backend
.venv\Scripts\python.exe manage.py check
.venv\Scripts\python.exe manage.py makemigrations --check --dry-run
.venv\Scripts\python.exe -m pytest reconciliation -q
cd ../Frontend
npm run typecheck
```

Sample import data is in `backend/reconciliation/samples/`.
