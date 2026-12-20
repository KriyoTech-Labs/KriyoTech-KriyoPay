"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ClipboardList, FileJson, FileText, Search } from "lucide-react";
import {
  HRPanelHeading,
  hrField as field,
  hrCard,
  hrButton,
} from "@/components/hr-workspace";
import { HRPageOverview, HRPageTabs } from "@/components/hr-page-overview";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type FormTemplate = {
  id: string;
  name: string;
  description: string;
  schema_json: string;
  is_active: boolean;
  created_at: string;
};

export default function HRFormsPage() {
  const { t } = useLanguage();
  const [forms, setForms] = useState<FormTemplate[]>([]);
  const [view, setView] = useState<"records" | "new">("records");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiFetch("/hr/forms");
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not load HR forms.",
        );
      setForms(body);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not load HR forms.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function createForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setMessage("");
    try {
      const values = new FormData(form);
      const response = await apiFetch("/hr/forms", {
        method: "POST",
        body: JSON.stringify(Object.fromEntries(values.entries())),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.detail || body.error || "Could not create form.");
      form.reset();
      setMessage(t("Form template created."));
      setView("records");
      setSearch("");
      setActiveOnly(false);
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not create form.",
      );
    } finally {
      setBusy(false);
    }
  }

  const [search, setSearch] = useState("");
  const [activeOnly, setActiveOnly] = useState(false);
  const visible = forms.filter(
    (item) =>
      (!activeOnly || item.is_active) &&
      (item.name + " " + item.description)
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );

  return (
    <main className="w-full min-w-0 space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <HRPageOverview
        title="HR forms"
        description="Organize workspace form templates and their field definitions."
        metrics={[
          {
            label: "Total templates",
            value: forms.length,
            icon: ClipboardList,
          },
          {
            label: "Active templates",
            value: forms.filter((item) => item.is_active).length,
            icon: FileText,
          },
          {
            label: "Inactive templates",
            value: forms.filter((item) => !item.is_active).length,
            icon: FileJson,
          },
        ]}
        action={<button type="button" className={hrButton} onClick={() => setView("new")}>{t("Create template")}</button>}
      />
      <HRPageTabs value={view} onChange={setView} items={[
        { id: "records", label: "Form templates", icon: ClipboardList },
        { id: "new", label: "Create template", icon: FileJson },
      ]} />
      {message && (
        <WorkflowFeedback message={message} onRefresh={() => void load()} />
      )}
      {loading ? (
        <ContentSkeleton variant="cards" label={t("Loading forms")} />
      ) : (
        <div className="space-y-5">
          {view === "records" && <section className={hrCard}>
            <HRPanelHeading
              title="Form templates"
              description="Browse templates and inspect their field schemas."
              icon={ClipboardList}
            />
            <div className="mt-5 flex flex-wrap gap-2">
              <label className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-200 px-3 text-slate-500">
                <Search size={16} />
                <input
                  aria-label={t("Search templates")}
                  placeholder={t("Search templates")}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                />
              </label>
              <label className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-600">
                <input
                  type="checkbox"
                  checked={activeOnly}
                  onChange={(event) => setActiveOnly(event.target.checked)}
                  className="accent-emerald-700"
                />
                {t("Active only")}
              </label>
            </div>
            <div className="mt-4 space-y-3">
              {visible.map((item) => (
                <article
                  key={item.id}
                  className="rounded-xl border border-slate-200/70 bg-slate-50/50 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="font-semibold text-slate-900">
                      {item.name}
                    </h3>
                    <span
                      className={
                        item.is_active
                          ? "rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800"
                          : "rounded-full bg-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600"
                      }
                    >
                      {t(item.is_active ? "Active" : "Inactive")}
                    </span>
                  </div>
                  {item.description && (
                    <p className="mt-2 text-sm text-slate-600">
                      {item.description}
                    </p>
                  )}
                  <details className="mt-3">
                    <summary className="cursor-pointer text-xs font-semibold text-emerald-800">
                      {t("View field schema")}
                    </summary>
                    <pre className="mt-2 overflow-x-auto rounded-lg bg-white p-3 text-xs">
                      {item.schema_json}
                    </pre>
                  </details>
                </article>
              ))}
              {!visible.length && (
                <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500">
                  {t("No form templates found.")}
                </p>
              )}
            </div>
          </section>}
          {view === "new" && <section className={hrCard + " max-w-2xl"}>
            <HRPanelHeading
              title="Create form template (HR)"
              description="Define a template for your workspace."
              icon={FileJson}
            />
            <p className="mt-4 rounded-xl bg-emerald-50/60 p-3 text-xs leading-5 text-slate-600">
              {t(
                "Schema JSON is configuration only. Do not place employee responses or personal data here. The API permits creation only for workspace HR and owners.",
              )}
            </p>
            <form
              onSubmit={(event) => void createForm(event)}
              className="mt-4 grid gap-4"
            >
              <label className="text-xs font-semibold text-slate-600">
                {t("Form name")}
                <input
                  name="name"
                  required
                  minLength={2}
                  maxLength={120}
                  className={field}
                />
              </label>
              <label className="text-xs font-semibold text-slate-600">
                {t("Description")}
                <textarea
                  name="description"
                  maxLength={1000}
                  rows={2}
                  className={field + " py-2"}
                />
              </label>
              <label className="text-xs font-semibold text-slate-600">
                {t("Field schema (JSON)")}
                <textarea
                  name="schema_json"
                  required
                  maxLength={5000}
                  minLength={2}
                  defaultValue="[]"
                  rows={8}
                  className={field + " font-mono text-xs py-2"}
                />
              </label>
              <button
                disabled={busy}
                className={hrButton + " justify-self-start"}
              >
                {t("Save template")}
              </button>
            </form>
          </section>}
        </div>
      )}
    </main>
  );
}
