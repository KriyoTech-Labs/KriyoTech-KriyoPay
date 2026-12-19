import { act, cleanup, fireEvent, render, screen } from "@/test/test-utils";
import { afterEach, expect, test, vi } from "vitest";
import { apiFetch } from "@/lib/api";
import FuelMonitoringPage from "./page";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

const monitorPath = "/fleet/fuel-monitoring";
const trucks = [
  { id: "truck-1", registration_number: "MH12AB1234", make_model: "Truck one" },
  { id: "truck-2", registration_number: "MH12AB5678", make_model: "Truck two" },
];
const response = (data: unknown) =>
  ({ ok: true, json: async () => data }) as Response;

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

test("switching trucks discards the previous request and displays zero as a reading", async () => {
  let resolveFirst: (value: Response) => void = () => {
    throw new Error("The first request did not start.");
  };
  const first = new Promise<Response>((resolve) => {
    resolveFirst = resolve;
  });
  vi.mocked(apiFetch).mockImplementation(async (path) => {
    if (path === monitorPath) return response({ vehicles: trucks });
    if (path.endsWith("truck-1")) return first;
    return response({
      status: "LIVE",
      reading: {
        percent: "0.00",
        litres: null,
        captured_at: "2026-12-02T08:00:00Z",
        provider: "TRACCAR",
      },
    });
  });
  render(<FuelMonitoringPage />);
  const select = await screen.findByRole("combobox", { name: "Truck" });
  fireEvent.change(select, { target: { value: "truck-2" } });

  expect(await screen.findByText("0%")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "MH12AB5678" })).toBeTruthy();
  expect(
    screen.getByText("Live", { selector: "[role='status']" }),
  ).toBeTruthy();
  const firstCall = vi
    .mocked(apiFetch)
    .mock.calls.find(([path]) => path.endsWith("truck-1"));
  expect(firstCall?.[1]?.signal?.aborted).toBe(true);
  await act(async () =>
    resolveFirst(
      response({
        status: "STALE",
        reading: {
          percent: "81.00",
          litres: null,
          captured_at: "2026-12-02T07:00:00Z",
          provider: "TRACCAR",
        },
      }),
    ),
  );
  expect(screen.queryByText("81%")).toBeNull();
});

test("shows an old litres-only reading as stale without inventing a percentage", async () => {
  vi.mocked(apiFetch).mockImplementation(async (path) =>
    path === monitorPath
      ? response({ vehicles: [trucks[0]] })
      : response({
          status: "STALE",
          reading: {
            percent: null,
            litres: "42.50",
            captured_at: "2026-12-02T07:00:00Z",
            provider: "TRACKER",
          },
        }),
  );
  render(<FuelMonitoringPage />);
  expect(await screen.findByText("42.5 L")).toBeTruthy();
  expect(screen.getByText("Stale reading")).toBeTruthy();
  expect(screen.queryByRole("meter")).toBeNull();
});
