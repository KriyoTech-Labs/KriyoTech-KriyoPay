import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@/test/test-utils";
import { afterEach, expect, it, vi } from "vitest";
import { apiFetch } from "@/lib/api";
import { AdminIdentityContext } from "./admin-context";
import {
  FeatureCatalogPricing,
  GroupedFeatureAccess,
  groupFeatures,
  type CatalogFeature,
} from "./feature-catalog";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const features: CatalogFeature[] = [
  {
    key: "employee_management",
    name: "Employee management",
    description: "Manage employee profiles",
    solution_name: "KriyoHR",
  },
  {
    key: "fleet_customer_billing",
    name: "Customer invoices & collections",
    description: "Customer billing",
    solution_name: "DriverFinance",
    monthly_price: 19900,
  },
  {
    key: "fleet_reports",
    name: "Trip reports",
    description: "Fleet financial reporting",
    solution_name: "Transport",
  },
  {
    key: "fleet_fuel",
    name: "Fuel management",
    description: "Fuel budgets",
    solution_name: "Transport",
  },
  {
    key: "invoice_upload",
    name: "Invoice upload",
    description: "Supplier invoice intake",
    solution_name: "InvoiceFlow",
  },
  {
    key: "po_grn_matching",
    name: "PO and GRN matching",
    description: "Supplier invoice checks",
    solution_name: "Procure",
  },
  {
    key: "ai_copilot",
    name: "AI copilot",
    description: "Operations assistant",
    solution_name: "Transport",
  },
  {
    key: "special_feature",
    name: "Special feature",
    description: "Custom feature",
    solution_name: "Unrecognized",
  },
];

it("groups HR and other product features while keeping custom features available", () => {
  const result = Object.fromEntries(
    groupFeatures(features).map((group) => [
      group.label,
      group.features.map((feature) => feature.key),
    ]),
  );
  expect(result).toEqual({
    KriyoHR: ["employee_management"],
    KriyoBill: ["fleet_customer_billing"],
    KriyoRoute: ["fleet_reports"],
    KriyoVerify: [
      "fleet_customer_billing",
      "invoice_upload",
      "po_grn_matching",
    ],
    KriyoBudget: ["fleet_reports", "fleet_fuel"],
    KriyoCollect: ["fleet_customer_billing"],
    "Fleet operations": ["ai_copilot"],
    "Other features": ["special_feature"],
  });
});

it("finds company and plan feature access by product name and toggles the shared feature key", () => {
  const onToggle = vi.fn();
  render(
    <GroupedFeatureAccess
      features={features.map((feature) => ({ ...feature, enabled: true }))}
      busy={false}
      onToggle={onToggle}
    />,
  );
  fireEvent.change(screen.getByRole("textbox", { name: "Search features" }), {
    target: { value: "KriyoCollect" },
  });
  expect(screen.getByRole("heading", { name: "KriyoCollect" })).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "KriyoBill" })).toBeNull();
  fireEvent.click(screen.getByRole("heading", { name: "KriyoCollect" }));
  fireEvent.click(
    screen.getByRole("switch", {
      name: "Customer invoices & collections access",
    }),
  );
  expect(onToggle).toHaveBeenCalledWith("fleet_customer_billing", false);
});

it("edits the same catalog price from a product tab without changing its category", async () => {
  vi.mocked(apiFetch).mockResolvedValue(new Response("{}"));
  const onSaved = vi.fn().mockResolvedValue(undefined);
  render(
    <AdminIdentityContext.Provider
      value={{ email: "admin@example.test", role: "SUPER_ADMIN" }}
    >
      <FeatureCatalogPricing features={features} onSaved={onSaved} />
    </AdminIdentityContext.Provider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "KriyoCollect" }));
  const pricing = screen.getByRole("dialog", {
    name: "Product & feature pricing",
  });
  expect(
    within(pricing).getByRole("tab", { name: /KriyoCollect/, selected: true }),
  ).toBeTruthy();
  fireEvent.click(within(pricing).getByRole("button", { name: "Edit price" }));
  const editor = screen.getByRole("dialog", { name: "Update feature pricing" });
  expect(
    (
      within(editor).getByRole("combobox", {
        name: "Catalog category",
      }) as HTMLSelectElement
    ).value,
  ).toBe("DriverFinance");
  fireEvent.change(
    within(editor).getByRole("textbox", { name: /New monthly price/ }),
    { target: { value: "250" } },
  );
  fireEvent.change(
    within(editor).getByRole("textbox", { name: /Price change reason/ }),
    { target: { value: "Updated catalog price" } },
  );
  fireEvent.click(within(editor).getByRole("button", { name: "Save price" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(apiFetch).toHaveBeenCalledWith(
    "/admin/features/fleet_customer_billing/pricing",
    {
      method: "PATCH",
      body: JSON.stringify({
        monthly_price: 25000,
        price_basis: "COMPANY",
        reason: "Updated catalog price",
      }),
    },
  );
});
