import { readFileSync } from "node:fs";
import { expect, ownerEmail, password, test } from "./fixtures";

type Identity = { id: string; token: string };
type Seed = {
  base: string; workspace: string; branch: string; claim: string; cash: string; receivable: string;
  maker: Identity; checker: Identity; today: string;
};

test("validates and submits a claim, then reconciles a partial ERP receipt and checks aging", async ({ api, page }) => {
  const seedFile = process.env.HEALTHCARE_INSURANCE_E2E;
  const live = seedFile ? JSON.parse(readFileSync(seedFile, "utf8")) as Seed : undefined;
  const seed = live ?? {
    base: "", workspace: "synthetic-health", branch: "db18f28a-5776-44ee-8e90-fbf1132210ba",
    claim: "11952af4-3d34-4dec-bc19-dabd425003a8", cash: "d622a5ef-2930-49cb-9f01-d87c8a625b07",
    receivable: "6206333b-e648-4596-9a9a-0cc70f6d916f", maker: { id: "maker", token: "" },
    checker: { id: "checker", token: "" }, today: new Date().toLocaleDateString("en-CA"),
  };
  const receipt = "9b2b3311-f812-4c44-8151-deff94aad945";
  const workspace = { tenant: "Synthetic Hospital", workspace_key: seed.workspace, role: "OWNER" };
  let actor = seed.maker;
  function setupProfile() {
    api.reply("/auth/me", { ...workspace, id: actor.id, email: ownerEmail, workspace_writable: true,
      entitlements: { features: { healthcare: { enabled: true }, healthcare_claims: { enabled: true } } } });
  }
  setupProfile();
  api.reply("/auth/login", { account_type: "WORKSPACE", browser_session: true, access: "workspace-access" }, { method: "POST" });
  api.reply("/auth/refresh", { access: "workspace-access" }, { method: "POST" });
  api.reply("/auth/workspaces", [workspace]);
  api.reply("/healthcare/options", { branches: [{ id: seed.branch, name: "Diagnostics" }], currency: "INR" });

  let state = "DRAFT";
  let version = 1;
  let payment = "";
  const pageOf = (results: object[]) => ({ results, count: results.length, next: null, previous: null });
  const endpoint = `/claims/${seed.claim}`;
  await page.route((url) => url.pathname.includes("/api/v1/healthcare/insurance/"), async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (live) {
      const headers = { authorization: `Bearer ${actor.token}`, "x-workspace": seed.workspace,
        "content-type": "application/json" };
      const response = await route.fetch({ url: seed.base + url.pathname + url.search, headers });
      await route.fulfill({ response });
      return;
    }
    const path = url.pathname.split("/insurance")[1];
    const claim = { id: seed.claim, source_reference: "DEMO-CLAIM", payer: "Synthetic payer", department: "diagnostics",
      status: payment === "RECONCILED" ? "PARTIAL" : state, workflow_status: state, outstanding: payment === "RECONCILED" ? "60.00" : "100.00",
      received: payment === "RECONCILED" ? "40.00" : "0.00", expected: "100.00", version, evidence: {}, checks: [], history: [],
      settlements: payment ? [{ id: receipt, reference: "DEMO-RECEIPT", amount: "40.00", status: payment,
        journal_number: "JE-DEMO", creator: seed.maker.id }] : [] };
    if (request.method() === "GET") {
      const response = path === "/claims" ? pageOf([claim]) : path === endpoint ? claim
        : path === `${endpoint}/accounts` ? pageOf([{ id: seed.cash, code: "1001", name: "Receipt" },
          { id: seed.receivable, code: "1201", name: "Receivable" }])
        : path === "/aging" ? { as_of: seed.today, attempted: 1, rejected: 0,
          buckets: [{ label: "0–30", count: 1, outstanding: "60.00" }] } : pageOf([]);
      await route.fulfill({ json: response });
    } else {
      const body = request.postDataJSON();
      version++;
      if (body.action === "VALIDATE") state = "READY";
      if (body.action === "SUBMIT") state = "SUBMITTED";
      if (path === `${endpoint}/settlements`) payment = "PENDING";
      if (path === `${endpoint}/settlements/${receipt}`) payment = "RECONCILED";
      await route.fulfill({ json: { version } });
    }
  });

  await page.goto("/login?next=/healthcare/insurance");
  await page.locator('input[name="email"]').fill(ownerEmail);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Sign in to your workspace" }).click();
  await expect(page.getByRole("heading", { name: "Insurance Claims Intelligence" })).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Open DEMO-CLAIM" }).click();
  await page.getByRole("button", { name: "Validate claim" }).click();
  await expect(page.getByRole("heading", { name: "DEMO-CLAIM · Ready" })).toBeVisible();
  await page.getByLabel("Payer submission reference", { exact: true }).fill("DEMO-SUBMISSION-001");
  await page.getByLabel("Submission date", { exact: true }).fill(seed.today);
  await page.getByRole("button", { name: "Record external submission" }).click();
  await page.getByText("Record payer receipt", { exact: true }).click();
  await page.getByLabel("Receipt reference", { exact: true }).fill("DEMO-RECEIPT");
  await page.getByLabel("Receipt date", { exact: true }).fill(seed.today);
  await page.getByLabel("Receipt amount", { exact: true }).fill("40");
  await page.getByLabel("ERP receipt account", { exact: true }).fill(seed.cash);
  await page.getByLabel("ERP insurer receivable account", { exact: true }).fill(seed.receivable);
  await page.getByRole("button", { name: "Record receipt for review" }).click();
  await expect(page.getByRole("cell", { name: "Pending", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reconcile receipt", exact: true })).toHaveCount(0);

  actor = seed.checker;
  setupProfile();
  await page.reload();
  await page.getByRole("button", { name: "Open DEMO-CLAIM" }).click();
  await page.getByRole("button", { name: "Reconcile receipt", exact: true }).click();
  await expect(page.getByRole("heading", { name: "DEMO-CLAIM · Partial" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "60.00", exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Aging", exact: true }).click();
  await expect(page.getByRole("row").filter({ hasText: "0–30" })).toContainText("60.00");
});

