import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@/test/test-utils";
import AdminSecurityPage from "./page";
import { apiFetch } from "@/lib/api";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

const dashboard = {
  failed_logins: {
    last_24h: 2,
    last_7d: 5,
    top_emails: [],
    top_ips: [],
    reasons: [],
  },
  sessions: { active: 3, last_24h: 4, mfa_verified: 3 },
  gdpr: { pending: 1, overdue: 0, last_7d: 1 },
  alerts: { open: 1, critical: 0, high: 1, last_24h: 1 },
};
const ok = (data: unknown) =>
  Promise.resolve({ ok: true, json: async () => data } as Response);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("SuperAdmin security dashboard", () => {
  it("renders security data and loads failed-login stats from the registered API route", async () => {
    vi.mocked(apiFetch).mockImplementation((path) => {
      if (path === "/admin/security/dashboard") return ok(dashboard);
      if (path.startsWith("/admin/security/failed-logins/stats?"))
        return ok({ daily: [], by_reason: [], by_ip: [], by_email: [] });
      return ok({ results: [], page: 1, pages: 1, total: 0 });
    });

    render(<AdminSecurityPage />);

    expect(
      await screen.findByRole("heading", { name: "Security Dashboard" }),
    ).toBeTruthy();
    expect(await screen.findByText("Failed Logins (24h)")).toBeTruthy();
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        "/admin/security/failed-logins/stats?days=7",
      ),
    );
    expect(screen.getByText("5")).toBeTruthy();
  });
});
