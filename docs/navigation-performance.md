# Navigation and API performance

## KriyoConnect ERP navigation

The workspace shell previously owned the route tree, name-based expansion preferences, and an inline search. Breadcrumbs independently inferred labels from URL segments. Exact-only highlighting missed record details, and Procurement repeated its own destination as a child.

The sidebar, command palette and breadcrumbs now share the catalog in `Frontend/src/lib/workspace-navigation.ts`. A category contains module links and one level of subpages. Entries use the canonical route as their stable key and can specify search terms, a contextual record label, badges, exact matching, or an existing create action. Control Tower remains a landing page with contextual shortcuts. Its direct links resolve to their canonical Fleet entries in the sidebar and breadcrumbs. The catalog builds a filtered route index from the established role and feature rules in `navigation-access.ts`. An authorized child moves up within its category if its parent page is unavailable.

| Business category           | Modules                                                                                                                                  |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Workspace                   | Dashboard, Control Tower, attention, approvals, notifications                                                                            |
| Sales & Customer Management | CRM, customer accounts and communications, quotations, contracts, transport orders                                                       |
| Supply Chain & Operations   | Transportation, dispatch, trip register, live tracking, fleet, drivers, vendors, procurement, warehouse                                  |
| Finance & Accounting        | Supplier and customer billing, invoice exceptions and follow-ups, expenses, settlements, accounting, banking and payments, profitability |
| People & Compliance         | Fleet documents, compliance, driver payroll                                                                                              |
| Intelligence & Analytics    | Reports, operational analytics, AI assistant and review                                                                                  |
| Administration              | Branches and users, custom fields, integrations, approval and SLA rules, settings, billing plan, audit logs                              |

### Access and preferences

- `/auth/me` supplies the role, feature entitlements, branch scope, and writable workspace status. The sidebar applies a branch-aware page list for branch-scoped memberships. Django continues to enforce membership, tenant and branch selectors, lifecycle, feature and action permissions on each request.
- The workspace switcher uses memberships returned by `/auth/workspaces`. Switching clears the selected branch and performs a full navigation to the new workspace's home or the driver phone view. The new page reloads profile, theme and API state. Favorites, recent routes and sidebar preferences are stored locally by user and workspace, and every shortcut is rechecked against the current permitted catalog before rendering.
- Quick Create opens the current trip form, transport-order dialog and invoice-upload dialog where allowed. Action availability is recalculated from the write policy, role and route entitlement. The two dialog URLs consume their create intent after opening.
- The sidebar uses the existing compact summary for workspace-wide invoice exceptions and pending approvals. These counts are omitted with an active branch because the response contains workspace-wide aggregates. Unread notifications continue to use the existing notification bell.

### Interaction and maintenance

- The desktop sidebar is 256px expanded and 68px collapsed. The icon rail opens floating submenus. Below 1024px, a modal drawer manages focus, Escape, backdrop and scroll lock. The drawer closes after a page selection. Focus outlines and reduced-motion styles apply in both modes.
- Open Find a page or press Ctrl+K / Cmd+K. The palette matches translated labels, keywords and approximate words. From the search field, use the arrow keys and Enter to open a result. Favorite controls also support Tab, and the Favorites list can reorder pins. Visit history stores up to eight canonical pages, without record IDs or query strings.
- Keep transaction details and integration callbacks contextual. The legacy `/banking` page calls endpoints absent from the current backend router. Keep its direct route available while linking users to the working Payments and Bank Reconciliation views. The separate platform-admin shell and public portal have their own navigation.
- The application currently supplies a single theme mode. Preferences are browser-local. Future work can synchronize them through an authenticated preference API and surface branch-level badge counts when corresponding scoped summaries are available. Audit full WCAG 2.2 AA conformance with assistive technologies before making a conformance claim.

### Implementation files

| Area                           | Files                                                                                                                             |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| Shell and controls             | `workspace-shell.tsx`, `workspace-sidebar.tsx`, `workspace-command-palette.tsx`, `product-breadcrumbs.tsx`, `branch-switcher.tsx` |
| Catalog and preferences        | `workspace-navigation.ts`, `navigation-access.ts`, `use-navigation-preferences.ts`                                                |
| Styling and translation        | `globals.css`, `locales/hi.json`, `locales/mr.json`                                                                               |
| Create entry points and access | Invoice and transport-order pages, `backend/invoices/views.py`                                                                    |
| Tests                          | Catalog and navigation-access unit tests, Playwright sidebar and fixtures, Django workspace lifecycle test                        |

### Verification

- Verified that all 83 catalog destinations resolve to existing Next.js page files or declared Fleet route parameters.
- Passed lint, TypeScript compilation, the production build, and 78 frontend tests. The full suite used a 20-second test timeout after existing UI tests hit the default timeout.
- Passed 20 sidebar, workspace, commercial and transport-order Playwright tests in desktop Chromium and mobile Chrome. Two desktop-only cases were skipped in the mobile project. The responsive test covered 1920, 1440, 1280, 1024, 768, 390, and 320px widths and checked scroll locking, keyboard focus containment, and focus restoration.
- Verified that the Django profile reports writable and read-only subscription states in an isolated SQLite test database.

## Changes

- Workspace navigation retains profile state on page changes and revalidates access on focus, branch selection, and every 30 seconds while visible.
- Sidebar badges request a compact tenant-scoped summary. This skips recent invoice serialization and financial analytics.
- Simultaneous default GETs share one network request, with a separate response body for each caller. Requests are scoped to access token and workspace. No completed API response is cached; writes and requests with custom options remain independent.
- Navigation prefetches a route on hover or keyboard focus rather than prefetching the entire visible sidebar.
- Invoice lists fetch the latest extraction in one bounded prefetch query, rather than querying confidence and extraction status separately for each row. Write responses still read the latest extraction after the action.
- Summary counts reuse status aggregates; Overview omits recent invoices because it no longer displays them.

## Client preview on this computer

The default `start-dev.ps1` runs Next.js development mode. Pages can compile on their first visit in this mode. For a client demonstration, stop the existing app processes and start the precompiled frontend:

```powershell
.\stop-dev.ps1
.\start-dev.ps1 -FrontendMode Production
```

The startup command builds into `Frontend/.next-preview`, starts `next start`, and also starts the existing backend, Redis and Celery services. The build happens once per startup and can take a few minutes; rebuild after frontend source changes. This is a local preview, not an internet production deployment.

If port 3000 is already occupied, the script keeps the existing frontend and prints a message. It does not silently replace another running server.

## Checks and limits

Frontend lint, TypeScript compilation, Python syntax and Django configuration checks are used for these changes. No automated workflow tests were requested. No before/after latency benchmark has been recorded, so a specific navigation-time reduction is not claimed. Backend response time, network conditions and initial JavaScript loading can still affect navigation.
