"use client";
import { ProviderMessage } from "@/components/provider-message";
import { useLanguage } from "@/components/language-provider";
import { PageSkeleton } from "@/components/content-skeleton";
import { UiAlert, UiBox, UiButton, UiForm, UiH1, UiH2, UiInput, UiLabel, UiSelect, UiSpan, UiTable, UiTableBody, UiTableHead, UiTableRow, UiTd, UiText, UiTh } from "@/components/admin/admin-ui";
import { ListPagination } from "@/components/list-pagination";
import { AppLink as Link } from "@/components/admin/admin-ui";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { Download, Plus, Search } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { requestConfirmation } from "@/components/product-dialogs";
import { downloadFile } from "@/features/enterprise-analytics/download";
import { AdminCompanyCheckout } from "@/components/admin-company-checkout";
import { useAdminIdentity } from "@/components/admin/admin-context";
import { EnabledProductSummary } from "@/components/admin/enabled-product-summary";
import { ProductFilter } from "@/components/admin/product-filter";
import type { ProductAccess, ProductSlug } from "@/lib/icon-products";
type Company = {
    id: string;
    name: string;
    workspace_key: string;
    owner_email: string | null;
    created_at: string;
    subscription_status: string | null;
    owner_invitation: { id: string; email: string; status: string; expires_at: string; error_message: string } | null;
    onboarding_progress?: { completed: number; total: number; percent: number; stalled: boolean; age_days: number };
    plan_name?: string | null;
    products?: ProductAccess;
};
type Plan = {
  id: string;
  name: string;
  slug: string;
  trial_days: number;
  monthly_price: number | null;
  quarterly_price: number | null;
  annual_price: number | null;
  currency: string;
  is_active: boolean;
};
const subscriptionStatuses = [
    ["ONBOARDING", "Onboarding"], ["TRIAL", "Trial"], ["ACTIVE", "Active"], ["PAST_DUE", "Past due"],
    ["GRACE_PERIOD", "Grace period"], ["SUSPENDED", "Suspended"], ["CANCELLED", "Cancelled"], ["CHURNED", "Churned"],
    ["NONE", "No subscription"],
] as const;

export default function CompaniesPage() {
    const { t } = useLanguage();
    const showProducts = useAdminIdentity()?.role === "SUPER_ADMIN";
    const [results, setResults] = useState<{ rows: Company[]; page: number; total: number }>({ rows: [], page: 0, total: 0 });
    const [plans, setPlans] = useState<Plan[]>([]);
    const [query, setQuery] = useState("");
    const [product, setProduct] = useState<ProductSlug | "">("");
    const [subscriptionStatus, setSubscriptionStatus] = useState("");
    const [filterPlan, setFilterPlan] = useState("");
    const [createdFrom, setCreatedFrom] = useState("");
    const [createdTo, setCreatedTo] = useState("");
    const [exporting, setExporting] = useState(false);
    const [page, setPage] = useState(0);
    const [pageSize, setPageSize] = useState(10);
    const [listLoading, setListLoading] = useState(true);
    const [listError, setListError] = useState("");
    const [revision, setRevision] = useState(0);
    const [show, setShow] = useState(false);
    const [message, setMessage] = useState("");
    const [createdInvitation, setCreatedInvitation] = useState<{ companyId: string; invitationId: string } | null>(null);
    const [resendingInvitation, setResendingInvitation] = useState(false);
    const [resendingCompanyInvitation, setResendingCompanyInvitation] = useState("");
    const [initialLoading, setInitialLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [paymentCompany, setPaymentCompany] = useState<{
        id: string;
        name: string;
    } | null>(null);
    const [activation, setMode] = useState("TRIAL");
    const [planId, setPlanId] = useState("");
    const [cycle, setCycle] = useState("MONTHLY");
    const [gatewayConfigured, setGatewayConfigured] = useState(false);
    useEffect(() => { apiFetch("/admin/auth/me").then(async (response) => { if (response.ok)
        setGatewayConfigured((await response.json()).razorpay_configured); }).catch(() => { }); }, []);
    useEffect(()=>{if(new URLSearchParams(window.location.search).get("create")==="1")setShow(true);},[]);
    const selectedPlan = plans.find(plan => plan.id === planId);
    const trialDays = selectedPlan?.trial_days ?? 0;
    const mode = selectedPlan && trialDays === 0 && activation === "TRIAL" ? "LATER" : activation;
    const price = selectedPlan ? (cycle === "ANNUAL" ? selectedPlan.annual_price : cycle === "QUARTERLY" ? selectedPlan.quarterly_price : selectedPlan.monthly_price) : null;
    const payable = mode !== "PAY_NOW" || (gatewayConfigured && !!price && price > 0);
    const refresh = useCallback(() => setRevision(current => current + 1), []);
    const filters = new URLSearchParams({ q: query });
    if (showProducts && product) filters.set("product", product);
    if (subscriptionStatus) filters.set("status", subscriptionStatus);
    if (filterPlan) filters.set("plan", filterPlan);
    if (createdFrom) filters.set("created_from", createdFrom);
    if (createdTo) filters.set("created_to", createdTo);
    const filterQuery = filters.toString();
    useEffect(() => {
        const controller = new AbortController();
        apiFetch("/admin/plans", { signal: controller.signal }).then(async response => {
            if (!response.ok) throw new Error();
            const data: Plan[] = await response.json();
            if (!controller.signal.aborted) setPlans(data);
        }).catch(() => {
            if (!controller.signal.aborted) setMessage("Could not load subscription plans.");
        });
        return () => controller.abort();
    }, []);
    useEffect(() => {
        const controller = new AbortController();
        const params = new URLSearchParams(filterQuery);
        params.set("page", String(page + 1));
        params.set("page_size", String(pageSize));
        setListLoading(true);
        setListError("");
        apiFetch(`/admin/companies?${params}`, { signal: controller.signal }).then(async response => {
            if (!response.ok) {
                const body = await response.json().catch(() => null);
                throw new Error(body?.error || "Could not load companies.");
            }
            const data: { results: Company[]; page: number; total: number } = await response.json();
            if (!controller.signal.aborted) {
                setResults({ rows: data.results, page: (data.page ?? page + 1) - 1, total: data.total ?? data.results.length });
            }
        }).catch(error => {
            if (!controller.signal.aborted) setListError(error instanceof Error ? error.message : "Could not load companies.");
        }).finally(() => {
            if (!controller.signal.aborted) {
                setListLoading(false);
                setInitialLoading(false);
            }
        });
        return () => controller.abort();
    }, [filterQuery, page, pageSize, revision]);

    async function exportCompanies() {
        setExporting(true);
        setMessage("");
        try {
            const params = new URLSearchParams(filterQuery);
            params.set("export", "csv");
            const response = await apiFetch(`/admin/companies?${params}`, { cache: "no-store" });
            if (!response.ok) {
                const body = await response.json().catch(() => null);
                throw new Error(body?.error || "Could not export companies.");
            }
            downloadFile(await response.blob(), "kriyo-companies.csv");
        } catch (error) {
            setMessage(error instanceof Error ? error.message : "Could not export companies.");
        } finally {
            setExporting(false);
        }
    }
    async function onboard(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const formElement = event.currentTarget;
        setBusy(true);
        setMessage("");
        const form = new FormData(formElement);
        const payload: Record<string, string | boolean> = Object.fromEntries([...form.entries()].map(([key, value]) => [key, String(value)]));
        payload.trial_enabled = mode === "TRIAL";
        payload.collect_payment = mode === "PAY_NOW";
        try {
            const response = await apiFetch("/admin/companies", { method: "POST", body: JSON.stringify(payload) });
            const body = await response.json();
            if (!response.ok)
                throw new Error(body.error || "Unable to onboard company.");
            setCreatedInvitation({ companyId: body.company.id, invitationId: body.owner_invitation.id });
            const delivery = body.owner_invitation.status === "PENDING" ? "The owner invitation is queued for delivery; its status is visible on the company record." : `The invitation delivery status is ${body.owner_invitation.status}.`;
            setMessage(`Company created. ${delivery}`);
            if (mode === "PAY_NOW")
                setPaymentCompany({ id: body.company.id, name: body.company.name });
            formElement.reset();
            setPlanId("");
            setCycle("MONTHLY");
            setShow(false);
            refresh();
        }
        catch (error) {
            setMessage(error instanceof Error ? error.message : "Unable to onboard company.");
        }
        finally {
            setBusy(false);
        }
    }
    async function resendCreatedInvitation() {
        if (!createdInvitation || resendingInvitation) return;
        setResendingInvitation(true);
        setMessage("");
        try {
            const response = await apiFetch(`/admin/companies/${createdInvitation.companyId}/invitations/${createdInvitation.invitationId}/resend`, { method: "POST" });
            const body = await response.json();
            if (!response.ok) throw new Error(body.error || "Could not resend invitation.");
            setMessage(`A fresh invitation for ${body.email} is queued for delivery.`);
        } catch (error) {
            setMessage(error instanceof Error ? error.message : "Could not resend invitation.");
        } finally {
            setResendingInvitation(false);
        }
    }
    async function resendCompanyInvitation(company: Company) {
        const invitation = company.owner_invitation;
        if (!invitation || resendingCompanyInvitation || invitation.status === "ACCEPTED" ||
            !(await requestConfirmation(`Create a fresh invitation link for ${invitation.email}? The current link will stop working.`))) return;
        setResendingCompanyInvitation(invitation.id);
        setMessage("");
        try {
            const response = await apiFetch(`/admin/companies/${company.id}/invitations/${invitation.id}/resend`, { method: "POST" });
            const body = await response.json();
            if (!response.ok) throw new Error(body.error || "Could not resend invitation.");
            setMessage(`A fresh invitation for ${body.email} is queued for delivery.`);
            refresh();
        } catch (error) {
            setMessage(error instanceof Error ? error.message : "Could not resend invitation.");
        } finally {
            setResendingCompanyInvitation("");
        }
    }
    if (initialLoading) return <PageSkeleton variant="table" label={t("Loading company portfolio")} />;
    return <UiBox><UiBox className="flex flex-wrap items-end justify-between gap-4"><UiBox><UiText className="text-[10px] font-bold uppercase tracking-[.15em] text-forest">{t("Customer portfolio")}</UiText><UiH1 className="mt-2 text-3xl font-bold">{t("Companies")}</UiH1><UiText className="mt-2 text-sm text-slate-500">{t("Onboard and inspect customer workspaces.")}</UiText></UiBox><UiButton onClick={() => setShow(!show)} className="flex items-center gap-2 rounded-lg bg-forest px-4 py-2.5 text-sm font-semibold text-white"><Plus size={16}/>{t("Onboard company")}</UiButton></UiBox>
    {message && <UiAlert role="status" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-white p-3 text-sm"><ProviderMessage message={message} />{createdInvitation && <UiButton type="button" disabled={resendingInvitation} onClick={() => void resendCreatedInvitation()} className="rounded-lg border border-line px-3 py-2 text-xs font-semibold text-forest disabled:opacity-50">{t(resendingInvitation ? "Resending…" : "Resend Invitation")}</UiButton>}</UiAlert>}
    {paymentCompany && <AdminCompanyCheckout key={paymentCompany.id} companyId={paymentCompany.id} companyName={paymentCompany.name} onPaid={refresh} autoOpen/>}
    {show && <UiForm onSubmit={onboard} className="mt-5 rounded-xl border border-line bg-white p-5"><UiBox className="flex items-start justify-between"><UiBox><UiH2 className="font-bold">{t("New company onboarding")}</UiH2><UiText className="mt-1 text-xs text-slate-500">{t("Choose a plan, invite the owner, and collect payment or start a trial.")}</UiText></UiBox><UiButton type="button" className="text-sm text-slate-500" onClick={() => setShow(false)}>{t("Close")}</UiButton></UiBox><UiBox className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{[["company_name", "Company name"], ["owner_name", "Owner full name"], ["owner_email", "Owner work email"], ["phone", "Phone (optional)"], ["gstin", "GSTIN (optional)"], ["industry", "Industry (optional)"], ["city", "City (optional)"], ["state", "State (optional)"], ["workspace_key", "Workspace key (optional)"], ["notes", "Internal onboarding notes"]].map(([name, label]) => <UiLabel key={name} className="text-xs font-semibold text-slate-600">{label}<UiInput name={name} required={name === "company_name" || name === "owner_name" || name === "owner_email"} className="mt-1.5 min-h-10 w-full rounded-lg border border-line px-3 text-sm font-normal"/></UiLabel>)}<UiLabel className="text-xs font-semibold text-slate-600">{t("Plan")}<UiSelect required name="plan_id" value={planId} onChange={event => setPlanId(event.target.value)} className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm font-normal"><option value="">{t("Select plan")}</option>{plans.filter(p => p.is_active && p.slug !== "trial").map(p => <option key={p.id} value={p.id}>{p.name}</option>)}{plans.filter(p => p.is_active && p.slug === "trial").map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</UiSelect></UiLabel><UiLabel className="text-xs font-semibold text-slate-600">{t("Billing cycle")}<UiSelect name="billing_cycle" value={cycle} onChange={event => setCycle(event.target.value)} className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm font-normal"><option>MONTHLY</option><option>QUARTERLY</option><option>ANNUAL</option></UiSelect></UiLabel><UiBox><UiText className="text-xs font-semibold text-slate-600">{t("Plan trial period")}</UiText><UiText className="mt-1.5 text-sm">{!selectedPlan ? t("Select a plan") : trialDays === 0 ? t("No trial available") : trialDays === 1 ? t("1 day") : trialDays + " days"}</UiText></UiBox><UiLabel className="text-xs font-semibold text-slate-600">{t("Activation")}<UiSelect value={mode} onChange={event => setMode(event.target.value)} className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"><option value="TRIAL" disabled={trialDays === 0}>{t("Start with trial")}</option><option value="PAY_NOW">{t("Collect payment now · Razorpay")}</option><option value="LATER">{t("Collect payment later")}</option></UiSelect></UiLabel></UiBox>{mode === "PAY_NOW" && <UiText className="mt-4 text-sm text-slate-600">{price && price > 0 ? t("Due now: {value1}. Plan activates after verified payment.", { value1: String(new Intl.NumberFormat("en-IN", { style: "currency", currency: selectedPlan?.currency || "INR" }).format(price / 100)) }) : t("Select a plan and billing cycle with a configured price.")}{!gatewayConfigured && t(" Razorpay is not configured on the server.")}</UiText>}<UiButton disabled={busy || !payable} className="mt-5 rounded-lg bg-forest px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{busy ? t("Creating…") : mode === "PAY_NOW" ? t("Create company & open Razorpay") : t("Create company")}</UiButton></UiForm>}
    <div className="mt-6 flex flex-wrap items-center gap-3">
      <UiBox className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-line bg-white px-3">
        <Search size={16} className="text-slate-400" aria-hidden />
        <UiInput aria-label={t("Search companies")} value={query} onChange={event => { setQuery(event.target.value); setPage(0); }}
          placeholder={t("Search company or workspace")} className="h-11 w-full text-sm outline-none" />
      </UiBox>
      {showProducts && <ProductFilter value={product} onChange={value => { setProduct(value); setPage(0); }} />}
      {showProducts && <UiButton type="button" disabled={exporting || listLoading || Boolean(listError)} onClick={() => void exportCompanies()}
        className="inline-flex items-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold text-forest disabled:opacity-60">
        <Download size={16} aria-hidden />{t(exporting ? "Exporting…" : "Export CSV")}
      </UiButton>}
    </div>
    <div className="mt-3 flex flex-wrap items-end gap-3">
      <UiLabel className="grid gap-1 text-xs font-semibold">
        {t("Subscription status")}
        <UiSelect value={subscriptionStatus} onChange={event => { setSubscriptionStatus(event.target.value); setPage(0); }}>
          <option value="">{t("All statuses")}</option>
          {subscriptionStatuses.map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
        </UiSelect>
      </UiLabel>
      <UiLabel className="grid gap-1 text-xs font-semibold">
        {t("Subscription plan")}
        <UiSelect value={filterPlan} onChange={event => { setFilterPlan(event.target.value); setPage(0); }}>
          <option value="">{t("All plans")}</option>
          {plans.map(plan => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
        </UiSelect>
      </UiLabel>
      <UiLabel className="grid gap-1 text-xs font-semibold">
        {t("Created from")}
        <UiInput type="date" value={createdFrom} onChange={event => { setCreatedFrom(event.target.value); setPage(0); }} className="h-10 rounded-lg border border-line bg-white px-3 text-sm" />
      </UiLabel>
      <UiLabel className="grid gap-1 text-xs font-semibold">
        {t("Created through")}
        <UiInput type="date" value={createdTo} onChange={event => { setCreatedTo(event.target.value); setPage(0); }} className="h-10 rounded-lg border border-line bg-white px-3 text-sm" />
      </UiLabel>
    </div>
    {showProducts && <UiText className="mt-3 text-xs text-slate-500">{t("Onboarding progress follows the pilot checklist. Incomplete companies are marked stalled after 7 days.")}</UiText>}
    <UiBox className="mt-3 overflow-x-auto rounded-xl border border-line bg-white">
      <UiTable className="w-full min-w-[1040px] text-left text-sm">
        <UiTableHead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
          <UiTableRow>
            <UiTh className="px-4 py-3">{t("Company")}</UiTh>
            {showProducts && <UiTh className="px-4 py-3">{t("Enabled products")}</UiTh>}
            {showProducts && <UiTh className="px-4 py-3">{t("Owner invitation")}</UiTh>}
            {showProducts && <UiTh className="px-4 py-3">{t("Onboarding progress")}</UiTh>}
            <UiTh className="px-4 py-3">{t("Workspace")}</UiTh>
            <UiTh className="px-4 py-3">{t("Owner")}</UiTh>
            <UiTh className="px-4 py-3">{t("Created")}</UiTh>
            <UiTh className="px-4 py-3">{t("Plan")}</UiTh>
            <UiTh className="px-4 py-3">{t("Subscription")}</UiTh>
          </UiTableRow>
        </UiTableHead>
        <UiTableBody>
          {!listLoading && !listError && results.rows.map(company => (
            <UiTableRow key={company.id} className="border-t border-line">
              <UiTd className="px-4 py-3 font-semibold">
                <Link href={`/admin-console/companies/${company.id}`} className="text-forest hover:underline">{company.name}</Link>
              </UiTd>
              {showProducts && <UiTd className="px-4 py-3"><EnabledProductSummary products={company.products} /></UiTd>}
              {showProducts && <UiTd className="px-4 py-3">
                {company.owner_invitation ? <UiBox className="flex flex-wrap items-center gap-2">
                  <UiSpan className={`rounded-full px-2 py-1 text-[10px] font-semibold ${["FAILED", "EXPIRED", "CONSOLE_ONLY"].includes(company.owner_invitation.status) ? "bg-amber-50 text-amber-800" : company.owner_invitation.status === "ACCEPTED" ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>{t(company.owner_invitation.status.replaceAll("_", " "))}</UiSpan>
                  {company.owner_invitation.status !== "ACCEPTED" && <UiButton type="button" disabled={!!resendingCompanyInvitation} onClick={() => void resendCompanyInvitation(company)} className="text-xs font-semibold text-forest underline disabled:opacity-50">{t(resendingCompanyInvitation === company.owner_invitation.id ? "Resending…" : "Resend")}</UiButton>}
                </UiBox> : <UiSpan className="text-xs text-slate-500">{t("No invitation")}</UiSpan>}
              </UiTd>}
              {showProducts && <UiTd className="px-4 py-3">
                {company.onboarding_progress ? <UiBox className="min-w-36">
                  <Link href={`/admin-console/companies/${company.id}#pilot-checklist`} className="text-xs font-semibold text-forest hover:underline">
                    {company.onboarding_progress.completed}/{company.onboarding_progress.total}{t(" complete")} · {company.onboarding_progress.percent}%
                  </Link>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100" aria-label={t("Onboarding progress") } role="progressbar" aria-valuenow={company.onboarding_progress.percent} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-full rounded-full bg-forest" style={{ width: `${company.onboarding_progress.percent}%` }} />
                  </div>
                  {company.onboarding_progress.stalled && <UiSpan className="mt-1 inline-block rounded-full bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-800">{t("Stalled")} · {company.onboarding_progress.age_days}{t("d")}</UiSpan>}
                </UiBox> : <UiSpan className="text-xs text-slate-500">—</UiSpan>}
              </UiTd>}
              <UiTd className="px-4 py-3 text-slate-600">{company.workspace_key}</UiTd>
              <UiTd className="px-4 py-3 text-slate-600">{company.owner_email || "—"}</UiTd>
              <UiTd className="px-4 py-3 text-slate-600">{new Date(company.created_at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}</UiTd>
              <UiTd className="px-4 py-3 text-slate-600">{company.plan_name || "—"}</UiTd>
              <UiTd className="px-4 py-3">
                <UiSpan className="text-xs">{company.subscription_status || t("No subscription")}</UiSpan>
                {["ONBOARDING", "TRIAL"].includes(company.subscription_status || "") && (
                  <UiButton disabled={busy} onClick={() => setPaymentCompany({ id: company.id, name: company.name })} className="ml-3 text-xs font-semibold text-forest underline">{t("Collect payment")}</UiButton>
                )}
              </UiTd>
            </UiTableRow>
          ))}
          {(listLoading || listError || results.rows.length === 0) && <UiTableRow>
            <UiTd className="px-4 py-8 text-center text-slate-500" colSpan={showProducts ? 9 : 6}>
              {listError ? <span role="alert">{t(listError)} <UiButton type="button" onClick={refresh}>{t("Retry")}</UiButton></span>
                : <span role="status">{t(listLoading ? "Loading companies…" : "No companies match these filters.")}</span>}
            </UiTd>
          </UiTableRow>}
        </UiTableBody>
      </UiTable>
    </UiBox>
    <ListPagination count={results.total} page={results.page} pageSize={pageSize} onPageChange={setPage}
      onPageSizeChange={size => { setPageSize(size); setPage(0); }} disabled={listLoading || Boolean(listError)} label={t("Company list pagination")} />
  </UiBox>;
}
