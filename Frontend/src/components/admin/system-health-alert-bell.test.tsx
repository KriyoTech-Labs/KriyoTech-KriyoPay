import { cleanup, fireEvent, render, screen, waitFor } from "@/test/test-utils";
import { afterEach, expect, it, vi } from "vitest";
import { apiFetch } from "@/lib/api";
import { SystemHealthAlertBell } from "./system-health-alert-bell";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("shows persistent and recovered alerts with an unread count and marks the opened alert as read", async () => {
  let recoveryRead = false;
  vi.mocked(apiFetch).mockImplementation(async (path) => {
    if (path.endsWith("/2/read")) {
      recoveryRead = true;
      return new Response(null, { status: 204 });
    }
    return Response.json({
      unread: recoveryRead ? 1 : 2,
      alerts: [
        {
          id: 1,
          service: "api",
          kind: "persisting",
          created_at: "2026-12-05T08:05:00Z",
          read: false,
        },
        {
          id: 2,
          service: "api",
          kind: "recovered",
          created_at: "2026-12-05T08:10:00Z",
          read: recoveryRead,
        },
      ],
    });
  });
  render(<SystemHealthAlertBell />);
  const bell = await screen.findByRole("button", {
    name: "System Health alerts (2 unread)",
  });
  fireEvent.keyDown(bell, { key: "Enter" });
  expect(
    await screen.findByRole("menuitem", { name: /API issue persists/ }),
  ).toBeTruthy();
  const recovery = screen.getByRole("menuitem", { name: /API recovered/ });
  expect(recovery.getAttribute("href")).toBe(
    "/admin-console/system-health#incident-history",
  );
  recovery.addEventListener("click", (event) => event.preventDefault());
  fireEvent.click(recovery);
  await waitFor(() =>
    expect(bell.getAttribute("aria-label")).toBe(
      "System Health alerts (1 unread)",
    ),
  );
  expect(apiFetch).toHaveBeenCalledWith(
    "/admin/operations/system-health/alerts/2/read",
    { method: "POST" },
  );
});
