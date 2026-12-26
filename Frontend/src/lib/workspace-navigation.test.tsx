import { describe, expect, it } from "vitest";
import { iconProducts, productPathAliases } from "./icon-products";
import {
  availableProductWorkflows,
  type NavigationAccess,
} from "./navigation-access";
import {
  matchNavigation,
  quickCreateEntries,
  searchNavigation,
  workspaceNavigation,
} from "./workspace-navigation";

const owner: NavigationAccess = {
  role: "OWNER",
  workspace_writable: true,
  entitlements: {
    features: Object.fromEntries(
      [
        "fleet_management",
        "fleet_orders",
        "fleet_documents",
        "fleet_trips",
        "fleet_fuel",
        "invoice_upload",
        "credit_debit_notes",
        "po_grn_matching",
      ].map((key) => [key, { enabled: true }]),
    ),
  },
};

describe("workspace navigation catalog", () => {
  it("hides disabled products independently and keeps their shared invoice page until both are disabled", () => {
    const entitlements: NavigationAccess["entitlements"] = {
      ...owner.entitlements,
      products: { kriyobill: { enabled: false, source: "company" } },
    };
    const access = { ...owner, entitlements };
    const navigation = workspaceNavigation(access);
    expect(navigation.byPath.has("/products/kriyobill")).toBe(false);
    expect(navigation.byPath.has("/products/kriyocollect")).toBe(true);
    expect(navigation.byPath.has("/fleet/ready-to-bill")).toBe(false);
    expect(navigation.byPath.has("/fleet/customer-invoices")).toBe(true);
    entitlements.products!.kriyocollect = { enabled: false, source: "plan" };
    expect(
      workspaceNavigation(access).byPath.has("/fleet/customer-invoices"),
    ).toBe(false);
  });
  it("shows the Kriyo product names and opens only workflows the viewer can access", () => {
    const finance = { ...owner, role: "FINANCE", branch_scope_enabled: true };
    const navigation = workspaceNavigation(finance);
    const productSection = navigation.byPath.get("/products")?.item;
    expect(productSection?.label).toBe("Kriyo Products");
    expect(
      productSection?.children?.map(({ href, label }) => [href, label]),
    ).toEqual([
      ["/products/kriyobill", "KriyoBill"],
      ["/products/kriyoroute", "KriyoRoute"],
      ["/products/kriyoverify", "KriyoVerify"],
      ["/products/kriyobudget", "KriyoBudget"],
      ["/products/kriyocollect", "KriyoCollect"],
      ["/products/kriyocrm", "KriyoCRM"],
    ]);
    expect(productSection?.children?.map((item) => item.href)).toEqual(
      expect.arrayContaining([...productPathAliases.values()]),
    );
    for (const [previous, current] of productPathAliases) {
      expect(matchNavigation(previous, navigation)?.item.href).toBe(current);
    }
    expect(
      searchNavigation(
        "route profitability system",
        navigation.entries,
        (label) => label,
      )[0]?.item.href,
    ).toBe("/products/kriyoroute");
    const verification = iconProducts.find(
      (product) => product.slug === "kriyoverify",
    )!;
    expect(
      availableProductWorkflows(verification, finance).map(
        (workflow) => workflow.href,
      ),
    ).toEqual(["/invoices", "/purchase-orders", "/grns"]);
    const billing = iconProducts[0];
    expect(
      availableProductWorkflows(billing, {
        ...owner,
        entitlements: {
          features: { fleet_customer_billing: { enabled: true } },
        },
      }),
    ).toEqual([]);
    expect(
      workspaceNavigation({ ...owner, role: "DRIVER" }).byPath.has("/products"),
    ).toBe(false);
  });

  it("indexes each page once and resolves nested and dynamic routes by specificity", () => {
    const navigation = workspaceNavigation(owner);
    expect(navigation.byPath.size).toBe(navigation.entries.length);
    expect(matchNavigation("/purchase-orders", navigation)?.item.label).toBe(
      "Procurement",
    );
    expect(
      matchNavigation("/fleet/truck-documents/vehicle-123", navigation)?.parent
        ?.href,
    ).toBe("/fleet/documents");
    expect(
      matchNavigation("/fleet/maintenance/work-orders", navigation)?.item.label,
    ).toBe("Work orders");
    expect(
      matchNavigation("/fleet/fuel/explanations?from=2026-01-01", navigation)
        ?.item.href,
    ).toBe("/fleet/fuel");
    expect(
      matchNavigation("/control-tower/analytics", navigation)?.item.href,
    ).toBe("/fleet/operational-reports");
    expect(matchNavigation("/fleet/unknown", navigation)).toBeUndefined();
  });

  it("searches fuzzy, translated and keyword matches across permitted pages only", () => {
    const navigation = workspaceNavigation(owner);
    const translate = (label: string) =>
      label === "Goods received" ? "Marchandises reçues" : label;
    expect(
      searchNavigation("pur ord", navigation.entries, translate)[0]?.item.href,
    ).toBe("/purchase-orders");
    expect(
      searchNavigation("recues", navigation.entries, translate)[0]?.item.href,
    ).toBe("/grns");
    expect(
      searchNavigation("trnsprt ordr", navigation.entries, translate)[0]?.item
        .href,
    ).toBe("/fleet/orders");
    const scoped = workspaceNavigation({
      ...owner,
      role: "FINANCE",
      branch_scope_enabled: true,
    });
    expect(
      searchNavigation("truck documents", scoped.entries, translate),
    ).toEqual([]);
    expect(scoped.byPath.has("/invoices")).toBe(true);
  });

  it("keeps independently authorized children reachable when a parent is unavailable", () => {
    const navigation = workspaceNavigation({
      ...owner,
      entitlements: { features: { credit_debit_notes: { enabled: true } } },
    });
    expect(navigation.byPath.has("/invoices")).toBe(false);
    expect(navigation.byPath.get("/financial-notes")?.parent).toBeUndefined();
    expect(navigation.byPath.has("/financial-notes")).toBe(true);
  });

  it("offers create actions only with writable workspace access and the required permissions", () => {
    const quickActions = (access: NavigationAccess) =>
      quickCreateEntries(workspaceNavigation(access), access).map(
        (entry) => entry.item.href,
      );
    expect(quickActions(owner)).toEqual([
      "/fleet/orders?create=1",
      "/fleet/create-trip",
      "/invoices?create=1",
    ]);
    expect(quickActions({ ...owner, role: "PURCHASE" })).not.toContain(
      "/invoices?create=1",
    );
    expect(quickActions({ ...owner, workspace_writable: false })).toEqual([]);
    expect(quickActions({ ...owner, branch_scope_enabled: true })).toEqual([]);
  });
});
