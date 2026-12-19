import { expect, test } from "@playwright/test";
import type {
  AnalyticsData,
  AnalyticsMetric,
} from "../features/enterprise-analytics/types";

test.use({ serviceWorkers: "block" });

const tenant = "Example Logistics";
const workspace = "example-logistics";
const primary = {
  id: "448c28a2-971a-409f-b258-4ad4b2492c35",
  name: "Main branch",
};
const secondary = {
  id: "c5d30f59-82fe-421a-8f95-107c4e67e655",
  name: "South depot",
};

function metric(id: string, label: string, value: string): AnalyticsMetric {
  return {
    id,
    label,
    value,
    previous: "50.00",
    change: 100,
    direction: "up",
    unit: "money",
    records: 2,
    definition: "Posted journal lines",
    href: "/accounting",
    points: [
      { date: "2026-11-27", value: "25.00" },
      { date: "2026-11-28", value: "75.00" },
    ],
  };
}

test("applies reporting scope, chart controls, record links, preferences and exports", async ({
  page,
}, testInfo) => {
  await page.addInitScript(() => {
    localStorage.setItem("kriyopay_access", "fixture-access-token");
    localStorage.setItem("kriyopay_workspace", "example-logistics");
    const samples = { lcp: 0, cls: 0, event: 0 };
    Object.assign(window, { analyticsVitals: samples });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) samples.lcp = entry.startTime;
    }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & {
        value: number;
        hadRecentInput: boolean;
      })[]) {
        if (!entry.hadRecentInput) samples.cls += entry.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & {
        interactionId: number;
      })[]) {
        if (entry.interactionId)
          samples.event = Math.max(samples.event, entry.duration);
      }
    }).observe({
      type: "event",
      buffered: true,
      durationThreshold: 16,
    } as PerformanceObserverInit);
  });
  let failOnce: "json" | "html" | null = null;
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    switch (url.pathname) {
      case "/api/v1/auth/me":
        return route.fulfill({
          json: {
            id: "fixture-user",
            tenant,
            workspace_key: workspace,
            name: "Owner",
            role: "OWNER",
            entitlements: {
              features: {
                invoice_upload: { enabled: true },
                advanced_reports: { enabled: true },
              },
            },
          },
        });
      case "/api/v1/auth/workspaces":
        return route.fulfill({
          json: [{ tenant, workspace_key: workspace, role: "OWNER" }],
        });
      case "/api/v1/branches":
        return route.fulfill({
          json: {
            branches: [
              { ...primary, active: true },
              { ...secondary, active: true },
            ],
          },
        });
      case "/api/v1/analytics/overview": {
        if (url.searchParams.get("export"))
          return route.fulfill({
            contentType: "text/csv",
            headers: {
              "Content-Disposition":
                'attachment; filename="analytics-test.csv"',
            },
            body: "Metric,Value\nLedger revenue,100.00",
          });
        if (failOnce === "html") {
          failOnce = null;
          return route.fulfill({
            status: 500,
            contentType: "text/html",
            body: "<!DOCTYPE html><h1>Server error</h1>",
          });
        }
        if (failOnce === "json") {
          failOnce = null;
          return route.fulfill({
            status: 503,
            json: { detail: "Analytics service unavailable." },
          });
        }
        const branch =
          route.request().headers()["x-branch"] === secondary.id
            ? secondary
            : null;
        const data: AnalyticsData = {
          organization: tenant,
          workspace,
          role: "OWNER",
          branch,
          branches: [primary, secondary],
          currency: "INR",
          timezone: "Asia/Kolkata",
          as_of: new Date().toISOString(),
          start: "2026-11-27",
          end: "2026-11-28",
          previous:
            url.searchParams.get("compare") === "false"
              ? null
              : { start: "2026-11-25", end: "2026-11-26" },
          granularity: "day",
          export_allowed: true,
          insights: [],
          forecast: null,
          aging: null,
          alerts: [
            {
              id: "inv-1",
              title: "INV-101",
              severity: "medium",
              priority: 2,
              reason: "Invoice approval pending",
              date: "2026-11-28",
              href: "/invoices?invoice=inv-1",
            },
          ],
          sections: [
            {
              id: "finance",
              label: "Financial analytics",
              metrics: [
                metric(
                  "ledger_revenue",
                  "Ledger revenue",
                  branch ? "400.00" : "100.00",
                ),
                metric("ledger_expenses", "Ledger expenses", "100.00"),
              ],
              breakdown: null,
            },
            {
              id: "invoices",
              label: "Invoice operations",
              metrics: [],
              breakdown: {
                title: "Invoice workflow status",
                items: [
                  { label: "Approved", value: 3 },
                  { label: "Pending", value: 2 },
                ],
              },
            },
          ],
        };
        return route.fulfill({ json: data });
      }
      default:
        return route.fulfill({ json: {} });
    }
  });

  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Enterprise control tower" }),
  ).toBeVisible();
  const trend = page
    .getByRole("heading", { name: "Revenue and expenses" })
    .locator("..")
    .locator("..")
    .locator("..");
  await expect(trend.getByRole("button", { name: "Table view" })).toBeVisible();
  await expect(
    page.getByText("₹100.00", { exact: true }).first(),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  const screenshot = testInfo.outputPath("analytics-overview.png");
  await page.screenshot({ path: screenshot, fullPage: true });
  await testInfo.attach("dashboard appearance", {
    path: screenshot,
    contentType: "image/png",
  });

  const imagePromise = page.waitForEvent("download");
  await trend
    .getByRole("button", { name: "Download Revenue and expenses chart" })
    .click();
  expect((await imagePromise).suggestedFilename()).toBe(
    "revenue-and-expenses.svg",
  );
  await trend.getByRole("button", { name: "Table view" }).click();
  await expect(trend.getByRole("table")).toBeVisible();
  await trend.getByRole("button", { name: "Ledger expenses" }).click();
  await expect(
    trend.getByRole("columnheader", { name: "Ledger expenses" }),
  ).toHaveCount(0);
  await trend
    .getByRole("button", { name: "Expand Revenue and expenses" })
    .click();
  await expect(page.getByRole("dialog").getByRole("table")).toBeVisible();
  await page.getByRole("button", { name: "Close expanded chart" }).click();
  const firstView = await page.evaluate(
    () => (window as Window & { analyticsVitals?: object }).analyticsVitals,
  );

  await page
    .getByLabel("Reporting period", { exact: true })
    .selectOption("last7");
  await expect(page).toHaveURL(/period=last7/);
  await page.getByLabel("Branch", { exact: true }).selectOption(secondary.id);
  await expect(page.getByText("₹400.00", { exact: true })).toBeVisible();
  await page.getByLabel("Compare with prior period").uncheck();
  await expect(page).toHaveURL(/compare=false/);

  await page.getByRole("button", { name: "Customize", exact: true }).click();
  await page.getByLabel("Performance trends", { exact: true }).uncheck();
  await page.getByRole("button", { name: "Close customization" }).click();
  await page.reload();
  await expect(page.getByText("₹400.00", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Revenue and expenses" }),
  ).toHaveCount(0);

  failOnce = "json";
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  const failure = page
    .getByRole("alert")
    .filter({ hasText: "Analytics service unavailable." });
  await expect(failure).toBeVisible();
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(failure).toHaveCount(0);

  failOnce = "html";
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  const htmlFailure = page
    .getByRole("alert")
    .filter({ hasText: "Analytics could not be loaded. Try again." });
  await expect(htmlFailure).toBeVisible();
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(htmlFailure).toHaveCount(0);

  await page
    .getByRole("navigation", { name: "Analytics sections" })
    .getByRole("button", { name: "Action center" })
    .click();
  await expect(page.getByRole("link", { name: "INV-101" })).toHaveAttribute(
    "href",
    "/invoices?invoice=inv-1",
  );
  const downloadPromise = page.waitForEvent("download");
  await page.getByLabel("Export analytics report").selectOption("csv");
  expect((await downloadPromise).suggestedFilename()).toBe(
    "analytics-test.csv",
  );
  await page.emulateMedia({ media: "print" });
  await expect(
    page.getByRole("heading", { name: "Enterprise control tower" }),
  ).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Analytics sections" }),
  ).toBeHidden();
  await page.emulateMedia({ media: "screen" });
  const measures = await page.evaluate(
    () => (window as Window & { analyticsVitals?: object }).analyticsVitals,
  );
  const measurements = JSON.stringify({ firstView, filteredView: measures });
  await testInfo.attach("local web vitals samples", {
    body: measurements,
    contentType: "application/json",
  });
  console.log(`${testInfo.project.name} analytics vitals ${measurements}`);
});
