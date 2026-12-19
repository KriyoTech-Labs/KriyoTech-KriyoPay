import { expect, expectNoPageOverflow, signIn, test } from "./fixtures";

test("finds a business record through the navbar and opens its authorized destination", async ({
  page,
  api,
}) => {
  const id = "aa5ac66a-3888-4ca4-8092-b42b050fb77a";
  api.reply("/search/workspace", {
    results: [{ kind: "customer", id, label: "Atlas Freight", detail: "" }],
  });
  api.reply("/fleet/customers", [
    { id, name: "Atlas Freight", status: "ACTIVE" },
  ]);
  await signIn(page);

  const header = page.getByRole("banner");
  await header.getByRole("button", { name: "Find a page" }).click();
  const palette = page.getByRole("dialog", { name: "Navigation search" });
  const search = palette.getByRole("textbox", { name: "Find a page" });
  await expect(search).toBeFocused();
  const request = page.waitForRequest((request) =>
    new URL(request.url()).pathname.endsWith("/search/workspace"),
  );
  await search.fill("Atlas");
  expect(new URL((await request).url()).searchParams.get("q")).toBe("Atlas");
  await expect(
    palette.getByRole("button", { name: /^Atlas Freight/ }),
  ).toBeVisible();
  await search.press("Enter");
  await expect(
    page.getByRole("dialog", { name: "Atlas Freight" }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/fleet\/customers$/);
  await page.keyboard.press("Escape");
  await header.getByRole("button", { name: "Find a page" }).click();
  await expect(
    palette
      .getByRole("region", { name: "Recent searches" })
      .getByRole("button", { name: "Atlas" }),
  ).toBeVisible();
});

test("shows the approval queue count and marks authorized displayed notifications as read", async ({
  page,
  api,
  isMobile,
}) => {
  const invoice = {
    id: "9f05a285-5481-4b62-b609-ea818445aabc",
    invoice_number: "INV-2026",
    supplier_name: "Atlas Freight",
    due_date: null,
    requested_by: "Test User",
  };
  api.reply("/approvals/pending", { count: 1, results: [invoice] });
  api.reply("/notifications", {
    results: [
      {
        id: "one",
        created_at: new Date().toISOString(),
        read_at: null,
        payload: {
          title: "Booking delayed",
          link: "/fleet/orders",
          priority: "high",
        },
      },
      {
        id: "two",
        created_at: new Date().toISOString(),
        read_at: null,
        payload: { title: "External link", link: "//example.invalid" },
      },
    ],
  });
  api.reply(
    "/notifications/read",
    { read_at: new Date().toISOString() },
    { method: "PATCH" },
  );
  await signIn(page);
  await expectNoPageOverflow(page);

  if (isMobile)
    await page.getByRole("button", { name: "Workspace actions" }).click();
  const approvals = page.getByRole("button", { name: "Approval center" });
  await expect(approvals).toHaveAttribute(
    "aria-description",
    "1 pending approvals",
  );
  await approvals.click();
  const preview = page.getByRole("dialog", { name: "Approval center" });
  await expect(preview.getByRole("link", { name: "INV-2026" })).toHaveAttribute(
    "href",
    `/approvals?invoice=${invoice.id}`,
  );
  await page.keyboard.press("Escape");
  if (isMobile) await page.keyboard.press("Escape");

  const bell = page.getByRole("button", { name: "Notifications", exact: true });
  await expect(bell).toHaveAttribute(
    "aria-description",
    "1 unread in recent notifications",
  );
  await bell.click();
  const notifications = page.getByRole("dialog", { name: "Notifications" });
  await expect(notifications.getByText("High priority")).toBeVisible();
  await expect(notifications.getByText("External link")).toHaveCount(0);
  const request = page.waitForRequest(
    (request) =>
      request.method() === "PATCH" &&
      new URL(request.url()).pathname.endsWith("/notifications/read"),
  );
  await notifications
    .getByRole("button", { name: "Mark displayed as read" })
    .click();
  expect((await request).postDataJSON()).toEqual({ ids: ["one"] });
});
