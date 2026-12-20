"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  FileCheck2,
  FileText,
  IndianRupee,
  Search,
  ShieldCheck,
} from "lucide-react";
import {
  HRPanelHeading,
  hrField as field,
  hrCard,
  hrButton,
  hrSecondary,
} from "@/components/hr-workspace";
import { HRPageOverview, HRPageTabs } from "@/components/hr-page-overview";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Declaration = {
  id: string;
  employee_id: string;
  employee_name: string;
  financial_year: number;
  category: string;
  declared_amount: string;
  approved_amount: string | null;
  has_proof: boolean;
  status: string;
  review_note: string;
  can_edit: boolean;
  can_review: boolean;
};

export default function HRTaxDeclarationsPage() {
  const { t } = useLanguage();
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);
  const [declarations, setDeclarations] = useState<Declaration[]>([]);
  const [view, setView] = useState<"records" | "create">("records");
  const [canCreate, setCanCreate] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState<Declaration | null>(null);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [reviewing, setReviewing] = useState<Declaration | null>(null);
  const [approvedAmount, setApprovedAmount] = useState("");
  const [reviewNote, setReviewNote] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiFetch(
        `/hr/tax-declarations?financial_year=${year}`,
      );
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not load tax declarations.",
        );
      setDeclarations(body.results);
      setCanCreate(body.can_create);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not load tax declarations.",
      );
    } finally {
      setLoading(false);
    }
  }, [year]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveDeclaration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true);
    setMessage("");
    try {
      const payload = {
        financial_year: Number(values.get("financial_year")),
        category: values.get("category"),
        declared_amount: values.get("declared_amount"),
      };
      const response = await apiFetch(
        editing ? `/hr/tax-declarations/${editing.id}` : "/hr/tax-declarations",
        { method: editing ? "PUT" : "POST", body: JSON.stringify(payload) },
      );
      const record = await response.json();
      if (!response.ok)
        throw new Error(
          record.detail || record.error || "Could not save declaration.",
        );
      if (proofFile) {
        const data = new FormData();
        data.append("file", proofFile);
        const proofResponse = await apiFetch(
          `/hr/tax-declarations/${record.id}/proof`,
          { method: "POST", body: data },
        );
        const proofBody = await proofResponse.json();
        if (!proofResponse.ok)
          throw new Error(
            proofBody.detail ||
              proofBody.error ||
              "Draft saved, but proof upload failed.",
          );
      }
      form.reset();
      setEditing(null);
      setProofFile(null);
      setView("records");
      setMessage(t("Declaration draft saved."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not save declaration.",
      );
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function act(endpoint: string, payload?: object, method = "POST") {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(endpoint, {
        method,
        ...(payload ? { body: JSON.stringify(payload) } : {}),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not update declaration.",
        );
      setReviewing(null);
      setEditing(null);
      setProofFile(null);
      setMessage(t("Declaration updated."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not update declaration.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function downloadProof(declaration: Declaration) {
    try {
      const response = await apiFetch(
        `/hr/tax-declarations/${declaration.id}/proof/download`,
      );
      if (!response.ok)
        throw new Error("Could not download declaration proof.");
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "tax-declaration-proof";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not download declaration proof.",
      );
    }
  }

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const visible = declarations.filter(
    (row) =>
      (status === "ALL" || row.status === status) &&
      (row.employee_name + " " + row.category)
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );

  return (
    <main className="w-full min-w-0 space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <HRPageOverview
        title="Tax declarations"
        description="Submit and review declared amounts and supporting proof. Reviewed declarations do not change payroll or calculate tax."
        metrics={[
          {
            label: "Total declarations",
            value: declarations.length,
            icon: FileText,
          },
          {
            label: "Awaiting review",
            value: declarations.filter((row) => row.status === "SUBMITTED")
              .length,
            icon: ShieldCheck,
          },
          {
            label: "Approved",
            value: declarations.filter((row) => row.status === "APPROVED")
              .length,
            icon: FileCheck2,
          },
        ]}
      />
      {message && (
        <WorkflowFeedback message={message} onRefresh={() => void load()} />
      )}
      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200/80 bg-white p-4">
        <label className="text-xs font-semibold text-slate-600">
          {t("Financial year starting")}
          <input
            type="number"
            min={2000}
            max={2200}
            value={year}
            onChange={(event) => setYear(Number(event.target.value))}
            className={field + " max-w-36"}
          />
        </label>
      </div>
      <HRPageTabs value={view} onChange={(next) => { setView(next); setEditing(null); setProofFile(null); }} items={[
        { id: "records", label: "Declaration records", icon: FileText },
        ...(canCreate ? [{ id: "create" as const, label: "New declaration", icon: IndianRupee }] : []),
      ]} />
      {loading ? (
        <ContentSkeleton
          variant="cards"
          label={t("Loading tax declarations")}
        />
      ) : (
        <div
          className="grid gap-5"
        >
          {canCreate && view === "create" && (
            <section className={hrCard}>
              <HRPanelHeading
                title={editing ? "Edit declaration" : "New declaration"}
                description="Save a draft before submitting it for review."
                icon={IndianRupee}
              />
              <form
                key={editing?.id || "new"}
                onSubmit={(event) => void saveDeclaration(event)}
                className="mt-5 grid gap-4"
              >
                <label className="text-xs font-semibold text-slate-600">
                  {t("Declaration category")}
                  <input
                    name="category"
                    required
                    minLength={2}
                    maxLength={120}
                    defaultValue={editing?.category || ""}
                    className={field}
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  {t("Declared amount (INR)")}
                  <input
                    name="declared_amount"
                    type="number"
                    required
                    min="0.01"
                    max="9999999999.99"
                    step="0.01"
                    defaultValue={editing?.declared_amount || ""}
                    className={field}
                  />
                </label>
                <input name="financial_year" type="hidden" value={year} />
                <label className="text-xs font-semibold text-slate-600">
                  {t("Supporting proof (optional before submission)")}
                  <input
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.txt"
                    onChange={(event) =>
                      setProofFile(event.target.files?.[0] || null)
                    }
                    className={field + " py-2"}
                  />
                </label>
                <p className="rounded-xl bg-emerald-50/60 p-3 text-xs leading-5 text-slate-600">
                  {t(
                    "Proof uploads are private, limited to 10 MB, and require a clean malware scan. HR approval requires proof.",
                  )}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button disabled={busy} className={hrButton}>
                    {t("Save draft")}
                  </button>
                  {editing && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(null);
                        setProofFile(null);
                        setView("records");
                      }}
                      className={hrSecondary}
                    >
                      {t("Cancel")}
                    </button>
                  )}
                </div>
              </form>
            </section>
          )}
          {view === "records" && <section className={hrCard}>
            <HRPanelHeading
              title="Declaration records"
              description="Review declarations for the selected financial year."
              icon={FileText}
            />
            <div className="mt-5 flex flex-wrap gap-2">
              <label className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-200 px-3 text-slate-500">
                <Search size={16} />
                <input
                  aria-label={t("Search declarations")}
                  placeholder={t("Search declarations")}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                />
              </label>
              <select
                aria-label={t("Filter by status")}
                value={status}
                onChange={(event) => setStatus(event.target.value)}
                className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm"
              >
                {["ALL", "DRAFT", "SUBMITTED", "APPROVED", "REJECTED"].map(
                  (value) => (
                    <option key={value} value={value}>
                      {t(value)}
                    </option>
                  ),
                )}
              </select>
            </div>
            <div className="mt-4 space-y-3">
              {visible.map((row) => (
                <article
                  key={row.id}
                  className="rounded-xl border border-slate-200/70 bg-slate-50/50 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-slate-900">
                        {row.employee_name}
                      </h3>
                      <p className="mt-1 text-sm text-slate-600">
                        {row.category}
                      </p>
                    </div>
                    <span
                      className={
                        row.status === "APPROVED"
                          ? "rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800"
                          : "rounded-full bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-800"
                      }
                    >
                      {t(row.status)}
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-white p-3">
                    <div>
                      <p className="text-xs text-slate-500">
                        {t("Declared amount (INR)")}
                      </p>
                      <p className="mt-1 font-semibold text-slate-800">
                        {Number(row.declared_amount).toLocaleString("en-IN")}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">
                        {t("Approved (INR)")}
                      </p>
                      <p className="mt-1 font-semibold text-slate-800">
                        {row.approved_amount == null
                          ? "—"
                          : Number(row.approved_amount).toLocaleString("en-IN")}
                      </p>
                    </div>
                  </div>
                  {row.review_note && (
                    <p className="mt-2 text-sm text-slate-600">
                      {row.review_note}
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {row.has_proof && (
                      <button
                        type="button"
                        onClick={() => void downloadProof(row)}
                        className={hrSecondary}
                      >
                        {t("Download proof")}
                      </button>
                    )}
                    {row.can_edit && (
                      <button
                        type="button"
                        onClick={() => {
                          setView("create");
                          setEditing(row);
                          setProofFile(null);
                        }}
                        className={hrSecondary}
                      >
                        {t("Edit")}
                      </button>
                    )}
                    {row.can_edit && row.status === "DRAFT" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void act("/hr/tax-declarations/" + row.id + "/submit")
                        }
                        className={hrSecondary}
                      >
                        {t("Submit for review")}
                      </button>
                    )}
                    {row.can_review && (
                      <button
                        type="button"
                        onClick={() => {
                          setReviewing(row);
                          setApprovedAmount(row.declared_amount);
                          setReviewNote("");
                        }}
                        className={hrSecondary}
                      >
                        {t("Review")}
                      </button>
                    )}
                  </div>
                </article>
              ))}
              {!visible.length && (
                <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500">
                  {t("No declarations found for this year.")}
                </p>
              )}
            </div>
          </section>}
          {reviewing && view === "records" && (
            <section className={hrCard + " xl:col-span-2"}>
              <HRPanelHeading
                title="Review declaration"
                description={
                  reviewing.employee_name + " · " + reviewing.category
                }
                icon={ShieldCheck}
              />
              <p className="mt-3 text-sm text-slate-600">
                {t("Declared amount (INR)")} · {reviewing.declared_amount}
              </p>
              {reviewing.has_proof ? (
                <button
                  type="button"
                  onClick={() => void downloadProof(reviewing)}
                  className={hrSecondary + " mt-3"}
                >
                  {t("Download supporting proof")}
                </button>
              ) : (
                <p className="mt-3 text-sm text-amber-700">
                  {t(
                    "Proof is required before approval. You can reject this declaration and request proof.",
                  )}
                </p>
              )}
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold text-slate-600">
                  {t("Approved amount (INR)")}
                  <input
                    type="number"
                    min="0"
                    max={reviewing.declared_amount}
                    step="0.01"
                    value={approvedAmount}
                    onChange={(event) => setApprovedAmount(event.target.value)}
                    className={field}
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                  {t("Review note")}
                  <textarea
                    required
                    minLength={2}
                    maxLength={1000}
                    value={reviewNote}
                    onChange={(event) => setReviewNote(event.target.value)}
                    rows={3}
                    className={field + " py-2"}
                  />
                </label>
                <div className="flex flex-wrap gap-2 sm:col-span-2">
                  <button
                    type="button"
                    disabled={
                      busy || !reviewNote.trim() || !reviewing.has_proof
                    }
                    onClick={() =>
                      void act(
                        "/hr/tax-declarations/" + reviewing.id + "/review",
                        {
                          approve: true,
                          approved_amount: approvedAmount,
                          note: reviewNote,
                        },
                      )
                    }
                    className={hrButton}
                  >
                    {t("Approve")}
                  </button>
                  <button
                    type="button"
                    disabled={busy || !reviewNote.trim()}
                    onClick={() =>
                      void act(
                        "/hr/tax-declarations/" + reviewing.id + "/review",
                        { approve: false, note: reviewNote },
                      )
                    }
                    className={hrSecondary}
                  >
                    {t("Reject")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setReviewing(null)}
                    className={hrSecondary}
                  >
                    {t("Cancel")}
                  </button>
                </div>
              </div>
            </section>
          )}
        </div>
      )}
    </main>
  );
}
