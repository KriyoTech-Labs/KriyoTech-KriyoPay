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
import { AdminAttentionQueue } from "./attention-queue";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
});

it("links queue items to their records and paginates failed payments independently", async () => {
  const item = (id: string, company: string, href: string) => ({
    id,
    company,
    href,
    date: null,
  });
  vi.mocked(apiFetch).mockImplementation(async (path) => {
    const page = path.endsWith("payments_page=2") ? 2 : 1;
    return Response.json({
      groups: [
        {
          category: "past_due",
          total: 1,
          page: 1,
          pages: 1,
          items: [
            item(
              "sub-1",
              "Past Due Co",
              "/admin-console/subscriptions?record=sub-1",
            ),
          ],
        },
        {
          category: "payments",
          total: 5,
          page,
          pages: 2,
          items: [
            item(
              `p-${page}`,
              `Failed Payment Co ${page}`,
              `/admin-console/payments?record=p-${page}`,
            ),
          ],
        },
        {
          category: "trials",
          total: 1,
          page: 1,
          pages: 1,
          items: [
            item(
              "sub-2",
              "Trial Co",
              "/admin-console/subscriptions?record=sub-2",
            ),
          ],
        },
        {
          category: "invitations",
          total: 1,
          page: 1,
          pages: 1,
          items: [
            item(
              "inv-1",
              "Invitation Co",
              "/admin-console/companies/co-1#invitation-inv-1",
            ),
          ],
        },
      ],
    });
  });
  render(<AdminAttentionQueue revision={0} />);
  expect(
    (await screen.findByRole("link", { name: "Past Due Co" })).getAttribute(
      "href",
    ),
  ).toBe("/admin-console/subscriptions?record=sub-1");
  expect(
    screen.getByRole("link", { name: "Trial Co" }).getAttribute("href"),
  ).toBe("/admin-console/subscriptions?record=sub-2");
  expect(
    screen.getByRole("link", { name: "Invitation Co" }).getAttribute("href"),
  ).toBe("/admin-console/companies/co-1#invitation-inv-1");
  fireEvent.click(
    within(
      screen.getByRole("navigation", { name: "Failed payments" }),
    ).getByRole("button", { name: "Next" }),
  );
  expect(
    (
      await screen.findByRole("link", { name: "Failed Payment Co 2" })
    ).getAttribute("href"),
  ).toBe("/admin-console/payments?record=p-2");
  expect(screen.getByRole("link", { name: "Trial Co" })).toBeTruthy();
  expect(
    screen.queryByRole("region", { name: "Services needing attention" }),
  ).toBeNull();
  expect(
    vi
      .mocked(apiFetch)
      .mock.calls.every(([path]) =>
        path.startsWith("/admin/dashboard/attention"),
      ),
  ).toBe(true);
});

it("shows only degraded or unavailable services and refreshes their check times with the Overview", async () => {
  const checks = [
    { key: "api", status: "degraded", checked_at: "2026-12-05T08:00:00Z" },
    {
      key: "background_jobs",
      status: "unavailable",
      checked_at: "2026-12-05T08:00:03Z",
    },
    { key: "sign_in", status: "healthy", checked_at: "2026-12-05T08:00:00Z" },
    {
      key: "payment_webhooks",
      status: "unknown",
      checked_at: "2026-12-05T08:00:00Z",
    },
  ];
  vi.mocked(apiFetch).mockImplementation(async (path) =>
    path === "/admin/operations/system-health"
      ? Response.json({
          checks: checks.map((check) => ({
            ...check,
            detail: "Check result",
            last_activity_at: null,
          })),
        })
      : Response.json({ groups: [] }),
  );

  const queue = (revision: number) => (
    <AdminIdentityContext.Provider
      value={{ role: "SUPER_ADMIN", email: "admin@example.test" }}
    >
      <AdminAttentionQueue revision={revision} />
    </AdminIdentityContext.Provider>
  );
  const { rerender } = render(queue(0));
  const services = within(
    screen.getByRole("region", { name: "Services needing attention" }),
  );
  const jobs = await services.findByRole("link", { name: /Background jobs/ });
  expect(jobs.getAttribute("href")).toBe(
    "/admin-console/system-health#background_jobs",
  );
  expect(jobs.querySelector("time")?.getAttribute("datetime")).toBe(
    "2026-12-05T08:00:03Z",
  );
  expect(
    services
      .getByRole("link", { name: /API/ })
      .querySelector("time")
      ?.getAttribute("datetime"),
  ).toBe("2026-12-05T08:00:00Z");
  expect(
    services
      .getByRole("link", { name: "View System Health" })
      .getAttribute("href"),
  ).toBe("/admin-console/system-health");
  expect(services.getAllByRole("listitem")).toHaveLength(2);

  checks[1].status = "healthy";
  checks[3].status = "not_configured";
  checks[0].checked_at = "2026-12-05T08:01:00Z";
  rerender(queue(1));
  const api = await services.findByRole("link", { name: /API/ });
  expect(api.querySelector("time")?.getAttribute("datetime")).toBe(
    "2026-12-05T08:01:00Z",
  );
  expect(services.queryByRole("link", { name: /Background jobs/ })).toBeNull();
});

it("keeps record alerts usable when the health endpoint fails", async () => {
  vi.mocked(apiFetch).mockImplementation(async (path) =>
    path === "/admin/operations/system-health"
      ? new Response(null, { status: 503 })
      : Response.json({
          groups: [
            {
              category: "payments",
              total: 1,
              page: 1,
              pages: 1,
              items: [
                {
                  id: "p-1",
                  company: "Example Company",
                  href: "/admin-console/payments?record=p-1",
                  date: null,
                },
              ],
            },
          ],
        }),
  );
  render(
    <AdminIdentityContext.Provider
      value={{ role: "SUPER_ADMIN", email: "admin@example.test" }}
    >
      <AdminAttentionQueue revision={0} />
    </AdminIdentityContext.Provider>,
  );

  expect(
    await screen.findByText("Could not load service checks."),
  ).toBeTruthy();
  expect(
    await screen.findByRole("link", { name: "Example Company" }),
  ).toBeTruthy();
  expect(screen.queryByText("No service issues detected.")).toBeNull();
});

it("refreshes service and record alerts after one minute without resetting pagination", async () => {
  vi.useFakeTimers();
  let hasNewIssues = false;
  vi.mocked(apiFetch).mockImplementation(async (path) => {
    if (path === "/admin/operations/system-health")
      return Response.json({
        checks: [
          {
            key: "background_jobs",
            status: hasNewIssues ? "unavailable" : "healthy",
            detail: "Worker check",
            checked_at: "2026-12-05T08:01:00Z",
            last_activity_at: null,
          },
        ],
      });
    const page = path.endsWith("payments_page=2") ? 2 : 1;
    return Response.json({
      groups: [
        {
          category: "payments",
          total: 5,
          page,
          pages: 2,
          items: [
            {
              id: `p-${page}`,
              company: hasNewIssues
                ? `New failure on page ${page}`
                : `Company on page ${page}`,
              href: "/admin-console/payments",
              date: null,
            },
          ],
        },
      ],
    });
  });
  render(
    <AdminIdentityContext.Provider
      value={{ role: "SUPER_ADMIN", email: "admin@example.test" }}
    >
      <AdminAttentionQueue revision={0} />
    </AdminIdentityContext.Provider>,
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  fireEvent.click(
    within(
      screen.getByRole("navigation", { name: "Failed payments" }),
    ).getByRole("button", { name: "Next" }),
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(screen.getByRole("link", { name: "Company on page 2" })).toBeTruthy();
  expect(screen.getByText("No service issues detected.")).toBeTruthy();

  hasNewIssues = true;
  await act(async () => {
    await vi.advanceTimersByTimeAsync(60_000);
  });
  expect(
    screen.getByRole("link", { name: "New failure on page 2" }),
  ).toBeTruthy();
  expect(screen.getByRole("link", { name: /Background jobs/ })).toBeTruthy();
});
