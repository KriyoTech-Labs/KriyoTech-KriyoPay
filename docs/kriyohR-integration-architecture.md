# KriyoHR as a Native KriyoConnect ERP Module

## Decision

KriyoHR becomes the **People & HR module inside KriyoConnect**. Customers use one KriyoConnect URL, login, workspace, navigation, support path, and product account. HR is a first-class KriyoConnect domain in the same deployed application and primary database; it is not sold or operated as a second platform.

KriyoHR remains the name of the HR product/module in product configuration and pricing. Its employee-facing pages and HR workflows move into KriyoConnect's dashboard and visual system.

## Why this needs a planned merge

Both products use Next.js and Django, but their existing foundations differ:

- KriyoConnect uses Django REST Framework, Django ORM, UUID workspace IDs, `User` + workspace `Membership`, and Bearer auth with `X-Workspace` scoping.
- KriyoHR's UI is Next.js/React 19 and calls a Django 5.2 API. That API currently adapts its existing Pydantic contracts, SQLAlchemy models/services, Alembic migrations, JWT users, and HR tenant IDs.
- KriyoConnect already has a driver directory, driver leave/schedules, driver salary, advances, and settlements. HR has broader employee, leave, attendance, and payroll domains.
- KriyoConnect currently resolves most plan access from the newest workspace subscription. Creating a second ordinary `Subscription` for HR would risk changing which plan existing Connect features see.
- Feature catalog prices are currently configuration/list prices; setting one does not itself create a charge.

So we should bring over the domain functionality, not copy the existing app and backend unchanged. In particular, do not run the KriyoHR server as a separate customer-facing service or let it keep a second login and tenant directory.

## Target shape

```text
KriyoConnect web app (Next.js)
  └── Workspace shell and shared identity
      ├── Finance, Procurement, Fleet, Operations, ...
      └── People & HR
          ├── Employee directory and profiles
          ├── Attendance, shifts, and timesheets
          ├── Leave and approvals
          ├── Payroll, payslips, declarations, reimbursements
          ├── Recruitment and onboarding/offboarding
          └── Performance, documents, engagement, helpdesk

KriyoConnect API (Django/DRF, one deployment)
  ├── existing accounts, tenants, admin_console, fleet, finance, ...
  └── hr domain app(s), mounted under /api/v1/hr/
      ├── Django ORM models and migrations
      ├── services/selectors/serializers/views
      └── adapters to finance, notifications, files, and audit

KriyoConnect PostgreSQL database
  ├── existing tenant/account/fleet/finance tables
  └── HR tables owned by the HR domain and keyed to Connect tenants/users
```

The API must derive the active tenant from Connect authentication and workspace membership on every request. The client must not choose an arbitrary tenant ID. HR routes check both normal role permissions and the HR product entitlement.

## Standalone KriyoHR pricing and entitlement

KriyoHR has its own Super Admin-managed product price and subscription state. A company may buy KriyoHR by itself or add it alongside its existing KriyoConnect plan. Product access is independent of the company's base plan.

### Billing design

Add product-level subscription records rather than adding a second ordinary plan subscription to a tenant:

- Add `KRIYOHR` to the product catalog and product access controls.
- Maintain a standalone KriyoHR plan catalog in Super Admin, separate from KriyoConnect plans. The initial Trail, Standard, Growth, and Enterprise prices, billing-cycle amounts, descriptions, and employee caps mirror the KriyoHR source catalog and are provisional until market research. Super Admin changes require a reason and audit entry.
- Add a tenant product subscription keyed by tenant + product, with lifecycle status, billing cycle, start/end/renewal dates, and trial/grace handling.
- Add a product purchase/payment reference to the existing verified Razorpay flow. Select a KriyoHR plan at order creation and persist its code, name, employee cap, amount, currency, cycle, and price revision on the payment so later catalog edits cannot alter a pending checkout or confirmed subscription.
- Grant HR only after server-side payment verification (or an explicitly granted trial/admin entitlement). Handle pending, failed, refunded, cancelled, past-due, grace, and suspended states consistently.
- Show KriyoHR as its own line in company subscription, payment, and invoice views. Do not silently add its fee to a Connect plan or claim a feature-catalog estimate was collected.

This avoids the current “newest subscription determines plan” behavior affecting other products. It also gives HR a standalone quote and renewal lifecycle. The existing monthly feature catalog may still show HR module prices, but it must not be treated as the charge source unless checkout explicitly records and verifies that purchase.

### Product access rules

- `kriyohR`/`kriyohr` is a product-level gate, with optional HR subfeature gates later (for example payroll or recruitment).
- Menu visibility is convenience only. Every `/api/v1/hr/...` endpoint enforces product entitlement and HR permission server-side.
- Existing Connect users, fleet, and finance routes continue to use the existing Connect plan access rules.
- A Super Admin support override is explicit, time-bounded when appropriate, reasoned, and audited.
- Define a customer data policy before expiry/suspension: recommended behavior is read-only export/access during a short grace period, then block HR mutations and interactive HR access while retaining records for the contracted retention period. Never delete HR data just because a subscription lapses.

## Identity, workspace, and role mapping

- Connect `User` is the sole login identity. Map HR accounts by an explicit source-user mapping or verified email plus tenant; never create a second password account.
- Connect `Tenant` is the sole company/workspace boundary. Map each existing HR tenant to exactly one Connect tenant using an explicit migration map. Do not match tenant names alone.
- Connect `Membership` determines which workspaces a user can enter. Introduce HR permissions/roles scoped to the membership, not a global HR role on the shared user.
- Preserve HR-specific roles (HR admin, manager, employee/self-service, approver) as permission sets attached to Connect workspace membership. Keep internal Super Admin staff distinct from customer HR administrators.
- Respect branch scope where an HR workflow is branch-specific; otherwise keep the record tenant-scoped and optionally add an HR location/department dimension.

## Canonical people and payroll boundaries

Do not collapse “employee” and “driver” into one record during the first integration. A driver may be an employee, a contractor, or a market truck owner; an employee may not be a driver.

- Establish the HR employee as the canonical employee/person profile for employee lifecycle, attendance, leave, and employee payroll.
- Add an optional link from a Connect driver to an HR employee, using an explicit link workflow and uniqueness constraints scoped to the workspace. Keep driver-only operational fields in Fleet.
- Treat HR monthly salary/payroll as the employee compensation ledger. Keep Connect trip earnings, driver advances, trip deductions, and settlements as fleet operational finance records.
- Agree on whether drivers' base salary is managed by HR or existing driver salaries; select one source of truth for each pay component and display cross-links to avoid duplicate pay runs.
- After an approved HR payroll run, expose a reviewed finance payable/journal interface with idempotency keys and source payroll IDs. Do not trigger bank payouts automatically in the first release.

## Data and persistence strategy

The target is Django ORM models and migrations under KriyoConnect's HR domain, using the Connect database and tenant/user keys. Preserve HR's legacy table IDs or add explicit legacy-ID mapping columns so histories and references survive.

1. Inventory every HR table, migration, foreign key, file, and scheduler job. Separate reusable business logic from SQLAlchemy session/database assumptions.
2. Build new Connect ORM models and map fields. Mark sensitive employee, banking, PAN/Aadhaar, salary, grievance, and document fields with strict permissions, encryption/retention review, and audit coverage.
3. Write an idempotent migration/import command that accepts a reviewed HR-tenant → Connect-tenant mapping, validates counts and references, handles duplicate email/employee/driver cases in a report, and can resume safely.
4. Migrate attachments to Connect private file storage; retain access checks and file metadata. Do not expose the old public upload paths for employee documents.
5. Reconcile row counts, totals, foreign keys, payslip history, leave balances, attendance, and audit history before switching reads/writes.
6. Keep the old KriyoHR database read-only as a rollback/archive source until reconciliation and owner sign-off are complete.

Do not point both applications at production writes during cutover. If a temporary dual-read migration is needed, keep it read-only, time-limited, and behind an explicit adapter.

## Frontend integration

- Move HR pages into the KriyoConnect dashboard route group (suggested route root: `/people` or `/hr`) and add a People & HR navigation group.
- Reuse KriyoConnect's workspace context, `apiFetch`, permission checks, notifications, dialogs, loading/error states, responsive shell, translations, and design tokens.
- Bring over HR workflows and domain-level components; adapt Tailwind/MUI use to the existing KriyoConnect component patterns. Do not adopt the KriyoHR standalone shell, auth context, or API token storage.
- Hide HR navigation when product access is absent and show the standalone HR subscription state/upgrade entry point in the company's plan area.
- Employee self-service pages use the same KriyoConnect login and enforce that the user can access only their own profile, documents, leave, attendance, and payslips unless their membership permissions allow more.

## Backend integration

- Create a bounded Django domain package such as `backend/hr/` (or the repository's chosen domain-app convention) and mount it under `/api/v1/hr/`.
- Port endpoint behavior in module slices, using DRF serializers/permissions and Django ORM. Preserve stable response behavior where useful, but switch auth and tenant derivation to Connect.
- Replace HR's JWT validation, user lookup, tenant resolution, SQLAlchemy session injection, database bootstrap/seed behavior, and scheduler startup with Connect mechanisms.
- Add `hr_access` permission checks and product-entitlement checks to reads, writes, exports, background jobs, and document links.
- Move recurring attendance and notification jobs to the existing Celery/worker setup with idempotent task execution and tenant-aware timezone handling.
- Integrate audit, notifications, private storage, and finance through domain services/events rather than direct cross-domain model writes.

## Super Admin and customer administration

Super Admin → Products/Pricing should show KriyoHR with its own configurable standalone cycle prices, status, and audit history. Company details should show HR subscription and effective access alongside Connect products. Authorized staff can provision a trial/grant with a reason; billing staff can prepare/record a quote or verified Razorpay checkout; no admin action should mark a gateway payment paid without verified evidence.

Workspace owners see KriyoHR as a distinct subscription in Billing & Plan. HR pricing is quoted as a company subscription initially; employee-count tiers can be added later once a commercial policy is chosen. The initial release must not invent a price or employee cap.

## Phased delivery

### Phase 0 — Baseline and product decisions

- Freeze this domain boundary, SKU name, billing cycles, trial/grace rules, price units, data retention, and initial HR workflows.
- Inventory the real source code and current HR database without changing either project; classify all UI routes, API routes, models, files, workers, and tests.
- Capture a restorable KriyoHR database backup and build a mapping template for workspaces, users, employees, and drivers.

### Phase 1 — KriyoConnect foundations

- Add KriyoHR product catalog, price versioning, tenant product subscription, entitlement resolver, audit changes, and Super Admin/company billing UI.
- Add HR permission vocabulary, route guards, API namespace, navigation group, and feature-disabled behavior.
- Keep the HR menu hidden until a workspace has a valid HR entitlement.

### Phase 2 — Core HR data and employee experience

- Import employee/org/department/designation and employee document models.
- Integrate directory, profile, employee self-service, and lifecycle onboarding/offboarding.
- Link drivers to employees where applicable and resolve duplicates with reviewed mappings.

### Phase 3 — Time and leave

- Integrate shifts, attendance, corrections, timesheets, leave balances/requests, calendars, approval flows, and notifications.
- Connect attendance and approved leave to payroll inputs with auditable calculation snapshots.

### Phase 4 — Payroll and finance

- Integrate salary structures, payroll runs, statutory declarations, payslips, reimbursements, and approvals.
- Reconcile HR salary with driver compensation. Add an approved-payroll-to-finance payable handoff, initially without automatic payout.

### Phase 5 — Remaining HR domains and retirement

- Integrate recruitment, performance, training, engagement, announcements, helpdesk/grievance, and HR analytics in priority order.
- Complete migration reconciliation, security review, operational runbooks, and cutover. Retire the separate KriyoHR UI/API only after sign-off and a rollback window.

## First integration slice

Start with **KriyoHR product entitlement/pricing + employee directory/profile + Connect identity/workspace mapping**. This proves the ERP shell, workspace boundary, and product subscription model before attendance or payroll writes can affect live financial records.

## Release gates

- One login and one workspace selector; no separate KriyoHR customer user/password table.
- HR API cannot read or mutate another workspace's people, attendance, documents, leave, or payroll.
- An unentitled workspace gets no HR navigation and receives a server-side denial on HR APIs.
- HR-only purchase/expiry does not change the company's KriyoConnect base plan or other product access.
- Replayed payment webhooks and payroll-finance handoffs are idempotent.
- Migration is repeatable, reports unresolved mappings, and reconciles sensitive/financial history before cutover.
- Payroll access, statutory data, payslip files, and employee documents are audited and restricted by role.
- KriyoConnect remains deployable as a single product, API, and database service.

## Decisions needed before the first code migration

1. KriyoHR price and available cycles (Super Admin will configure amounts; no amount is assumed here).
2. Whether to offer a trial and the grace/read-only period after failed renewal.
3. Initial workflow scope: recommended first slice above, with recruitment and advanced performance later.
4. Which current driver roles are employees and which driver salary components belong to HR payroll.
5. Which existing KriyoHR tenant data is production/customer data versus development/demo data.

