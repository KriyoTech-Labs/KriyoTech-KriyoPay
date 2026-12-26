# KriyoConnect CRM modernization

## Repository map

KriyoConnect uses the Next.js App Router, React and TypeScript under `Frontend/src/app`. `WorkspaceLayout` provides workspace identity, navigation, product switching, the ERP command palette, notifications and global quick creation. CRM routes share that shell and use MUI, Mantis and the existing product components. CRM data reads and writes use `Frontend/src/lib/crm-api.ts` and the authenticated `apiFetch` client. Page-local state covers records, filters and loading.

Django mounts `sales_crm` at `/api/v1/sales/`. PostgreSQL is configured in the normal environments, with SQLite available for isolated tests. Existing deployment files configure PostgreSQL, Redis and Celery. CRM models, serializers, routes and tasks live in the existing app. Membership supplies the tenant and role. Feature entitlements and product access come from the existing admin catalog and workspace profile.

| Area | Existing implementation to reuse | Gap and modernization target |
| --- | --- | --- |
| Navigation | ERP shell, workspace access context, global quick actions and command palette | Group CRM destinations by job, expose implemented routes and apply CRM entitlements consistently. |
| Dashboard | Metrics, time series, funnel, pipeline, sources and team performance API | Add accurate scoped indicators, real activity and task views, and only expose filters backed by data. |
| Leads | Lead CRUD, filters, import/export, scoring, duplicate lookup and atomic conversion | Connect activity and related records, fix bulk archive semantics, add configurable presentation and test sorting and pagination. |
| Companies and contacts | Tenant-owned company/contact records and links to leads and opportunities | Reuse these records in detail views. Establish verified ERP identity mapping before merging or linking customer masters. |
| Deals | Opportunities, pipelines, stage records, board and transition endpoint | Add reliable editing, stage configuration, counts and values. Preserve existing status semantics while designing support for custom stages. |
| Engagement | Activities, tasks, communications, suppression list and email templates | Expose real follow-up management. Use the existing mail provider and keep approval distinct from actual delivery. |
| Search | ERP command palette and rate-limited workspace search | Add bounded, tenant-scoped CRM record searches using the existing service and record links. |
| Lead generation | Discovery, research, qualification, scoring and execution history | Repair broken routes and placeholder paths. Verify providers and approval requirements before live calls. |
| Automation | Workflow definitions, execution records, Celery tasks and n8n-related modules | Require real persisted outcomes, idempotency, validated transitions and appropriate role checks before exposing controls. |
| ERP integration | Commercial quotations and Fleet customer master are separate from CRM companies | Reuse existing ERP services and shared identifiers when a verified mapping is available. |
| Quality | Django CRM model/API tests, automation tests and Playwright workspace fixtures | Add workflow and isolation regressions. Use real Django endpoints for API verification and fixture data for repeatable UI checks. |

No Exora, Dataforge or Justdial provider adapters were found in the CRM app. Existing AI services and providers require environment-specific verification. Fixture responses must never be shipped in application code.

## Design and delivery sequence

1. Keep the branded ERP shell and add CRM-specific grouped navigation and compact, responsive page scaffolding. Reuse the parent permission and identity context.
2. Validate the dashboard, then connect register rows to shared record details, related records and activity. Keep list operations server-paginated. Prefer existing components and use scoped styles for CRM-only visual changes.
3. Repair the pipeline and tasks workflows before exposing their entry points. Extend ERP search and quick creation through their existing contracts.
4. Resolve agent, campaign and workflow placeholders before presenting those operations as complete. Validate any ERP identity linkage independently before coupling commercial and financial records.
5. Run targeted unit, API and browser checks after each change, followed by broader verification. Record pre-existing toolchain failures separately from regressions introduced in this work.

Schema changes require migrations compatible with existing records. External integrations and production deployments are separate validation steps.

## Implemented interfaces

| Area | Behavior |
| --- | --- |
| Dashboard and shell | CRM navigation uses the ERP identity and workspace context. Sales analytics opens independently of Fleet. Dashboard snapshots accept owner, deal pipeline, and created-date filters. The lead and revenue trend cards keep their own reporting periods. |
| Records | Leads, contacts, companies and opportunities have shared detail layouts, in-place editing, related links and tenant-scoped activity timelines. Lead conversion reuses the existing transactional endpoint. |
| Registers | The lead register supports server-side sorting, CSV import and filtered export, duplicate review, a paginated Kanban view and named saved views. Saved views are stored per user and workspace on the current browser. |
| Pipeline | The board displays server-calculated stage totals, value and weighted value. Drag and keyboard stage changes use the same endpoint and restore the previous card on failure. Pipeline settings configure the order and probability of the existing CRM stages. |
| Tasks and activities | Follow-ups can be created, edited and completed. Record timelines accept notes, calls and meetings. Global search and quick actions reuse the ERP command palette and navigation. |
| Workflows | Workspace managers can create, activate and run immediate follow-up actions. Runs record their outcome, replay the same idempotency key, and roll back task creation if any step fails. |
| Campaigns and agent | Campaign draft editing, launch state, pause, analytics and recipient approval use the existing APIs. Imported lead review uses existing leads, and company research returns a stored execution ID. |

## API changes

All CRM paths are relative to `/api/v1/sales` and use the existing workspace authentication. Existing resource IDs and response fields remain in place except where a previously nonfunctional operation now returns its actual state.

- `GET /dashboard` and `GET /dashboard/funnel` accept `owner`, `pipeline`, `start_date` and `end_date`. The pipeline scopes opportunities. The dates scope record creation. Task counts use the selected owner and their current deadlines. Dashboard metrics add `weighted_pipeline_value`, `won_revenue` and `overdue_tasks`.
- `GET /leads` and `GET /leads/export` share the same filters and allowlisted ordering. `POST /leads/bulk-update` accepts `archived: true` with `lead_ids`. `GET /leads/duplicates` reports groups by email or phone and bounds the records returned in each group.
- `GET /opportunities?include_stage_totals=true` adds a `stage_totals` array alongside the paginated results. `PATCH /opportunities/{id}/stage` updates the stored weighted value and records a stage activity.
- `GET /tasks` and `GET /activities` accept `search` and pagination. `/tasks/{pk}` supports the persisted numeric task ID.
- `POST /automations/{id}/trigger` accepts an optional string `idempotency_key`. Supported workflow steps create immediate tasks, with optional due-date offsets. Errors are visible in execution history.
- `POST /ai/discover` reviews the workspace's imported leads and preserves their IDs. `POST /ai/research/{company_id}` uses the same service as `POST /companies/{company_id}/research`.
- `GET /api/v1/search/workspace` adds categorized and bounded CRM results for eligible roles with the corresponding CRM feature enabled.

## Scope and release checks

No schema migration is required for this increment. SQLite API tests cover tenant isolation, state transitions, rollback, and arithmetic. Load, concurrent row locks, and query plans on production-scale PostgreSQL still require a staging run.

Remaining work includes custom stage identities and sales targets, shared ERP customer identity and downstream quotation-to-cash mappings, record attachments and custom fields, calendar integration, organization-wide table preferences, automatic trigger scheduling, and provider-backed lead discovery and campaign delivery. Those integrations need verified services, permissions, and staging configuration. The business process must continue to use the existing financial approval routes.

## Files by area

- CRM frontend under `Frontend/src/app/(dashboard)/crm`, including the shell, dashboard, shared details, leads, companies, contacts, pipeline, tasks, activities, settings, campaigns, agent and automation.
- Shared frontend integration in `Frontend/src/lib/crm-api.ts`, `navigation-access.ts`, `workspace-navigation.ts`, the ERP command palette and the existing Mantis data table.
- Django implementation under `backend/sales_crm`, CRM product checks in `backend/admin_console/product_access.py`, and categorized workspace search in `backend/invoices/workspace_search.py`.
- Automated coverage in `backend/sales_crm/tests.py`, `Frontend/src/e2e/crm-dashboard.spec.ts`, and the frontend navigation tests.

## Verification record

- Django CRM tests on isolated SQLite: 39 passed. Django system check passed, and the CRM migration dry run reported no changes.
- Chromium CRM browser tests: 2 passed. Coverage includes CRM access without Fleet, the date-period request, narrow viewport width, task creation, the Add lead deep link, and activity logging on a lead detail page.
- Frontend navigation tests: 16 passed. CRM-scoped TypeScript and lint checks passed.
- The broader frontend suite initially reported four failures. The two navigation failures were addressed and the targeted suite passed. Two Admin UI expectation failures remain outside this change.
- The additional Warehouse and Accounting tests returned two failures in the existing register paginator. The production webpack bundle compiled, then the existing Rule Reconciliation MUI Stack type error stopped the build at the type-check stage.
