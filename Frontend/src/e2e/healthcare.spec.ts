import { expect, expectNoPageOverflow, ownerEmail, password, test } from "./fixtures";

test("filters the Healthcare dashboard and records a revenue review", async ({ api, page }) => {
  const branch = "db18f28a-5776-44ee-8e90-fbf1132210ba";
  const exception = {
    id: "11952af4-3d34-4dec-bc19-dabd425003a8", version: 1, status: "DETECTED",
    code: "UNBILLED", label: "Unbilled service", severity: "HIGH", source: "demo-his",
    source_id: "DEMO-LAB-001", department: "diagnostics", service_date: "2026-11-10",
    invoice_reference: "", kind: "LAB", expected: "850.00", actual: "0.00", difference: "850.00",
    recovered_amount: "0.00", actions: ["UNDER_REVIEW"],
  };
  const endpoint = `/healthcare/exceptions/${exception.id}`;
  api.reply("/auth/login", { account_type: "WORKSPACE", browser_session: true, access: "workspace-access" }, { method: "POST" });
  api.reply("/auth/refresh", { access: "workspace-access" }, { method: "POST" });
  api.reply("/auth/workspaces", [{ tenant: "Synthetic Hospital", workspace_key: "synthetic-hospital", role: "OWNER" }]);
  api.reply("/auth/me", {
    id: "health-owner", role: "OWNER", email: ownerEmail, tenant: "Synthetic Hospital",
    workspace_key: "synthetic-hospital", workspace_writable: true, branch_scope_enabled: true,
    entitlements: { features: { healthcare: { enabled: true } } },
  });
  api.reply("/healthcare/options", {
    branches: [{ id: branch, name: "Diagnostics campus" }], currency: "INR", revenue_write: true,
    procurement: false, inventory_write: false, rule_write: false,
  });
  api.reply("/healthcare/overview", {
    revenue: { billed: "1500.00", collected: "1200.00", receivables: "300.00", potential: "850.00" },
  });
  api.reply("/healthcare/exceptions", { count: 1, next: null, previous: null, results: [exception] });
  api.reply("/healthcare/rules", { count: 0, next: null, previous: null, results: [] });
  api.reply(endpoint, { ...exception, history: [] });
  api.reply(endpoint, { ...exception, status: "UNDER_REVIEW", version: 2 }, { method: "POST" });

  await page.goto("/login?next=/healthcare");
  await page.locator('input[name="email"]').fill(ownerEmail);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Sign in to your workspace" }).click();
  await expect(page.getByRole("heading", { name: "Healthcare overview" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Potential revenue leakage")).toBeVisible();
  const branchRequest = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return url.pathname.endsWith("/healthcare/overview") && url.searchParams.get("branch") === branch;
  });
  await page.locator("main").getByLabel("Branch", { exact: true }).selectOption(branch);
  await branchRequest;
  await page.locator("main").getByRole("link", { name: "Revenue and exceptions" }).click();
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await page.getByLabel("Evidence reference").fill("DEMO-REVIEW-001");
  const posted = page.waitForRequest((request) => request.url().includes(endpoint) && request.method() === "POST");
  await page.getByRole("button", { name: "Record decision" }).click();
  expect((await posted).postDataJSON()).toEqual({
    status: "UNDER_REVIEW", version: "1", evidence_reference: "DEMO-REVIEW-001",
  });
  await expect(page.getByText("Decision recorded.")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoPageOverflow(page);
});

test("filters and exports a report, schedules it, and saves a department grant", async ({ api, page }) => {
  const branch = "db18f28a-5776-44ee-8e90-fbf1132210ba";
  const member = "a35bbadf-cc17-4655-bccd-12051e5e018a";
  const workspace = { tenant: "Synthetic Hospital", workspace_key: "synthetic-hospital", role: "OWNER" };
  api.reply("/auth/login", { account_type: "WORKSPACE", browser_session: true, access: "workspace-access" }, { method: "POST" });
  api.reply("/auth/refresh", { access: "workspace-access" }, { method: "POST" });
  api.reply("/auth/workspaces", [workspace]);
  api.reply("/auth/me", { ...workspace, id: "health-owner", email: ownerEmail, workspace_writable: true,
    entitlements: { features: { healthcare: { enabled: true } } } });
  api.reply("/healthcare/options", {
    branches: [{ id: branch, name: "Diagnostics campus" }], currency: "INR", department_admin: true,
    revenue_write: true, procurement: false, inventory_write: false, rule_write: true,
  });
  await page.route((url) => url.pathname.endsWith("/api/v1/healthcare/reports"), async (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get("export") === "csv") {
      await route.fulfill({ contentType: "text/csv", body: "Department,Billed (INR)\r\ndiagnostics,100.00\r\n" });
    } else {
      await route.fulfill({ json: params.has("report") ? {
        title: "Department revenue", columns: ["Department", "Billed (INR)"], rows: [["diagnostics", "100.00"]], truncated: false,
      } : [{ id: "revenue", title: "Department revenue" }] });
    }
  });
  api.reply("/healthcare/report-schedules", []);
  api.reply("/healthcare/report-schedules", { id: 1 }, { method: "POST", status: 201 });
  api.reply("/healthcare/department-access", { count: 1, next: null, previous: null, results: [
    { id: member, email: "finance@example.invalid", role: "FINANCE", restricted: false, grants: [] },
  ] });
  api.reply(`/healthcare/department-access/${member}`, {}, { method: "PUT" });

  await page.goto("/login?next=/healthcare/reports");
  await page.locator('input[name="email"]').fill(ownerEmail);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Sign in to your workspace" }).click();
  await expect(page.getByRole("heading", { name: "Healthcare reports" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("cell", { name: "diagnostics" })).toBeVisible();
  await page.getByLabel("Department code", { exact: true }).fill("diagnostics");
  await Promise.all([
    page.waitForRequest((request) => {
      const url = new URL(request.url());
      return url.pathname.endsWith("/healthcare/reports") && url.searchParams.get("department") === "diagnostics";
    }),
    page.getByRole("button", { name: "Apply filters" }).click(),
  ]);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export CSV", exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("healthcare-revenue.csv");
  await page.getByLabel("Repeat", { exact: true }).selectOption("7");
  const [schedule] = await Promise.all([
    page.waitForRequest((request) => request.url().endsWith("/healthcare/report-schedules") && request.method() === "POST"),
    page.getByRole("button", { name: "Schedule report" }).click(),
  ]);
  expect(schedule.postDataJSON()).toEqual({ report: "revenue", interval_days: 7 });
  await expect(page.getByText("Report schedule created.")).toBeVisible();

  await page.goto("/healthcare/settings");
  await page.getByRole("button", { name: "Edit finance@example.invalid" }).click();
  await page.getByLabel("Access mode").selectOption("restricted");
  await page.getByRole("button", { name: "Add grant" }).click();
  await page.getByLabel("Grant 1 branch").selectOption(branch);
  await page.getByLabel("Grant 1 department").fill("diagnostics");
  const [grant] = await Promise.all([
    page.waitForRequest((request) => request.url().endsWith(`/healthcare/department-access/${member}`) && request.method() === "PUT"),
    page.getByRole("button", { name: "Save department access" }).click(),
  ]);
  expect(grant.postDataJSON()).toEqual({ restricted: true, grants: [{ branch, department: "diagnostics" }] });
  await expect(page.getByText("Department access saved.")).toBeVisible();
});

