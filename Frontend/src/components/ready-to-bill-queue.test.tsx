import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@/test/test-utils";
import { WorkspaceAccessContext } from "@/components/workspace-access-context";
import { canOpenWorkspacePage } from "@/lib/navigation-access";
import ReadyToBillPage from "@/app/(dashboard)/fleet/ready-to-bill/page";
import { apiFetch } from "@/lib/api";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.history.replaceState(null, "", window.location.pathname);
});

function renderWithAccess(ui: React.ReactElement) {
  const access = {
    role: "OWNER",
    entitlements: {
      features: {
        fleet_management: { enabled: true },
        fleet_ar_automation: { enabled: true },
        fleet_customer_billing: { enabled: true },
      },
    },
    workspace_writable: true,
  };
  console.log(
    "canOpen /fleet/contracts:",
    canOpenWorkspacePage("/fleet/contracts", access),
  );
  console.log(
    "canOpen /fleet/customer-invoices:",
    canOpenWorkspacePage("/fleet/customer-invoices", access),
  );
  return render(
    <WorkspaceAccessContext.Provider value={access}>
      {ui}
    </WorkspaceAccessContext.Provider>,
  );
}

it("records missing freight and opens the resulting draft for review", async () => {
  let drafted = false;
  vi.mocked(apiFetch).mockImplementation(async (_path, init) => {
    if (init?.method === "POST") {
      drafted = true;
      return Response.json({
        orders: [{ created: true, invoice_number: "AR-test" }],
      });
    }
    return Response.json({
      count: 1,
      next: null,
      previous: null,
      results: {
        can_prepare: true,
        trips: [
          {
            id: "trip-1",
            trip_number: "TRIP-1",
            origin: "Bengaluru",
            destination: "Chennai",
            delivered_at: "2026-11-12T09:00:00Z",
            state: drafted ? "REVIEW" : "MISSING",
            blockers: [],
            approved_cost: "350.00",
            estimated_margin: drafted ? "850.00" : null,
            can_retry: false,
            needs_receiver: false,
            needs_exception_review: false,
            delivery_exception: null,
            cost_holds: [],
            shipments: [
              {
                id: "order-1",
                order_number: "ORD-1",
                customer: "Test customer",
                state: drafted ? "REVIEW" : "MISSING",
                blockers: drafted
                  ? []
                  : ["Record a positive agreed freight amount."],
                amount: drafted ? "1200.00" : null,
                invoice_number: drafted ? "AR-test" : null,
                invoice_status: drafted ? "DRAFT" : null,
                needs_rate: !drafted,
              },
            ],
          },
        ],
      },
    });
  });
  window.history.replaceState(null, "", "?billing_search=TRIP-1");
  renderWithAccess(<ReadyToBillPage />);
  expect(
    screen.getByRole("heading", { name: "Ready to Bill", level: 1 }),
  ).toBeTruthy();
  expect(
    screen
      .getByRole("link", { name: "Contracts & rates" })
      .getAttribute("href"),
  ).toBe("/fleet/contracts");
  fireEvent.click(
    await screen.findByRole("button", { name: "Record agreed freight" }),
  );
  expect(
    (
      screen.getByRole("searchbox", {
        name: "Find a delivery",
      }) as HTMLInputElement
    ).value,
  ).toBe("TRIP-1");
  expect(apiFetch).toHaveBeenCalledWith(
    "/fleet/ready-to-bill?q=TRIP-1&page=1",
    expect.objectContaining({ signal: expect.any(AbortSignal) }),
  );
  fireEvent.change(
    screen.getByRole("spinbutton", { name: /Agreed freight amount/ }),
    { target: { value: "1200.00" } },
  );
  fireEvent.change(
    screen.getByRole("textbox", {
      name: "Source or reason for the correction",
    }),
    { target: { value: "Booking confirmation" } },
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Save and check billing" }),
  );
  const draft = await screen.findByRole("link", { name: "Review draft" });
  expect(draft.getAttribute("href")).toBe(
    "/fleet/customer-invoices?invoice=AR-test",
  );
  const writes = vi
    .mocked(apiFetch)
    .mock.calls.filter(([, init]) => init?.method === "POST");
  expect(writes).toHaveLength(1);
  expect(writes[0][0]).toBe("/fleet/ready-to-bill/trip-1/correction");
  expect(JSON.parse(String(writes[0][1]?.body))).toEqual({
    agreed_amount: "1200.00",
    order_id: "order-1",
    reason: "Booking confirmation",
  });
});
