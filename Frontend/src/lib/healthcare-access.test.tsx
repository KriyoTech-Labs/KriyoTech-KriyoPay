import { describe, expect, it } from "vitest";
import { canOpenWorkspacePage, type NavigationAccess } from "./navigation-access";

const access: NavigationAccess = {
  role: "FINANCE",
  branch_scope_enabled: true,
  entitlements: { features: { healthcare: { enabled: true }, po_grn_matching: { enabled: true } } },
};

describe("Healthcare workspace access", () => {
  it("requires the Healthcare feature even when procurement matching is enabled", () => {
    const disabled = { ...access, entitlements: { features: { po_grn_matching: { enabled: true } } } };
    expect(canOpenWorkspacePage("/healthcare", disabled)).toBe(false);
    expect(canOpenWorkspacePage("/healthcare/procurement", disabled)).toBe(false);
  });

  it("permits branch-scoped finance access and restricts the review queue to financial roles", () => {
    expect(canOpenWorkspacePage("/healthcare/revenue", access)).toBe(true);
    expect(canOpenWorkspacePage("/healthcare/revenue", { ...access, role: "STORE" })).toBe(false);
    expect(canOpenWorkspacePage("/healthcare/inventory", { ...access, role: "STORE" })).toBe(true);
    expect(canOpenWorkspacePage("/healthcare", { ...access, role: "DRIVER" })).toBe(false);
  });

  it("requires procurement matching independently of Healthcare", () => {
    const disabled = { ...access, entitlements: { features: { healthcare: { enabled: true } } } };
    expect(canOpenWorkspacePage("/healthcare", disabled)).toBe(true);
    expect(canOpenWorkspacePage("/healthcare/procurement", disabled)).toBe(false);
  });

  it("shows claims only with both Healthcare features and a finance-facing role", () => {
    expect(canOpenWorkspacePage("/healthcare/insurance", access)).toBe(false);
    const enabled = { ...access, entitlements: { features: { healthcare: { enabled: true }, healthcare_claims: { enabled: true } } } };
    expect(canOpenWorkspacePage("/healthcare/insurance", enabled)).toBe(true);
    expect(canOpenWorkspacePage("/healthcare/insurance", { ...enabled, role: "STORE" })).toBe(false);
  });
});
