import { expect, expectNoPageOverflow, signIn, test } from "./fixtures";

test("moves from the attention queue to a billing explanation, editable follow-up and invoice draft", async ({
  page,
  api,
  isMobile,
}) => {
  const tripId = "b2ea442d-c9c1-44cd-ba35-077ab519a913";
  const blocker = "Record proof of delivery or the receiver’s name.";
  const nextStep =
    "Please attach proof of delivery or record the receiver from the delivery record.";
  const order = {
    id: "order-1",
    order_number: "ORD-104",
    customer: "Demo Freight",
    state: "MISSING",
    blockers: [blocker],
    amount: "1200.00",
    invoice_number: null,
    invoice_status: null,
    needs_rate: false,
  };
  const trip = {
    id: tripId,
    trip_number: "TRIP-104",
    origin: "Mumbai",
    destination: "Pune",
    delivered_at: "2026-11-30T10:00:00Z",
    state: "MISSING",
    blockers: [blocker],
    shipments: [order],
    approved_cost: null,
    estimated_margin: null,
    can_retry: false,
    needs_receiver: true,
    needs_exception_review: false,
    delivery_exception: null,
    pod_info: null,
    cost_holds: [],
  };
  const queue = (trips: unknown[]) => ({
    count: trips.length,
    next: null,
    previous: null,
    results: { can_prepare: true, trips },
  });
  const path = `/fleet/ready-to-bill/${tripId}`;
  for (const source of [
    "/approvals/pending",
    "/exceptions",
    "/fleet/follow-ups",
    "/fleet/driver-salaries",
  ])
    api.reply(source, []);
  api.reply("/fleet/ready-to-bill", queue([trip]));
  api.reply(`${path}/assistant`, {
    state: "MISSING",
    evidence: [{ reason: blocker, next_step: nextStep }],
  });
  api.reply(
    `${path}/assistant`,
    {
      draft: `Billing follow-up for TRIP-104\n\n${nextStep}`,
      source: "nvidia",
    },
    { method: "POST" },
  );
  await signIn(page);
  if (isMobile)
    await page.getByRole("button", { name: "Open navigation menu" }).click();
  await page
    .getByRole("navigation", { name: "Workspace navigation" })
    .getByRole("link", { name: "Needs attention", exact: true })
    .click();
  const work = page.getByRole("region", { name: "Work queue" });
  const link = work.getByRole("link", {
    name: "Open TRIP-104 · Billing review",
  });
  await expect(link).toHaveAttribute(
    "href",
    `/fleet/ready-to-bill?trip=${tripId}`,
  );
  const exactTrip = page.waitForRequest(
    (request) => new URL(request.url()).searchParams.get("trip_id") === tripId,
  );
  await link.click();
  await exactTrip;
  await expect(
    page.getByRole("heading", { name: "Ready to Bill", exact: true }),
  ).toBeVisible();
  const card = page
    .getByRole("article")
    .filter({
      has: page.getByRole("heading", { name: "TRIP-104", exact: true }),
    });
  const assistant = card.getByRole("region", { name: "Billing assistance" });
  await assistant.getByRole("button", { name: "Explain blocker" }).click();
  await expect(assistant.getByText(nextStep)).toBeVisible();
  await assistant.getByRole("button", { name: "Draft follow-up" }).click();
  const draft = assistant.getByRole("textbox", { name: "Follow-up draft" });
  await expect(draft).toHaveValue(/TRIP-104/);
  await draft.fill("Please upload the signed delivery sheet for TRIP-104.");
  await expect(draft).toHaveValue(
    "Please upload the signed delivery sheet for TRIP-104.",
  );
  await expect(
    assistant.getByRole("button", { name: "Copy draft" }),
  ).toBeEnabled();

  await card
    .getByRole("button", { name: "Record receiver", exact: true })
    .click();
  await card
    .getByLabel("Receiver name from delivery records")
    .fill("Demo Receiver");
  await card
    .getByLabel("Source or reason for the correction")
    .fill("Signed delivery sheet");
  api.reply(
    `${path}/correction`,
    {
      orders: [
        {
          order_number: order.order_number,
          created: true,
          invoice_number: "AR-104",
          reason: null,
        },
      ],
    },
    { method: "POST" },
  );
  api.reply(
    "/fleet/ready-to-bill",
    queue([
      {
        ...trip,
        state: "REVIEW",
        blockers: [],
        needs_receiver: false,
        shipments: [
          {
            ...order,
            blockers: [],
            state: "REVIEW",
            invoice_number: "AR-104",
            invoice_status: "DRAFT",
          },
        ],
      },
    ]),
  );
  await card.getByRole("button", { name: "Save and check billing" }).click();
  await expect(
    card.getByRole("link", { name: "Review draft" }),
  ).toHaveAttribute("href", "/fleet/customer-invoices?invoice=AR-104");
  await expectNoPageOverflow(page);
});
