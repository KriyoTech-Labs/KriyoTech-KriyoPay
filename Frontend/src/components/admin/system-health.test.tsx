import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@/test/test-utils";
import { afterEach, expect, it, vi } from "vitest";
import { apiFetch } from "@/lib/api";
import { AdminIdentityContext } from "./admin-context";
import { AdminSystemHealth } from "./system-health";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

const healthFetch = vi.fn<typeof apiFetch>();

function mockHealth(incidents: object[] = []) {
  vi.mocked(apiFetch).mockImplementation((path, init) =>
    path.includes("/incidents?")
      ? Promise.resolve(Response.json({ incidents, page: 1, pages: 1 }))
      : healthFetch(path, init),
  );
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
});

it("shows each status with its check time and identifies previous results after a failed refresh", async () => {
  const checkedAt = "2026-12-05T08:00:00Z";
  const checks = [
    { key: "api", status: "healthy" },
    { key: "sign_in", status: "unknown" },
    { key: "payment_webhooks", status: "degraded" },
    { key: "background_jobs", status: "unavailable" },
  ].map((check) => ({
    ...check,
    detail: "Check result",
    checked_at: checkedAt,
    last_activity_at: null,
  }));
  mockHealth();
  healthFetch
    .mockResolvedValueOnce(Response.json({ checks }))
    .mockRejectedValueOnce(new Error("API unavailable"));

  const { container } = render(
    <AdminIdentityContext.Provider
      value={{ role: "SUPER_ADMIN", email: "admin@example.test" }}
    >
      <AdminSystemHealth />
    </AdminIdentityContext.Provider>,
  );

  const refresh = await screen.findByRole("button", { name: "Refresh checks" });
  for (const name of ["API", "Sign-in", "Payment webhooks", "Background jobs"])
    expect(screen.getByRole("heading", { name })).toBeTruthy();
  for (const status of [
    "Healthy",
    "Unverified",
    "Needs attention",
    "Unavailable",
  ])
    expect(screen.getByText(status)).toBeTruthy();
  expect(screen.getAllByText("Last checked")).toHaveLength(4);
  expect(
    container.querySelectorAll(`time[datetime="${checkedAt}"]`),
  ).toHaveLength(4);
  expect(container.querySelector("#background_jobs")?.textContent).toContain(
    "Background jobs",
  );

  fireEvent.click(refresh);
  expect(
    within(await screen.findByRole("alert")).getByText(/previous check/),
  ).toBeTruthy();
  expect(
    container.querySelectorAll(`time[datetime="${checkedAt}"]`),
  ).toHaveLength(4);
  expect(healthFetch).toHaveBeenCalledTimes(2);
});

it("does not request health data for other staff roles", () => {
  render(
    <AdminIdentityContext.Provider
      value={{ role: "SUPPORT", email: "support@example.test" }}
    >
      <AdminSystemHealth />
    </AdminIdentityContext.Provider>,
  );
  expect(screen.getByRole("alert").textContent).toMatch(/requires Super Admin/);
  expect(apiFetch).not.toHaveBeenCalled();
});

it("checks again after one minute and skips a tick while a request is still running", async () => {
  vi.useFakeTimers();
  const result = (status: string, checked_at: string) =>
    Response.json({
      checks: [
        {
          key: "api",
          status,
          checked_at,
          detail: "Check result",
          last_activity_at: null,
        },
      ],
    });
  let finishCheck!: (response: Response) => void;
  const nextCheck = new Promise<Response>((resolve) => {
    finishCheck = resolve;
  });
  mockHealth();
  healthFetch
    .mockResolvedValueOnce(result("healthy", "2026-12-05T08:00:00Z"))
    .mockReturnValueOnce(nextCheck);

  const { container, unmount } = render(
    <AdminIdentityContext.Provider
      value={{ role: "SUPER_ADMIN", email: "admin@example.test" }}
    >
      <AdminSystemHealth />
    </AdminIdentityContext.Provider>,
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(59_999);
  });
  expect(screen.getByText("Healthy")).toBeTruthy();
  expect(healthFetch).toHaveBeenCalledTimes(1);

  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });
  expect(healthFetch).toHaveBeenCalledTimes(2);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(60_000);
  });
  expect(healthFetch).toHaveBeenCalledTimes(2);
  await act(async () => {
    finishCheck(result("degraded", "2026-12-05T08:02:00Z"));
  });
  expect(screen.getByText("Needs attention")).toBeTruthy();
  expect(container.querySelector("time")?.dateTime).toBe(
    "2026-12-05T08:02:00Z",
  );

  unmount();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(60_000);
  });
  expect(healthFetch).toHaveBeenCalledTimes(2);
});

it("shows each affected service, its incident times, and duration", async () => {
  const started = "2026-12-05T08:00:00Z";
  const recovered = "2026-12-05T08:03:00Z";
  mockHealth([
    {
      id: 1,
      service: "background_jobs",
      started_at: started,
      recovered_at: recovered,
      duration_seconds: 180,
    },
    {
      id: 2,
      service: "payment_webhooks",
      started_at: started,
      recovered_at: null,
      duration_seconds: 60,
    },
  ]);
  healthFetch.mockResolvedValue(Response.json({ checks: [] }));
  render(
    <AdminIdentityContext.Provider
      value={{ role: "SUPER_ADMIN", email: "admin@example.test" }}
    >
      <AdminSystemHealth />
    </AdminIdentityContext.Provider>,
  );
  const table = within(
    await screen.findByRole("table", { name: "Incident History" }),
  );
  const workerRow = table.getByRole("row", { name: /Background jobs/ });
  expect(
    Array.from(workerRow.querySelectorAll("time"), (time) => time.dateTime),
  ).toEqual([started, recovered]);
  expect(
    within(workerRow).getByRole("cell", { name: /^3 mins?$/ }),
  ).toBeTruthy();
  const webhookRow = table.getByRole("row", { name: /Payment webhooks/ });
  expect(within(webhookRow).getByText("Ongoing")).toBeTruthy();
  expect(within(webhookRow).getByText("1 min")).toBeTruthy();
});
