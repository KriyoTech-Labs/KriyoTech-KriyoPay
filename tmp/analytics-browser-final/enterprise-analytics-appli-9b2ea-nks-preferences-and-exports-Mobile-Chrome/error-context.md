# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-analytics.spec.ts >> applies reporting scope, chart controls, record links, preferences and exports
- Location: src\e2e\enterprise-analytics.spec.ts:17:1

# Error details

```
TimeoutError: page.waitForEvent: Timeout 25000ms exceeded while waiting for event "download"
=========================== logs ===========================
waiting for event "download"
============================================================
```

# Page snapshot

```yaml
- generic [ref=e1]:
  - alert [ref=e2]
  - generic [ref=e4]:
    - banner [ref=e5]:
      - generic [ref=e6]:
        - generic [ref=e7]:
          - button "Open navigation menu" [ref=e8] [cursor=pointer]
          - navigation "Page location" [ref=e10]:
            - generic "Overview" [ref=e11]
        - generic [ref=e12]:
          - button "Switch branch" [ref=e13] [cursor=pointer]
          - button "Language" [ref=e18] [cursor=pointer]
          - button "Notifications, 0 unread" [ref=e19] [cursor=pointer]
          - button "Open profile menu for Owner" [ref=e24] [cursor=pointer]:
            - generic [aria-hidden] [ref=e25]: O
    - main [ref=e26]:
      - generic [ref=e27]:
        - generic [ref=e28]:
          - heading "Enterprise control tower" [level=1] [ref=e29]
          - paragraph [ref=e30]: Monitor financial performance, business operations, and work that needs attention.
        - generic [ref=e31]:
          - button "Refresh" [ref=e32] [cursor=pointer]
          - button "Customize" [ref=e38] [cursor=pointer]
          - combobox "Export analytics report" [ref=e46] [cursor=pointer]:
            - option "Export report" [disabled] [selected]
            - option "Download CSV"
            - option "Download Excel"
            - option "Download PDF"
            - option "Print this view"
      - region "Reporting filters" [ref=e47]:
        - generic [ref=e48]:
          - generic [ref=e49]:
            - generic [ref=e50]: Organization
            - combobox "Organization" [disabled] [ref=e55]:
              - option "Example Logistics" [selected]
          - generic [ref=e56]:
            - generic [ref=e57]: Branch
            - combobox "Branch" [ref=e62] [cursor=pointer]:
              - option "All authorized branches" [selected]
              - option "Main branch"
              - option "South depot"
          - generic [ref=e63]:
            - generic [ref=e64]: Reporting period
            - combobox "Reporting period" [ref=e67] [cursor=pointer]:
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
          - generic [ref=e68]:
            - generic [ref=e69]: Group by
            - combobox "Group by" [ref=e70] [cursor=pointer]:
              - option "Automatic" [selected]
              - option "Day"
              - option "Week"
              - option "Month"
          - generic [ref=e71]:
            - checkbox "Compare with prior period" [checked] [ref=e72]
            - text: Compare with prior period
          - button "Reset dates" [ref=e73] [cursor=pointer]
        - generic [ref=e74]:
          - generic [ref=e75]: 27 Nov 2026 – 28 Nov 2026 · vs 25 Nov 2026 – 26 Nov 2026
          - generic [ref=e76]: Updated 12:40 am · Asia/Kolkata · INR
      - navigation "Analytics sections" [ref=e78]:
        - button "Executive overview" [ref=e79] [cursor=pointer]
        - button "Financial analytics" [ref=e80] [cursor=pointer]
        - button "Invoice operations" [ref=e81] [cursor=pointer]
        - button "Kriyo Intelligence" [ref=e82] [cursor=pointer]
        - button "Action center" [ref=e83] [cursor=pointer]
        - link "Reports" [ref=e84] [cursor=pointer]:
          - /url: /reports
      - generic [ref=e87]:
        - article [ref=e88]:
          - generic [ref=e89]:
            - link "Ledger revenue" [ref=e90] [cursor=pointer]:
              - /url: /accounting
            - group [ref=e93]:
              - generic "Definition of Ledger revenue" [ref=e94] [cursor=pointer]: ⓘ
          - strong [ref=e95]: ₹100.00
          - generic [ref=e97]:
            - generic [ref=e98]: +100% vs prior
            - generic [ref=e101]: Prior ₹50.00
        - article [ref=e104]:
          - generic [ref=e105]:
            - link "Ledger expenses" [ref=e106] [cursor=pointer]:
              - /url: /accounting
            - group [ref=e109]:
              - generic "Definition of Ledger expenses" [ref=e110] [cursor=pointer]: ⓘ
          - strong [ref=e111]: ₹100.00
          - generic [ref=e113]:
            - generic [ref=e114]: +100% vs prior
            - generic [ref=e117]: Prior ₹50.00
      - generic [ref=e120]:
        - generic [ref=e122]:
          - generic [ref=e123]:
            - generic [ref=e124]:
              - heading "Revenue and expenses" [level=2] [ref=e125]
              - paragraph [ref=e126]: Reporting period by day
            - generic [ref=e127]:
              - button "Table view" [ref=e128] [cursor=pointer]
              - button "Expand Revenue and expenses" [ref=e129] [cursor=pointer]
              - button "Download Revenue and expenses chart" [active] [ref=e135] [cursor=pointer]
          - generic "Revenue and expenses" [ref=e139]:
            - generic [ref=e140]:
              - status
              - img [aria-hidden] [ref=e141]:
                - generic [ref=e149]:
                  - generic [ref=e150]: 27 Nov
                  - generic [ref=e152]: 28 Nov
                - generic [ref=e154]:
                  - generic [ref=e155]: "0"
                  - generic [ref=e157]: "20"
                  - generic [ref=e159]: "40"
                  - generic [ref=e161]: "60"
                  - generic [ref=e163]: "80"
          - generic "Chart series" [ref=e173]:
            - button "Ledger revenue" [pressed] [ref=e174] [cursor=pointer]
            - button "Ledger expenses" [pressed] [ref=e176] [cursor=pointer]
        - generic [ref=e179]:
          - generic [ref=e180]:
            - generic [ref=e181]:
              - heading "Invoice workflow status" [level=2] [ref=e182]
              - paragraph [ref=e183]: Records in the selected period
            - generic [ref=e184]:
              - button "Table view" [ref=e185] [cursor=pointer]
              - button "Expand Invoice workflow status" [ref=e186] [cursor=pointer]
              - button "Download Invoice workflow status chart" [ref=e192] [cursor=pointer]
          - generic "Invoice workflow status" [ref=e196]:
            - generic [ref=e197]:
              - status
          - list [ref=e204]:
            - listitem [ref=e205]:
              - text: Approved
              - strong [ref=e207]: "3"
            - listitem [ref=e208]:
              - text: Pending
              - strong [ref=e210]: "2"
        - generic [ref=e212]:
          - generic [ref=e214]:
            - heading "Kriyo Intelligence" [level=2] [ref=e215]
            - paragraph [ref=e216]: Rule-based findings from current records
          - generic [ref=e217]: No active findings in your current scope.
        - generic [ref=e219]:
          - generic [ref=e220]:
            - generic [ref=e221]:
              - heading "Action center" [level=2] [ref=e222]
              - paragraph [ref=e223]: Current deadlines and review queues · Up to five records per rule
            - generic [ref=e224]:
              - combobox "Action severity" [ref=e225] [cursor=pointer]:
                - option "All priorities" [selected]
                - option "Critical"
                - option "High"
                - option "Medium"
              - combobox "Sort actions" [ref=e226] [cursor=pointer]:
                - option "Priority" [selected]
                - option "Most recent"
          - table "Records requiring action" [ref=e228]:
            - caption [ref=e229]: Records requiring action
            - rowgroup [ref=e230]:
              - row [ref=e231]:
                - columnheader "Record" [ref=e232]
                - columnheader "Reason" [ref=e233]
                - columnheader "Date" [ref=e234]
                - columnheader "Priority" [ref=e235]
            - rowgroup [ref=e236]:
              - row [ref=e237]:
                - cell [ref=e238]:
                  - link "INV-101" [ref=e239] [cursor=pointer]:
                    - /url: /invoices?invoice=inv-1
                - cell "Invoice approval pending" [ref=e242]
                - cell "28 Nov 2026" [ref=e243]
                - cell "medium" [ref=e244]
    - button "Open chatbot" [ref=e246] [cursor=pointer]:
      - generic [aria-hidden] [ref=e247]: 🤖
```

# Test source

```ts
  1   | import { expect, test } from "@playwright/test";
  2   | import type { AnalyticsData, AnalyticsMetric } from "../features/enterprise-analytics/types";
  3   | 
  4   | test.use({ serviceWorkers: "block" });
  5   | 
  6   | const tenant = "Example Logistics";
  7   | const workspace = "example-logistics";
  8   | const primary = { id: "448c28a2-971a-409f-b258-4ad4b2492c35", name: "Main branch" };
  9   | const secondary = { id: "c5d30f59-82fe-421a-8f95-107c4e67e655", name: "South depot" };
  10  | 
  11  | function metric(id: string, label: string, value: string): AnalyticsMetric {
  12  |   return {
  13  |     id, label, value, previous: "50.00", change: 100, direction: "up", unit: "money", records: 2,
  14  |     definition: "Posted journal lines", href: "/accounting",
  15  |     points: [{ date: "2026-11-27", value: "25.00" }, { date: "2026-11-28", value: "75.00" }],
  16  |   };
  17  | }
  18  | 
  19  | test("applies reporting scope, chart controls, record links, preferences and exports", async ({ page }, testInfo) => {
  20  |   await page.addInitScript(() => {
  21  |     localStorage.setItem("kriyopay_access", "fixture-access-token");
  22  |     localStorage.setItem("kriyopay_workspace", "example-logistics");
  23  |     const samples = { lcp: 0, cls: 0, event: 0 };
  24  |     Object.assign(window, { analyticsVitals: samples });
  25  |     new PerformanceObserver(list => {
  26  |       for (const entry of list.getEntries()) samples.lcp = entry.startTime;
  27  |     }).observe({ type: "largest-contentful-paint", buffered: true });
  28  |     new PerformanceObserver(list => {
  29  |       for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) {
  30  |         if (!entry.hadRecentInput) samples.cls += entry.value;
  31  |       }
  32  |     }).observe({ type: "layout-shift", buffered: true });
  33  |     new PerformanceObserver(list => {
  34  |       for (const entry of list.getEntries() as (PerformanceEntry & { interactionId: number })[]) {
  35  |         if (entry.interactionId) samples.event = Math.max(samples.event, entry.duration);
  36  |       }
  37  |     }).observe({ type: "event", buffered: true, durationThreshold: 16 } as PerformanceObserverInit);
  38  |   });
  39  |   let failOnce = false;
  40  |   await page.route("**/api/v1/**", async route => {
  41  |     const url = new URL(route.request().url());
  42  |     switch (url.pathname) {
  43  |       case "/api/v1/auth/me":
  44  |         return route.fulfill({ json: { id: "fixture-user", tenant, workspace_key: workspace, name: "Owner",
  45  |           role: "OWNER", entitlements: { features: { invoice_upload: { enabled: true }, advanced_reports: { enabled: true } } } } });
  46  |       case "/api/v1/auth/workspaces":
  47  |         return route.fulfill({ json: [{ tenant, workspace_key: workspace, role: "OWNER" }] });
  48  |       case "/api/v1/branches":
  49  |         return route.fulfill({ json: { branches: [{ ...primary, active: true }, { ...secondary, active: true }] } });
  50  |       case "/api/v1/analytics/overview": {
  51  |         if (url.searchParams.get("export")) return route.fulfill({
  52  |           contentType: "text/csv", headers: { "Content-Disposition": 'attachment; filename="analytics-test.csv"' },
  53  |           body: "Metric,Value\nLedger revenue,100.00",
  54  |         });
  55  |         if (failOnce) {
  56  |           failOnce = false;
  57  |           return route.fulfill({ status: 503, json: { detail: "Analytics service unavailable." } });
  58  |         }
  59  |         const branch = route.request().headers()["x-branch"] === secondary.id ? secondary : null;
  60  |         const data: AnalyticsData = {
  61  |           organization: tenant, workspace, role: "OWNER", branch, branches: [primary, secondary], currency: "INR",
  62  |           timezone: "Asia/Kolkata", as_of: new Date().toISOString(), start: "2026-11-27", end: "2026-11-28",
  63  |           previous: url.searchParams.get("compare") === "false" ? null : { start: "2026-11-25", end: "2026-11-26" },
  64  |           granularity: "day", export_allowed: true, insights: [], forecast: null, aging: null,
  65  |           alerts: [{ id: "inv-1", title: "INV-101", severity: "medium", priority: 2,
  66  |             reason: "Invoice approval pending", date: "2026-11-28", href: "/invoices?invoice=inv-1" }],
  67  |           sections: [
  68  |             { id: "finance", label: "Financial analytics", metrics: [
  69  |               metric("ledger_revenue", "Ledger revenue", branch ? "400.00" : "100.00"),
  70  |               metric("ledger_expenses", "Ledger expenses", "100.00"),
  71  |             ], breakdown: null },
  72  |             { id: "invoices", label: "Invoice operations", metrics: [],
  73  |               breakdown: { title: "Invoice workflow status", items: [{ label: "Approved", value: 3 }, { label: "Pending", value: 2 }] } },
  74  |           ],
  75  |         };
  76  |         return route.fulfill({ json: data });
  77  |       }
  78  |       default:
  79  |         return route.fulfill({ json: {} });
  80  |     }
  81  |   });
  82  | 
  83  |   await page.goto("/");
  84  |   await expect(page.getByRole("heading", { name: "Enterprise control tower" })).toBeVisible();
  85  |   const trend = page.getByRole("heading", { name: "Revenue and expenses" }).locator("..").locator("..").locator("..");
  86  |   await expect(trend.getByRole("button", { name: "Table view" })).toBeVisible();
  87  |   await expect(page.getByText("₹100.00", { exact: true }).first()).toBeVisible();
  88  |   expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  89  |   const screenshot = testInfo.outputPath("analytics-overview.png");
  90  |   await page.screenshot({ path: screenshot, fullPage: true });
> 91  |   await testInfo.attach("dashboard appearance", { path: screenshot, contentType: "image/png" });
      |                             ^ TimeoutError: page.waitForEvent: Timeout 25000ms exceeded while waiting for event "download"
  92  | 
  93  |   const imagePromise = page.waitForEvent("download");
  94  |   await trend.getByRole("button", { name: "Download Revenue and expenses chart" }).click();
  95  |   expect((await imagePromise).suggestedFilename()).toBe("revenue-and-expenses.svg");
  96  |   await trend.getByRole("button", { name: "Table view" }).click();
  97  |   await expect(trend.getByRole("table")).toBeVisible();
  98  |   await trend.getByRole("button", { name: "Ledger expenses" }).click();
  99  |   await expect(trend.getByRole("columnheader", { name: "Ledger expenses" })).toHaveCount(0);
  100 |   await trend.getByRole("button", { name: "Expand Revenue and expenses" }).click();
  101 |   await expect(page.getByRole("dialog").getByRole("table")).toBeVisible();
  102 |   await page.getByRole("button", { name: "Close expanded chart" }).click();
  103 |   const firstView = await page.evaluate(() => (window as Window & { analyticsVitals?: object }).analyticsVitals);
  104 | 
  105 |   await page.getByLabel("Reporting period", { exact: true }).selectOption("last7");
  106 |   await expect(page).toHaveURL(/period=last7/);
  107 |   await page.getByLabel("Branch", { exact: true }).selectOption(secondary.id);
  108 |   await expect(page.getByText("₹400.00", { exact: true })).toBeVisible();
  109 |   await page.getByLabel("Compare with prior period").uncheck();
  110 |   await expect(page).toHaveURL(/compare=false/);
  111 | 
  112 |   await page.getByRole("button", { name: "Customize", exact: true }).click();
  113 |   await page.getByLabel("Performance trends", { exact: true }).uncheck();
  114 |   await page.getByRole("button", { name: "Close customization" }).click();
  115 |   await page.reload();
  116 |   await expect(page.getByText("₹400.00", { exact: true })).toBeVisible();
  117 |   await expect(page.getByRole("heading", { name: "Revenue and expenses" })).toHaveCount(0);
  118 | 
  119 |   failOnce = true;
  120 |   await page.getByRole("button", { name: "Refresh", exact: true }).click();
  121 |   await expect(page.getByRole("alert")).toContainText("Analytics service unavailable.");
  122 |   await page.getByRole("button", { name: "Retry", exact: true }).click();
  123 |   await expect(page.getByRole("alert")).toHaveCount(0);
  124 | 
  125 |   await page.getByRole("navigation", { name: "Analytics sections" }).getByRole("button", { name: "Action center" }).click();
  126 |   await expect(page.getByRole("link", { name: "INV-101" })).toHaveAttribute("href", "/invoices?invoice=inv-1");
  127 |   const downloadPromise = page.waitForEvent("download");
  128 |   await page.getByLabel("Export analytics report").selectOption("csv");
  129 |   expect((await downloadPromise).suggestedFilename()).toBe("analytics-test.csv");
  130 |   await page.emulateMedia({ media: "print" });
  131 |   await expect(page.getByRole("heading", { name: "Enterprise control tower" })).toBeVisible();
  132 |   await expect(page.getByRole("navigation", { name: "Analytics sections" })).toBeHidden();
  133 |   await page.emulateMedia({ media: "screen" });
  134 |   const measures = await page.evaluate(() => (window as Window & { analyticsVitals?: object }).analyticsVitals);
  135 |   const measurements = JSON.stringify({ firstView, filteredView: measures });
  136 |   await testInfo.attach("local web vitals samples", { body: measurements, contentType: "application/json" });
  137 |   console.log(`${testInfo.project.name} analytics vitals ${measurements}`);
  138 | });
  139 | 
```