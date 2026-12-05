# KriyoConnect ERP product audit and redesign tracker

This inventory is based on the checked-in Next.js routes, their shared views, and the Django URL, permission, and model layers. “Implemented” describes code that was found or changed. Runtime behavior is unverified while testing is on hold.

## Architecture

- Next.js App Router serves the web app. Its authenticated workspace shell owns organization and branch context, the navigation catalog, search, notifications, and entry to approvals. React, MUI, and Radix are already in use. The mobile app has its own React Native navigation and client.
- The API is Django REST Framework. Domain apps own business data and transitions. PostgreSQL is the deployment database and Redis is configured for caching. Existing models, asynchronous jobs, and document delivery should be reused for workflow changes.
- Workspace membership, roles, plan entitlements, and branch assignments are applied at the backend permission and queryset layers. The UI also uses the authorized navigation catalog. Identity and tenant MFA are documented separately in [identity-gateway.md](identity-gateway.md).
- Existing reusable UI includes `product-ui`, `RecordDataGrid`, finance controls, status badges, validation, skeletons, and empty states. Remaining inconsistencies include locally styled headers, different pagination patterns, duplicate loading and error treatments, and leaf pages that inherit older color literals. Some pages load or delegate to multiple endpoints, which the route inventory identifies by source component.

## Module inventory

| Area and verified entry points | Dependencies and access | Static status and redesign priority |
| --- | --- | --- |
| Executive overview, Control Tower, and Reports | `business_analytics`, dashboard reports, fleet tracking; role, feature, and branch checks | Analytics and drill-through code present. Align module-level metrics with approved denominators and preserve existing report and export rules. P2 |
| Supplier invoices, payments, and bank reconciliation | `invoices`, `matching`, `payments`, `ledger`, and `settlements`; finance, approved reviewer, and auditor access by route | Workflow and financial action code present. Standardize register ordering and feedback without changing payment allocation, tax, or reconciliation rules. P1 |
| Accounting and financial notes | `ledger.Account`, `ledger.JournalEntry`, and finance note views; workspace and branch-scoped finance reads | Chart of accounts and journal are read-only registers. Add server sorting and practical filters before changing detail and document workflows. P1 |
| CRM and quotations | `commercial` lead, quotation, line-item, PDF, and transition handlers; write access for authorized owner, finance, and fleet roles | Connected lead and quote lifecycle present. Improve result density, filters, and record navigation while preserving transition authorization. P1 |
| Procurement and vendors | `procurement.PurchaseOrder`, `GRN`, revisions, vendor mappings, invoice matching and imports; role-specific reads and writes | Forms, imports, and document views are present. Procurement controls currently precede the page heading and use a separate record workflow selector. Reorder the page and share empty, loading, and retry states. P1 |
| Inventory and Warehouse | `inventory.StockItem`, `StockLocation`, `StockBalance`; tenant and branch scoped register reads | Read-only stock, items, and locations are exposed in the workspace. Other inventory model capabilities require endpoint and workflow verification before exposure. P1 |
| Fleet, dispatch, tracking, driver operations, and freight billing | `fleet`, split fleet domain apps, commercial orders, settlements, driver app; fleet role and entitlement checks | App-backed screens are present. Shared components, date and currency presentation, and record continuity need a dedicated migration per operational workflow. Driver pay is fleet settlement functionality. P2 |
| Workflow, approvals, notifications, and exception queues | `approvals`, `exceptions_app`, `notifications`, SLA rules, invoice and fleet workflows; role and action checks | Existing approval, queue, and rule code. Preserve legal transitions and validate the actual workflow state for every action. P2 |
| Documents, inbound messages, and token portals | Document handlers, Gmail/inbound email, WhatsApp, portal links, private file storage; membership or token-scoped route access | Invoice and fleet documents and existing portals are present. File and status components are candidates for reuse. Provider configuration and delivery remain live dependencies. P3 |
| Workspace and platform administration | Accounts, tenant models, audit, subscriptions, entitlements, integrations, admin console and staff permissions | Separate surfaces exist for organization and platform management. Apply shared design conventions without merging roles or permission paths. P3 |
| Full HR, projects, and manufacturing suites | No matching workspace product route found in the current inventory | Leave out of the redesign unless a backed workflow is verified. |

See the [route inventory](product-route-inventory.md) for the source-level index.

## Implementation sequence

1. Reuse the existing tokens and add a shared page heading, data feedback, and pagination for transactional modules.
2. Ship an integrated finance, warehouse, procurement, and sales pass. Keep route, authorization, entity, and money contracts stable. Add explicit read-only sorting or filtering only where the backend can apply it across the authorized result set.
3. Migrate finance detail, fleet, documents, operational queues, settings, and administration by workflow. Use actual audit, document, and relationship records for detail views. Keep forms and documents on their existing save, state, and output endpoints.
4. Verify responsive behavior and accessibility, role and branch controls, business workflows, regression suites, and performance when testing resumes.

## Verification and release state

The full redesign is in progress. Functional and accessibility checks, performance measurements, lint, type checking, builds, and deployment are deferred. No module is certified complete on the basis of the code inventory.

## Implemented in this pass

| Area | Change | Main files |
| --- | --- | --- |
| Shared design | Token-backed page headings, panels, filter toolbars, contextual status chips, and loading, empty, and retry states. Kept the existing MUI grid for density, column visibility, and keyboard navigation. Added a keyboard skip link across the authenticated workspace. | `Frontend/src/components/enterprise-page.tsx`, `record-data-grid.tsx`, `status-badge.tsx`, `workspace-shell.tsx`, `Frontend/src/app/globals.css` |
| Accounting and warehouse | Chart of accounts, journal, stock balances, items, and locations now use server sorting and pagination. Relevant tabs support status filters. Journal entries have date ranges and a drawer with actual journal lines, totals, reference, and posting date. | `Frontend/src/features/accounting/workspace.tsx`, `Frontend/src/app/(dashboard)/warehouse/page.tsx`, `Frontend/src/components/workspace-register.tsx` |
| Procurement | Purchase orders and goods receipts use the same register and can open existing record details. Imports, entry forms, and service acceptance load on demand and keep form values while collapsed. | `Frontend/src/features/procurement/workspace.tsx`, `Frontend/src/components/procurement-controls.tsx`, the purchase order and goods receipt pages |
| Sales and finance | CRM and quotations share standardized headings, filter clearing, result states, and pagination feedback. Supplier invoices, payments, bank reconciliation, and invoice approvals adopt the shared heading. Invoice upload actions use the existing create permission. | `Frontend/src/features/commercial/workspace.tsx`, CRM, quotations, invoices, payments, bank reconciliation, and approvals pages |
| Operations and settings | Transport orders, customer accounts, Needs attention, Users and roles, Branches and access, Billing & plan, and views served by `Phase2Tool` adopt the shared heading. Reports and notification functions retain their existing handlers. | `Frontend/src/app/(dashboard)/` route pages and `Frontend/src/components/phase2-tools.tsx` |

### Register API

| Endpoint | Contract |
| --- | --- |
| `GET /api/v1/accounting/{accounts,journal}`, `GET /api/v1/warehouse/{balances,items,locations}` | Existing result shape with optional register-specific status, ordering, and bounded page size |
| `GET /api/v1/purchase-orders/register`, `GET /api/v1/grns/register` | Paginated summary rows with search, server ordering, status, and date filters |
| `GET /api/v1/accounting/journal/<entry-id>` | Journal header and a paginated set of actual debit and credit lines |

Register calls use existing membership permission and selected-branch scoping. The server allowlists sorts and status values, validates dates, and limits pages to 50 rows. Existing procurement list and write contracts still support the older workflow forms. No schema changes were introduced. Decimal values remain exact API strings. This pass leaves tax, posting, inventory, approval, and payment calculations in the existing services.

### Remaining work

- Complete remaining fleet specialties, document and portal screens, administration, and other leaf routes. Heading adoption only covers the shared layout where a workflow change is not listed.
- Migrate remaining high-volume lists to server pagination. The older procurement workflow selectors still use their existing capped list endpoints, and some finance queues aggregate pages in the client.
- Extend record detail and activity history from real audit data. Broader saved views, dark theme rollout, and per-module export controls remain pending.
- Run role and branch isolation checks, keyboard and screen-reader validation, mobile viewport checks, workflow regression checks, and performance measurements before a release.

## Fleet and logistics implementation

| Workflow | Implemented change |
| --- | --- |
| Trip register | Server-paginated cards and table, branch-scoped totals, status filters, and debounced search across trip details and manifest orders. Exact trip links use the trip ID. Table/card selection survives page changes. Trip stage actions are shown for the corresponding operational or review roles. |
| Dispatch and live tracking | Dispatch shows active manifest trips for multi-stop and split orders. Dispatch operators can open the right trip, GPS feed, or billing review. Live tracking keeps a linked trip selected as the feed refreshes and explains when that trip is unavailable in the current branch. GPS feed and location history apply selected-branch scoping. |
| Proof of delivery and billing | Logistics document review accepts a valid manifest relationship and requires an explicit trip when the proof could belong to several trips. Ready to Bill exposes the existing attention filter, keeps the current filter in the URL, and links back to the exact trip. Existing verification and invoice-draft actions still use their original endpoints. |
| Lorry receipts | The register now reads the API’s paginated response and applies search and status across all matching receipts. The page reports branch-scoped status counts, links to the recorded trip, and loads eligible orders when the operator opens the issue form. PDF, e-way bill, and cancellation controls remain in place. |
| Fleet navigation | Fleet subnavigation shows destinations the current role and branch scope can open. Dispatch planner, trip creation, dock scheduling, logistics documents, and invoice handoff pages use the shared heading. |
| Maintenance and work orders | Maintenance history uses server-side paging, search, and due-status filters within the selected branch. Service records link to their work orders, and operators can return a vehicle to service from the breakdown queue or maintenance history. |
| Fuel accounting | The entry register supports server-side search, review filters, and pagination. Summary totals and CSV exports cover all matching entries in the applied date range. Entries link to the corresponding trip. |
| Driver settlements | The salary register opens on the current month with an option to see all periods. Operators can prepare drafts from effective pay policies and approved trip earnings, fix per-driver discrepancies, and submit drafts for independent review. Authorized finance users can record payments. The same workspace shows reimbursements, advances, deductions, and reversals, and the driver ledger export defaults to the selected month. Advance recoveries account for approved payment reversals when calculating the available salary balance. |

The trip list at `GET /api/v1/fleet/trips` retains its existing array response by default. Passing `view=register` adds a paginated response with `status_counts`, `register_status`, and optional `trip_id`. `GET /api/v1/fleet/lorry-receipts` keeps its existing pagination envelope and adds `status_counts`. No schema changes were added.

`GET /api/v1/fleet/maintenance?view=register` returns paginated records and counts for the selected branch. `GET /api/v1/fleet/fuel` supports `view=summary` and `view=entries`. `GET /api/v1/fleet/driver-salaries?period=YYYY-MM` filters the existing array response by month. Fuel accounting and driver settlements continue to use workspace-wide data under their existing API permissions. These changes require no schema migration.

### Remaining fleet redesign

- Return-load offers, fleet exception resolution, and trip follow-ups.
- Shipment portals, customer notifications, and related customer-facing handoffs.
- Workshop parts and inventory, tyre lifecycle, vehicle compliance documents, and predictive maintenance.
- Fuel telemetry and fuel-card reconciliation, driver scorecards, and fleet operational reports.
- Server-side pagination for the dispatch overview, high-volume order and billing lists, and the all-period settlements register and supporting lists.

Testing, builds, migrations, and deployment are deferred for this pass.
