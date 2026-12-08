import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import CompaniesPage from "@/app/(admin)/admin-console/companies/page";
import PlansPage from "@/app/(admin)/admin-console/plans/page";
import { apiFetch } from "@/lib/api";
import { downloadFile } from "@/features/enterprise-analytics/download";
import { AdminIdentityContext } from "./admin-context";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
vi.mock("@/features/enterprise-analytics/download", () => ({ downloadFile: vi.fn() }));
vi.mock("@/components/product-dialogs", () => ({ requestConfirmation: vi.fn(async () => true) }));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const identity = { email: "admin@example.test", role: "SUPER_ADMIN" };

it("shows enabled products in the plan comparison without opening a plan", async () => {
  vi.mocked(apiFetch).mockImplementation(async path => Response.json(path === "/admin/plans" ? [{
    id: "starter", name: "Starter", slug: "starter", is_active: true, trial_days: 0,
    monthly_price: null, quarterly_price: null, annual_price: null,
    products: { kriyobill: { enabled: true, source: "plan" }, kriyoroute: { enabled: false, source: "plan" } },
  }] : { features: [], plan_entitlements: [] }));
  render(<AdminIdentityContext.Provider value={identity}><PlansPage /></AdminIdentityContext.Provider>);
  const row = await screen.findByRole("row", { name: /Enabled products/ });
  expect(within(row).getByText("KriyoBill")).toBeTruthy();
  expect(within(row).queryByText("KriyoRoute")).toBeNull();
});

it("shows effective company products and distinguishes a company with no products enabled", async () => {
  vi.mocked(apiFetch).mockImplementation(async path => Response.json(path.startsWith("/admin/companies?") ? { results: [
    { id: "company-1", name: "Example Logistics", workspace_key: "example", created_at: "2026-12-05",
      products: { kriyobill: { enabled: false, source: "company" }, kriyoroute: { enabled: true, source: "company" } } },
    { id: "company-2", name: "Second Logistics", workspace_key: "second", created_at: "2026-12-05",
      products: { kriyoroute: { enabled: false, source: "company" } } },
  ] } : path === "/admin/plans" ? [] : {}));
  render(<AdminIdentityContext.Provider value={identity}><CompaniesPage /></AdminIdentityContext.Provider>);
  const row = await screen.findByRole("row", { name: /Example Logistics/ });
  expect(within(row).getByText("KriyoRoute")).toBeTruthy();
  expect(within(row).queryByText("KriyoBill")).toBeNull();
  expect(within(screen.getByRole("row", { name: /Second Logistics/ })).getByText("No products enabled")).toBeTruthy();
});

it("shows owner invitation health and lets Super Admin reissue an invitation from the company list", async () => {
  vi.mocked(apiFetch).mockImplementation(async path => {
    if (path === "/admin/plans") return Response.json([]);
    if (path === "/admin/auth/me") return Response.json({ razorpay_configured: false });
    if (path.startsWith("/admin/companies?")) return Response.json({ page: 1, total: 1, results: [{
      id: "company-1", name: "Example Logistics", workspace_key: "example", created_at: "2026-12-05",
      owner_email: "owner@example.test", subscription_status: "TRIAL",
      owner_invitation: { id: "invite-1", email: "owner@example.test", status: "FAILED", expires_at: "2026-12-12", error_message: "" },
      onboarding_progress: { completed: 2, total: 8, percent: 25, stalled: true, age_days: 10 },
    }] });
    if (path === "/admin/companies/company-1/invitations/invite-1/resend") return Response.json({ email: "owner@example.test", status: "PENDING" });
    return Response.json({});
  });
  render(<AdminIdentityContext.Provider value={identity}><CompaniesPage /></AdminIdentityContext.Provider>);
  const row = await screen.findByRole("row", { name: /Example Logistics/ });
  expect(within(row).getByText("FAILED")).toBeTruthy();
  expect(within(row).getByRole("link", { name: "2/8 complete · 25%" }).getAttribute("href")).toBe("/admin-console/companies/company-1#pilot-checklist");
  expect(within(row).getByText("Stalled · 10d")).toBeTruthy();
  fireEvent.click(within(row).getByRole("button", { name: "Resend" }));
  await waitFor(() => expect(apiFetch).toHaveBeenCalledWith("/admin/companies/company-1/invitations/invite-1/resend", { method: "POST" }));
  expect(await screen.findByText("A fresh invitation for owner@example.test is queued for delivery.")).toBeTruthy();
});

it("resends the owner invitation from the company onboarding success message", async () => {
  vi.mocked(apiFetch).mockImplementation(async (path, init) => {
    if (path === "/admin/plans") return Response.json([{
      id: "starter", name: "Starter", slug: "starter", is_active: true, trial_days: 0,
      monthly_price: null, quarterly_price: null, annual_price: null,
    }]);
    if (path === "/admin/auth/me") return Response.json({ razorpay_configured: false });
    if (path === "/admin/companies" && init?.method === "POST") return Response.json({
      company: { id: "company-1", name: "Example Logistics" },
      owner_invitation: { id: "invite-1", email: "owner@example.test", status: "PENDING" },
    }, { status: 201 });
    if (path === "/admin/companies/company-1/invitations/invite-1/resend") return Response.json({ email: "owner@example.test", status: "PENDING" });
    if (path.startsWith("/admin/companies?")) return Response.json({ page: 1, total: 0, results: [] });
    return Response.json({});
  });
  render(<AdminIdentityContext.Provider value={identity}><CompaniesPage /></AdminIdentityContext.Provider>);
  fireEvent.click(await screen.findByRole("button", { name: "Onboard company" }));
  await screen.findByRole("heading", { name: "New company onboarding" });
  const form = document.querySelector("form")!;
  fireEvent.change(form.querySelector('[name="company_name"]')!, { target: { value: "Example Logistics" } });
  fireEvent.change(form.querySelector('[name="owner_name"]')!, { target: { value: "Example Owner" } });
  fireEvent.change(form.querySelector('[name="owner_email"]')!, { target: { value: "owner@example.test" } });
  fireEvent.change(form.querySelector('[name="plan_id"]')!, { target: { value: "starter" } });
  fireEvent.submit(form);
  const resend = await screen.findByRole("button", { name: "Resend Invitation" });
  fireEvent.click(resend);
  await waitFor(() => expect(apiFetch).toHaveBeenCalledWith("/admin/companies/company-1/invitations/invite-1/resend", { method: "POST" }));
  expect(await screen.findByText("A fresh invitation for owner@example.test is queued for delivery.")).toBeTruthy();
});

it("filters both the plan comparison and plan cards by enabled product", async () => {
  const plan = { is_active: true, trial_days: 0, monthly_price: null, quarterly_price: null, annual_price: null };
  vi.mocked(apiFetch).mockImplementation(async path => Response.json(path === "/admin/plans" ? [
    { ...plan, id: "starter", name: "Starter", slug: "starter", products: { kriyoroute: { enabled: false, source: "plan" } } },
    { ...plan, id: "standard", name: "Standard", slug: "standard", products: { kriyoroute: { enabled: true, source: "plan" } } },
  ] : { features: [], plan_entitlements: [] }));
  render(<AdminIdentityContext.Provider value={identity}><PlansPage /></AdminIdentityContext.Provider>);
  const filter = await screen.findByRole("combobox", { name: "Filter by enabled product" });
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
  vi.mocked(apiFetch).mockImplementation(async path => {
    if (!path.startsWith("/admin/companies?")) return Response.json(path === "/admin/plans" ? [] : {});
    const params = new URL(path, "http://localhost").searchParams;
    const filtered = params.has("product");
    return Response.json({ total: filtered ? 1 : 20, page: Number(params.get("page")), results: [{
      id: filtered ? "enabled" : "company", name: filtered ? "Enabled Logistics" : "Example Logistics",
      workspace_key: "example", created_at: "2026-12-05",
    }] });
  });
  render(<AdminIdentityContext.Provider value={identity}><CompaniesPage /></AdminIdentityContext.Provider>);
  fireEvent.change(await screen.findByRole("textbox", { name: "Search companies" }), { target: { value: "Logistics" } });
  await screen.findByRole("link", { name: "Example Logistics" });
  fireEvent.click(screen.getByRole("button", { name: "Go to next page" }));
  await waitFor(() => expect(apiFetch).toHaveBeenCalledWith("/admin/companies?q=Logistics&page=2&page_size=10", expect.any(Object)));
  fireEvent.change(screen.getByRole("combobox", { name: "Filter by enabled product" }), { target: { value: "kriyoroute" } });
  expect(await screen.findByRole("link", { name: "Enabled Logistics" })).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Example Logistics" })).toBeNull();
  expect(apiFetch).toHaveBeenCalledWith("/admin/companies?q=Logistics&product=kriyoroute&page=1&page_size=10", expect.any(Object));
});

it("exports the same company search and filters without pagination", async () => {
  vi.mocked(apiFetch).mockImplementation(async path => {
    if (path === "/admin/plans") return Response.json([{ id: "standard", name: "Standard" }]);
    if (path.includes("export=csv")) return new Response("Company\r\nExample Logistics\r\n");
    return Response.json({ page: 1, total: 0, results: [] });
  });
  render(<AdminIdentityContext.Provider value={identity}><CompaniesPage /></AdminIdentityContext.Provider>);
  fireEvent.change(await screen.findByRole("textbox", { name: "Search companies" }), { target: { value: "Example & Sons" } });
  fireEvent.change(screen.getByRole("combobox", { name: "Filter by enabled product" }), { target: { value: "kriyobill" } });
  fireEvent.change(screen.getByRole("combobox", { name: "Subscription status" }), { target: { value: "ACTIVE" } });
  await screen.findByRole("option", { name: "Standard" });
  fireEvent.change(screen.getByRole("combobox", { name: "Subscription plan" }), { target: { value: "standard" } });
  fireEvent.change(screen.getByLabelText("Created from"), { target: { value: "2026-12-01" } });
  fireEvent.change(screen.getByLabelText("Created through"), { target: { value: "2026-12-05" } });
  const params = "q=Example+%26+Sons&product=kriyobill&status=ACTIVE&plan=standard&created_from=2026-12-01&created_to=2026-12-05";
  await waitFor(() => expect(apiFetch).toHaveBeenCalledWith(`/admin/companies?${params}&page=1&page_size=10`, expect.any(Object)));
  await screen.findByText("No companies match these filters.");
  fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
  await waitFor(() => expect(downloadFile).toHaveBeenCalledWith(expect.any(Blob), "kriyo-companies.csv"));
  expect(apiFetch).toHaveBeenCalledWith(`/admin/companies?${params}&export=csv`, { cache: "no-store" });
});
