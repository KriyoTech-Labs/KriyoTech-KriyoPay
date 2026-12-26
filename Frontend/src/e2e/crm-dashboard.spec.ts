import { expect, expectNoPageOverflow, ownerEmail, password, test } from "./fixtures";

const access = {
  id: "crm-owner",
  role: "OWNER",
  email: ownerEmail,
  tenant: "Example Logistics",
  workspace_key: "example-logistics",
  workspace_writable: true,
  entitlements: { features: {
    ai_sales_assistant: { enabled: true },
    contact_management: { enabled: true },
    sales_analytics: { enabled: true },
    lead_management: { enabled: true },
    opportunity_management: { enabled: true },
    campaign_automation: { enabled: true },
    campaign_management: { enabled: true },
    crm_integrations: { enabled: true },
    email_tracking: { enabled: true },
  } },
};

test("opens the CRM dashboard without Fleet and filters the lead trend by period", async ({ api, page }) => {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    dateStyle: "short",
  }).format(new Date());
  api.reply("/auth/login", {
    account_type: "WORKSPACE", browser_session: true, access: "workspace-access",
  }, { method: "POST" });
  api.reply("/auth/refresh", {
    browser_session: true, access: "workspace-access",
  }, { method: "POST" });
  api.reply("/auth/me", access);
  api.reply("/sales/dashboard", {
    total_leads: 21, new_leads: 9, qualified_leads: 8,
    active_opportunities: 4, pipeline_value: "120000", won_deals: 3,
    lost_deals: 1, upcoming_tasks: 2, conversion_rate: 14.29, avg_deal_size: "24000",
  });
  api.reply("/sales/dashboard/funnel", [
    { stage: "Total Leads", count: 21, rate: 100 },
    { stage: "Qualified", count: 8, rate: 38.1 },
  ]);
  api.reply("/sales/dashboard/timeseries", {
    leads_over_time: [{ date: today, count: 3 }],
    deals_won_over_time: [],
  });
  api.reply("/sales/activities", { count: 0, results: [] });
  api.reply("/sales/tasks/upcoming", []);
  api.reply("/sales/tasks", { results: [], count: 0 });
  api.reply("/sales/tasks", { id: 1, title: "Check delivery timeline" }, { method: "POST", status: 201 });
  api.reply("/sales/leads", { count: 0, results: [] });
  api.reply("/sales/leads", { id: "new-lead" }, { method: "POST", status: 201 });

  await page.setViewportSize({ width: 2200, height: 1000 });
  await page.goto("/login?next=/crm");
  await page.locator('input[name="email"]').fill(ownerEmail);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Sign in to your workspace" }).click();
  await expect(page.getByRole("heading", { name: "Sales overview" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
  const overviewWidth = await page.locator("#workspace-content main").evaluate((main) => main.getBoundingClientRect().width);
  expect(overviewWidth).toBeGreaterThan(2000);
  await expect(page.getByText("₹1,20,000", { exact: true })).toBeVisible();
  const trend = page.getByRole("region", { name: "Lead trend" });
  await expect(trend.getByText("3", { exact: true }).first()).toBeVisible();
  const request = page.waitForRequest((request) =>
    new URL(request.url()).pathname.endsWith("/sales/dashboard/timeseries") &&
    new URL(request.url()).searchParams.get("days") === "7",
  );
  await trend.getByLabel("Lead activity period").selectOption("7");
  await request;

  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoPageOverflow(page);
  await page.getByRole("tab", { name: "Activity", exact: true }).click();
  await expect(page.getByText("No upcoming follow-ups.")).toBeVisible();
  await page.getByRole("button", { name: "CRM workspace" }).click();
  await page.getByRole("navigation", { name: "CRM sections" }).getByRole("link", { name: "Tasks & follow-ups" }).click();
  await page.getByRole("button", { name: "New task" }).click();
  await page.getByRole("dialog").getByLabel("Title").fill("Check delivery timeline");
  const saved = page.waitForResponse((response) =>
    new URL(response.url()).pathname.endsWith("/sales/tasks") &&
    response.request().method() === "POST" && response.status() === 201,
  );
  await page.getByRole("button", { name: "Save task" }).click();
  await saved;
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.goto("/crm");
  await page.getByRole("link", { name: "Add lead", exact: true }).click();
  await page.waitForURL(/\/crm\/leads(?:\?|$)/, { timeout: 60_000 });
  const leadDialog = page.getByRole("dialog", { name: "New lead" });
  await expect(leadDialog.getByRole("group", { name: "Company details" })).toBeVisible();
  await expect(leadDialog.getByLabel("Industry", { exact: true })).toHaveValue("");
  const firstName = leadDialog.getByLabel("First name");
  const lastName = leadDialog.getByLabel("Last name");
  await page.setViewportSize({ width: 1000, height: 820 });
  const desktopFirst = (await firstName.boundingBox())!;
  const desktopLast = (await lastName.boundingBox())!;
  expect(desktopFirst.width).toBeGreaterThan(260);
  expect(desktopLast.x).toBeGreaterThan(desktopFirst.x + desktopFirst.width);
  expect(Math.abs(desktopLast.y - desktopFirst.y)).toBeLessThan(2);
  expect(await leadDialog.getByRole("button", { name: "Close lead form" }).evaluate((button) => button.getBoundingClientRect().x)).toBeGreaterThan(desktopLast.x);
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileFirst = (await firstName.boundingBox())!;
  const mobileLast = (await lastName.boundingBox())!;
  expect(Math.abs(mobileLast.x - mobileFirst.x)).toBeLessThan(2);
  expect(mobileLast.y).toBeGreaterThan(mobileFirst.y + mobileFirst.height);
  await leadDialog.getByLabel("First name").fill("Maya");
  await leadDialog.getByLabel("Industry", { exact: true }).selectOption("Logistics");
  await expectNoPageOverflow(page);
  const created = page.waitForRequest((request) =>
    new URL(request.url()).pathname.endsWith("/sales/leads") && request.method() === "POST",
  );
  await leadDialog.getByRole("button", { name: "Create Lead" }).click();
  expect((await created).postDataJSON()).toMatchObject({ first_name: "Maya", industry: "Logistics" });
  await expect(leadDialog).toBeHidden();
});

test("opens a lead record and logs an activity", async ({ api, page }) => {
  api.reply("/auth/login", {
    account_type: "WORKSPACE", browser_session: true, access: "workspace-access",
  }, { method: "POST" });
  api.reply("/auth/refresh", { access: "workspace-access" }, { method: "POST" });
  api.reply("/auth/me", access);
  const lead = {
    id: "97fec058-095a-4970-a68f-cffb5e461cdf", first_name: "Maya", last_name: "Shah",
    company_name: "Harbour Logistics", email: "maya@example.invalid", phone: "", status: "NEW",
    source: "REFERRAL", notes: "Needs weekday deliveries.",
  };
  api.reply("/sales/leads", { count: 1, results: [lead] });
  api.reply(`/sales/leads/${lead.id}`, lead);
  api.reply("/sales/activities", { count: 0, results: [] });
  api.reply("/sales/activities", { id: "activity-1" }, { method: "POST", status: 201 });
  await page.goto("/login?next=/crm/leads");
  await page.locator('input[name="email"]').fill(ownerEmail);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Sign in to your workspace" }).click();
  const leadLink = page.getByRole("link", { name: "Maya Shah" });
  await expect(leadLink).toBeVisible({ timeout: 60_000 });
  const directory = page.getByRole("region", { name: "Lead directory" });
  const filtered = page.waitForRequest((request) => new URL(request.url()).searchParams.get("status") === "NEW");
  await directory.getByLabel("Status", { exact: true }).selectOption("NEW");
  await filtered;
  await directory.getByRole("button", { name: "More filters" }).click();
  await expect(directory.getByLabel("Source", { exact: true })).toBeVisible();
  await directory.getByRole("button", { name: "Clear filters" }).click();
  await expect(directory.getByLabel("Status", { exact: true })).toHaveValue("");
  await directory.getByRole("button", { name: "Kanban" }).click();
  await expect(directory.getByRole("heading", { name: "New · 1" })).toBeVisible();
  await directory.getByRole("button", { name: "Table" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(directory.getByLabel("Sort leads")).toBeVisible();
  await expectNoPageOverflow(page);
  const tableContainer = directory.locator(".MuiTableContainer-root");
  expect(await tableContainer.evaluate((container) => container.scrollWidth - container.clientWidth)).toBeLessThan(2);
  await directory.getByLabel("Select page").check();
  await expect(directory.getByText("1 selected", { exact: true })).toBeVisible();
  await directory.getByRole("button", { name: "Clear selection" }).click();
  await directory.getByRole("button", { name: "More actions for Maya Shah" }).click();
  await expect(page.getByRole("menuitem", { name: "View activities" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1280, height: 800 });
  await leadLink.click();
  await expect(page.getByRole("heading", { name: "Maya Shah" })).toBeVisible();
  await expect(page.getByText("Needs weekday deliveries.")).toBeVisible();
  await page.getByRole("textbox", { name: "Subject" }).fill("Confirmed delivery schedule");
  const posted = page.waitForRequest((request) =>
    new URL(request.url()).pathname.endsWith("/sales/activities") && request.method() === "POST",
  );
  await page.getByRole("button", { name: "Log activity" }).click();
  expect((await posted).postDataJSON()).toMatchObject({ lead: lead.id, kind: "NOTE" });
});

test("creates and edits companies in a structured dialog", async ({ api, page }) => {
  const company = { id: "company-1", name: "Harbour Logistics", industry: "Logistics", company_size: "Mid-market", relationship_status: "PROSPECT" };
  api.reply("/auth/login", { account_type: "WORKSPACE", browser_session: true, access: "workspace-access" }, { method: "POST" });
  api.reply("/auth/refresh", { access: "workspace-access" }, { method: "POST" });
  api.reply("/auth/me", access);
  api.reply("/sales/companies", { count: 1, results: [company] });
  api.reply("/sales/companies", company, { method: "POST", status: 201 });
  api.reply(`/sales/companies/${company.id}`, company, { method: "PATCH" });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/login?next=/crm/companies");
  await page.locator('input[name="email"]').fill(ownerEmail);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Sign in to your workspace" }).click();
  const directory = page.getByRole("region", { name: "Company directory" });
  await expect(directory.getByRole("link", { name: company.name })).toBeVisible();
  const filtered = page.waitForRequest((request) => new URL(request.url()).searchParams.get("industry") === "Logistics");
  await directory.getByLabel("Industry", { exact: true }).selectOption("Logistics");
  await filtered;
  await directory.getByRole("button", { name: "Location filters" }).click();
  const byCity = page.waitForRequest((request) => new URL(request.url()).searchParams.get("city") === "Pune");
  await directory.getByLabel("City", { exact: true }).fill("Pune");
  await byCity;
  await directory.getByRole("button", { name: "Clear filters" }).click();
  await expect(directory.getByLabel("Industry", { exact: true })).toHaveValue("");
  await expect(directory.getByLabel("City", { exact: true })).toHaveValue("");
  await directory.getByRole("button", { name: "More actions for Harbour Logistics" }).click();
  await expect(page.getByRole("menuitem", { name: "Research" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Archive" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Add Company" }).click();
  const create = page.getByRole("dialog", { name: "New company" });
  await expect(create.getByRole("group", { name: "Company profile" })).toBeVisible();
  await expect(create).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  const name = create.getByLabel("Company name");
  const industry = create.getByLabel("Industry", { exact: true });
  const desktopName = (await name.boundingBox())!;
  const desktopIndustry = (await industry.boundingBox())!;
  expect(desktopName.width).toBeGreaterThan(260);
  expect(desktopIndustry.x).toBeGreaterThan(desktopName.x + desktopName.width);

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.locator('[aria-label="Company results"]').evaluate((results) => results.scrollWidth - results.clientWidth)).toBeLessThan(2);
  const mobileName = (await name.boundingBox())!;
  const mobileIndustry = (await industry.boundingBox())!;
  expect(Math.abs(mobileName.x - mobileIndustry.x)).toBeLessThan(2);
  expect(mobileIndustry.y).toBeGreaterThan(mobileName.y + mobileName.height);
  await expectNoPageOverflow(page);
  await name.fill("Harbour Logistics");
  const created = page.waitForRequest((request) => request.method() === "POST" && new URL(request.url()).pathname.replace(/\/$/, "").endsWith("/sales/companies"));
  await create.getByRole("button", { name: "Create Company" }).click();
  expect((await created).postDataJSON()).toMatchObject({ name: "Harbour Logistics", industry: "" });
  await expect(create).toBeHidden();

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const edit = page.getByRole("dialog", { name: "Edit company" });
  await expect(edit.getByLabel("Company size")).toHaveValue("Mid-market");
  await edit.getByLabel("City", { exact: true }).fill("Bengaluru");
  const updated = page.waitForRequest((request) => request.method() === "PATCH" && new URL(request.url()).pathname.replace(/\/$/, "").endsWith(`/sales/companies/${company.id}`));
  await edit.getByRole("button", { name: "Update Company" }).click();
  expect((await updated).postDataJSON()).toMatchObject({ city: "Bengaluru", company_size: "Mid-market" });
  await expect(edit).toBeHidden();
});

test("filters contacts and uses the same structured form to add and edit contacts", async ({ api, page }) => {
  const contact = {
    id: "contact-1", first_name: "Maya", last_name: "Shah", title: "Ops Director", company: "company-1",
    company_name: "Harbour Logistics", email: "maya@example.invalid", contact_preferences: { email: true, custom: "retain" },
  };
  api.reply("/auth/login", { account_type: "WORKSPACE", browser_session: true, access: "workspace-access" }, { method: "POST" });
  api.reply("/auth/refresh", { access: "workspace-access" }, { method: "POST" });
  api.reply("/auth/me", access);
  api.reply("/sales/companies", { count: 1, results: [{ id: contact.company, name: contact.company_name }] });
  api.reply("/sales/contacts", { count: 1, results: [contact] });
  api.reply("/sales/contacts", contact, { method: "POST", status: 201 });
  api.reply(`/sales/contacts/${contact.id}`, contact);
  api.reply(`/sales/contacts/${contact.id}`, contact, { method: "PATCH" });
  api.reply("/sales/activities", { count: 0, results: [] });
  api.reply("/sales/opportunities", { count: 0, results: [] });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/login?next=/crm/contacts");
  await page.locator('input[name="email"]').fill(ownerEmail);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Sign in to your workspace" }).click();
  await expect(page.getByRole("link", { name: "Maya Shah" })).toBeVisible();
  const filtered = page.waitForRequest((request) => new URL(request.url()).searchParams.get("search") === "Maya");
  await page.getByLabel("Search contacts").fill("Maya");
  await filtered;
  await page.getByRole("button", { name: "Clear filters" }).click();
  await page.getByRole("button", { name: "Add Contact" }).click();
  const create = page.getByRole("dialog", { name: "New contact" });
  const first = create.getByLabel("First name");
  const last = create.getByLabel("Last name");
  expect((await last.boundingBox())!.x).toBeGreaterThan((await first.boundingBox())!.x + (await first.boundingBox())!.width);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(Math.abs((await last.boundingBox())!.x - (await first.boundingBox())!.x)).toBeLessThan(2);
  expect(await page.locator('[aria-label="Contact results"]').evaluate((results) => results.scrollWidth - results.clientWidth)).toBeLessThan(2);
  await expectNoPageOverflow(page);
  await first.fill("Alex");
  await create.getByLabel("Company").selectOption(contact.company);
  await create.getByLabel("Primary contact").check();
  await create.getByLabel("Email preference").selectOption("true");
  const created = page.waitForRequest((request) => request.method() === "POST" && new URL(request.url()).pathname.replace(/\/$/, "").endsWith("/sales/contacts"));
  await create.getByRole("button", { name: "Create Contact" }).click();
  expect((await created).postDataJSON()).toMatchObject({ first_name: "Alex", company: contact.company, is_primary: true, contact_preferences: { email: true } });
  await expect(create).toBeHidden();

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole("button", { name: "Edit Maya Shah" }).click();
  const edit = page.getByRole("dialog", { name: "Edit contact" });
  await expect(edit.getByLabel("Job title")).toHaveValue("Ops Director");
  await edit.getByLabel("Phone preference").selectOption("false");
  const updated = page.waitForRequest((request) => request.method() === "PATCH" && new URL(request.url()).pathname.replace(/\/$/, "").endsWith(`/sales/contacts/${contact.id}`));
  await edit.getByRole("button", { name: "Update Contact" }).click();
  expect((await updated).postDataJSON()).toMatchObject({ contact_preferences: { email: true, phone: false, custom: "retain" } });
  await expect(edit).toBeHidden();
  await page.getByRole("link", { name: "Maya Shah" }).click();
  await page.getByRole("button", { name: "Edit details" }).click();
  await expect(edit.getByRole("group", { name: "Communication preferences" })).toBeVisible();
});

test("filters the opportunity pipeline and uses structured add and edit forms", async ({ api, page }) => {
  const deal = {
    id: "opportunity-1", name: "Warehouse expansion", company: "company-1", company_name: "Harbour Logistics",
    stage: "NEW", pipeline: "pipeline-1", pipeline_name: "Logistics", value: "10000.00", weighted_value: "5000.00",
    probability: 50, expected_close: "2027-03-20", service_required: "Warehousing", description: "Expansion project",
  };
  api.reply("/auth/login", { account_type: "WORKSPACE", browser_session: true, access: "workspace-access" }, { method: "POST" });
  api.reply("/auth/refresh", { access: "workspace-access" }, { method: "POST" });
  api.reply("/auth/me", access);
  api.reply("/sales/pipelines", [{ id: deal.pipeline, name: deal.pipeline_name, stages: [] }]);
  api.reply("/sales/companies", { count: 1, results: [{ id: deal.company, name: deal.company_name }] });
  api.reply("/sales/opportunities", {
    count: 1, results: [deal], stage_totals: [{ stage: "NEW", count: 1, total_value: deal.value, weighted_value: deal.weighted_value }],
  });
  api.reply("/sales/opportunities", deal, { method: "POST", status: 201 });
  api.reply(`/sales/opportunities/${deal.id}`, deal);
  api.reply(`/sales/opportunities/${deal.id}`, deal, { method: "PATCH" });
  api.reply(`/sales/opportunities/${deal.id}/stage`, { ...deal, stage: "DISCOVERY" }, { method: "PATCH" });
  api.reply("/sales/activities", { count: 0, results: [] });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/login?next=/crm/opportunities");
  await page.locator('input[name="email"]').fill(ownerEmail);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Sign in to your workspace" }).click();
  const pipeline = page.getByRole("region", { name: "Sales pipeline" });
  await expect(pipeline.getByRole("link", { name: deal.name })).toBeVisible();
  await expect(pipeline.getByText("Pipeline value", { exact: true })).toBeVisible();
  const filtered = page.waitForRequest((request) => new URL(request.url()).searchParams.get("pipeline") === deal.pipeline);
  await pipeline.getByLabel("Pipeline", { exact: true }).selectOption(deal.pipeline);
  await filtered;
  const editButton = pipeline.getByRole("button", { name: `Edit ${deal.name}` });
  await editButton.click();
  const edit = page.getByRole("dialog", { name: "Edit opportunity" });
  await expect(edit.getByRole("group", { name: "Forecast" })).toBeVisible();
  await expect(edit.getByRole("combobox", { name: "Company", exact: true })).toHaveValue(deal.company_name);
  const nameField = edit.locator(".MuiFormControl-root").filter({ has: page.getByLabel("Opportunity name") });
  const companyField = edit.locator(".MuiFormControl-root").filter({ has: page.getByRole("combobox", { name: "Company", exact: true }) });
  const desktopName = (await nameField.boundingBox())!;
  expect((await companyField.boundingBox())!.x).toBeGreaterThan(desktopName.x + desktopName.width);
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileName = (await nameField.boundingBox())!;
  const mobileCompany = (await companyField.boundingBox())!;
  expect(Math.abs(mobileCompany.x - mobileName.x)).toBeLessThan(2);
  expect(mobileCompany.y).toBeGreaterThan(mobileName.y + mobileName.height);
  await expectNoPageOverflow(page);
  await edit.getByLabel("Expected close").fill("");
  await edit.getByLabel("Pipeline", { exact: true }).selectOption("");
  const updated = page.waitForRequest((request) => request.method() === "PATCH" && new URL(request.url()).pathname.replace(/\/$/, "").endsWith(`/sales/opportunities/${deal.id}`));
  await edit.getByRole("button", { name: "Update opportunity" }).click();
  expect((await updated).postDataJSON()).toMatchObject({ name: deal.name, expected_close: null, pipeline: null });
  await expect(edit).toBeHidden();

  await page.setViewportSize({ width: 1280, height: 800 });
  await pipeline.getByRole("button", { name: "Add opportunity in Discovery" }).click();
  const create = page.getByRole("dialog", { name: "Add opportunity" });
  await expect(create.getByLabel("Stage", { exact: true })).toHaveValue("DISCOVERY");
  await expect(create.getByLabel("Pipeline", { exact: true })).toHaveValue(deal.pipeline);
  await create.getByLabel("Opportunity name").fill("Regional expansion");
  await create.getByRole("combobox", { name: "Company", exact: true }).fill("Harbour");
  await page.getByRole("option", { name: deal.company_name }).click();
  const created = page.waitForRequest((request) => request.method() === "POST" && new URL(request.url()).pathname.replace(/\/$/, "").endsWith("/sales/opportunities"));
  await create.getByRole("button", { name: "Create opportunity" }).click();
  expect((await created).postDataJSON()).toMatchObject({ name: "Regional expansion", stage: "DISCOVERY", pipeline: deal.pipeline, company: deal.company });
  await expect(create).toBeHidden();

  await pipeline.getByRole("region", { name: "Opportunity board" }).getByRole("combobox", { name: /Stage/ }).click();
  const moved = page.waitForRequest((request) => request.method() === "PATCH" && new URL(request.url()).pathname.replace(/\/$/, "").endsWith(`/sales/opportunities/${deal.id}/stage`));
  await page.getByRole("option", { name: "Discovery", exact: true }).click();
  expect((await moved).postDataJSON()).toEqual({ stage: "DISCOVERY" });

  await pipeline.getByRole("link", { name: deal.name }).click();
  await page.getByRole("button", { name: "Edit details" }).click();
  await expect(edit.getByRole("group", { name: "Scope and notes" })).toBeVisible();
});

test("uses all four sales agent tools and keeps their layouts usable on mobile", async ({ api, page }) => {
  const company = { id: "company-1", name: "Harbour Logistics" };
  api.reply("/auth/login", { account_type: "WORKSPACE", browser_session: true, access: "workspace-access" }, { method: "POST" });
  api.reply("/auth/refresh", { access: "workspace-access" }, { method: "POST" });
  api.reply("/auth/me", access);
  api.reply("/sales/companies", { count: 1, results: [company] });
  api.reply("/sales/ai/assistant/chat", { answer: "There is one qualified lead.", sources: [], tool_calls: [] }, { method: "POST" });
  api.reply("/sales/ai/discover", { leads: [{ id: "lead-1", first_name: "Maya", last_name: "Shah", company_name: company.name }] }, { method: "POST" });
  api.reply(`/sales/ai/research/${company.id}`, {
    summary: "Harbour operates regional distribution centres.", industry_classification: "Logistics",
    potential_needs: ["Cold storage"], verified_facts: { city: "Pune" }, ai_hypotheses: { opportunity: "Route planning" },
    evidence_urls: ["https://example.com/source"],
  }, { method: "POST" });
  api.reply("/sales/agent/executions", { results: [{
    id: "run-1", type: "RESEARCH", status: "COMPLETED", started_at: "2027-01-02T08:00:00Z",
    completed_at: "2027-01-02T08:00:12Z", leads_created: 0, companies_researched: 1, leads_scored: 0, emails_generated: 0,
  }] });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/login?next=/crm/ai-agent");
  await page.locator('input[name="email"]').fill(ownerEmail, { timeout: 60_000 });
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Sign in to your workspace" }).click();
  const prompt = "Show my qualified leads";
  const chat = page.waitForRequest((request) => request.method() === "POST" && new URL(request.url()).pathname.endsWith("/sales/ai/assistant/chat"));
  await page.getByRole("button", { name: prompt }).click();
  expect((await chat).postDataJSON()).toEqual({ messages: [{ role: "user", content: prompt }] });
  await expect(page.getByRole("log", { name: "Conversation" })).toContainText("There is one qualified lead.");

  await page.getByRole("tab", { name: "Imported leads" }).click();
  await page.getByLabel("Industry", { exact: true }).fill("Logistics");
  await page.getByLabel("Keywords").fill("freight, cold storage");
  const review = page.waitForRequest((request) => request.method() === "POST" && new URL(request.url()).pathname.endsWith("/sales/ai/discover"));
  await page.getByRole("button", { name: "Search imported leads" }).click();
  expect((await review).postDataJSON()).toMatchObject({ industry: "Logistics", keywords: ["freight", "cold storage"], max_results: 50 });
  await expect(page.getByRole("link", { name: "Maya Shah" })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoPageOverflow(page);

  await page.getByRole("tab", { name: "Company research" }).click();
  await page.getByRole("combobox", { name: "Company" }).fill("Harbour");
  await page.getByRole("option", { name: company.name }).click();
  await page.getByRole("button", { name: "Research company" }).click();
  await expect(page.getByText("Harbour operates regional distribution centres.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "AI hypotheses · unverified" })).toBeVisible();
  await expectNoPageOverflow(page);

  await page.getByRole("tab", { name: "Run history" }).click();
  await expect(page.getByText("Companies researched", { exact: true })).toBeVisible();
  await expect(page.getByText("Completed", { exact: true }).first()).toBeVisible();
  await expectNoPageOverflow(page);
});

test("filters workflows and uses structured add and edit forms without replacing other action settings", async ({ api, page }) => {
  const workflow = {
    id: "workflow-1", name: "Booking follow-up", description: "Check open bookings", trigger: "MANUAL", is_active: true,
    workflow_definition: {
      version: 2,
      steps: [
        { name: "check_booking", type: "create_task", delay_seconds: 0, config: { title: "Check booking", due_in_days: 1, priority: "HIGH" } },
        { name: "call_buyer", type: "create_task", config: { title: "Call buyer", type: "CALL" } },
      ],
    },
  };
  api.reply("/auth/login", { account_type: "WORKSPACE", browser_session: true, access: "workspace-access" }, { method: "POST" });
  api.reply("/auth/refresh", { access: "workspace-access" }, { method: "POST" });
  api.reply("/auth/me", access);
  api.reply("/sales/automations", { count: 1, results: [workflow] });
  api.reply("/sales/automations", { ...workflow, name: "New workflow", is_active: false }, { method: "POST", status: 201 });
  api.reply(`/sales/automations/${workflow.id}`, workflow, { method: "PATCH" });
  api.reply(`/sales/automations/${workflow.id}/trigger`, { execution_id: "run-1", status: "COMPLETED" }, { method: "POST" });
  api.reply(`/sales/automations/${workflow.id}/executions`, { results: [{ id: "run-1", status: "COMPLETED", started_at: "2027-01-02T08:00:00Z", steps_completed: ["check_booking", "call_buyer"] }] });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/login?next=/crm/automation");
  await page.locator('input[name="email"]').fill(ownerEmail, { timeout: 60_000 });
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Sign in to your workspace" }).click();
  const directory = page.getByRole("region", { name: "Workflow directory" });
  await expect(directory.getByText(workflow.name, { exact: true })).toBeVisible();
  const filtered = page.waitForRequest((request) => new URL(request.url()).searchParams.get("search") === "Booking");
  await directory.getByLabel("Search workflows").fill("Booking");
  await filtered;
  const inactive = page.waitForRequest((request) => new URL(request.url()).searchParams.get("is_active") === "false");
  await directory.getByLabel("Status", { exact: true }).selectOption("inactive");
  await inactive;
  await directory.getByRole("button", { name: "Clear filters" }).click();
  await expect(directory.getByLabel("Search workflows")).toHaveValue("");

  await page.getByRole("button", { name: "Add workflow" }).click();
  const create = page.getByRole("dialog", { name: "Add workflow" });
  const taskTitle = create.getByLabel("Task title");
  const due = create.getByLabel("Due in days");
  const desktopTitle = (await taskTitle.boundingBox())!;
  expect((await due.boundingBox())!.x).toBeGreaterThan(desktopTitle.x + desktopTitle.width);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(Math.abs((await taskTitle.boundingBox())!.x - (await due.boundingBox())!.x)).toBeLessThan(2);
  await expectNoPageOverflow(page);
  await create.getByLabel("Workflow name").fill("New workflow");
  await taskTitle.fill("Call the customer");
  const created = page.waitForRequest((request) => request.method() === "POST" && new URL(request.url()).pathname.endsWith("/sales/automations"));
  await create.getByRole("button", { name: "Create workflow" }).click();
  expect((await created).postDataJSON()).toMatchObject({ trigger: "MANUAL", is_active: false, workflow_definition: { steps: [{ config: { title: "Call the customer", due_in_days: 1 } }] } });
  await expect(create).toBeHidden();

  await page.setViewportSize({ width: 1280, height: 800 });
  await directory.getByRole("button", { name: `Edit ${workflow.name}` }).click();
  const edit = page.getByRole("dialog", { name: "Edit workflow" });
  const actionOne = edit.getByLabel("Task title").first();
  await expect(actionOne).toHaveValue("Check booking");
  await actionOne.fill("Check revised booking");
  const updated = page.waitForRequest((request) => request.method() === "PATCH" && new URL(request.url()).pathname.endsWith(`/sales/automations/${workflow.id}`));
  await edit.getByRole("button", { name: "Save changes" }).click();
  expect((await updated).postDataJSON()).toEqual({
    name: workflow.name, description: workflow.description,
    workflow_definition: { version: 2, steps: [
      { ...workflow.workflow_definition.steps[0], config: { title: "Check revised booking", due_in_days: 1, priority: "HIGH" } },
      workflow.workflow_definition.steps[1],
    ] },
  });
  await expect(edit).toBeHidden();

  await directory.getByRole("button", { name: `Run ${workflow.name}` }).click();
  const triggered = page.waitForRequest((request) => request.method() === "POST" && new URL(request.url()).pathname.endsWith(`/sales/automations/${workflow.id}/trigger`));
  await page.getByRole("dialog", { name: `Run ${workflow.name}?` }).getByRole("button", { name: "Run workflow" }).click();
  expect((await triggered).postDataJSON().idempotency_key).toBeTruthy();
  await expect(page.getByRole("dialog", { name: "Execution history" }).getByText("Completed", { exact: true })).toBeVisible();
});

test("manages campaigns through the directory, structured editor, and analytics dialog", async ({ api, page }) => {
  const campaign = { id: "campaign-1", name: "Regional outreach", description: "Follow up with distributors", channel: "EMAIL", status: "DRAFT", max_per_day: 50, delay_between_sends: 300, recipients: [] };
  api.reply("/auth/login", { account_type: "WORKSPACE", browser_session: true, access: "workspace-access" }, { method: "POST" });
  api.reply("/auth/refresh", { access: "workspace-access" }, { method: "POST" });
  api.reply("/auth/me", access);
  api.reply("/sales/campaigns", { count: 1, results: [campaign] });
  api.reply("/sales/email-templates", { count: 0, results: [] });
  api.reply("/sales/campaigns", campaign, { method: "POST", status: 201 });
  api.reply(`/sales/campaigns/${campaign.id}`, campaign, { method: "PATCH" });
  api.reply(`/sales/campaigns/${campaign.id}/recipients`, { count: 0, results: [] });
  api.reply(`/sales/campaigns/${campaign.id}/analytics`, { total_recipients: 0, sent: 0, opened: 0, status_breakdown: {} });
  await page.goto("/login?next=/crm/campaigns");
  await page.locator('input[name="email"]').fill(ownerEmail, { timeout: 60_000 });
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Sign in to your workspace" }).click();
  const directory = page.getByRole("region", { name: "Campaign directory" });
  await expect(directory.getByText(campaign.name, { exact: true })).toBeVisible();
  const filtered = page.waitForRequest((request) => new URL(request.url()).searchParams.get("status") === "DRAFT");
  await directory.getByLabel("Status", { exact: true }).selectOption("DRAFT");
  await filtered;
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoPageOverflow(page);
  await page.getByRole("button", { name: "Create campaign" }).click();
  const create = page.getByRole("dialog", { name: "Create campaign" });
  await expect(create.getByRole("group", { name: "Schedule and delivery" })).toBeVisible();
  await create.getByRole("textbox", { name: "Campaign name" }).fill("New campaign");
  const posted = page.waitForRequest((request) => request.method() === "POST" && new URL(request.url()).pathname.endsWith("/sales/campaigns"));
  await create.getByRole("button", { name: "Create campaign" }).click();
  expect((await posted).postDataJSON()).toMatchObject({ name: "New campaign", channel: "EMAIL", max_per_day: 50 });
  await expect(create).toBeHidden();
  await directory.getByRole("button", { name: `Edit ${campaign.name}` }).click();
  const edit = page.getByRole("dialog", { name: "Edit campaign" });
  await edit.getByRole("textbox", { name: "Description" }).fill("Revised outreach");
  const updated = page.waitForRequest((request) => request.method() === "PATCH" && new URL(request.url()).pathname.endsWith(`/sales/campaigns/${campaign.id}`));
  await edit.getByRole("button", { name: "Save changes" }).click();
  expect((await updated).postDataJSON()).toMatchObject({ description: "Revised outreach" });
  await expect(edit).toBeHidden();
  await directory.getByRole("button", { name: `Analytics for ${campaign.name}` }).click();
  const details = page.getByRole("dialog", { name: campaign.name });
  await expect(details.getByText("No matching recipients.")).toBeVisible();
  await details.getByRole("tab", { name: "Analytics" }).click();
  await expect(details.getByText("Open rate", { exact: true })).toBeVisible();
  await expectNoPageOverflow(page);
});

test("reviews and logs activities and edits and completes tasks on mobile", async ({ api, page }) => {
  const task = { id: "task-1", title: "Call the buyer", type: "CALL", priority: "HIGH", due_at: "2020-01-02T08:00:00Z", completed_at: null };
  api.reply("/auth/login", { account_type: "WORKSPACE", browser_session: true, access: "workspace-access" }, { method: "POST" });
  api.reply("/auth/refresh", { access: "workspace-access" }, { method: "POST" });
  api.reply("/auth/me", access);
  api.reply("/sales/activities", { count: 1, results: [{ id: "activity-1", kind: "NOTE", subject: "Buyer called", details: "Asked for pricing", created_at: "2027-01-02T08:00:00Z" }] });
  api.reply("/sales/activities", { id: "activity-2" }, { method: "POST", status: 201 });
  api.reply("/sales/tasks", { count: 1, results: [task] });
  api.reply(`/sales/tasks/${task.id}`, task, { method: "PATCH" });
  api.reply(`/sales/tasks/${task.id}/complete`, task, { method: "POST" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login?next=/crm/activities");
  await page.locator('input[name="email"]').fill(ownerEmail, { timeout: 60_000 });
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Sign in to your workspace" }).click();
  await expect(page.getByRole("region", { name: "Activity timeline" }).getByText("Buyer called")).toBeVisible();
  await page.getByRole("button", { name: "Log activity" }).click();
  const log = page.getByRole("dialog", { name: "Log activity" });
  await log.getByRole("textbox", { name: "Subject" }).fill("New buyer call");
  const activity = page.waitForRequest((request) => request.method() === "POST" && new URL(request.url()).pathname.endsWith("/sales/activities"));
  await log.getByRole("button", { name: "Save activity" }).click();
  expect((await activity).postDataJSON()).toMatchObject({ kind: "NOTE", subject: "New buyer call" });
  await expect(log).toBeHidden();
  await expectNoPageOverflow(page);

  await page.goto("/crm/tasks");
  const tasks = page.getByRole("region", { name: "Task list" });
  await expect(tasks.getByText("Overdue", { exact: true })).toBeVisible();
  await tasks.getByRole("button", { name: `Edit ${task.title}` }).click();
  const edit = page.getByRole("dialog", { name: "Edit task" });
  await edit.getByRole("textbox", { name: "Title" }).fill("Call procurement");
  const updated = page.waitForRequest((request) => request.method() === "PATCH" && new URL(request.url()).pathname.endsWith(`/sales/tasks/${task.id}`));
  await edit.getByRole("button", { name: "Save task" }).click();
  expect((await updated).postDataJSON()).toMatchObject({ title: "Call procurement", priority: "HIGH" });
  await expect(edit).toBeHidden();
  const completed = page.waitForRequest((request) => request.method() === "POST" && new URL(request.url()).pathname.endsWith(`/sales/tasks/${task.id}/complete`));
  await tasks.getByRole("button", { name: `Complete ${task.title}` }).click();
  await completed;
  await expectNoPageOverflow(page);
});

test("changes report trend periods and edits a stage in CRM settings", async ({ api, page }) => {
  api.reply("/auth/login", { account_type: "WORKSPACE", browser_session: true, access: "workspace-access" }, { method: "POST" });
  api.reply("/auth/refresh", { access: "workspace-access" }, { method: "POST" });
  api.reply("/auth/me", access);
  api.reply("/sales/dashboard", { total_leads: 21, qualified_leads: 8, pipeline_value: "120000", active_opportunities: 4, upcoming_tasks: 2, conversion_rate: 14.29, won_deals: 3, new_leads: 4 });
  api.reply("/sales/dashboard/timeseries", { leads_over_time: [], deals_won_over_time: [] });
  for (const path of ["funnel", "pipeline", "sources", "performance"]) api.reply(`/sales/dashboard/${path}`, []);
  api.reply("/sales/settings", {
    pipelines: [{ id: "pipeline-1", name: "Regional sales", is_default: true, stages: [{ id: "stage-1", name: "NEW", probability: 10, order: 10 }] }],
    lead_sources: [{ id: "source-1", name: "Referral", category: "Partner" }], email_templates: [],
    agent_config: { enabled: true, discovery_enabled: true, research_enabled: true },
  });
  api.reply("/sales/pipelines/pipeline-1/stages/stage-1", { id: "stage-1" }, { method: "PATCH" });
  await page.goto("/login?next=/crm/reports");
  await page.locator('input[name="email"]').fill(ownerEmail, { timeout: 60_000 });
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Sign in to your workspace" }).click();
  await expect(page.getByRole("region", { name: "Workspace overview" })).toContainText("Total leads");
  const trend = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return url.pathname.endsWith("/sales/dashboard/timeseries") && url.searchParams.get("days") === "7";
  });
  await page.getByRole("combobox", { name: /Trend period/ }).click();
  await page.getByRole("option", { name: "Last 7 days" }).click();
  await trend;
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoPageOverflow(page);

  await page.goto("/crm/settings");
  const pipeline = page.getByRole("region", { name: "Regional sales" });
  await expect(pipeline.getByText("Position 10 · 10% probability")).toBeVisible();
  await pipeline.getByRole("button", { name: "Edit stage" }).click();
  const edit = page.getByRole("dialog", { name: "Edit stage" });
  await edit.getByRole("spinbutton", { name: "Win probability (%)" }).fill("20");
  const updated = page.waitForRequest((request) => request.method() === "PATCH" && new URL(request.url()).pathname.endsWith("/sales/pipelines/pipeline-1/stages/stage-1"));
  await edit.getByRole("button", { name: "Save", exact: true }).click();
  expect((await updated).postDataJSON()).toMatchObject({ name: "NEW", probability: 20 });
  await expect(edit).toBeHidden();
  await expectNoPageOverflow(page);
});
