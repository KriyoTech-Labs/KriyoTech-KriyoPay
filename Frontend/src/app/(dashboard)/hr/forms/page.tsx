"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { EnterpriseHeading } from "@/components/enterprise-page";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type FormTemplate = { id: string; name: string; description: string; schema_json: string; is_active: boolean; created_at: string };
const field = "mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm";

export default function HRFormsPage() {
  const { t } = useLanguage();
  const [forms, setForms] = useState<FormTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiFetch("/hr/forms");
      const body = await response.json();
      if (!response.ok) throw new Error(body.detail || body.error || "Could not load HR forms.");
      setForms(body);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not load HR forms."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function createForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget;
    setBusy(true); setMessage("");
    try {
      const values = new FormData(form);
      const response = await apiFetch("/hr/forms", { method: "POST", body: JSON.stringify(Object.fromEntries(values.entries())) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.detail || body.error || "Could not create form.");
      form.reset(); setMessage(t("Form template created.")); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not create form."); }
    finally { setBusy(false); }
  }

  return <main className="w-full min-w-0 px-5 py-8 md:px-8">
    <EnterpriseHeading title={t("HR forms")} description={t("Review workspace form templates. HR owners can define field schemas; form submissions are not enabled in this slice.")} />
    {message && <div className="mt-4"><WorkflowFeedback message={message} onRefresh={() => void load()} /></div>}
    {loading ? <div className="mt-5"><ContentSkeleton variant="table" label={t("Loading forms")}/></div> : <div className="mt-5 grid gap-5 xl:grid-cols-2">
      <section className="rounded-xl border border-line bg-white p-5 shadow-card">
        <h2 className="text-base font-bold">{t("Form templates")}</h2>
        {forms.length === 0 ? <p className="py-5 text-sm text-slate-500">{t("No form templates found.")}</p> : <ul className="mt-3 divide-y divide-line">{forms.map(item => <li key={item.id} className="py-3 text-sm"><div className="flex items-start justify-between gap-3"><span><strong>{item.name}</strong>{item.description && <span className="mt-1 block text-slate-600">{item.description}</span>}</span><span className="rounded-full bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-800">{t(item.is_active ? "Active" : "Inactive")}</span></div><details className="mt-2"><summary className="cursor-pointer text-xs font-semibold text-slate-600">{t("View field schema")}</summary><pre className="mt-2 overflow-x-auto rounded-md bg-slate-50 p-3 text-xs">{item.schema_json}</pre></details></li>)}</ul>}
      </section>
      <section className="rounded-xl border border-line bg-white p-5 shadow-card">
        <h2 className="text-base font-bold">{t("Create form template (HR)")}</h2>
        <p className="mt-1 text-xs text-slate-500">{t("Schema JSON is configuration only. Do not place employee responses or personal data here. The API permits creation only for workspace HR and owners.")}</p>
        <form onSubmit={event => void createForm(event)} className="mt-4 grid gap-3">
          <label className="text-xs font-semibold text-slate-600">{t("Form name")}<input name="name" required minLength={2} maxLength={120} className={field}/></label>
          <label className="text-xs font-semibold text-slate-600">{t("Description")}<textarea name="description" maxLength={1000} rows={2} className={`${field} py-2`}/></label>
          <label className="text-xs font-semibold text-slate-600">{t("Field schema (JSON)")}<textarea name="schema_json" required maxLength={5000} minLength={2} defaultValue="[]" rows={8} className={`${field} font-mono text-xs py-2`}/></label>
          <button disabled={busy} className="min-h-10 rounded-lg bg-forest px-4 text-sm font-semibold text-white disabled:opacity-50">{t("Save template")}</button>
        </form>
      </section>
    </div>}
  </main>;
}
