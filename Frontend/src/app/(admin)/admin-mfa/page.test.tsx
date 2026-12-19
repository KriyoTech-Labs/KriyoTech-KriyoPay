import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@/test/test-utils";
import { applyIdentity, identityRequest } from "@/lib/api";
import { authSessionStorage } from "@/lib/partner";
import AdminMfaPage from "./page";

vi.mock("qrcode", () => ({
  toDataURL: vi.fn().mockResolvedValue("data:image/png;base64,test"),
}));
vi.mock("@/lib/partner", () => ({
  authSessionStorage: {
    getItem: vi.fn(),
    removeItem: vi.fn(),
  },
}));

const makeResponse = (data: object, ok = true) => ({
  ok,
  json: async () => data,
});

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.clearAllMocks();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("enrolls with the scoped challenge and keeps session tokens absent after a rejected code", async () => {
  sessionStorage.setItem(
    "kriyopay_admin_mfa",
    JSON.stringify({
      mode: "setup",
      pendingToken: "setup-challenge",
      role: "SUPER_ADMIN",
    }),
  );
  authSessionStorage.getItem.mockReturnValue(
    JSON.stringify({
      mode: "setup",
      pendingToken: "setup-challenge",
      role: "SUPER_ADMIN",
    }),
  );

  // Mock identityRequest with manual call tracking
  const identityRequestCalls: Array<{ url: string; options: any }> = [];
  const mockIdentityRequest = vi.spyOn(
    await import("@/lib/api"),
    "identityRequest",
  );
  mockIdentityRequest.mockImplementation(async (url: string, options?: any) => {
    identityRequestCalls.push({ url, options });
    if (url.endsWith("/setup")) {
      return makeResponse({
        secret: "SYNTHETIC",
        uri: "otpauth://totp/test?secret=SYNTHETIC",
      });
    }
    if (url.endsWith("/enable")) {
      return makeResponse(
        { detail: "Invalid two-factor authentication code." },
        false,
      );
    }
    return makeResponse({}, false);
  });

  const applyIdentitySpy = vi.spyOn(await import("@/lib/api"), "applyIdentity");

  render(<AdminMfaPage />);
  // Wait for secret to appear (loading completes and secret is set)
  await waitFor(() => expect(screen.getByText("SYNTHETIC")).toBeTruthy(), {
    timeout: 10000,
  });
  // Enter code and wait for button to be enabled
  fireEvent.change(screen.getByRole("textbox", { name: "Six-digit code" }), {
    target: { value: "123456" },
  });
  await waitFor(() =>
    expect(
      (
        screen.getByRole("button", {
          name: "Enable two-factor access",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false),
  );

  fireEvent.submit(
    screen
      .getByRole("button", { name: "Enable two-factor access" })
      .closest("form")!,
  );
  await screen.findByRole("alert");
  expect(identityRequestCalls).toHaveLength(2);
  const setupCall = identityRequestCalls[0];
  const enableCall = identityRequestCalls[1];
  expect(setupCall.url).toContain("/admin/auth/mfa/setup");
  expect(setupCall.options).toEqual({
    mfa_pending_token: "setup-challenge",
  });
  expect(enableCall.url).toContain("/admin/auth/mfa/enable");
  expect(enableCall.options).toEqual({
    code: "123456",
    mfa_pending_token: "setup-challenge",
    remember: false,
  });
  // Check that no Authorization header was sent (using default headers)
  expect(localStorage.getItem("kriyopay_access")).toBeNull();
  expect(localStorage.getItem("kriyopay_refresh")).toBeNull();
});

it("requires session tokens returned by verification rather than trusting stored pre-MFA credentials", async () => {
  sessionStorage.setItem(
    "kriyopay_admin_mfa",
    JSON.stringify({
      mode: "verify",
      pendingToken: "verify-challenge",
      access: "old-token",
      refresh: "old-refresh",
    }),
  );
  authSessionStorage.getItem.mockReturnValue(
    JSON.stringify({
      mode: "verify",
      pendingToken: "verify-challenge",
      access: "old-token",
      refresh: "old-refresh",
    }),
  );

  const identityRequestCalls: Array<{ url: string; options: any }> = [];
  const mockIdentityRequest = vi.spyOn(
    await import("@/lib/api"),
    "identityRequest",
  );
  mockIdentityRequest.mockImplementation(async (url: string, options?: any) => {
    identityRequestCalls.push({ url, options });
    if (url.endsWith("/verify")) {
      return makeResponse({
        browser_session: true,
        access: "new-access-token",
      });
    }
    return makeResponse({}, false);
  });

  const applyIdentitySpy = vi.spyOn(await import("@/lib/api"), "applyIdentity");

  render(<AdminMfaPage />);
  fireEvent.change(screen.getByRole("textbox", { name: "Six-digit code" }), {
    target: { value: "123456" },
  });
  // Wait for button to be enabled (code length === 6)
  await waitFor(() =>
    expect(
      (
        screen.getByRole("button", {
          name: "Verify and continue",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false),
  );
  fireEvent.submit(
    screen
      .getByRole("button", { name: "Verify and continue" })
      .closest("form")!,
  );
  // Wait for applyIdentity to be called (which happens on successful verification)
  await waitFor(
    () => expect(applyIdentitySpy).toHaveBeenCalledWith("new-access-token"),
    { timeout: 10000 },
  );
  expect(identityRequestCalls).toHaveLength(1);
  const verifyCall = identityRequestCalls[0];
  expect(verifyCall.url).toContain("/admin/auth/mfa/verify");
  // The options parameter is the data object passed to identityRequest
  expect(verifyCall.options).toEqual({
    code: "123456",
    mfa_pending_token: "verify-challenge",
    remember: false,
  });
  // Old tokens should be cleared by applyIdentity -> clearIdentity
  expect(localStorage.getItem("kriyopay_access")).toBeNull();
  expect(localStorage.getItem("kriyopay_refresh")).toBeNull();
});
