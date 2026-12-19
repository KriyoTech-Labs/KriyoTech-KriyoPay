"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import {
  BadgeIndianRupee,
  CalendarDays,
  Check,
  CheckCheck,
  CircleAlert,
  FileText,
  Paperclip,
  Search,
  Send,
  ShieldAlert,
  Upload,
  Wallet,
} from "lucide-react";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Claim = {
  id: string;
  employee_id: string;
  employee_name: string;
  category: string;
  expense_date: string;
  amount: string;
  currency: string;
  description: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  can_decide: boolean;
  can_upload_receipt: boolean;
  receipts: Receipt[];
};

type Receipt = {
  id: string;
  original_filename: string;
  media_type: string;
  size_bytes: number;
  created_at: string;
};

const field =
  "mt-1.5 min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15";

function formatAmount(amount: string, currency: string) {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
  }).format(Number(amount));
}

export default function HRReimbursementsPage() {
  const { t } = useLanguage();
  const [claims, setClaims] = useState<Claim[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiFetch("/hr/reimbursements");
      let body;
      try {
        body = await response.json();
      } catch {
        throw new Error(
          "Could not load reimbursement claims. The server returned an invalid response.",
        );
      }
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not load reimbursement claims.",
        );
      setClaims(body);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not load reimbursement claims.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/reimbursements", {
        method: "POST",
        body: JSON.stringify(values),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not submit reimbursement claim.",
        );
      form.reset();
      setMessage(t("Reimbursement claim submitted for review."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not submit reimbursement claim.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function decide(claim: Claim, action: "APPROVE" | "REJECT") {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(
        `/hr/reimbursements/${claim.id}/decision`,
        {
          method: "POST",
          body: JSON.stringify({ action }),
        },
      );
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not update reimbursement claim.",
        );
      setMessage(
        t(
          action === "APPROVE"
            ? "Reimbursement claim approved."
            : "Reimbursement claim rejected.",
        ),
      );
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not update reimbursement claim.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function uploadReceipt(
    claim: Claim,
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get("file");
    if (!(file instanceof File) || !file.size) return;
    setBusy(true);
    setMessage("");
    try {
      const body = new FormData();
      body.append("file", file);
      const response = await apiFetch(
        `/hr/reimbursements/${claim.id}/receipts`,
        { method: "POST", body },
      );
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          result.detail || result.error || "Could not upload receipt.",
        );
      form.reset();
      setMessage(t("Receipt uploaded securely."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not upload receipt.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function downloadReceipt(claim: Claim, receipt: Receipt) {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(
        `/hr/reimbursements/${claim.id}/receipts/${receipt.id}/download`,
      );
      if (!response.ok) {
        const body = await response.json();
        throw new Error(
          body.detail || body.error || "Could not download receipt.",
        );
      }
      const objectUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = receipt.original_filename;
      link.click();
      URL.revokeObjectURL(objectUrl);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not download receipt.",
      );
    } finally {
      setBusy(false);
    }
  }

  const pending = claims.filter((claim) => claim.status === "PENDING").length;
  const approved = claims.filter((claim) => claim.status === "APPROVED").length;
  const rejected = claims.filter((claim) => claim.status === "REJECTED").length;
  const [filter, setFilter] = useState<"ALL" | Claim["status"]>("ALL");
  const [search, setSearch] = useState("");
  const visibleClaims = useMemo(
    () =>
      claims.filter((claim) => {
        const matchesStatus = filter === "ALL" || claim.status === filter;
        const query = search.trim().toLowerCase();
        const matchesSearch =
          !query ||
          [claim.employee_name, claim.category, claim.description].some(
            (value) => value.toLowerCase().includes(query),
          );
        return matchesStatus && matchesSearch;
      }),
    [claims, filter, search],
  );
  const filters = ["ALL", "PENDING", "APPROVED", "REJECTED"] as const;
  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <main className="w-full min-w-0 space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <header className="relative isolate overflow-hidden rounded-[26px] bg-[#123c31] px-5 py-6 text-white shadow-[0_14px_40px_rgba(15,55,43,0.13)] sm:px-7 sm:py-7">
        <div
          className="absolute -right-20 -top-32 -z-10 size-80 rounded-full border-[42px] border-white/[0.045]"
          aria-hidden="true"
        />
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.07] px-3 py-1.5 text-xs font-medium text-emerald-50">
              <Wallet size={14} />
              {t("People operations")}
            </div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-[2.1rem]">
              {t("Reimbursements")}
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-emerald-50/75">
              {t(
                "Submit expense claims, attach receipts, and keep reviews moving.",
              )}
            </p>
          </div>
          <div className="flex h-10 items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-3 text-sm text-emerald-50">
            <CalendarDays size={16} />
            {todayLabel}
          </div>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-4">
          {[
            { label: "Total claims", value: claims.length, icon: FileText },
            { label: "Pending review", value: pending, icon: CircleAlert },
            { label: "Approved", value: approved, icon: CheckCheck },
            { label: "Rejected", value: rejected, icon: ShieldAlert },
          ].map(({ label, value, icon: Icon }) => (
            <div
              key={label}
              className="flex items-center gap-3 bg-[#123c31]/90 px-3.5 py-3 sm:px-4"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/[0.08] text-emerald-100">
                <Icon size={17} />
              </span>
              <div>
                <p className="text-[11px] leading-4 text-emerald-50/65">
                  {t(label)}
                </p>
                <p className="mt-0.5 text-lg font-semibold leading-5">
                  {value}
                </p>
              </div>
            </div>
          ))}
        </div>
      </header>
      <WorkflowFeedback message={message} onRefresh={() => void load()} />
      {loading ? (
        <ContentSkeleton
          variant="cards"
          label={t("Loading reimbursement claims")}
        />
      ) : (
        <div className="space-y-5">
          <section className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(320px,0.8fr)]">
            <article className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_3px_16px_rgba(15,23,42,0.035)] sm:p-6">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-800">
                  <BadgeIndianRupee size={19} />
                </span>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-emerald-800">
                    {t("Expense report")}
                  </p>
                  <h2 className="mt-0.5 text-lg font-semibold text-slate-900">
                    {t("Submit a reimbursement claim")}
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {t(
                      "Add the expense details, then attach a receipt to the pending claim.",
                    )}
                  </p>
                </div>
              </div>
              <form
                onSubmit={(event) => void submit(event)}
                className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
              >
                <label className="text-xs font-semibold text-slate-600">
                  {t("Category")}
                  <select
                    className={field}
                    name="category"
                    required
                    defaultValue="TRAVEL"
                  >
                    {["TRAVEL", "MEALS", "LODGING", "SUPPLIES", "OTHER"].map(
                      (category) => (
                        <option key={category} value={category}>
                          {t(category)}
                        </option>
                      ),
                    )}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  {t("Expense date")}
                  <input
                    className={field}
                    type="date"
                    name="expense_date"
                    required
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  {t("Amount")}
                  <input
                    className={field}
                    type="number"
                    name="amount"
                    min="0.01"
                    step="0.01"
                    required
                    placeholder="0.00"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  {t("Currency")}
                  <input
                    className={field}
                    name="currency"
                    defaultValue="INR"
                    pattern="[A-Z]{3}"
                    maxLength={3}
                    required
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600 sm:col-span-2 xl:col-span-4">
                  {t("Description")}
                  <textarea
                    className={`${field} min-h-24 py-2`}
                    name="description"
                    maxLength={2000}
                    required
                    placeholder={t("What was the expense for?")}
                  />
                </label>
                <div className="sm:col-span-2 xl:col-span-4">
                  <button
                    disabled={busy}
                    className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#155a45] px-4 text-sm font-semibold text-white transition hover:bg-[#104a39] disabled:opacity-50"
                  >
                    <Send size={15} />
                    {busy ? t("Submitting…") : t("Submit claim")}
                  </button>
                </div>
              </form>
            </article>
            <aside className="rounded-2xl border border-[#e6dcc5] bg-[#faf7ef] p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-amber-800">
                  <ShieldAlert size={19} />
                </span>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-amber-800">
                    {t("Review process")}
                  </p>
                  <h2 className="mt-0.5 text-lg font-semibold text-slate-900">
                    {t("What happens next")}
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    {t(
                      "A claim decision records the review outcome. It does not create payroll or send a payment.",
                    )}
                  </p>
                </div>
              </div>
              <div className="mt-5 space-y-3">
                <div className="flex items-start gap-3 rounded-xl bg-white/80 p-3.5">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-800">
                    <FileText size={16} />
                  </span>
                  <p className="text-xs leading-5 text-slate-600">
                    {t("Provide a clear description and the expense date.")}
                  </p>
                </div>
                <div className="flex items-start gap-3 rounded-xl bg-white/80 p-3.5">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-800">
                    <Paperclip size={16} />
                  </span>
                  <p className="text-xs leading-5 text-slate-600">
                    {t(
                      "Receipts are stored privately and scanned before acceptance.",
                    )}
                  </p>
                </div>
                <div className="flex items-start gap-3 rounded-xl bg-white/80 p-3.5">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-800">
                    <Check size={16} />
                  </span>
                  <p className="text-xs leading-5 text-slate-600">
                    {t(
                      "Upload receipts while a claim is pending. PDF, JPG, PNG, or WEBP up to 10 MB.",
                    )}
                  </p>
                </div>
              </div>
            </aside>
          </section>

          <section
            aria-label={t("Reimbursement claims")}
            className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_3px_16px_rgba(15,23,42,0.035)]"
          >
            <div className="border-b border-slate-100 p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-emerald-800">
                    {t("Expense register")}
                  </p>
                  <h2 className="mt-0.5 text-lg font-semibold text-slate-900">
                    {t("Claims")}
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {t("Review claim details, receipts, and approval status.")}
                  </p>
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
                  {visibleClaims.length} {t("shown")}
                </span>
              </div>
              <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div
                  className="flex flex-wrap gap-1.5"
                  role="group"
                  aria-label={t("Filter claims by status")}
                >
                  {filters.map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setFilter(status)}
                      aria-pressed={filter === status}
                      className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${filter === status ? "bg-[#155a45] text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
                    >
                      <span>{t(status === "ALL" ? "All claims" : status)}</span>
                      <span
                        className={
                          filter === status
                            ? "text-emerald-100"
                            : "text-slate-400"
                        }
                      >
                        {status === "ALL"
                          ? claims.length
                          : status === "PENDING"
                            ? pending
                            : status === "APPROVED"
                              ? approved
                              : rejected}
                      </span>
                    </button>
                  ))}
                </div>
                <label className="relative block w-full lg:max-w-xs">
                  <span className="sr-only">{t("Search claims")}</span>
                  <Search
                    size={16}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder={t("Search employee, category, details")}
                    className={`${field} mt-0 pl-9`}
                  />
                </label>
              </div>
            </div>
            {visibleClaims.length ? (
              <div className="divide-y divide-slate-100">
                {visibleClaims.map((claim) => (
                  <article
                    key={claim.id}
                    className="grid gap-5 p-5 transition hover:bg-slate-50/40 lg:grid-cols-[minmax(0,1fr)_minmax(240px,0.38fr)] sm:p-6"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-slate-900">
                          {claim.employee_name}
                        </h3>
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                          {t(claim.category)}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${claim.status === "APPROVED" ? "bg-emerald-50 text-emerald-800" : claim.status === "REJECTED" ? "bg-rose-50 text-rose-800" : "bg-amber-50 text-amber-800"}`}
                        >
                          {t(claim.status)}
                        </span>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-500">
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarDays size={14} />
                          {new Date(
                            `${claim.expense_date.slice(0, 10)}T12:00:00`,
                          ).toLocaleDateString(undefined, {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </span>
                        <strong className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                          <BadgeIndianRupee
                            size={15}
                            className="text-emerald-700"
                          />
                          {formatAmount(claim.amount, claim.currency)}
                        </strong>
                      </div>
                      <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-600">
                        {claim.description}
                      </p>
                      {claim.receipts.length > 0 && (
                        <div className="mt-4">
                          <p className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                            <Paperclip size={14} />
                            {t("Receipts")} · {claim.receipts.length}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {claim.receipts.map((receipt) => (
                              <button
                                key={receipt.id}
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void downloadReceipt(claim, receipt)
                                }
                                className="inline-flex max-w-full items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-emerald-800 hover:border-emerald-200 hover:bg-emerald-50/40 disabled:opacity-50"
                              >
                                <FileText size={14} className="shrink-0" />
                                <span className="max-w-[220px] truncate underline">
                                  {receipt.original_filename}
                                </span>
                                <span className="shrink-0 text-slate-400">
                                  {(receipt.size_bytes / 1024).toFixed(0)} KB
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      {claim.can_upload_receipt && (
                        <form
                          onSubmit={(event) => void uploadReceipt(claim, event)}
                          className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-slate-200 bg-white p-3"
                        >
                          <input
                            aria-label={t("Receipt file")}
                            className="max-w-full text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-semibold"
                            type="file"
                            name="file"
                            accept=".pdf,.jpg,.jpeg,.png,.webp"
                            required
                          />
                          <button
                            disabled={busy}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 disabled:opacity-50"
                          >
                            <Upload size={13} />
                            {t("Upload receipt")}
                          </button>
                        </form>
                      )}
                    </div>
                    <div className="flex flex-wrap items-start justify-between gap-3 lg:flex-col lg:items-end lg:justify-between">
                      {claim.can_decide ? (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void decide(claim, "APPROVE")}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                          >
                            <Check size={14} />
                            {t("Approve")}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void decide(claim, "REJECT")}
                            className="min-h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          >
                            {t("Reject")}
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">
                          {claim.status === "PENDING"
                            ? t("Awaiting review")
                            : ""}
                        </span>
                      )}
                      <p className="text-[11px] text-slate-400">
                        {t(
                          "Approval records the decision only; it does not create a payroll item or payment.",
                        )}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="px-5 py-12 text-center sm:px-8">
                <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-slate-100 text-slate-500">
                  <Search size={20} />
                </span>
                <h3 className="mt-3 text-sm font-semibold text-slate-800">
                  {claims.length
                    ? t("No claims match these filters")
                    : t("No reimbursement claims yet.")}
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  {claims.length
                    ? t("Try another status or search term.")
                    : t(
                        "Submitted claims will appear here for tracking and review.",
                      )}
                </p>
              </div>
            )}
            <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/50 px-5 py-3 text-xs text-slate-500">
              <span>
                {t("Showing {value1} of {value2} claims", {
                  value1: visibleClaims.length,
                  value2: claims.length,
                })}
              </span>
              <span>
                {t("Receipts are private and scanned before acceptance.")}
              </span>
            </footer>
          </section>
        </div>
      )}
    </main>
  );
}
