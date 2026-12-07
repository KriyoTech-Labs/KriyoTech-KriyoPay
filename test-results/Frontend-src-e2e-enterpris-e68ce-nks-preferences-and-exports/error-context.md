# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: Frontend\src\e2e\enterprise-analytics.spec.ts >> applies reporting scope, chart controls, record links, preferences and exports
- Location: Frontend\src\e2e\enterprise-analytics.spec.ts:19:1

# Error details

```
Error: page.goto: Protocol error (Page.navigate): Cannot navigate to invalid URL
Call log:
  - navigating to "/", waiting until "load"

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
  39  |   let failOnce: "json" | "html" | null = null;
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
  55  |         if (failOnce === "html") {
  56  |           failOnce = null;
  57  |           return route.fulfill({ status: 500, contentType: "text/html", body: "<!DOCTYPE html><h1>Server error</h1>" });
  58  |         }
  59  |         if (failOnce === "json") {
  60  |           failOnce = null;
  61  |           return route.fulfill({ status: 503, json: { detail: "Analytics service unavailable." } });
  62  |         }
  63  |         const branch = route.request().headers()["x-branch"] === secondary.id ? secondary : null;
  64  |         const data: AnalyticsData = {
  65  |           organization: tenant, workspace, role: "OWNER", branch, branches: [primary, secondary], currency: "INR",
  66  |           timezone: "Asia/Kolkata", as_of: new Date().toISOString(), start: "2026-11-27", end: "2026-11-28",
  67  |           previous: url.searchParams.get("compare") === "false" ? null : { start: "2026-11-25", end: "2026-11-26" },
  68  |           granularity: "day", export_allowed: true, insights: [], forecast: null, aging: null,
  69  |           alerts: [{ id: "inv-1", title: "INV-101", severity: "medium", priority: 2,
  70  |             reason: "Invoice approval pending", date: "2026-11-28", href: "/invoices?invoice=inv-1" }],
  71  |           sections: [
  72  |             { id: "finance", label: "Financial analytics", metrics: [
  73  |               metric("ledger_revenue", "Ledger revenue", branch ? "400.00" : "100.00"),
  74  |               metric("ledger_expenses", "Ledger expenses", "100.00"),
  75  |             ], breakdown: null },
  76  |             { id: "invoices", label: "Invoice operations", metrics: [],
  77  |               breakdown: { title: "Invoice workflow status", items: [{ label: "Approved", value: 3 }, { label: "Pending", value: 2 }] } },
  78  |           ],
  79  |         };
  80  |         return route.fulfill({ json: data });
  81  |       }
  82  |       default:
  83  |         return route.fulfill({ json: {} });
  84  |     }
  85  |   });
  86  | 
> 87  |   await page.goto("/");
      |              ^ Error: page.goto: Protocol error (Page.navigate): Cannot navigate to invalid URL
  88  |   await expect(page.getByRole("heading", { name: "Enterprise control tower" })).toBeVisible();
  89  |   const trend = page.getByRole("heading", { name: "Revenue and expenses" }).locator("..").locator("..").locator("..");
  90  |   await expect(trend.getByRole("button", { name: "Table view" })).toBeVisible();
  91  |   await expect(page.getByText("₹100.00", { exact: true }).first()).toBeVisible();
  92  |   expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  93  |   const screenshot = testInfo.outputPath("analytics-overview.png");
  94  |   await page.screenshot({ path: screenshot, fullPage: true });
  95  |   await testInfo.attach("dashboard appearance", { path: screenshot, contentType: "image/png" });
  96  | 
  97  |   const imagePromise = page.waitForEvent("download");
  98  |   await trend.getByRole("button", { name: "Download Revenue and expenses chart" }).click();
  99  |   expect((await imagePromise).suggestedFilename()).toBe("revenue-and-expenses.svg");
  100 |   await trend.getByRole("button", { name: "Table view" }).click();
  101 |   await expect(trend.getByRole("table")).toBeVisible();
  102 |   await trend.getByRole("button", { name: "Ledger expenses" }).click();
  103 |   await expect(trend.getByRole("columnheader", { name: "Ledger expenses" })).toHaveCount(0);
  104 |   await trend.getByRole("button", { name: "Expand Revenue and expenses" }).click();
  105 |   await expect(page.getByRole("dialog").getByRole("table")).toBeVisible();
  106 |   await page.getByRole("button", { name: "Close expanded chart" }).click();
  107 |   const firstView = await page.evaluate(() => (window as Window & { analyticsVitals?: object }).analyticsVitals);
  108 | 
  109 |   await page.getByLabel("Reporting period", { exact: true }).selectOption("last7");
  110 |   await expect(page).toHaveURL(/period=last7/);
  111 |   await page.getByLabel("Branch", { exact: true }).selectOption(secondary.id);
  112 |   await expect(page.getByText("₹400.00", { exact: true })).toBeVisible();
  113 |   await page.getByLabel("Compare with prior period").uncheck();
  114 |   await expect(page).toHaveURL(/compare=false/);
  115 | 
  116 |   await page.getByRole("button", { name: "Customize", exact: true }).click();
  117 |   await page.getByLabel("Performance trends", { exact: true }).uncheck();
  118 |   await page.getByRole("button", { name: "Close customization" }).click();
  119 |   await page.reload();
  120 |   await expect(page.getByText("₹400.00", { exact: true })).toBeVisible();
  121 |   await expect(page.getByRole("heading", { name: "Revenue and expenses" })).toHaveCount(0);
  122 | 
  123 |   failOnce = "json";
  124 |   await page.getByRole("button", { name: "Refresh", exact: true }).click();
  125 |   const failure = page.getByRole("alert").filter({ hasText: "Analytics service unavailable." });
  126 |   await expect(failure).toBeVisible();
  127 |   await page.getByRole("button", { name: "Retry", exact: true }).click();
  128 |   await expect(failure).toHaveCount(0);
  129 | 
  130 |   failOnce = "html";
  131 |   await page.getByRole("button", { name: "Refresh", exact: true }).click();
  132 |   const htmlFailure = page.getByRole("alert").filter({ hasText: "Analytics could not be loaded. Try again." });
  133 |   await expect(htmlFailure).toBeVisible();
  134 |   await page.getByRole("button", { name: "Retry", exact: true }).click();
  135 |   await expect(htmlFailure).toHaveCount(0);
  136 | 
  137 |   await page.getByRole("navigation", { name: "Analytics sections" }).getByRole("button", { name: "Action center" }).click();
  138 |   await expect(page.getByRole("link", { name: "INV-101" })).toHaveAttribute("href", "/invoices?invoice=inv-1");
  139 |   const downloadPromise = page.waitForEvent("download");
  140 |   await page.getByLabel("Export analytics report").selectOption("csv");
  141 |   expect((await downloadPromise).suggestedFilename()).toBe("analytics-test.csv");
  142 |   await page.emulateMedia({ media: "print" });
  143 |   await expect(page.getByRole("heading", { name: "Enterprise control tower" })).toBeVisible();
  144 |   await expect(page.getByRole("navigation", { name: "Analytics sections" })).toBeHidden();
  145 |   await page.emulateMedia({ media: "screen" });
  146 |   const measures = await page.evaluate(() => (window as Window & { analyticsVitals?: object }).analyticsVitals);
  147 |   const measurements = JSON.stringify({ firstView, filteredView: measures });
  148 |   await testInfo.attach("local web vitals samples", { body: measurements, contentType: "application/json" });
  149 |   console.log(`${testInfo.project.name} analytics vitals ${measurements}`);
  150 | });
  151 | 
```