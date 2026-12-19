import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@/test/test-utils";
import { afterEach, expect, it, vi } from "vitest";
import { apiFetch, signOut } from "@/lib/api";
import { AdminStaffList } from "./admin-staff-list";

const confirmMock = vi.fn();
const noticeMock = vi.fn();
const inputMock = vi.fn();

vi.mock("@/components/dialogs", () => ({
  useDialogs: () => ({
    confirm: confirmMock,
    notice: noticeMock,
    input: inputMock,
  }),
  DialogProvider: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/lib/api", () => ({ apiFetch: vi.fn(), signOut: vi.fn() }));

const staff = [
  {
    id: 1,
    name: "Current Admin",
    email: "admin@example.test",
    role: "SUPER_ADMIN",
    active: true,
    mfa_enabled: true,
    last_login: "2026-12-05T10:00:00Z",
    is_current: true,
  },
  {
    id: 2,
    name: "Support Staff",
    email: "support@example.test",
    role: "SUPPORT",
    active: true,
    mfa_enabled: false,
    last_login: null,
    is_current: false,
  },
];

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("shows staff roles, MFA status and last admin login, and revokes another admin after confirmation", async () => {
  vi.mocked(apiFetch)
    .mockResolvedValueOnce(Response.json(staff))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  confirmMock.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  render(<AdminStaffList revision={0} />);
  const support = within(
    await screen.findByRole("row", { name: /Support Staff/ }),
  );
  expect(support.getByText("Support")).toBeTruthy();
  expect(support.getByText("Setup required")).toBeTruthy();
  expect(support.getByText("Never")).toBeTruthy();
  const current = await screen.findByRole("row", { name: /Current Admin/ });
  expect(current.querySelector("time")?.dateTime).toBe(staff[0].last_login);
  expect(within(current).getByText("Enabled")).toBeTruthy();

  const revoke = support.getByRole("button", {
    name: "Revoke admin sessions for support@example.test",
  });
  fireEvent.click(revoke);
  await waitFor(() =>
    expect((revoke as HTMLButtonElement).disabled).toBe(false),
  );
  expect(apiFetch).toHaveBeenCalledTimes(1);
  fireEvent.click(revoke);
  expect(
    await screen.findByText("Admin sessions revoked for support@example.test."),
  ).toBeTruthy();
  expect(apiFetch).toHaveBeenLastCalledWith("/admin/staff/2/sessions/revoke", {
    method: "POST",
  });
  expect(signOut).not.toHaveBeenCalled();
});

it("signs out the current admin after revoking their own sessions", async () => {
  vi.mocked(apiFetch)
    .mockResolvedValueOnce(Response.json(staff))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  confirmMock.mockResolvedValue(true);
  render(<AdminStaffList revision={0} />);
  fireEvent.click(
    await screen.findByRole("button", {
      name: "Revoke admin sessions for admin@example.test",
    }),
  );
  await waitFor(() => expect(signOut).toHaveBeenCalledWith(true));
  expect(confirmMock).toHaveBeenCalledWith(
    expect.stringContaining("signed out on this device"),
  );
});
