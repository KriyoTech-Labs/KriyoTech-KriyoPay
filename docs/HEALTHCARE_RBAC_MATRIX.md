# KriyoHealth access matrix

Healthcare requires an active workspace membership, supported billing state and the explicit `healthcare` entitlement. Tenant and branch scope apply to all operational reads and writes. Procurement also requires KriyoVerify and `po_grn_matching`.

| Existing role | Revenue | Procurement | Inventory |
| --- | --- | --- | --- |
| Owner | Import, review and approve a different reviewer's correction. Organization-wide owners configure rules. | Read, match as organization-wide owner | Read and pick |
| Finance | Import, review and approve a different reviewer's correction | Read, match when organization-wide | Read and pick |
| Approver | Read and approve a different reviewer's correction | Read | — |
| Purchase | — | Read | Read |
| Store | — | Read | Read and pick |
| Auditor | Read | Read | Read |

Use tenant role assignments to map hospital owners and administrators, finance managers, accountants, procurement and inventory managers, and compliance auditors where appropriate. Assign branch restrictions as needed. Review work is claimed by the first reviewer, and only the assigned reviewer can confirm or dismiss it. The approval step requires another actor. Existing ERP roles continue to control supplier invoice approvals and finance actions.

Organization-wide owners manage Healthcare department access for other workspace members. Existing members have access to all departments in their accessible branches until a restricted grant list is assigned. Each grant matches an exact branch and department code. An empty restricted list denies all departmental records.

Department scope constrains the executive dashboard, revenue imports and decisions, tagged invoices, and report generation and export. Shared inventory and unclassified supplier invoice selection and matching require broader access because those records span departments. Scheduled reports are personal. Access and the current branch/department scope are verified again when opening or exporting a snapshot.

Future clinical and patient access needs separate permissions and object-level access design.

