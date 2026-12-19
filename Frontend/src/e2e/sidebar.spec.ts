import { expect, expectNoPageOverflow, signIn, test } from "./fixtures";

test("lists every sidebar area and opens the Warehouse and Accounting registers", async ({
  page,
  api,
  isMobile,
}) => {
  const result = (row: Record<string, string>) => ({
    count: 1,
    next: null,
    previous: null,
    results: [{ id: "sample", ...row }],
  });
  api.reply(
    "/warehouse/balances",
    result({
      stock_item__code: "FILTER-1",
      stock_item__name: "Oil filter",
      quantity_available: "8.000000",
    }),
  );
  api.reply(
    "/warehouse/items",
    result({ code: "FILTER-1", name: "Oil filter" }),
  );
  api.reply(
    "/accounting/accounts",
    result({ code: "1000", name: "Cash on hand" }),
  );
  api.reply(
    "/accounting/journal",
    result({
      entry_number: "JE-001",
      description: "Opening balance",
      total_debit: "100.00",
      total_credit: "100.00",
    }),
  );
  await signIn(page);

  const sidebar = page.getByRole("navigation", {
    name: "Workspace navigation",
  });
  async function openSidebar() {
    if (isMobile)
      await page.getByRole("button", { name: "Open navigation menu" }).click();
  }
  await openSidebar();
  for (const name of [
    "Dashboard",
    "Control Tower",
    "CRM & Sales",
    "Quotations & Contracts",
    "Transport Orders",
    "Transportation",
    "Trips & Dispatch",
    "Live Tracking",
    "Fleet Management",
    "Driver Management",
    "Vendor Management",
    "Warehouse",
    "Procurement",
    "Invoices & Billing",
    "Expenses & Advances",
    "Settlements",
    "Accounting",
    "Banking & Payments",
    "Profitability",
    "Documents",
    "Compliance",
    "HR & Payroll",
    "Approvals",
    "Reports & Analytics",
    "AI Assistant",
    "Master Data",
    "Integrations",
    "Settings",
    "Audit Logs",
  ]) {
    await expect(
      sidebar.getByRole("link", { name, exact: true }),
    ).toBeVisible();
  }

  await sidebar.getByRole("link", { name: "Warehouse", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Warehouse", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("cell", { name: "8.000000" })).toBeVisible();
  await page.getByRole("button", { name: "Items", exact: true }).click();
  await expect(page.getByRole("cell", { name: "Oil filter" })).toBeVisible();
  await expectNoPageOverflow(page);

  await openSidebar();
  await sidebar.getByRole("link", { name: "Accounting", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Accounting", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("cell", { name: "Cash on hand" })).toBeVisible();
  await page
    .getByRole("button", { name: "Journal entries", exact: true })
    .click();
  await expect(page.getByRole("cell", { name: "JE-001" })).toBeVisible();
  await expectNoPageOverflow(page);
});

test("opens a collapsed submenu and restores the preference after reload", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Desktop sidebar");
  await signIn(page);
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  const sidebar = page.getByRole("navigation", {
    name: "Workspace navigation",
  });
  await sidebar
    .getByRole("button", { name: "Open Fleet Management sub-features" })
    .click();
  await page
    .getByRole("dialog", { name: "Fleet Management" })
    .getByRole("link", { name: "Work orders" })
    .click();
  await expect(page).toHaveURL(/\/fleet\/maintenance\/work-orders$/);
  await expect(
    sidebar.getByRole("button", { name: "Open Fleet Management sub-features" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Expand sidebar" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Expand sidebar" }).click();
  await expect(
    sidebar.getByRole("link", { name: "Work orders" }),
  ).toHaveAttribute("aria-current", "page");
  await expect(
    page
      .getByRole("navigation", { name: "Page location" })
      .getByRole("link", { name: "Fleet Management" }),
  ).toHaveAttribute("href", "/fleet/trucks");
});

test("searches authorized pages, persists favorites and navigates with the keyboard", async ({
  page,
  isMobile,
}) => {
  await signIn(page);
  if (isMobile)
    await page.getByRole("button", { name: "Open navigation menu" }).click();
  await page.getByRole("button", { name: "Find a page" }).click();
  const dialog = page.getByRole("dialog", { name: "Navigation search" });
  const search = dialog.getByRole("textbox", { name: "Find a page" });
  await expect(search).toBeFocused();
  await search.fill("trnsprt ordr");
  await dialog
    .getByRole("button", { name: "Favorite · Transport Orders", exact: true })
    .click();
  await search.fill("warehouse");
  await dialog
    .getByRole("button", { name: "Favorite · Warehouse", exact: true })
    .click();
  await search.focus();
  await search.press("Enter");
  await expect(page).toHaveURL(/\/warehouse$/);
  await expect(dialog).toBeHidden();
  await page.reload();
  if (isMobile)
    await page.getByRole("button", { name: "Open navigation menu" }).click();
  await page.getByRole("button", { name: "Find a page" }).click();
  const favorites = dialog.getByRole("region", { name: "Favorites" });
  await expect(
    favorites.getByRole("button", { name: "Favorite · Transport Orders" }),
  ).toHaveAttribute("aria-pressed", "true");
  await favorites.getByRole("button", { name: "Move up · Warehouse" }).click();
  await expect(
    favorites.getByRole("button", { name: /^Warehouse/ }),
  ).toBeVisible();
  await expect(
    favorites.getByRole("button", { name: "Move up · Warehouse" }),
  ).toBeDisabled();
  await search.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Find a page" })).toBeFocused();
  if (isMobile) {
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("button", { name: "Open navigation menu" }),
    ).toBeFocused();
  } else {
    await page.keyboard.press("Control+k");
    await expect(search).toBeFocused();
  }
});

test("opens existing invoice, order and trip entry points from Quick Create", async ({
  page,
  api,
  isMobile,
}) => {
  api.reply("/fleet/customers", []);
  await signIn(page);
  const openQuickCreate = async () => {
    if (isMobile)
      await page.getByRole("button", { name: "Workspace actions" }).click();
    await page
      .getByRole("button", { name: "Quick create", exact: true })
      .click();
    return page.getByRole("dialog", { name: "Quick create", exact: true });
  };
  await (
    await openQuickCreate()
  )
    .getByRole("link", { name: "Upload invoice" })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Upload an invoice" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/invoices$/);
  await (
    await openQuickCreate()
  )
    .getByRole("link", { name: "Create transport order" })
    .click();
  await expect(
    page.getByRole("dialog", { name: /create transport order/i }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/fleet\/orders$/);
  await (
    await openQuickCreate()
  )
    .getByRole("link", { name: "Create a trip" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Create a trip", exact: true }),
  ).toBeVisible();
});

test("refreshes access and keeps favorites isolated when switching workspaces", async ({
  page,
  api,
  isMobile,
}) => {
  await signIn(page);
  if (isMobile)
    await page.getByRole("button", { name: "Open navigation menu" }).click();
  await page.getByRole("button", { name: "Find a page" }).click();
  const palette = page.getByRole("dialog", { name: "Navigation search" });
  await palette.getByRole("textbox").fill("warehouse");
  await palette
    .getByRole("button", { name: "Favorite · Warehouse", exact: true })
    .click();
  await page.keyboard.press("Escape");
  const memberships = [
    {
      tenant: "Example Logistics",
      workspace_key: "example-logistics",
      role: "OWNER",
    },
    {
      tenant: "Second Logistics",
      workspace_key: "second-logistics",
      role: "AUDITOR",
    },
  ];
  api.reply("/auth/workspaces", memberships);
  await page.route("**/api/v1/auth/me", async (route) => {
    if (route.request().headers()["x-workspace"] !== "second-logistics")
      return route.fallback();
    await route.fulfill({
      json: {
        ...memberships[1],
        id: "owner-fixture",
        name: "Example Owner",
        workspace_writable: false,
        entitlements: { features: {} },
      },
    });
  });
  await page.reload();
  if (isMobile)
    await page.getByRole("button", { name: "Open navigation menu" }).click();
  await page.getByRole("button", { name: "Switch workspace" }).click();
  await page.getByRole("menuitem", { name: "Second Logistics" }).click();
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("kriyopay_workspace")))
    .toBe("second-logistics");
  if (isMobile)
    await page.getByRole("button", { name: "Open navigation menu" }).click();
  await expect(
    page.getByRole("button", { name: "Switch workspace" }),
  ).toHaveText(/Second Logistics/);
  const sidebar = page.getByRole("navigation", {
    name: "Workspace navigation",
  });
  await expect(
    sidebar.getByRole("link", { name: "Warehouse", exact: true }),
  ).toBeVisible();
  await expect(
    sidebar.getByRole("link", { name: "Invoices & Billing", exact: true }),
  ).toHaveCount(0);
  await expect(
    sidebar.getByRole("button", { name: "Favorites", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Quick create", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Find a page" }).click();
  await palette.getByRole("textbox").fill("upload invoice");
  await expect(palette.getByRole("status")).toHaveText("No matching pages");
});

test("fits the sidebar and traps focus across the supported widths", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Widths are set explicitly");
  await signIn(page);
  const sidebar = page.getByRole("navigation", {
    name: "Workspace navigation",
  });
  for (const width of [1920, 1440, 1280, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 860 });
    const trigger = page.getByRole("button", { name: "Open navigation menu" });
    if (width < 1024) await trigger.click();
    await expect(
      sidebar.getByRole("link", { name: "Dashboard", exact: true }),
    ).toBeVisible();
    await expectNoPageOverflow(page);
    if (width < 1024) {
      const drawer = page.getByRole("dialog", {
        name: "Mobile workspace menu",
      });
      await expect(drawer).toBeVisible();
      await expect
        .poll(() => page.evaluate(() => document.body.style.overflow))
        .toBe("hidden");
      await drawer
        .getByRole("button", { name: "Close navigation menu", exact: true })
        .focus();
      await page.keyboard.press("Tab");
      await expect
        .poll(() =>
          drawer.evaluate((element) =>
            element.contains(document.activeElement),
          ),
        )
        .toBe(true);
      await page.keyboard.press("Escape");
      await expect(trigger).toBeFocused();
    }
  }
});
