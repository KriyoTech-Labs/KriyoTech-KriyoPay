# KriyoHealth test plan

| Area | Required verification |
| --- | --- |
| Import and revenue | CSV and XLSX, valid matched billing, missing billing, duplicate replay, conflicting replay rollback, effective rules and money precision |
| Review | Claim, confirm, reject stale writes and self-approval, approve through another account, capture evidence and recovery, verify dashboard calculations |
| Access | Disabled entitlement, tenant and branch isolation, disallowed roles, stale version, read-only workspace behavior |
| Department access | Exact branch/department grants, rejected mixed-department imports, hidden object and procurement reads, revoked snapshots, and an empty restricted policy |
| Advanced rules and reports | Tariff, duplicate charge, final insurer settlement, refund and receipt evidence, scoped CSV/PDF exports, scheduling, and personal snapshot ownership |
| Procurement | Tagged invoice subsets, existing duplicate and three-way matching rules, verification entitlement |
| Inventory | Expiry counts, low stock, earliest valid batch first, insufficient eligible stock atomicity and held stock isolation |
| Frontend | Healthcare links, workspace route guard, branch and date filters, review action state, accessible labels and mobile layout |
| Regression | Warehouse workflows, universal reconciliation, invoice integrations, shared navigation and wider tests where available |
| Before pilot | PostgreSQL concurrent workload, upload latency and memory, restore drill and security assessment with deployment-specific requirements |

Run from `backend` with an isolated test database.

```powershell
.venv/Scripts/python.exe manage.py check
.venv/Scripts/python.exe manage.py makemigrations --check --dry-run
.venv/Scripts/python.exe -m pytest healthcare/tests.py inventory/test_warehouse_work.py rule_reconciliation/tests_universal.py -q
```

Run frontend type checks and navigation tests from `Frontend`. Use synthetic data for browser and pilot demonstrations.

