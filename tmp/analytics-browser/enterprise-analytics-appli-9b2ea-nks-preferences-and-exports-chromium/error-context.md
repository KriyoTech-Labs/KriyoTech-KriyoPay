# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-analytics.spec.ts >> applies reporting scope, chart controls, record links, preferences and exports
- Location: src\e2e\enterprise-analytics.spec.ts:17:1

# Error details

```
TimeoutError: locator.selectOption: Timeout 25000ms exceeded.
Call log:
  - waiting for getByLabel('Reporting period', { exact: true })

```

# Page snapshot

```yaml
- generic [ref=e1]:
  - alert [ref=e2]
  - generic [ref=e4]:
    - generic [ref=e5]:
      - generic [ref=e6]:
        - generic [ref=e7]:
          - link "KriyoTech overview" [ref=e8] [cursor=pointer]:
            - /url: /
            - img "KriyoTech" [ref=e9]
          - button "Collapse sidebar" [ref=e10] [cursor=pointer]
        - generic [ref=e15]:
          - generic [aria-hidden] [ref=e16]: EL
          - generic [ref=e17]:
            - generic [ref=e18]: Current workspace
            - strong [ref=e19]: Example Logistics
      - generic [ref=e22]:
        - textbox "Find a page" [ref=e27]
        - group [aria-hidden]
      - navigation "Workspace navigation" [ref=e28]:
        - generic [ref=e29]:
          - generic [ref=e30]: Workspace
          - link "Dashboard" [ref=e34] [cursor=pointer]:
            - /url: /
          - link "Needs attention" [ref=e46] [cursor=pointer]:
            - /url: /attention
        - generic [ref=e52]:
          - generic [ref=e53]: Operations
          - generic [ref=e55]:
            - link "Vendor Management" [ref=e57] [cursor=pointer]:
              - /url: /vendors
            - button "Open Vendor Management sub-features" [ref=e66] [cursor=pointer]
          - link "Warehouse" [ref=e72] [cursor=pointer]:
            - /url: /warehouse
        - generic [ref=e78]:
          - generic [ref=e79]: Finance
          - generic [ref=e81]:
            - link "Invoices & Billing" [ref=e83] [cursor=pointer]:
              - /url: /invoices
            - button "Open Invoices & Billing sub-features" [ref=e91] [cursor=pointer]
          - link "Accounting" [ref=e97] [cursor=pointer]:
            - /url: /accounting
        - generic [ref=e104]:
          - generic [ref=e105]: Business Management
          - link "Compliance" [ref=e109] [cursor=pointer]:
            - /url: /compliance
          - link "Reports & Analytics" [ref=e119] [cursor=pointer]:
            - /url: /reports
          - generic [ref=e124]:
            - generic [ref=e125]:
              - link "AI Assistant" [ref=e127] [cursor=pointer]:
                - /url: /ai-copilot/chat
              - button "Close AI Assistant sub-features" [expanded] [ref=e133] [cursor=pointer]
            - link "Chatbot" [ref=e143] [cursor=pointer]:
              - /url: /ai-copilot/chat
        - generic [ref=e149]:
          - generic [ref=e150]: Administration
          - generic [ref=e152]:
            - link "Master Data" [ref=e154] [cursor=pointer]:
              - /url: /branches
            - button "Open Master Data sub-features" [ref=e162] [cursor=pointer]
          - generic [ref=e166]:
            - link "Settings" [ref=e168] [cursor=pointer]:
              - /url: /settings
            - button "Open Settings sub-features" [ref=e175] [cursor=pointer]
          - link "Audit Logs" [ref=e181] [cursor=pointer]:
            - /url: /audit
    - banner [ref=e187]:
      - generic [ref=e188]:
        - navigation "Page location" [ref=e190]:
          - generic "Overview" [ref=e191]
        - generic [ref=e192]:
          - button "Switch branch" [ref=e193] [cursor=pointer]:
            - generic [ref=e198]: All Branches
          - button "Language" [ref=e202] [cursor=pointer]:
            - generic [ref=e203]: English
          - button "Notifications, 0 unread" [ref=e204] [cursor=pointer]
          - button "Open profile menu for Owner" [ref=e209] [cursor=pointer]:
            - generic [aria-hidden] [ref=e210]: O
            - generic [ref=e211]:
              - strong [ref=e212]: Owner
              - generic [ref=e213]: Owner
    - main [ref=e217]:
      - generic [ref=e218]:
        - generic [ref=e219]:
          - heading "Enterprise control tower" [level=1] [ref=e220]
          - paragraph [ref=e221]: Monitor financial performance, business operations, and work that needs attention.
        - generic [ref=e222]:
          - button "Refresh" [ref=e223] [cursor=pointer]
          - button "Customize" [ref=e229] [cursor=pointer]
          - combobox "Export analytics report" [ref=e237] [cursor=pointer]:
            - option "Export report" [disabled] [selected]
            - option "Download CSV"
            - option "Download Excel"
            - option "Download PDF"
            - option "Print this view"
      - region "Reporting filters" [ref=e238]:
        - generic [ref=e239]:
          - generic [ref=e240]:
            - generic [ref=e241]: Organization
            - combobox "Organization" [disabled] [ref=e246]:
              - option "Example Logistics" [selected]
          - generic [ref=e247]:
            - generic [ref=e248]: Branch
            - combobox "Branch" [ref=e253] [cursor=pointer]:
              - option "All authorized branches" [selected]
              - option "Main branch"
              - option "South depot"
          - generic [ref=e254]:
            - generic [ref=e255]: Reporting period
            - combobox "Reporting period" [ref=e258] [cursor=pointer]:
              - option "Last 30 days" [selected]
              - option "Today"
              - option "Yesterday"
              - option "Last 7 days"
              - option "Last 90 days"
              - option "Current month"
              - option "Previous month"
              - option "Current quarter"
              - option "Previous quarter"
              - option "Current financial year"
              - option "Previous financial year"
              - option "Custom range"
          - generic [ref=e259]:
            - generic [ref=e260]: Group by
            - combobox "Group by" [ref=e261] [cursor=pointer]:
              - option "Automatic" [selected]
              - option "Day"
              - option "Week"
              - option "Month"
          - generic [ref=e262]:
            - checkbox "Compare with prior period" [checked] [ref=e263]
            - text: Compare with prior period
          - button "Reset dates" [ref=e264] [cursor=pointer]
        - generic [ref=e265]:
          - generic [ref=e266]: 27 Nov 2026 – 28 Nov 2026 · vs 25 Nov 2026 – 26 Nov 2026
          - generic [ref=e267]: Updated 12:36 am · Asia/Kolkata · INR
      - navigation "Analytics sections" [ref=e269]:
        - button "Executive overview" [ref=e270] [cursor=pointer]
        - button "Financial analytics" [ref=e271] [cursor=pointer]
        - button "Invoice operations" [ref=e272] [cursor=pointer]
        - button "Kriyo Intelligence" [ref=e273] [cursor=pointer]
        - button "Action center" [ref=e274] [cursor=pointer]
        - link "Reports" [ref=e275] [cursor=pointer]:
          - /url: /reports
      - generic [ref=e278]:
        - article [ref=e279]:
          - generic [ref=e280]:
            - link "Ledger revenue" [ref=e281] [cursor=pointer]:
              - /url: /accounting
            - group [ref=e284]:
              - generic "Definition of Ledger revenue" [ref=e285] [cursor=pointer]: ⓘ
          - strong [ref=e286]: ₹100.00
          - generic [ref=e288]:
            - generic [ref=e289]: +100% vs prior
            - generic [ref=e292]: Prior ₹50.00
        - article [ref=e295]:
          - generic [ref=e296]:
            - link "Ledger expenses" [ref=e297] [cursor=pointer]:
              - /url: /accounting
            - group [ref=e300]:
              - generic "Definition of Ledger expenses" [ref=e301] [cursor=pointer]: ⓘ
          - strong [ref=e302]: ₹100.00
          - generic [ref=e304]:
            - generic [ref=e305]: +100% vs prior
            - generic [ref=e308]: Prior ₹50.00
      - generic [ref=e311]:
        - generic [ref=e313]:
          - generic [ref=e314]:
            - generic [ref=e315]:
              - heading "Revenue and expenses" [level=2] [ref=e316]
              - paragraph [ref=e317]: Reporting period by day
            - generic [ref=e318]:
              - button "Chart view" [ref=e319] [cursor=pointer]
              - button "Expand Revenue and expenses" [active] [ref=e320] [cursor=pointer]
          - table "Revenue and expenses" [ref=e327]:
            - caption [ref=e328]: Revenue and expenses
            - rowgroup [ref=e329]:
              - row [ref=e330]:
                - columnheader "Bucket start" [ref=e331]
                - columnheader "Ledger revenue" [ref=e332]
            - rowgroup [ref=e333]:
              - row [ref=e334]:
                - cell "27 Nov 2026" [ref=e335]
                - cell "₹25.00" [ref=e336]
              - row [ref=e337]:
                - cell "28 Nov 2026" [ref=e338]
                - cell "₹75.00" [ref=e339]
          - generic "Chart series" [ref=e340]:
            - button "Ledger revenue" [disabled] [pressed] [ref=e341]
            - button "Ledger expenses" [ref=e343] [cursor=pointer]
        - generic [ref=e346]:
          - generic [ref=e347]:
            - generic [ref=e348]:
              - heading "Invoice workflow status" [level=2] [ref=e349]
              - paragraph [ref=e350]: Records in the selected period
            - generic [ref=e351]:
              - button "Table view" [ref=e352] [cursor=pointer]
              - button "Expand Invoice workflow status" [ref=e353] [cursor=pointer]
              - button "Download Invoice workflow status chart" [ref=e359] [cursor=pointer]
          - generic "Invoice workflow status" [ref=e363]:
            - generic [ref=e364]:
              - status
          - list [ref=e371]:
            - listitem [ref=e372]:
              - text: Approved
              - strong [ref=e374]: "3"
            - listitem [ref=e375]:
              - text: Pending
              - strong [ref=e377]: "2"
        - generic [ref=e379]:
          - generic [ref=e381]:
            - heading "Kriyo Intelligence" [level=2] [ref=e382]
            - paragraph [ref=e383]: Rule-based findings from current records
          - generic [ref=e384]: No active findings in your current scope.
        - generic [ref=e386]:
          - generic [ref=e387]:
            - generic [ref=e388]:
              - heading "Action center" [level=2] [ref=e389]
              - paragraph [ref=e390]: Current deadlines and review queues · Up to five records per rule
            - generic [ref=e391]:
              - combobox "Action severity" [ref=e392] [cursor=pointer]:
                - option "All priorities" [selected]
                - option "Critical"
                - option "High"
                - option "Medium"
              - combobox "Sort actions" [ref=e393] [cursor=pointer]:
                - option "Priority" [selected]
                - option "Most recent"
          - table "Records requiring action" [ref=e395]:
            - caption [ref=e396]: Records requiring action
            - rowgroup [ref=e397]:
              - row [ref=e398]:
                - columnheader "Record" [ref=e399]
                - columnheader "Reason" [ref=e400]
                - columnheader "Date" [ref=e401]
                - columnheader "Priority" [ref=e402]
            - rowgroup [ref=e403]:
              - row [ref=e404]:
                - cell [ref=e405]:
                  - link "INV-101" [ref=e406] [cursor=pointer]:
                    - /url: /invoices?invoice=inv-1
                - cell "Invoice approval pending" [ref=e409]
                - cell "28 Nov 2026" [ref=e410]
                - cell "medium" [ref=e411]
    - button "Open chatbot" [ref=e413] [cursor=pointer]:
      - generic [aria-hidden] [ref=e414]: 🤖
```

# Test source

```ts
  1   | import { expect, test } from "@playwright/test";
  2   | import type { AnalyticsData, AnalyticsMetric } from "../features/enterprise-analytics/types";
  3   | 
  4   | const tenant = "Example Logistics";
  5   | const workspace = "example-logistics";
  6   | const primary = { id: "448c28a2-971a-409f-b258-4ad4b2492c35", name: "Main branch" };
  7   | const secondary = { id: "c5d30f59-82fe-421a-8f95-107c4e67e655", name: "South depot" };
  8   | 
  9   | function metric(id: string, label: string, value: string): AnalyticsMetric {
  10  |   return {
  11  |     id, label, value, previous: "50.00", change: 100, direction: "up", unit: "money", records: 2,
  12  |     definition: "Posted journal lines", href: "/accounting",
  13  |     points: [{ date: "2026-11-27", value: "25.00" }, { date: "2026-11-28", value: "75.00" }],
  14  |   };
  15  | }
  16  | 
  17  | test("applies reporting scope, chart controls, record links, preferences and exports", async ({ page }, testInfo) => {
  18  |   await page.addInitScript(() => {
  19  |     localStorage.setItem("kriyopay_access", "fixture-access-token");
  20  |     localStorage.setItem("kriyopay_workspace", "example-logistics");
  21  |     const samples = { lcp: 0, cls: 0, event: 0 };
  22  |     Object.assign(window, { analyticsVitals: samples });
  23  |     new PerformanceObserver(list => {
  24  |       for (const entry of list.getEntries()) samples.lcp = entry.startTime;
  25  |     }).observe({ type: "largest-contentful-paint", buffered: true });
  26  |     new PerformanceObserver(list => {
  27  |       for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) {
  28  |         if (!entry.hadRecentInput) samples.cls += entry.value;
  29  |       }
  30  |     }).observe({ type: "layout-shift", buffered: true });
  31  |     new PerformanceObserver(list => {
  32  |       for (const entry of list.getEntries() as (PerformanceEntry & { interactionId: number })[]) {
  33  |         if (entry.interactionId) samples.event = Math.max(samples.event, entry.duration);
  34  |       }
  35  |     }).observe({ type: "event", buffered: true, durationThreshold: 16 } as PerformanceObserverInit);
  36  |   });
  37  |   let failOnce = false;
  38  |   await page.route("**/api/v1/**", async route => {
  39  |     const url = new URL(route.request().url());
  40  |     switch (url.pathname) {
  41  |       case "/api/v1/auth/me":
  42  |         return route.fulfill({ json: { id: "fixture-user", tenant, workspace_key: workspace, name: "Owner",
  43  |           role: "OWNER", entitlements: { features: { invoice_upload: { enabled: true }, advanced_reports: { enabled: true } } } } });
  44  |       case "/api/v1/auth/workspaces":
  45  |         return route.fulfill({ json: [{ tenant, workspace_key: workspace, role: "OWNER" }] });
  46  |       case "/api/v1/branches":
  47  |         return route.fulfill({ json: { branches: [{ ...primary, active: true }, { ...secondary, active: true }] } });
  48  |       case "/api/v1/analytics/overview": {
  49  |         if (url.searchParams.get("export")) return route.fulfill({
  50  |           contentType: "text/csv", headers: { "Content-Disposition": 'attachment; filename="analytics-test.csv"' },
  51  |           body: "Metric,Value\nLedger revenue,100.00",
  52  |         });
  53  |         if (failOnce) {
  54  |           failOnce = false;
  55  |           return route.fulfill({ status: 503, json: { detail: "Analytics service unavailable." } });
  56  |         }
  57  |         const branch = route.request().headers()["x-branch"] === secondary.id ? secondary : null;
  58  |         const data: AnalyticsData = {
  59  |           organization: tenant, workspace, role: "OWNER", branch, branches: [primary, secondary], currency: "INR",
  60  |           timezone: "Asia/Kolkata", as_of: new Date().toISOString(), start: "2026-11-27", end: "2026-11-28",
  61  |           previous: url.searchParams.get("compare") === "false" ? null : { start: "2026-11-25", end: "2026-11-26" },
  62  |           granularity: "day", export_allowed: true, insights: [], forecast: null, aging: null,
  63  |           alerts: [{ id: "inv-1", title: "INV-101", severity: "medium", priority: 2,
  64  |             reason: "Invoice approval pending", date: "2026-11-28", href: "/invoices?invoice=inv-1" }],
  65  |           sections: [
  66  |             { id: "finance", label: "Financial analytics", metrics: [
  67  |               metric("ledger_revenue", "Ledger revenue", branch ? "400.00" : "100.00"),
  68  |               metric("ledger_expenses", "Ledger expenses", "100.00"),
  69  |             ], breakdown: null },
  70  |             { id: "invoices", label: "Invoice operations", metrics: [],
  71  |               breakdown: { title: "Invoice workflow status", items: [{ label: "Approved", value: 3 }, { label: "Pending", value: 2 }] } },
  72  |           ],
  73  |         };
  74  |         return route.fulfill({ json: data });
  75  |       }
  76  |       default:
  77  |         return route.fulfill({ json: {} });
  78  |     }
  79  |   });
  80  | 
  81  |   await page.goto("/");
  82  |   await expect(page.getByRole("heading", { name: "Enterprise control tower" })).toBeVisible();
  83  |   const trend = page.getByRole("heading", { name: "Revenue and expenses" }).locator("..").locator("..").locator("..");
  84  |   await expect(trend.getByRole("button", { name: "Table view" })).toBeVisible();
  85  |   await expect(page.getByText("₹100.00", { exact: true }).first()).toBeVisible();
  86  |   expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  87  |   const screenshot = testInfo.outputPath("analytics-overview.png");
  88  |   await page.screenshot({ path: screenshot, fullPage: true });
  89  |   await testInfo.attach("dashboard appearance", { path: screenshot, contentType: "image/png" });
  90  | 
  91  |   await trend.getByRole("button", { name: "Table view" }).click();
  92  |   await expect(trend.getByRole("table")).toBeVisible();
  93  |   await trend.getByRole("button", { name: "Ledger expenses" }).click();
  94  |   await expect(trend.getByRole("columnheader", { name: "Ledger expenses" })).toHaveCount(0);
  95  |   await trend.getByRole("button", { name: "Expand Revenue and expenses" }).click();
  96  |   await expect(page.getByRole("dialog").getByRole("table")).toBeVisible();
  97  |   await page.getByRole("button", { name: "Close expanded chart" }).click();
  98  | 
> 99  |   await page.getByLabel("Reporting period", { exact: true }).selectOption("last7");
      |                                                              ^ TimeoutError: locator.selectOption: Timeout 25000ms exceeded.
  100 |   await expect(page).toHaveURL(/period=last7/);
  101 |   await page.getByLabel("Branch", { exact: true }).selectOption(secondary.id);
  102 |   await expect(page.getByText("₹400.00", { exact: true })).toBeVisible();
  103 |   await page.getByLabel("Compare with prior period").uncheck();
  104 |   await expect(page).toHaveURL(/compare=false/);
  105 | 
  106 |   await page.getByRole("button", { name: "Customize", exact: true }).click();
  107 |   await page.getByLabel("Performance trends", { exact: true }).uncheck();
  108 |   await page.getByRole("button", { name: "Close customization" }).click();
  109 |   await page.reload();
  110 |   await expect(page.getByText("₹400.00", { exact: true })).toBeVisible();
  111 |   await expect(page.getByRole("heading", { name: "Revenue and expenses" })).toHaveCount(0);
  112 | 
  113 |   failOnce = true;
  114 |   await page.getByRole("button", { name: "Refresh", exact: true }).click();
  115 |   await expect(page.getByRole("alert")).toContainText("Analytics service unavailable.");
  116 |   await page.getByRole("button", { name: "Retry", exact: true }).click();
  117 |   await expect(page.getByRole("alert")).toHaveCount(0);
  118 | 
  119 |   await page.getByRole("navigation", { name: "Analytics sections" }).getByRole("button", { name: "Action center" }).click();
  120 |   await expect(page.getByRole("link", { name: "INV-101" })).toHaveAttribute("href", "/invoices?invoice=inv-1");
  121 |   const downloadPromise = page.waitForEvent("download");
  122 |   await page.getByLabel("Export analytics report").selectOption("csv");
  123 |   expect((await downloadPromise).suggestedFilename()).toBe("analytics-test.csv");
  124 |   const measures = await page.evaluate(() => (window as Window & { analyticsVitals?: object }).analyticsVitals);
  125 |   await testInfo.attach("local web vitals samples", { body: JSON.stringify(measures), contentType: "application/json" });
  126 |   console.log(`${testInfo.project.name} analytics vitals ${JSON.stringify(measures)}`);
  127 | });
  128 | 
```