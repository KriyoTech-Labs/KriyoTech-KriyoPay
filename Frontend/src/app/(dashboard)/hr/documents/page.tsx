"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, FileText, FolderLock, Search, Upload } from "lucide-react";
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

type Employee = { id: string; full_name: string; status: string };
type Document = {
  id: string;
  employee: string;
  employee_name: string;
  document_type: string;
  original_filename: string;
  size_bytes: number;
  created_at: string;
};
type Directory = { results: Employee[] };

export default function HRDocumentsPage() {
  const { t } = useLanguage();
  const [rows, setRows] = useState<Document[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [view, setView] = useState<"records" | "upload">("records");
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [docs, profile] = await Promise.all([
        apiFetch("/hr/documents"),
        apiFetch("/auth/me"),
      ]);
      const data = await docs.json();
      if (!docs.ok)
        throw new Error(
          data.detail || data.error || "Could not load employee documents.",
        );
      setRows(data);
      if (profile.ok) {
        const user = await profile.json();
        const manager = ["OWNER", "HR"].includes(user.role);
        setCanManage(manager);
        if (manager) {
          const directoryResponse = await apiFetch(
            "/hr/employees?page_size=100",
          );
          if (directoryResponse.ok) {
            const directory: Directory = await directoryResponse.json();
            setEmployees(
              directory.results.filter((row) => row.status === "ACTIVE"),
            );
          }
        }
      }
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not load employee documents.",
      );
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function upload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = new FormData(form);
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/documents", {
        method: "POST",
        body,
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          data.detail || data.error || "Could not upload document.",
        );
      form.reset();
      setView("records");
      setMessage(t("Document uploaded privately."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not upload document.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function download(row: Document) {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(`/hr/documents/${row.id}/download`);
      if (!response.ok) {
        const data = await response.json();
        throw new Error(
          data.detail || data.error || "Could not download document.",
        );
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = row.original_filename;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not download document.",
      );
    } finally {
      setBusy(false);
    }
  }

  const [search, setSearch] = useState("");
  const visible = rows.filter((row) =>
    [row.employee_name, row.document_type, row.original_filename].some(
      (value) => value.toLowerCase().includes(search.trim().toLowerCase()),
    ),
  );

  return (
    <main className="w-full min-w-0 space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <HRPageOverview
        title="Employee documents"
        description="Store and access documents through private, workspace-authorized downloads."
        metrics={[
          { label: "Documents", value: rows.length, icon: FileText },
          {
            label: "Employees",
            value: new Set(rows.map((row) => row.employee)).size,
            icon: FolderLock,
          },
          {
            label: "Document types",
            value: new Set(rows.map((row) => row.document_type)).size,
            icon: FileText,
          },
        ]}
      />
      {message && (
        <WorkflowFeedback message={message} onRefresh={() => void load()} />
      )}
      <HRPageTabs value={view} onChange={setView} items={[
        { id: "records", label: "Document records", icon: FolderLock },
        { id: "upload", label: "Upload document", icon: Upload },
      ]} />
      <div className="grid gap-5">
        {view === "upload" && <section className={hrCard}>
          <HRPanelHeading
            title="Upload document"
            description="PDF, JPG, PNG, WEBP or TXT. Maximum 10 MB."
            icon={Upload}
          />
          <p className="mt-4 rounded-xl bg-emerald-50/60 p-3 text-xs leading-5 text-slate-600">
            {t("Downloads require an authenticated HR workspace session.")}
          </p>
          <form onSubmit={upload} className="mt-5 grid gap-4">
            {canManage && (
              <label className="text-xs font-semibold text-slate-600">
                {t("Employee")}
                <select
                  className={field}
                  name="employee_id"
                  required
                  defaultValue=""
                >
                  <option value="" disabled>
                    {t("Select employee")}
                  </option>
                  {employees.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.full_name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="text-xs font-semibold text-slate-600">
              {t("Document type")}
              <input
                className={field}
                name="document_type"
                required
                minLength={2}
                maxLength={80}
                placeholder={t("For example: identity document")}
              />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              {t("File")}
              <input
                className={field + " py-2"}
                type="file"
                name="file"
                required
                accept=".pdf,.jpg,.jpeg,.png,.webp,.txt"
              />
            </label>
            <button
              className={hrButton + " justify-self-start"}
              disabled={busy}
            >
              <Upload size={16} />
              {busy ? t("Working…") : t("Upload privately")}
            </button>
          </form>
        </section>}
        {view === "records" && <section className={hrCard}>
          <HRPanelHeading
            title="Available documents"
            description="Search and download authorized employee documents."
            icon={FolderLock}
          />
          <label className="mt-5 flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 px-3 text-slate-500">
            <Search size={16} />
            <input
              aria-label={t("Search documents")}
              placeholder={t("Search documents")}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            />
          </label>
          {loading ? (
            <ContentSkeleton variant="cards" />
          ) : (
            <div className="mt-4 space-y-3">
              {visible.map((row) => (
                <article
                  key={row.id}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200/70 bg-slate-50/50 p-4"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-800">
                      <FileText size={17} />
                    </span>
                    <div className="min-w-0">
                      <h3 className="font-semibold text-slate-900">
                        {row.document_type}
                      </h3>
                      <p className="mt-1 break-all text-sm text-slate-600">
                        {row.original_filename}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {canManage ? row.employee_name + " · " : ""}
                        {Math.ceil(row.size_bytes / 1024)} KB ·{" "}
                        {new Date(row.created_at).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    className={hrSecondary}
                    disabled={busy}
                    onClick={() => void download(row)}
                  >
                    <Download size={14} />
                    {t("Download")}
                  </button>
                </article>
              ))}
              {!visible.length && (
                <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500">
                  {t("No employee documents found.")}
                </p>
              )}
            </div>
          )}
        </section>}
      </div>
    </main>
  );
}
