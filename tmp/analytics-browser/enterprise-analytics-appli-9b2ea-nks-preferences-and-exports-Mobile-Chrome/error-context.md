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
          - generic [ref=e76]: Updated 12:36 am · Asia/Kolkata · INR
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
              - button "Chart view" [ref=e128] [cursor=pointer]
              - button "Expand Revenue and expenses" [active] [ref=e129] [cursor=pointer]
          - table "Revenue and expenses" [ref=e136]:
            - caption [ref=e137]: Revenue and expenses
            - rowgroup [ref=e138]:
              - row [ref=e139]:
                - columnheader "Bucket start" [ref=e140]
                - columnheader "Ledger revenue" [ref=e141]
            - rowgroup [ref=e142]:
              - row [ref=e143]:
                - cell "27 Nov 2026" [ref=e144]
                - cell "₹25.00" [ref=e145]
              - row [ref=e146]:
                - cell "28 Nov 2026" [ref=e147]
                - cell "₹75.00" [ref=e148]
          - generic "Chart series" [ref=e149]:
            - button "Ledger revenue" [disabled] [pressed] [ref=e150]
            - button "Ledger expenses" [ref=e152] [cursor=pointer]
        - generic [ref=e155]:
          - generic [ref=e156]:
            - generic [ref=e157]:
              - heading "Invoice workflow status" [level=2] [ref=e158]
              - paragraph [ref=e159]: Records in the selected period
            - generic [ref=e160]:
              - button "Table view" [ref=e161] [cursor=pointer]
              - button "Expand Invoice workflow status" [ref=e162] [cursor=pointer]
              - button "Download Invoice workflow status chart" [ref=e168] [cursor=pointer]
          - generic "Invoice workflow status" [ref=e172]:
            - generic [ref=e173]:
              - status
          - list [ref=e180]:
            - listitem [ref=e181]:
              - text: Approved
              - strong [ref=e183]: "3"
            - listitem [ref=e184]:
              - text: Pending
              - strong [ref=e186]: "2"
        - generic [ref=e188]:
          - generic [ref=e190]:
            - heading "Kriyo Intelligence" [level=2] [ref=e191]
            - paragraph [ref=e192]: Rule-based findings from current records
          - generic [ref=e193]: No active findings in your current scope.
        - generic [ref=e195]:
          - generic [ref=e196]:
            - generic [ref=e197]:
              - heading "Action center" [level=2] [ref=e198]
              - paragraph [ref=e199]: Current deadlines and review queues · Up to five records per rule
            - generic [ref=e200]:
              - combobox "Action severity" [ref=e201] [cursor=pointer]:
                - option "All priorities" [selected]
                - option "Critical"
                - option "High"
                - option "Medium"
              - combobox "Sort actions" [ref=e202] [cursor=pointer]:
                - option "Priority" [selected]
                - option "Most recent"
          - table "Records requiring action" [ref=e204]:
            - caption [ref=e205]: Records requiring action
            - rowgroup [ref=e206]:
              - row [ref=e207]:
                - columnheader "Record" [ref=e208]
                - columnheader "Reason" [ref=e209]
                - columnheader "Date" [ref=e210]
                - columnheader "Priority" [ref=e211]
            - rowgroup [ref=e212]:
              - row [ref=e213]:
                - cell [ref=e214]:
                  - link "INV-101" [ref=e215] [cursor=pointer]:
                    - /url: /invoices?invoice=inv-1
                - cell "Invoice approval pending" [ref=e218]
                - cell "28 Nov 2026" [ref=e219]
                - cell "medium" [ref=e220]
    - button "Open chatbot" [ref=e222] [cursor=pointer]:
      - generic [aria-hidden] [ref=e223]: 🤖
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