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
import { iconProducts, type ProductAccess } from "@/lib/icon-products";
import { AdminIdentityContext } from "./admin-context";
import { ProductAccessControls } from "./product-access-controls";
import CompanyDetailPage from "@/app/(admin)/admin-console/companies/[tenantId]/page";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ tenantId: "company-1" }),
  useRouter: () => ({ push: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const defaults: ProductAccess = Object.fromEntries(
  iconProducts.map(({ slug }) => [slug, { enabled: true, source: "default" }]),
);
const identity = { email: "admin@example.test", role: "SUPER_ADMIN" };

it("grants a KriyoHR trial to the selected company and updates access", async () => {
  const products: ProductAccess = {
    ...defaults,
    kriyohr: { enabled: false, source: "product_subscription" },
  };
  const onSaved = vi.fn();
  vi.mocked(apiFetch).mockResolvedValueOnce(Response.json({ status: "TRIAL" }));
  render(
    <AdminIdentityContext.Provider value={identity}>
      <ProductAccessControls companyId="company-1" summary={{ products }} onSaved={onSaved} />
    </AdminIdentityContext.Provider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Grant a KriyoHR trial to activate" }));
  fireEvent.change(screen.getByLabelText("Grant reason"), { target: { value: "Approved HR pilot" } });
  fireEvent.click(screen.getByRole("button", { name: "Grant KriyoHR Trial" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith({
    ...products, kriyohr: { enabled: true, source: "product_subscription" },
  }));
  expect(apiFetch).toHaveBeenCalledWith("/admin/companies/company-1/products/kriyohr/trial", {
    method: "POST", body: JSON.stringify({ trial_days: 14, reason: "Approved HR pilot" }),
  });
});

it("updates an individual plan switch and keeps the other products enabled", async () => {
  vi.mocked(apiFetch)
    .mockResolvedValueOnce(Response.json(defaults))
    .mockResolvedValueOnce(
      Response.json({
        ...defaults,
        kriyoroute: { enabled: false, source: "plan" },
      }),
    );
  render(
    <AdminIdentityContext.Provider value={identity}>
      <ProductAccessControls planId="plan-1" />
    </AdminIdentityContext.Provider>,
  );
  const route = await screen.findByRole("switch", {
    name: "KriyoRoute access",
  });
  fireEvent.click(route);
  await waitFor(() => expect(route.getAttribute("aria-checked")).toBe("false"));
  expect(
    screen
      .getByRole("switch", { name: "KriyoBudget access" })
      .getAttribute("aria-checked"),
  ).toBe("true");
  expect(apiFetch).toHaveBeenLastCalledWith("/admin/plans/plan-1/products", {
    method: "PATCH",
    body: JSON.stringify({ product: "kriyoroute", enabled: false }),
  });
});

it("lets a company return a product override to its subscription plan", async () => {
  vi.mocked(apiFetch)
    .mockResolvedValueOnce(
      Response.json({
        ...defaults,
        kriyocollect: { enabled: true, source: "company" },
      }),
    )
    .mockResolvedValueOnce(
      Response.json({
        ...defaults,
        kriyocollect: { enabled: false, source: "plan" },
      }),
    );
  render(
    <AdminIdentityContext.Provider value={identity}>
      <ProductAccessControls companyId="company-1" />
    </AdminIdentityContext.Provider>,
  );
  const override = await screen.findByRole<HTMLSelectElement>("combobox", {
    name: "KriyoCollect override",
  });
  expect(override.value).toBe("true");
  fireEvent.change(override, { target: { value: "inherit" } });
  await screen.findByRole("option", { name: "Follow plan · Disabled" });
  expect(apiFetch).toHaveBeenLastCalledWith(
    "/admin/companies/company-1/products",
    {
      method: "PATCH",
      body: JSON.stringify({ product: "kriyocollect", enabled: null }),
    },
  );
});

it("summarizes the current subscription and all six products, then reflects a saved override", async () => {
  const products: ProductAccess = {
    ...defaults,
    kriyobill: { enabled: true, source: "plan" },
    kriyoroute: { enabled: false, source: "company" },
  };
  vi.mocked(apiFetch)
    .mockResolvedValueOnce(
      Response.json({
        company: {
          id: "company-1",
          name: "Example Logistics",
          workspace_key: "example",
        },
        subscriptions: [{ plan_name: "Standard", status: "PAST_DUE" }],
        pilot_checklist: [],
        invitations: [],
        users: [],
        usage: [],
        entitlements: { features: {}, products },
        activity: [
          {
            id: "activity-1",
            category: "ONBOARDING",
            title: "Owner accepted workspace invitation",
            occurred_at: "2026-12-05T12:00:00Z",
            detail: "owner@example.test",
            actor_email: "",
          },
        ],
      }),
    )
    .mockResolvedValueOnce(
      Response.json({
        ...products,
        kriyobill: { enabled: false, source: "company" },
      }),
    );
  render(
    <AdminIdentityContext.Provider value={identity}>
      <CompanyDetailPage />
    </AdminIdentityContext.Provider>,
  );
  const summary = within(
    await screen.findByRole("region", { name: "Company access summary" }),
  );
  expect(summary.getByText("Standard")).toBeTruthy();
  expect(summary.getByText("Past due")).toBeTruthy();
  expect(
    await screen.findByRole("heading", { name: "Activity timeline" }),
  ).toBeTruthy();
  expect(screen.getByText("Owner accepted workspace invitation")).toBeTruthy();
  expect(summary.getAllByRole("listitem")).toHaveLength(6);
  const row = (name: string) => within(summary.getByText(name).closest("li")!);
  expect(row("KriyoBill").getByText("Subscription plan")).toBeTruthy();
  expect(row("KriyoRoute").getByText("Company override")).toBeTruthy();
  expect(row("KriyoVerify").getByText("Platform default")).toBeTruthy();
  expect(apiFetch).toHaveBeenCalledTimes(1);
  fireEvent.change(row("KriyoBill").getByRole("combobox"), {
    target: { value: "false" },
  });
  await row("KriyoBill").findByText("Company override");
  expect(apiFetch).toHaveBeenLastCalledWith(
    "/admin/companies/company-1/products",
    {
      method: "PATCH",
      body: JSON.stringify({ product: "kriyobill", enabled: false }),
    },
  );
});
