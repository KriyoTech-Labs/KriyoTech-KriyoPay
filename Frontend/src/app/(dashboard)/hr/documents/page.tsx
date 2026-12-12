"use client";

import { useCallback, useEffect, useState } from "react";
import { EnterpriseHeading } from "@/components/enterprise-page";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Employee = { id: string; full_name: string; status: string };
type Document = { id: string; employee: string; employee_name: string; document_type: string; original_filename: string; size_bytes: number; created_at: string };
type Directory = { results: Employee[] };
const field = "mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm";

export default function HRDocumentsPage() {
  const { t } = useLanguage();
  const [rows, setRows] = useState<Document[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [docs, profile] = await Promise.all([apiFetch("/hr/documents"), apiFetch("/auth/me")]);
      const data = await docs.json(); if (!docs.ok) throw new Error(data.detail || data.error || "Could not load employee documents.");
      setRows(data);
      if (profile.ok) {
        const user = await profile.json(); const manager = ["OWNER", "HR"].includes(user.role); setCanManage(manager);
        if (manager) { const directoryResponse = await apiFetch("/hr/employees?page_size=100"); if (directoryResponse.ok) { const directory: Directory = await directoryResponse.json(); setEmployees(directory.results.filter(row => row.status === "ACTIVE")); } }
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not load employee documents."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function upload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const body = new FormData(form); setBusy(true); setMessage("");
    try { const response = await apiFetch("/hr/documents", { method: "POST", body }); const data = await response.json(); if (!response.ok) throw new Error(data.detail || data.error || "Could not upload document."); form.reset(); setMessage(t("Document uploaded privately.")); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not upload document."); }
    finally { setBusy(false); }
  }

  async function download(row: Document) {
    setBusy(true); setMessage("");
    try { const response = await apiFetch(`/hr/documents/${row.id}/download`); if (!response.ok) { const data = await response.json(); throw new Error(data.detail || data.error || "Could not download document."); } const blob = await response.blob(); const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = row.original_filename; anchor.click(); URL.revokeObjectURL(url); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not download document."); }
    finally { setBusy(false); }
  }

  return <div className="space-y-6">
    <EnterpriseHeading eyebrow={t("People & HR")} title={t("Employee documents")} description={t("Store and access employee documents through private, workspace-authorized downloads.")} />
    <WorkflowFeedback message={message} />
    <section className="rounded-xl border border-line bg-white p-5"><h2 className="font-semibold">{t("Upload document")}</h2><p className="mt-1 text-xs text-slate-500">{t("PDF, JPG, PNG, WEBP, or TXT. Maximum 10 MB. Downloads require an authenticated HR workspace session.")}</p>
      <form onSubmit={upload} className="mt-4 grid gap-3 md:grid-cols-3">
        {canManage && <label className="text-sm">{t("Employee")}<select className={field} name="employee_id" required defaultValue=""><option value="" disabled>{t("Select employee")}</option>{employees.map(row => <option key={row.id} value={row.id}>{row.full_name}</option>)}</select></label>}
        <label className="text-sm">{t("Document type")}<input className={field} name="document_type" required minLength={2} maxLength={80} placeholder={t("For example: identity document")} /></label>
        <label className="text-sm">{t("File")}<input className={field} type="file" name="file" required accept=".pdf,.jpg,.jpeg,.png,.webp,.txt" /></label>
        <button className="min-h-10 rounded-lg bg-forest px-4 text-sm font-semibold text-white disabled:opacity-50 md:col-span-3 md:justify-self-start" disabled={busy}>{busy ? t("Working…") : t("Upload privately")}</button>
      </form>
    </section>
    <section className="overflow-hidden rounded-xl border border-line bg-white"><h2 className="border-b border-line px-5 py-4 font-semibold">{t("Available documents")}</h2>{loading ? <ContentSkeleton /> : rows.length ? <div className="divide-y divide-line">{rows.map(row => <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><div><p className="font-medium">{row.document_type}</p><p className="mt-1 text-xs text-slate-500">{canManage ? `${row.employee_name} · ` : ""}{row.original_filename} · {Math.ceil(row.size_bytes / 1024)} KB</p></div><button className="rounded-lg border border-line px-3 py-2 text-sm font-semibold disabled:opacity-50" disabled={busy} onClick={() => void download(row)}>{t("Download")}</button></div>)}</div> : <p className="p-8 text-center text-sm text-slate-500">{t("No employee documents found.")}</p>}</section>
  </div>;
}
