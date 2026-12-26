# KriyoHealth database design

| Model | Ownership and integrity |
| --- | --- |
| ServiceEvent | Required ERP branch FK, which determines tenant. Unique branch, source and source ID. Indexed by branch, service date and department. Decimal, nonnegative money fields. |
| RevenueRule | Tenant FK. Unique rule code, service kind, source and effective date per tenant. Nonnegative absolute tolerance. Empty kind or source covers all values in that dimension. |
| RevenueException | Service event FK and optional tenant rule revision FK. Unique code per event. Snapshots expected, actual, signed difference and severity. Stores reviewer, version and recovered amount. |
| RevenueDecision | Exception and actor FKs. Ordered decision history with the previous state, new state and opaque evidence reference. |
| HealthcareInvoice | One-to-one link to an existing supplier invoice, which determines branch and tenant. Stores a department code only. |
| DepartmentScope and DepartmentGrant | Optional membership policy with unique branch-and-department grants. An empty policy denies all department records. |
| ReportSchedule | Membership-owned recurring report with its next run and one latest scope-bound snapshot. |
| Warehouse and audit | Existing warehouse and audit tables hold FEFO work, stock movements, lot quantities and action audit events. |

Imports require a branch and take its write lock. The entire file commits or rolls back. Identical source payloads replay safely and conflicting evidence fails the file. Event evidence is immutable through healthcare APIs. Decision writes take a row lock and verify the submitted version. The billed and collected amounts are per service line and must be allocated upstream when several services share an invoice.

Department grants use source department codes within a branch. A future cross-system taxonomy can map those codes onto organization cost centers. Extended evidence lives on the immutable service event and stores decimal amounts as strings. The indexed charge group supports cross-row duplicate detection within the same branch, department and source. Imports replay the same source ID and reject a reused posted billing identity within a charge group.

The schema migration adds healthcare-only tables. A separate migration registers the entitlement. Before reversing a migration in an environment with healthcare records, disable access, back up the data and confirm the retention and rollback plan. Rolling back the schema removes healthcare tables. The feature catalog marker survives reversal to preserve tenant configuration.

