import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@/test/test-utils";
import { afterEach, expect, it, vi } from "vitest";
import CompaniesPage from "@/app/(admin)/admin-console/companies/page";
import PlansPage from "@/app/(admin)/admin-console/plans/page";
import { apiFetch } from "@/lib/api";
import { downloadFile } from "@/features/enterprise-analytics/download";
import { AdminIdentityContext } from "./admin-context";
import { useDialogs, DialogProvider } from "@/components/dialogs";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
vi.mock("@/features/enterprise-analytics/download", () => ({
  downloadFile: vi.fn(),
}));
vi.mock("@/components/dialogs", () => ({
  useDialogs: () => ({ confirm: vi.fn(async () => true) }),
  DialogProvider: ({ children }: { children: React.ReactNode }) => children,
}));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const identity = { email: "admin@example.test", role: "SUPER_ADMIN" };

it("shows enabled products in the plan comparison without opening a plan", async () => {
  vi.mocked(apiFetch).mockImplementation(async (path) =>
    Response.json(
      path === "/admin/plans"
        ? [
            {
              id: "starter",
              name: "Starter",
              slug: "starter",
              is_active: true,
              trial_days: 0,
              monthly_price: null,
              quarterly_price: null,
              annual_price: null,
              products: {
                kriyobill: { enabled: true, source: "plan" },
                kriyoroute: { enabled: false, source: "plan" },
              },
            },
          ]
        : { features: [], plan_entitlements: [] },
    ),
  );
  render(
    <AdminIdentityContext.Provider value={identity}>
      <PlansPage />
    </AdminIdentityContext.Provider>,
  );
  const row = await screen.findByRole("row", { name: /Enabled products/ });
  expect(within(row).getByText("KriyoBill")).toBeTruthy();
  expect(within(row).queryByText("KriyoRoute")).toBeNull();
});

it("shows effective company products and distinguishes a company with no products enabled", async () => {
  vi.mocked(apiFetch).mockImplementation(async (path) =>
    Response.json(
      path.startsWith("/admin/companies?")
        ? {
            results: [
              {
                id: "company-1",
                name: "Example Logistics",
                workspace_key: "example",
                created_at: "2026-12-05",
                products: {
                  kriyobill: { enabled: false, source: "company" },
                  kriyoroute: { enabled: true, source: "company" },
                },
              },
              {
                id: "company-2",
                name: "Second Logistics",
                workspace_key: "second",
                created_at: "2026-12-05",
                products: { kriyoroute: { enabled: false, source: "company" } },
              },
            ],
          }
        : path === "/admin/plans"
          ? []
          : {},
    ),
  );
  render(
    <AdminIdentityContext.Provider value={identity}>
      <CompaniesPage />
    </AdminIdentityContext.Provider>,
  );
  const row = await screen.findByRole("row", { name: /Example Logistics/ });
  expect(within(row).getByText("KriyoRoute")).toBeTruthy();
  expect(within(row).queryByText("KriyoBill")).toBeNull();
  expect(
    within(screen.getByRole("row", { name: /Second Logistics/ })).getByText(
      "No products enabled",
    ),
  ).toBeTruthy();
});

it("shows owner invitation health and lets Super Admin reissue an invitation from the company list", async () => {
  vi.mocked(apiFetch).mockImplementation(async (path) => {
    if (path === "/admin/plans") return Response.json([]);
    if (path === "/admin/auth/me")
      return Response.json({ razorpay_configured: false });
    if (path.startsWith("/admin/companies?"))
      return Response.json({
        page: 1,
        total: 1,
        results: [
          {
            id: "company-1",
            name: "Example Logistics",
            workspace_key: "example",
            created_at: "2026-12-05",
            owner_email: "owner@example.test",
            subscription_status: "TRIAL",
            owner_invitation: {
              id: "invite-1",
              email: "owner@example.test",
              status: "FAILED",
              expires_at: "2026-12-12",
              error_message: "",
            },
            onboarding_progress: {
              completed: 2,
              total: 8,
              percent: 25,
              stalled: true,
              age_days: 10,
            },
          },
        ],
      });
    if (path === "/admin/companies/company-1/invitations/invite-1/resend")
      return Response.json({ email: "owner@example.test", status: "PENDING" });
    return Response.json({});
  });
  render(
    <AdminIdentityContext.Provider value={identity}>
      <CompaniesPage />
    </AdminIdentityContext.Provider>,
  );
  const row = await screen.findByRole("row", { name: /Example Logistics/ });
  expect(within(row).getByText("FAILED")).toBeTruthy();
  expect(
    within(row)
      .getByRole("link", { name: "2/8 complete · 25%" })
      .getAttribute("href"),
  ).toBe("/admin-console/companies/company-1#pilot-checklist");
  expect(within(row).getByText("Stalled · 10d")).toBeTruthy();
  fireEvent.click(within(row).getByRole("button", { name: "Resend" }));
  await waitFor(() =>
    expect(apiFetch).toHaveBeenCalledWith(
      "/admin/companies/company-1/invitations/invite-1/resend",
      { method: "POST" },
    ),
  );
  expect(
    await screen.findByText(
      "A fresh invitation for owner@example.test is queued for delivery.",
    ),
  ).toBeTruthy();
});

it("filters trial-ending and overdue billing companies and labels their urgency", async () => {
  vi.mocked(apiFetch).mockImplementation(async (path) => {
    if (path === "/admin/plans") return Response.json([]);
    if (path === "/admin/auth/me")
      return Response.json({ razorpay_configured: false });
    if (path.startsWith("/admin/companies?")) {
      const trialEnding = path.includes("attention=trial_ending");
      const overdue = path.includes("attention=overdue_billing");
      const billing_attention = trialEnding
        ? {
            trial_ending_soon: true,
            trial_days_remaining: 3,
            past_due: false,
            overdue_invoice: false,
            failed_payment: false,
          }
        : {
            trial_ending_soon: false,
            trial_days_remaining: null,
            past_due: true,
            overdue_invoice: true,
            failed_payment: true,
          };
      return Response.json({
        page: 1,
        total: 1,
        results: [
          {
            id: "company-1",
            name: overdue ? "Overdue Logistics" : "Trial Logistics",
            workspace_key: "logistics",
            created_at: "2026-12-05",
            owner_email: "owner@example.test",
            subscription_status: overdue ? "PAST_DUE" : "TRIAL",
            owner_invitation: null,
            billing_attention,
          },
        ],
      });
    }
    return Response.json({});
  });
  render(
    <AdminIdentityContext.Provider value={identity}>
      <CompaniesPage />
    </AdminIdentityContext.Provider>,
  );
  const followUp = await screen.findByRole("combobox", {
    name: "Company attention",
  });
  fireEvent.change(followUp, { target: { value: "trial_ending" } });
  expect(await screen.findByText("Trial ends in 3d")).toBeTruthy();
  await waitFor(() =>
    expect(apiFetch).toHaveBeenCalledWith(
      "/admin/companies?q=&attention=trial_ending&page=1&page_size=10",
      expect.any(Object),
    ),
  );
  fireEvent.change(followUp, { target: { value: "overdue_billing" } });
  const row = await screen.findByRole("row", { name: /Overdue Logistics/ });
  expect(within(row).getByText("Past due")).toBeTruthy();
  expect(within(row).getByText("Overdue invoice")).toBeTruthy();
  expect(within(row).getByText("Failed payment")).toBeTruthy();
  await waitFor(() =>
    expect(apiFetch).toHaveBeenCalledWith(
      "/admin/companies?q=&attention=overdue_billing&page=1&page_size=10",
      expect.any(Object),
    ),
  );
});

it("bulk suspends selected companies after confirmation and records a reason", async () => {
  vi.mocked(apiFetch).mockImplementation(async (path, init) => {
    if (path === "/admin/plans") return Response.json([]);
    if (path === "/admin/auth/me")
      return Response.json({ razorpay_configured: false });
    if (path === "/admin/companies/bulk-lifecycle" && init?.method === "POST")
      return Response.json({ changed_count: 2, unchanged_count: 0 });
    if (path.startsWith("/admin/companies?"))
      return Response.json({
        page: 1,
        total: 2,
        results: [
          {
            id: "company-1",
            name: "Alpha Co",
            workspace_key: "alpha",
            created_at: "2026-12-05",
            owner_email: "alpha@example.test",
            subscription_status: "TRIAL",
            products: {},
          },
          {
            id: "company-2",
            name: "Beta Co",
            workspace_key: "beta",
            created_at: "2026-12-05",
            owner_email: "beta@example.test",
            subscription_status: "ACTIVE",
            products: {},
          },
        ],
      });
    return Response.json({});
  });
  render(
    <AdminIdentityContext.Provider value={identity}>
      <CompaniesPage />
    </AdminIdentityContext.Provider>,
  );
  fireEvent.click(
    await screen.findByRole("checkbox", {
      name: "Select all companies on this page",
    }),
  );
  fireEvent.change(
    screen.getByRole("combobox", { name: "Bulk company action" }),
    { target: { value: "SUSPENDED" } },
  );
  fireEvent.change(
    screen.getByRole("textbox", { name: "Reason for bulk change" }),
    { target: { value: "Pause for scheduled maintenance" } },
  );
  fireEvent.click(screen.getByRole("button", { name: "Apply to selected" }));
  await waitFor(() =>
    expect(apiFetch).toHaveBeenCalledWith("/admin/companies/bulk-lifecycle", {
      method: "POST",
      body: JSON.stringify({
        tenant_ids: ["company-1", "company-2"],
        status: "SUSPENDED",
        reason: "Pause for scheduled maintenance",
      }),
    }),
  );
  expect(
    await screen.findByText(
      "2 companies changed to SUSPENDED. 0 already had that status.",
    ),
  ).toBeTruthy();
});

it("reopens and saves named company filter views", async () => {
  const savedView = {
    id: "saved-view-1",
    name: "Overdue follow-up",
    filters: { status: "PAST_DUE", attention: "overdue_billing" },
    updated_at: "2026-12-08T10:00:00Z",
  };
  vi.mocked(apiFetch).mockImplementation(async (path, init) => {
    if (path === "/admin/plans") return Response.json([]);
    if (path === "/admin/auth/me")
      return Response.json({ razorpay_configured: false });
    if (path === "/admin/companies/saved-views" && init?.method === "POST")
      return Response.json(savedView, { status: 201 });
    if (path === "/admin/companies/saved-views")
      return Response.json([savedView]);
    if (path.startsWith("/admin/companies?"))
      return Response.json({ page: 1, total: 0, results: [] });
    return Response.json({});
  });
  render(
    <AdminIdentityContext.Provider value={identity}>
      <CompaniesPage />
    </AdminIdentityContext.Provider>,
  );
  const savedViews = await screen.findByRole("combobox", {
    name: "Saved company views",
  });
  fireEvent.change(savedViews, { target: { value: savedView.id } });
  await waitFor(() =>
    expect(apiFetch).toHaveBeenCalledWith(
      "/admin/companies?q=&status=PAST_DUE&attention=overdue_billing&page=1&page_size=10",
      expect.any(Object),
    ),
  );
  fireEvent.change(screen.getByRole("textbox", { name: "Saved view name" }), {
    target: { value: "Overdue follow-up" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save view" }));
  await waitFor(() =>
    expect(apiFetch).toHaveBeenCalledWith("/admin/companies/saved-views", {
      method: "POST",
      body: JSON.stringify({
        name: "Overdue follow-up",
        filters: {
          q: "",
          product: "",
          status: "PAST_DUE",
          attention: "overdue_billing",
          plan: "",
          created_from: "",
          created_to: "",
        },
      }),
    }),
  );
  expect(
    await screen.findByText("Saved company view “Overdue follow-up”."),
  ).toBeTruthy();
});

it("resends the owner invitation from the company onboarding success message", async () => {
  vi.mocked(apiFetch).mockImplementation(async (path, init) => {
    if (path === "/admin/plans")
      return Response.json([
        {
          id: "starter",
          name: "Starter",
          slug: "starter",
          is_active: true,
          trial_days: 0,
          monthly_price: null,
          quarterly_price: null,
          annual_price: null,
        },
      ]);
    if (path === "/admin/auth/me")
      return Response.json({ razorpay_configured: false });
    if (path === "/admin/companies" && init?.method === "POST")
      return Response.json(
        {
          company: { id: "company-1", name: "Example Logistics" },
          owner_invitation: {
            id: "invite-1",
            email: "owner@example.test",
            status: "PENDING",
          },
        },
        { status: 201 },
      );
    if (path === "/admin/companies/company-1/invitations/invite-1/resend")
      return Response.json({ email: "owner@example.test", status: "PENDING" });
    if (path.startsWith("/admin/companies?"))
      return Response.json({ page: 1, total: 0, results: [] });
    return Response.json({});
  });
  render(
    <AdminIdentityContext.Provider value={identity}>
      <CompaniesPage />
    </AdminIdentityContext.Provider>,
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "Onboard company" }),
  );
  await screen.findByRole("heading", { name: "New company onboarding" });
  const form = document.querySelector("form")!;
  fireEvent.change(form.querySelector('[name="company_name"]')!, {
    target: { value: "Example Logistics" },
  });
  fireEvent.change(form.querySelector('[name="owner_name"]')!, {
    target: { value: "Example Owner" },
  });
  fireEvent.change(form.querySelector('[name="owner_email"]')!, {
    target: { value: "owner@example.test" },
  });
  fireEvent.change(form.querySelector('[name="plan_id"]')!, {
    target: { value: "starter" },
  });
  fireEvent.submit(form);
  const resend = await screen.findByRole("button", {
    name: "Resend Invitation",
  });
  fireEvent.click(resend);
  await waitFor(() =>
    expect(apiFetch).toHaveBeenCalledWith(
      "/admin/companies/company-1/invitations/invite-1/resend",
      { method: "POST" },
    ),
  );
  expect(
    await screen.findByText(
      "A fresh invitation for owner@example.test is queued for delivery.",
    ),
  ).toBeTruthy();
});

it("filters both the plan comparison and plan cards by enabled product", async () => {
  const plan = {
    is_active: true,
    trial_days: 0,
    monthly_price: null,
    quarterly_price: null,
    annual_price: null,
  };
  vi.mocked(apiFetch).mockImplementation(async (path) =>
    Response.json(
      path === "/admin/plans"
        ? [
            {
              ...plan,
              id: "starter",
              name: "Starter",
              slug: "starter",
              products: { kriyoroute: { enabled: false, source: "plan" } },
            },
            {
              ...plan,
              id: "standard",
              name: "Standard",
              slug: "standard",
              products: { kriyoroute: { enabled: true, source: "plan" } },
            },
          ]
        : { features: [], plan_entitlements: [] },
    ),
  );
  render(
    <AdminIdentityContext.Provider value={identity}>
      <PlansPage />
    </AdminIdentityContext.Provider>,
  );
  const filter = await screen.findByRole("combobox", {
    name: "Filter by enabled product",
  });
  fireEvent.change(filter, { target: { value: "kriyoroute" } });
  expect(screen.getByRole("columnheader", { name: "Standard" })).toBeTruthy();
  expect(screen.queryByRole("columnheader", { name: "Starter" })).toBeNull();
  expect(screen.queryByRole("tab", { name: /^Starter/ })).toBeNull();
  fireEvent.change(filter, { target: { value: "kriyocollect" } });
  expect(screen.getByText("No plans have this product enabled.")).toBeTruthy();
  fireEvent.change(filter, { target: { value: "" } });
  expect(screen.getByRole("columnheader", { name: "Starter" })).toBeTruthy();
});

it("filters companies on the server and resets pagination while keeping the search", async () => {
  vi.mocked(apiFetch).mockImplementation(async (path) => {
    if (!path.startsWith("/admin/companies?"))
      return Response.json(path === "/admin/plans" ? [] : {});
    const params = new URL(path, "http://localhost").searchParams;
    const filtered = params.has("product");
    return Response.json({
      total: filtered ? 1 : 20,
      page: Number(params.get("page")),
      results: [
        {
          id: filtered ? "enabled" : "company",
          name: filtered ? "Enabled Logistics" : "Example Logistics",
          workspace_key: "example",
          created_at: "2026-12-05",
        },
      ],
    });
  });
  render(
    <AdminIdentityContext.Provider value={identity}>
      <CompaniesPage />
    </AdminIdentityContext.Provider>,
  );
  fireEvent.change(
    await screen.findByRole("textbox", { name: "Search companies" }),
    { target: { value: "Logistics" } },
  );
  await screen.findByRole("link", { name: "Example Logistics" });
  fireEvent.click(screen.getByRole("button", { name: "Go to next page" }));
  await waitFor(() =>
    expect(apiFetch).toHaveBeenCalledWith(
      "/admin/companies?q=Logistics&page=2&page_size=10",
      expect.any(Object),
    ),
  );
  fireEvent.change(
    screen.getByRole("combobox", { name: "Filter by enabled product" }),
    { target: { value: "kriyoroute" } },
  );
  expect(
    await screen.findByRole("link", { name: "Enabled Logistics" }),
  ).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Example Logistics" })).toBeNull();
  expect(apiFetch).toHaveBeenCalledWith(
    "/admin/companies?q=Logistics&product=kriyoroute&page=1&page_size=10",
    expect.any(Object),
  );
});

it("exports the same company search and filters without pagination", async () => {
  vi.mocked(apiFetch).mockImplementation(async (path) => {
    if (path === "/admin/plans")
      return Response.json([{ id: "standard", name: "Standard" }]);
    if (path.includes("export=csv"))
      return new Response("Company\r\nExample Logistics\r\n");
    return Response.json({ page: 1, total: 0, results: [] });
  });
  render(
    <AdminIdentityContext.Provider value={identity}>
      <CompaniesPage />
    </AdminIdentityContext.Provider>,
  );
  fireEvent.change(
    await screen.findByRole("textbox", { name: "Search companies" }),
    { target: { value: "Example & Sons" } },
  );
  fireEvent.change(
    screen.getByRole("combobox", { name: "Filter by enabled product" }),
    { target: { value: "kriyobill" } },
  );
  fireEvent.change(
    screen.getByRole("combobox", { name: "Subscription status" }),
    { target: { value: "ACTIVE" } },
  );
  await screen.findByRole("option", { name: "Standard" });
  fireEvent.change(
    screen.getByRole("combobox", { name: "Subscription plan" }),
    { target: { value: "standard" } },
  );
  fireEvent.change(screen.getByLabelText("Created from"), {
    target: { value: "2026-12-01" },
  });
  fireEvent.change(screen.getByLabelText("Created through"), {
    target: { value: "2026-12-05" },
  });
  const params =
    "q=Example+%26+Sons&product=kriyobill&status=ACTIVE&plan=standard&created_from=2026-12-01&created_to=2026-12-05";
  await waitFor(() =>
    expect(apiFetch).toHaveBeenCalledWith(
      `/admin/companies?${params}&page=1&page_size=10`,
      expect.any(Object),
    ),
  );
  await screen.findByText("No companies match these filters.");
  fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
  await waitFor(() =>
    expect(downloadFile).toHaveBeenCalledWith(
      expect.any(Blob),
      "kriyo-companies.csv",
    ),
  );
  expect(apiFetch).toHaveBeenCalledWith(
    `/admin/companies?${params}&export=csv`,
    { cache: "no-store" },
  );
});
