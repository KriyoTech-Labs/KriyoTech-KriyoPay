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
          - generic [ref=e267]: Updated 12:40 am · Asia/Kolkata · INR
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
              - button "Table view" [ref=e319] [cursor=pointer]
              - button "Expand Revenue and expenses" [ref=e320] [cursor=pointer]
              - button "Download Revenue and expenses chart" [active] [ref=e326] [cursor=pointer]
          - generic "Revenue and expenses" [ref=e330]:
            - generic [ref=e331]:
              - status
              - img [aria-hidden] [ref=e332]:
                - generic [ref=e340]:
                  - generic [ref=e341]: 27 Nov
                  - generic [ref=e343]: 28 Nov
                - generic [ref=e345]:
                  - generic [ref=e346]: "0"
                  - generic [ref=e348]: "20"
                  - generic [ref=e350]: "40"
                  - generic [ref=e352]: "60"
                  - generic [ref=e354]: "80"
          - generic "Chart series" [ref=e364]:
            - button "Ledger revenue" [pressed] [ref=e365] [cursor=pointer]
            - button "Ledger expenses" [pressed] [ref=e367] [cursor=pointer]
        - generic [ref=e370]:
          - generic [ref=e371]:
            - generic [ref=e372]:
              - heading "Invoice workflow status" [level=2] [ref=e373]
              - paragraph [ref=e374]: Records in the selected period
            - generic [ref=e375]:
              - button "Table view" [ref=e376] [cursor=pointer]
              - button "Expand Invoice workflow status" [ref=e377] [cursor=pointer]
              - button "Download Invoice workflow status chart" [ref=e383] [cursor=pointer]
          - generic "Invoice workflow status" [ref=e387]:
            - generic [ref=e388]:
              - status
          - list [ref=e395]:
            - listitem [ref=e396]:
              - text: Approved
              - strong [ref=e398]: "3"
            - listitem [ref=e399]:
              - text: Pending
              - strong [ref=e401]: "2"
        - generic [ref=e403]:
          - generic [ref=e405]:
            - heading "Kriyo Intelligence" [level=2] [ref=e406]
            - paragraph [ref=e407]: Rule-based findings from current records
          - generic [ref=e408]: No active findings in your current scope.
        - generic [ref=e410]:
          - generic [ref=e411]:
            - generic [ref=e412]:
              - heading "Action center" [level=2] [ref=e413]
              - paragraph [ref=e414]: Current deadlines and review queues · Up to five records per rule
            - generic [ref=e415]:
              - combobox "Action severity" [ref=e416] [cursor=pointer]:
                - option "All priorities" [selected]
                - option "Critical"
                - option "High"
                - option "Medium"
              - combobox "Sort actions" [ref=e417] [cursor=pointer]:
                - option "Priority" [selected]
                - option "Most recent"
          - table "Records requiring action" [ref=e419]:
            - caption [ref=e420]: Records requiring action
            - rowgroup [ref=e421]:
              - row [ref=e422]:
                - columnheader "Record" [ref=e423]
                - columnheader "Reason" [ref=e424]
                - columnheader "Date" [ref=e425]
                - columnheader "Priority" [ref=e426]
            - rowgroup [ref=e427]:
              - row [ref=e428]:
                - cell [ref=e429]:
                  - link "INV-101" [ref=e430] [cursor=pointer]:
                    - /url: /invoices?invoice=inv-1
                - cell "Invoice approval pending" [ref=e433]
                - cell "28 Nov 2026" [ref=e434]
                - cell "medium" [ref=e435]
    - button "Open chatbot" [ref=e437] [cursor=pointer]:
      - generic [aria-hidden] [ref=e438]: 🤖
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