import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@/test/test-utils";
import { afterEach, expect, it, vi } from "vitest";
import { WorkspaceAccessContext } from "@/components/workspace-access-context";
import { apiFetch } from "@/lib/api";
import TruckMaintenancePage from "./page";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", window.location.pathname);
});

function renderWithAccess(ui: React.ReactElement) {
  return render(
    <WorkspaceAccessContext.Provider
      value={{
        role: "OWNER",
        entitlements: {
          features: {
            fleet_maintenance: { enabled: true },
          },
        },
        workspace_writable: true,
      }}
    >
      {ui}
    </WorkspaceAccessContext.Provider>,
  );
}

it("opens the service record linked from a work order and saves repair notes when returning the truck to service", async () => {
  const baseRecord = {
    vehicle_id: "truck-1",
    registration_number: "KA01AB1042",
    service_date: "2025-06-19",
    odometer_km: "36000",
    cost: "1500.00",
    vendor: "",
    next_due_date: null,
    next_due_odometer_km: null,
    receipt_filename: null,
    notes: "",
    breakdown_at: null as string | null,
    returned_to_service_at: null as string | null,
    downtime_hours: null,
    failure_code: "",
  };
  const repair = {
    ...baseRecord,
    id: "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
    category_label: "Repair",
    description: "Brake pad replacement",
    breakdown_at: "2025-06-19T06:00:00Z",
  };
  const other = {
    ...baseRecord,
    id: "b2c3d4e5-f6a7-8901-bcde-f23456789012",
    category_label: "Tyres",
    description: "Tyre rotation",
  };
  const endpoint = `/fleet/maintenance/${repair.id}/return-to-service`;
  let repairReturned = false;
  const makeMaintenanceResponse = () => ({
    results: [repair, other],
    breakdowns: repairReturned ? [] : [repair],
    counts: {
      total: 2,
      breakdown: repairReturned ? 0 : 1,
      soon: 0,
      overdue: 0,
    },
    count: 2,
    today: "2025-06-19",
    due_soon_through: "2025-06-26",
  });
  const makeFilteredResponse = () => ({
    ...makeMaintenanceResponse(),
    results: [repair],
    count: 1,
    counts: { ...makeMaintenanceResponse().counts, total: 1 },
  });
  vi.mocked(apiFetch).mockImplementation(async (path) => {
    if (path === "/fleet/vehicles")
      return Response.json([
        {
          id: repair.vehicle_id,
          registration_number: repair.registration_number,
        },
      ]);
    if (path === endpoint) {
      repair.returned_to_service_at = "2025-06-19T09:00:00Z";
      repairReturned = true;
      return Response.json(repair);
    }
    if (path.startsWith("/fleet/maintenance")) {
      const url = new URL(path, "http://localhost");
      const recordParam = url.searchParams.get("record");
      const response =
        recordParam === repair.id
          ? makeFilteredResponse()
          : makeMaintenanceResponse();
      return Response.json(response);
    }
    throw new Error(`Unexpected request to ${path}`);
  });
  window.history.replaceState(null, "", `?service=${repair.id}`);

  renderWithAccess(<TruckMaintenancePage />);
  const history = within(
    await screen.findByRole("table", { name: "Service and repair history" }),
  );
  expect(history.getByText(repair.description)).toBeTruthy();
  expect(history.queryByText(other.description)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
  // Wait for the table to show the second record
  await waitFor(
    () => expect(screen.getByText(other.description)).toBeTruthy(),
    { timeout: 10000 },
  );

  const queueName = "Trucks awaiting repair";
  const queueHeading = screen.getByText(queueName);
  const queueSection = queueHeading.closest("section")!;
  const queue = within(queueSection);
  const action = queue.getByRole("button", {
    name: "Back in service",
  }) as HTMLButtonElement;
  expect(action.disabled).toBe(true);
  const reason = "Brake pads fitted and checked.";
  fireEvent.change(
    queue.getByRole("textbox", {
      name: `Repair notes for ${repair.registration_number}`,
    }),
    { target: { value: reason } },
  );
  fireEvent.click(action);

  await screen.findByText("Truck return to service recorded.");
  expect(apiFetch).toHaveBeenCalledWith(endpoint, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
  await waitFor(() => expect(screen.queryByText(queueName)).toBeNull());
});
