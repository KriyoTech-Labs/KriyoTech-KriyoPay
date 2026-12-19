# KriyoConnect ERP global command center

The workspace shell previously kept search and Quick Create in the sidebar, profile controls in the sidebar footer, and AI chat behind a floating launcher. The header provided breadcrumbs, branch selection, language, and notifications. The command center brings common actions into the header and reuses the existing route registry, authentication, branch selection, business forms, and assistant.

## Navbar and responsive layout

| Region              | Controls                                                                                                                          |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Navigation          | Desktop rail toggle, mobile navigation drawer, and route-aware breadcrumbs                                                        |
| Search              | One command palette for pages, business records, Quick Create, workspace switching, favorites, and recent activity                |
| Actions and account | Branch, language, Quick Create, Kriyo Intelligence, approvals, notifications, account details, preferences, support, and sign-out |

The organization picker remains in the sidebar. The mobile drawer can open the same command palette as the navbar. At widths below 768px, branch, language, Quick Create, AI, and approvals move into Workspace actions. Navigation, current page, search, notifications, and profile remain on the header row. The existing mobile breakpoints and desktop rail widths are unchanged. The truck documents detail page supplies its registration number to the breadcrumbs once the authorized data loads.

## Data and access

- `GET /api/v1/search/workspace` accepts 2–100 characters. It returns at most five records per supported category for supplier invoices, fleet customers, and transport orders. Each queryset applies tenant and branch scope and checks the relevant role and feature permissions. The endpoint uses per-user throttling and sends no-store headers. The palette debounces requests by 275ms, cancels obsolete requests, and keeps up to five recent searches in memory until workspace or branch context changes.
- Quick Create uses the existing permission-filtered actions for invoice upload, transport orders, and trips. The menu prioritizes actions in the current business category.
- Approval previews use the same eligible invoice query as the review queue, including earlier workflow steps, assignments, active delegation, and self-approval restrictions. The preview returns an exact eligible count and at most six items, with step deadlines and submission times where available. Decisions still use the existing review dialog and its server-side validation and audit logging.
- Notifications use the authenticated tenant and recipient inbox. The API rechecks the current role and entitlements for known producer destinations. Daily digest counts are filtered again when read. The bell starts with 30 recent eligible notifications and can expand the displayed list. Bulk read applies to the authorized displayed IDs. The existing notification register and preferences remain available.
- The Kriyo Intelligence side panel loads chat content on demand. It uses the existing read-only assistant with server-authorized workspace, branch, and role context. A branch change clears the conversation and aborts a pending request through the existing chat flow.
- Workspace switching reloads the application in the selected membership and clears the previous branch. Preferences store canonical page paths, while business search terms stay in memory.

## Files by area

| Area                         | Files                                                                                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Header and shared controls   | `workspace-navbar.tsx`, `navbar-button.tsx`, `workspace-shell.tsx`, `workspace-sidebar.tsx`, `branch-switcher.tsx`, `language-picker.tsx`   |
| Breadcrumbs and record links | `product-breadcrumbs.tsx`, the truck documents workspace, invoice register, customer directory, and approval queue                          |
| Palette and AI               | `workspace-command-palette.tsx`, `workspace-navigation.ts`, `chatbot-launcher.tsx`, Hindi and Marathi locale files                          |
| Approvals and notifications  | `approval-center.tsx`, `notification-bell.tsx`, `phase2-tools.tsx`, `backend/invoices/phase2_extended.py`, `backend/notifications/inbox.py` |
| Search endpoint              | `backend/invoices/workspace_search.py`, invoices URL configuration, and membership permissions                                              |
| Regression coverage          | Navbar Playwright spec, sidebar/settings/assistant Playwright updates and fixtures, and Django command center tests                         |

## Remaining scope

The current theme provider supplies workspace branding and the application uses one theme mode. Support uses the configured contact email. The approval center is for invoice decisions, and record search covers the three wired record types. Notification counts refer to recent eligible notifications loaded in the preview. Notifications and approvals refresh on focus and use one-minute polling while visible.

The command palette supports arrow keys, Enter, Escape, and visible keyboard focus. Shared dialog and menu primitives manage focus and layering. The requested viewport checks, end-to-end verification, WCAG audit, and performance measurements remain pending. Potential follow-up work includes expanding record types, adding inbox cursors for older notifications, and switching polling to a scoped real-time channel if operational demand warrants it.
