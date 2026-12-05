# ERP route inventory

Checked-in App Router page entries, grouped by route family. Direct calls are literal API references in the page itself. Shared views, feature services, and dynamic requests can supply further dependencies. The source paths identify where to continue the audit. Runtime status and individual permission behavior are unverified. See the [module audit](product-redesign.md) for backend and permission context.

## Platform administration

| Route | Source entry | Direct API and feature references |
| --- | --- | --- |
| `/admin-console/audit-logs` | [page](../Frontend/src/app/(admin)/admin-console/audit-logs/page.tsx) | `../data-table` |
| `/admin-console/brand` | [page](../Frontend/src/app/(admin)/admin-console/brand/page.tsx) | See source |
| `/admin-console/companies/[tenantId]` | [page](../Frontend/src/app/(admin)/admin-console/companies/%5BtenantId%5D/page.tsx) | `/admin/companies/` |
| `/admin-console/companies` | [page](../Frontend/src/app/(admin)/admin-console/companies/page.tsx) | `/admin/auth/me`, `/admin/companies?q=`, `/admin/companies` |
| `/admin-console/partners` | [page](../Frontend/src/app/(admin)/admin-console/partners/page.tsx) | See source |
| `/admin-console/payments` | [page](../Frontend/src/app/(admin)/admin-console/payments/page.tsx) | `/admin/payments`, `/admin/companies?page_size=100`, `/admin/plans`, `/admin/auth/me`, `/admin/payments/offline`, `/admin/payments/`, `../data-table` |
| `/admin-console/plans` | [page](../Frontend/src/app/(admin)/admin-console/plans/page.tsx) | `/admin/plans`, `/admin/features`, `/admin/plans/` |
| `/admin-console/security` | [page](../Frontend/src/app/(admin)/admin-console/security/page.tsx) | `/admin/auth/change-password`, `/admin/staff/super-admins` |
| `/admin-console/settlements` | [page](../Frontend/src/app/(admin)/admin-console/settlements/page.tsx) | See source |
| `/admin-console/subscriptions` | [page](../Frontend/src/app/(admin)/admin-console/subscriptions/page.tsx) | `../data-table` |
| `/admin-console/usage` | [page](../Frontend/src/app/(admin)/admin-console/usage/page.tsx) | `../data-table` |
| `/admin-console/white-label` | [page](../Frontend/src/app/(admin)/admin-console/white-label/page.tsx) | `/admin/whitelabel/companies` |
| `/admin-console` | [page](../Frontend/src/app/(admin)/admin-console/page.tsx) | `/admin/dashboard/summary`, `/admin/companies` |
| `/admin-mfa` | [page](../Frontend/src/app/(admin)/admin-mfa/page.tsx) | `/admin/auth/mfa/setup`, `/admin/auth/mfa/`, `@/features/auth/identity-frame`, `@/features/auth/identity` |

## Identity and signup

| Route | Source entry | Direct API and feature references |
| --- | --- | --- |
| `/admin-login` | [page](../Frontend/src/app/(auth)/admin-login/page.tsx) | See source |
| `/forgot-password` | [page](../Frontend/src/app/(auth)/forgot-password/page.tsx) | `/auth/password-reset/request`, `@/features/auth/identity-frame` |
| `/invite/accept` | [page](../Frontend/src/app/(auth)/invite/accept/page.tsx) | `/auth/accept-invitation`, `@/features/auth/identity-frame` |
| `/login` | [page](../Frontend/src/app/(auth)/login/page.tsx) | `/branches`, `/auth/oauth/google/start?providers=1`, `/auth/oauth/google/start`, `/auth/logout`, `@/features/auth/identity-frame`, `@/features/auth/identity`, `@/features/auth/workspace-verification`, `@/features/auth/services/authService` |
| `/onboarding` | [page](../Frontend/src/app/(auth)/onboarding/page.tsx) | `/onboarding/workspace`, `/onboarding/plan`, `/onboarding/complete`, `/onboarding/plan?workspace_key=`, `/onboarding/branch?workspace_key=`, `/onboarding/branch` |
| `/reset-password` | [page](../Frontend/src/app/(auth)/reset-password/page.tsx) | `/auth/password-reset/confirm`, `@/features/auth/identity-frame` |
| `/signup` | [page](../Frontend/src/app/(auth)/signup/page.tsx) | See source |

## Workspace

| Route | Source entry | Direct API and feature references |
| --- | --- | --- |
| `/` | [page](../Frontend/src/app/page.tsx) | `@/features/enterprise-analytics/dashboard` |
| `/account-security` | [page](../Frontend/src/app/(dashboard)/account-security/page.tsx) | `@/features/auth/identity-frame`, `@/features/auth/workspace-verification` |
| `/accounting` | [page](../Frontend/src/app/(dashboard)/accounting/page.tsx) | `@/components/workspace-register` |
| `/ai-copilot/chat` | [page](../Frontend/src/app/(public)/ai-copilot/chat/page.tsx) | See source |
| `/ai-copilot` | [page](../Frontend/src/app/(public)/ai-copilot/page.tsx) | `/fleet/ai/copilot` |
| `/ai-review` | [page](../Frontend/src/app/(public)/ai-review/page.tsx) | `/ai-review/settings`, `/invoices/`, `/ai-review/suggestions` |
| `/approval-rules` | [page](../Frontend/src/app/(dashboard)/approval-rules/page.tsx) | See source |
| `/approvals` | [page](../Frontend/src/app/(dashboard)/approvals/page.tsx) | `/invoices/`, `/approvals/pending` |
| `/attention` | [page](../Frontend/src/app/(dashboard)/attention/page.tsx) | See source |
| `/audit` | [page](../Frontend/src/app/(dashboard)/audit/page.tsx) | See source |
| `/bank-reconciliation` | [page](../Frontend/src/app/(dashboard)/bank-reconciliation/page.tsx) | `/bank-reconciliation?source_for=`, `/bank-reconciliation?`, `/auth/me`, `/bank-reconciliation?accounts=1`, `/bank-reconciliation`, `/bank-reconciliation?suggestions_for=` |
| `/banking` | [page](../Frontend/src/app/(dashboard)/banking/page.tsx) | `./dashboard` |
| `/billing` | [page](../Frontend/src/app/(dashboard)/billing/page.tsx) | `/billing/summary`, `/billing/razorpay/create-order`, `/billing/razorpay/verify-payment` |
| `/branches` | [page](../Frontend/src/app/(dashboard)/branches/page.tsx) | `/branches`, `/users`, `/auth/me`, `/branch-assignments`, `/branches/` |
| `/bulk-actions` | [page](../Frontend/src/app/(dashboard)/bulk-actions/page.tsx) | See source |
| `/compliance` | [page](../Frontend/src/app/(dashboard)/compliance/page.tsx) | `./dashboard` |
| `/crm` | [page](../Frontend/src/app/(dashboard)/crm/page.tsx) | `@/features/commercial/workspace` |
| `/custom-fields` | [page](../Frontend/src/app/(dashboard)/custom-fields/page.tsx) | See source |
| `/duplicates` | [page](../Frontend/src/app/(dashboard)/duplicates/page.tsx) | `/duplicate-checks?decision=PENDING`, `/duplicate-checks/` |
| `/email-intake` | [page](../Frontend/src/app/(dashboard)/email-intake/page.tsx) | `/google/gmail`, `/email-ingestion/logs`, `/google/gmail/sync` |
| `/exceptions` | [page](../Frontend/src/app/(dashboard)/exceptions/page.tsx) | `/exceptions`, `/auth/me`, `/exceptions/` |
| `/financial-notes` | [page](../Frontend/src/app/(dashboard)/financial-notes/page.tsx) | See source |
| `/follow-ups` | [page](../Frontend/src/app/(dashboard)/follow-ups/page.tsx) | See source |
| `/grns` | [page](../Frontend/src/app/(dashboard)/grns/page.tsx) | `@/features/procurement/workspace`, `/grns/register` |
| `/integrations/gmail/callback` | [page](../Frontend/src/app/(dashboard)/integrations/gmail/callback/page.tsx) | `/google/gmail/oauth/callback` |
| `/integrations` | [page](../Frontend/src/app/(dashboard)/integrations/page.tsx) | `/api-keys`, `/webhooks`, `/api-keys/`, `/webhooks/`, `/webhooks/deliveries/` |
| `/invoices` | [page](../Frontend/src/app/(dashboard)/invoices/page.tsx) | `/invoices/?`, `/branches`, `/invoices/`, `/vendors` |
| `/notifications` | [page](../Frontend/src/app/(dashboard)/notifications/page.tsx) | See source |
| `/payments` | [page](../Frontend/src/app/(dashboard)/payments/page.tsx) | `/invoices/?status__in=PAYMENT_READY,EXPORTED&payment_status__in=UNPAID,PARTIALLY_PAID&payment_queue=1&page_size=50&page=`, `/invoices/`, `/vendors`, `/auth/me`, `/payments/instructions`, `/bank-reconciliation?accounts=1` |
| `/purchase-orders` | [page](../Frontend/src/app/(dashboard)/purchase-orders/page.tsx) | `@/features/procurement/workspace`, `/purchase-orders/register` |
| `/quotations` | [page](../Frontend/src/app/(dashboard)/quotations/page.tsx) | `quotations/`, `/commercial/quotations/`, `@/features/commercial/quote-editor`, `@/features/commercial/workspace` |
| `/reports` | [page](../Frontend/src/app/(dashboard)/reports/page.tsx) | See source |
| `/settings` | [page](../Frontend/src/app/(dashboard)/settings/page.tsx) | `/matching/settings`, `/auth/me`, `/settings` |
| `/settlements` | [page](../Frontend/src/app/(dashboard)/settlements/page.tsx) | See source |
| `/sla-rules` | [page](../Frontend/src/app/(dashboard)/sla-rules/page.tsx) | See source |
| `/users` | [page](../Frontend/src/app/(dashboard)/users/page.tsx) | `/users`, `/auth/me`, `/users/invite`, `/users/` |
| `/vendor-aliases` | [page](../Frontend/src/app/(dashboard)/vendor-aliases/page.tsx) | See source |
| `/vendors` | [page](../Frontend/src/app/(dashboard)/vendors/page.tsx) | `/vendors`, `/auth/me`, `/vendors/` |
| `/warehouse` | [page](../Frontend/src/app/(dashboard)/warehouse/page.tsx) | `@/components/workspace-register` |

## Control Tower

| Route | Source entry | Direct API and feature references |
| --- | --- | --- |
| `/control-tower/actions` | [page](../Frontend/src/app/(dashboard)/control-tower/actions/page.tsx) | `../../fleet/follow-ups/page` |
| `/control-tower/alerts` | [page](../Frontend/src/app/(dashboard)/control-tower/alerts/page.tsx) | `../../fleet/alerts/page` |
| `/control-tower/analytics` | [page](../Frontend/src/app/(dashboard)/control-tower/analytics/page.tsx) | `../../fleet/operational-reports/page` |
| `/control-tower/exceptions` | [page](../Frontend/src/app/(dashboard)/control-tower/exceptions/page.tsx) | `../../fleet/exception-center/page` |
| `/control-tower/live-tracking` | [page](../Frontend/src/app/(dashboard)/control-tower/live-tracking/page.tsx) | `../../fleet/live-tracking/page` |
| `/control-tower` | [page](../Frontend/src/app/(dashboard)/control-tower/page.tsx) | See source |

## Fleet

| Route | Source entry | Direct API and feature references |
| --- | --- | --- |
| `/fleet/[feature]` | [page](../Frontend/src/app/(dashboard)/fleet/%5Bfeature%5D/page.tsx) | `../page` |
| `/fleet/alerts` | [page](../Frontend/src/app/(dashboard)/fleet/alerts/page.tsx) | `/fleet/alerts`, `../fleet-alerts` |
| `/fleet/ar-automation` | [page](../Frontend/src/app/(dashboard)/fleet/ar-automation/page.tsx) | See source |
| `/fleet/booking-history` | [page](../Frontend/src/app/(dashboard)/fleet/booking-history/page.tsx) | `/fleet/booking-history`, `/fleet/booking-history/` |
| `/fleet/contracts` | [page](../Frontend/src/app/(dashboard)/fleet/contracts/page.tsx) | `../ar-automation/page` |
| `/fleet/customer-invoices` | [page](../Frontend/src/app/(dashboard)/fleet/customer-invoices/page.tsx) | `/fleet/orders`, `/fleet/trips`, `./invoice-register` |
| `/fleet/customer-notifications` | [page](../Frontend/src/app/(dashboard)/fleet/customer-notifications/page.tsx) | `/fleet/customer-notifications` |
| `/fleet/customer-portal` | [page](../Frontend/src/app/(dashboard)/fleet/customer-portal/page.tsx) | `/fleet/shipment-links` |
| `/fleet/customers` | [page](../Frontend/src/app/(dashboard)/fleet/customers/page.tsx) | `/fleet/customers` |
| `/fleet/dispatch-planner` | [page](../Frontend/src/app/(dashboard)/fleet/dispatch-planner/page.tsx) | `/fleet/orders`, `/fleet/drivers`, `/fleet/driver-schedules`, `/fleet/dispatch-plans/optimize`, `/fleet/dispatch-plans/`, `/fleet/driver-schedules/` |
| `/fleet/dispatch` | [page](../Frontend/src/app/(dashboard)/fleet/dispatch/page.tsx) | `/fleet/orders`, `/fleet/trips`, `/fleet/vehicles`, `/fleet/drivers`, `/fleet/follow-ups`, `/fleet/dispatch-recommendations?order_id=` |
| `/fleet/dock-schedule` | [page](../Frontend/src/app/(dashboard)/fleet/dock-schedule/page.tsx) | `/fleet/docks`, `/fleet/orders`, `/fleet/dock-appointments`, `/fleet/dock-appointments/`, `/fleet/detention/` |
| `/fleet/documents` | [page](../Frontend/src/app/(dashboard)/fleet/documents/page.tsx) | `/fleet/logistics-documents`, `/fleet/trips`, `/fleet/orders`, `/fleet/documents`, `/fleet/logistics-documents/` |
| `/fleet/driver-advances` | [page](../Frontend/src/app/(dashboard)/fleet/driver-advances/page.tsx) | `../driver-salaries/page` |
| `/fleet/driver-salaries` | [page](../Frontend/src/app/(dashboard)/fleet/driver-salaries/page.tsx) | `/fleet/drivers`, `/fleet/driver-salaries`, `/fleet/driver-advances`, `/fleet/driver-pay-policies`, `/fleet/driver-earnings`, `/fleet/driver-pay-policies/` |
| `/fleet/driver-scorecard` | [page](../Frontend/src/app/(dashboard)/fleet/driver-scorecard/page.tsx) | `/fleet/driver/scorecards?period=`, `/fleet/driver/safety-events?type=`, `/fleet/driver/bonuses?status=`, `/fleet/driver/analytics?period=`, `/fleet/driver/scorecards/calculate`, `/fleet/driver/bonuses/` |
| `/fleet/driver` | [page](../Frontend/src/app/(dashboard)/fleet/driver/page.tsx) | `/fleet/my-trips`, `/fleet/documents`, `/fleet/trips/`, `/fleet/follow-ups` |
| `/fleet/exception-center` | [page](../Frontend/src/app/(dashboard)/fleet/exception-center/page.tsx) | `/fleet/exceptions?`, `/fleet/exceptions`, `/fleet/exceptions/`, `/fleet/exceptions?export=csv` |
| `/fleet/finance-settings` | [page](../Frontend/src/app/(dashboard)/fleet/finance-settings/page.tsx) | `/fleet/drivers`, `/fleet/driver-pay-policies`, `/auth/me` |
| `/fleet/follow-ups` | [page](../Frontend/src/app/(dashboard)/fleet/follow-ups/page.tsx) | `/fleet/follow-ups`, `/fleet/follow-ups/` |
| `/fleet/freight-reconciliation` | [page](../Frontend/src/app/(dashboard)/fleet/freight-reconciliation/page.tsx) | `/fleet/freight-imports`, `/fleet/trips`, `/fleet/freight-import-rows/` |
| `/fleet/fuel-monitoring` | [page](../Frontend/src/app/(dashboard)/fleet/fuel-monitoring/page.tsx) | See source |
| `/fleet/fuel/explanations` | [page](../Frontend/src/app/(dashboard)/fleet/fuel/explanations/page.tsx) | `/fleet/fuel/explanations?` |
| `/fleet/fuel` | [page](../Frontend/src/app/(dashboard)/fleet/fuel/page.tsx) | `/fleet/fuel?`, `/fleet/fuel`, `/fleet/fastag/sync`, `/fleet/fastag/import-statement`, `/fleet/fuel/import-statement`, `/fleet/fuel?from=` |
| `/fleet/geofences` | [page](../Frontend/src/app/(dashboard)/fleet/geofences/page.tsx) | `./geofence-editor` |
| `/fleet/incidents` | [page](../Frontend/src/app/(dashboard)/fleet/incidents/page.tsx) | `/fleet/incidents?`, `/fleet/roadside-vendors`, `/fleet/incidents/` |
| `/fleet/live-tracking` | [page](../Frontend/src/app/(dashboard)/fleet/live-tracking/page.tsx) | `/fleet/live-locations`, `./trip-map`, `./fleet-live-map` |
| `/fleet/lrs` | [page](../Frontend/src/app/(dashboard)/fleet/lrs/page.tsx) | `/fleet/lorry-receipts/`, `/fleet/orders`, `/fleet/lorry-receipts` |
| `/fleet/maintenance/work-orders` | [page](../Frontend/src/app/(dashboard)/fleet/maintenance/work-orders/page.tsx) | See source |
| `/fleet/maintenance` | [page](../Frontend/src/app/(dashboard)/fleet/maintenance/page.tsx) | `/fleet/vehicles`, `/fleet/maintenance`, `/fleet/maintenance/` |
| `/fleet/operational-reports` | [page](../Frontend/src/app/(dashboard)/fleet/operational-reports/page.tsx) | See source |
| `/fleet/orders` | [page](../Frontend/src/app/(dashboard)/fleet/orders/page.tsx) | `/fleet/customers`, `/fleet/orders`, `quotations/`, `@/features/commercial/workspace` |
| `/fleet/ready-to-bill` | [page](../Frontend/src/app/(dashboard)/fleet/ready-to-bill/page.tsx) | See source |
| `/fleet/reliability` | [page](../Frontend/src/app/(dashboard)/fleet/reliability/page.tsx) | `/fleet/reliability`, `/fleet/vehicles/` |
| `/fleet/return-loads` | [page](../Frontend/src/app/(dashboard)/fleet/return-loads/page.tsx) | `/fleet/return-loads`, `/fleet/return-loads/`, `./return-loads.module.css` |
| `/fleet/revenue-leakage` | [page](../Frontend/src/app/(dashboard)/fleet/revenue-leakage/page.tsx) | `/fleet/revenue-leakage?view=billing` |
| `/fleet/settings` | [page](../Frontend/src/app/(dashboard)/fleet/settings/page.tsx) | `/fleet/reminder-settings` |
| `/fleet/truck-documents/[vehicleId]` | [page](../Frontend/src/app/(dashboard)/fleet/truck-documents/%5BvehicleId%5D/page.tsx) | `../vehicle-documents-workspace` |
| `/fleet/truck-documents` | [page](../Frontend/src/app/(dashboard)/fleet/truck-documents/page.tsx) | `./vehicle-documents-workspace` |
| `/fleet/tyres` | [page](../Frontend/src/app/(dashboard)/fleet/tyres/page.tsx) | `/fleet/tyres?status=`, `/fleet/tyre/brands`, `/fleet/tyre/models`, `/fleet/tyre/rotations`, `/fleet/tyre/retreads`, `/fleet/tyre/rotation-schedules` |
| `/fleet/vehicles` | [page](../Frontend/src/app/(dashboard)/fleet/vehicles/page.tsx) | See source |
| `/fleet/workshop` | [page](../Frontend/src/app/(dashboard)/fleet/workshop/page.tsx) | `/fleet/inventory/stock?workshop=`, `/fleet/parts?category=`, `/fleet/parts/categories`, `/fleet/workshops`, `/fleet/inventory/movements?workshop=`, `/fleet/inventory/alerts?workshop=` |
| `/fleet` | [page](../Frontend/src/app/(dashboard)/fleet/page.tsx) | `/users`, `/auth/me`, `/fleet/live-locations`, `/fleet/trips/`, `/fleet/documents`, `/fleet/trips/report`, `./live-tracking/fleet-live-map`, `./fleet-control-center`, `./fleet-alerts`, `./create-trip-workspace` |

## Portals and communication

| Route | Source entry | Direct API and feature references |
| --- | --- | --- |
| `/portal/[token]` | [page](../Frontend/src/app/(portal)/portal/%5Btoken%5D/page.tsx) | `/vendor-portal/access/` |
| `/portal/shipment/[token]` | [page](../Frontend/src/app/(portal)/portal/shipment/%5Btoken%5D/page.tsx) | See source |
| `/vendor-portal` | [page](../Frontend/src/app/(portal)/vendor-portal/page.tsx) | `/vendors`, `/vendor-portal/invitations`, `/vendor-portal/messages`, `/vendor-portal/invitations/`, `/vendor-portal/invoices/` |
| `/whatsapp` | [page](../Frontend/src/app/(portal)/whatsapp/page.tsx) | `/whatsapp/endpoints`, `/invoices/`, `/whatsapp/drafts`, `/whatsapp/messages`, `/whatsapp/consents`, `/whatsapp/drafts/` |
