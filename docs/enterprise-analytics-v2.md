# Enterprise Control Tower V2

## Architecture assessment

The authenticated landing route is `/`. The application runs on Next.js App Router, TypeScript, MUI, and Django REST Framework backed by PostgreSQL. The workspace shell already provides membership, navigation entitlements, workspace switching, and a shared branch header. Analytics uses those entry points and the existing MUI chart library.

The previous landing route fetched invoice summaries and fleet snapshots through separate workflows. The invoice summary mixed current workflow counts with period activity, and branch-restricted users could not use that summary. Finance, supplier invoice review, commercial CRM, procurement and goods receipts, warehouse, and fleet each have their own records and authorization. The application also has journals and a chart of accounts, but the journal's coverage depends on the entries each organization posts. Its figures cannot be inferred from invoice or bank totals.

The V2 landing page calls a branch-aware read endpoint. The legacy summary remains available to existing callers. Fleet dispatch, live GPS, operational reports, invoice review, and accounting keep their existing routes. Billing record links use the existing invoice registers, with server-side branch scoping on the linked records.

## API contract

`GET /api/v1/analytics/overview` uses the existing bearer token, `X-Workspace`, and optional `X-Branch` headers. The optional `branch` query parameter takes precedence over the branch header. The server validates both the selected organization and the branch assignment. Clearing the branch shows the branches authorized by the membership. Unrestricted users also see historical unassigned records in that scope.

| Query parameter      | Values                                                                                                                                                                                                                                                          |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `period`             | `today`, `yesterday`, `last7`, `last30` (default), `last90`, `month`, `previous_month`, `quarter`, `previous_quarter`, `financial_year`, `previous_financial_year`, `custom`                                                                                    |
| `start`, `end`       | Inclusive ISO dates for `custom`. Up to 366 days, ending today or earlier.                                                                                                                                                                                      |
| `compare`            | `true` (default) or `false`. The prior period is the same number of calendar days immediately preceding the selected range.                                                                                                                                     |
| `granularity`        | `auto` (default), `day`, `week`, or `month`. Auto uses daily buckets up to 35 days, weekly buckets up to 120, and monthly buckets beyond that.                                                                                                                  |
| `dimension`, `value` | One dimension and an authorized record ID or stored classification. Supported dimensions are `department`, `project`, `supplier`, `customer`, `product`, `category`, `driver`, and `status`. The response lists available dimensions and values for the caller. |
| `lookup`             | Optional name search within the selected dimension. Directory lookups return up to 50 authorized matches. The selected value remains present even when the lookup text changes.                                                                                 |
| `export`             | `csv`, `xlsx`, or `pdf`. Available to owners, finance users, and auditors with Advanced Reports. Omit for the JSON response.                                                                                                                                    |

Financial years run April through March. Weekly buckets start Monday. The first and last buckets may cover part of a calendar week or month. DateTime sources use the Django reporting timezone and an exclusive upper boundary at the next local midnight. `as_of` is the generation time of the analytics response. The dashboard marks the response stale after five minutes or when refresh fails.

The response carries the organization, role, authorized branch choices, applied business dimension, currency, timezone, reporting dates, optional prior dates, and granularity. `sections` contains typed KPIs, per-bucket points, and optional distributions. The response also carries current aging, comparisons, recent journal entries, a daily activity calendar, prioritized alerts, and qualified forecasts. Currency figures are decimal strings. HTTP 400 covers invalid dates or identifiers and HTTP 403 covers denied access. The existing DRF throttles apply, with an additional limit of 12 export requests per minute per user. Authenticated responses use private no-store headers.

Department and project filter posted ledger lines. Supplier filters supplier invoices, procurement, and payments. Customer filters booking and billing records. Stock item and category filter inventory, while driver filters trip and workforce activity. Status refers to the supplier invoice workflow. Applying a value limits analytics to sections with data that uses that dimension. The selected organization and branch still control which records appear.

## KPI definitions

| Metric                               | Calculation                                                                                                                                                                            |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ledger revenue                       | Credits minus debits on revenue accounts for posted journal activity by journal date.                                                                                                  |
| Ledger expenses                      | Debits minus credits on expense and cost-of-goods-sold accounts by journal date.                                                                                                       |
| Ledger net result                    | Ledger revenue less ledger expenses. Reversed entries remain in their original dates, and the reversing journals contribute on their own dates.                                        |
| Gross result and margin              | Ledger revenue less posted cost of goods sold, divided by positive ledger revenue for the margin. Margin is shown when the period also has posted cost-of-goods-sold lines.            |
| Supplier payments                    | Non-cancelled payments explicitly denominated in INR, by payment date.                                                                                                                 |
| Transport invoiced                   | Face amount of issued, partially paid, or paid transport invoices by invoice date, before credit notes.                                                                                |
| Transport collections                | INR receipts on issued transport invoices by receipt date. Cash and other records with an unverified currency are excluded from the cash activity series.                              |
| Recorded GST and TDS                 | The relevant recorded fields on approved supplier invoices and issued transport invoices, by invoice date. These are source totals for review.                                         |
| Supplier payables                    | Approved supplier invoice amount less approved credits, plus approved debits, less non-cancelled allocations, floored at zero. The dashboard reuses the supplier ledger balance query. |
| Customer receivables                 | Issued transport invoice amount less recorded collections and issued credit notes, floored at zero.                                                                                    |
| Aging                                | Current positive balances grouped by due date into not due, 1–7, 8–30, 31–60, 61+ days, or no due date. The overdue KPI sums the four overdue buckets.                                 |
| Supplier invoice intake and approval | Invoice records created in the period. The approval queue counts invoices currently awaiting a decision across the active branch scope.                                                |
| Bookings and deliveries              | Non-cancelled transport orders by creation date and non-cancelled trips by delivery timestamp. Active orders exclude delivered and cancelled records.                                  |
| Customer activity                    | Distinct authorized customers associated with a non-cancelled booking created in the period, with the top eight by booking count.                                                      |
| CRM                                  | Leads by creation date and their current stage. The distribution is a cohort stage view.                                                                                               |
| Sales quotations                     | Created, sent, and accepted milestones for quotations created in the selected period. Acceptance rate uses the number recorded as sent.                                                |
| Operational delivery SLA             | On-time deliveries divided by trips with a recorded delivery and a primary order deadline. Trips without a deadline are outside the denominator.                                       |
| Trip expense variance                | Approved, dated, non-estimated expense lines with an explicit budget. Actual expense subtracts approved refunds.                                                                       |
| Procurement                          | Non-cancelled POs by order date and goods receipt notes by receipt date and recorded quality state, plus current pending PO approvals.                                                 |
| Inventory                            | Posted stock movements by movement date, positive stock counts, and active items at or below their configured reorder threshold in scoped recorded balances.                           |
| Driver workforce                     | Active driver profiles and distinct authorized drivers with a trip delivery in the selected period.                                                                                    |

Period change is `(current − previous) / abs(previous) × 100`. The percentage is suppressed for a zero or missing denominator. Money is aggregated as decimals and formatted at two decimal places. A journal or monetary series with no records displays an unavailable value. Zero counts and zero outstanding balances are valid results. KPI definitions distinguish snapshots from period activity. A higher expense does not receive automatic favorable or unfavorable coloring without context.

## Dashboard and reports

`Frontend/src/features/enterprise-analytics/dashboard.tsx` owns the command bar, scope, permission-aware navigation, KPI cards, actions, and preferences. The tab, date period, comparison, granularity, and selected business dimension are URL-synchronized. The workspace selector and branch control use shared session state. Widget visibility, width, drag order, and keyboard reordering are stored per workspace and viewer on the device. The 12-column grid adapts to narrow screens. Optional auto-refresh checks the active dashboard every 90 seconds while the browser tab is visible.

MUI Charts is loaded separately and renders line and area trends, donut distributions, aging, branch and department comparisons, quotation milestones, and forecast comparisons. The analytics components add a ledger waterfall and a daily calendar. Chart controls provide tooltips, table views, series toggles, expanded and paged time windows, date drill-down, branch and department drill-down, and authorized SVG downloads. Charts have their own loading state and rendering error recovery. The supporting registers handle exact journal, inventory, supplier invoice, customer invoice, transport order, and purchase-order links.

`backend/business_analytics/periods.py`, `dimensions.py`, `service.py`, `intelligence.py`, `exports.py`, and `views.py` handle validation, scoped dimensions, aggregation, forecasting, presentation, and HTTP authorization. Database queries group and sum data before serialization. Time series are bounded to 366 calendar buckets. Rankings, alert previews, and recent records have fixed limits. New migrations add tenant/date indexes for journal reporting, transport invoice dates, and delivery milestones. Production query plans should be reviewed after those indexes are applied.

CSV, Excel, PDF, and browser print expose the same report definitions and applied scope. Downloaded reports are calculated against the latest authorized records at generation time, so a source transaction between the dashboard read and export can change the number. CSV formula-like text is escaped and XLSX text is written as literal cells. Every successful server report download writes an audit record. Excel stores financial decimal values as text to retain their exact digits.

Kriyo Intelligence presents rule-based findings for late deliveries, overdue payments, pending approvals, trip budget overruns, and stock at reorder level. Insights give matching record counts, reporting context, and recommended actions. The Action Center shows up to five records per rule. The guided question interface answers supported questions from authorized report results and links to supporting records, including account-level contributions to revenue change. It does not call an external model.

The seven-day delivery forecast uses 12 complete seven-day buckets and a trailing four-week mean. It requires at least 24 deliveries with activity in each bucket and checks eight one-week predictions against a last-week baseline. The optional monthly revenue and expense estimates use 12 consecutive closed fiscal months and a three-month mean, with nine backtests against a last-month baseline. The range uses the largest absolute error observed in the checks. It is an empirical range and does not carry a probability guarantee.

## Coverage boundaries

The dedicated dashboard covers the ERP data sources listed above. Department, project, employee, supplier, and product dimensions apply only to modules that store those relationships. The product's established theme is light. Personalization is device-local. Live dispatch and GPS continue to use the existing operational screens.

Company-wide cash flow and budgets, statutory profitability, cross-module benchmarks, an overall health score, organization-wide workforce reporting, and unrestricted AI analysis require additional source coverage, scoring rules, or an authorized model integration. Cross-device layouts would require a versioned, user-scoped preference model. Scheduled or very large reports would benefit from a queued private export path after production demand is measured.

## Verification handoff

Before the last implementation pass, the production build, frontend lint and type checking, 74 frontend unit checks, and a 401-test backend regression run passed. Seven focused analytics checks passed in the earlier backend pass, including exact ledger and aging calculations, tenant isolation, and a 3,000-invoice aggregation check. Early desktop and mobile browser runs found an accessible-label issue and an SVG download issue. Both paths were updated in source.

Per the implementation-first handoff, the later changes are pending a clean migration run, full verification of the latest source, desktop and mobile browser checks, and performance measurements. An earlier Next.js production build reported 152 kB of first-load JavaScript for the landing route. Browser LCP, interaction latency, and CLS require a completed run on the latest build.
