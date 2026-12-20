"use client";

import { useEffect, useState } from "react";
import { Bot, BookOpen, Wrench, Activity, SlidersHorizontal, Play, LayoutDashboard, RefreshCw } from "lucide-react";
import { HRPageOverview, HRPageTabs } from "@/components/hr-page-overview";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";
import { ResourceManager } from "./resource-manager";
import { ExecutionManager } from "./execution-manager";

type Overview = {
  agents: { id: string; agent_name: string; description: string; execution_status: string; is_active: boolean }[];
  knowledge: { id: string; title: string; content_type: string; is_published: boolean }[];
  tools: { id: string; tool_name: string; tool_type: string; is_active: boolean }[];
  executions: { id: string; status: string; started_at: string; agent__agent_name: string }[];
};

export default function HRAIPage() {
  const { t } = useLanguage();
  const [view, setView] = useState<"overview" | "resources" | "executions">("overview");
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setError("");
    void (async () => {
      try {
        const response = await apiFetch("/hr/ai/overview");
        if (!response.ok) throw new Error("Unable to load AI overview.");
        const result = await response.json() as Overview;
        if (active) setData(result);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Unable to load AI overview.");
      }
    })();
    return () => { active = false; };
  }, [revision]);

  return (
    <main className="w-full min-w-0 space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <HRPageOverview title="HR AI overview" description="Review agents, knowledge entries, tools and recent activity." metrics={[
        { label: "Agents", value: data?.agents.length ?? 0, icon: Bot },
        { label: "Knowledge entries", value: data?.knowledge.length ?? 0, icon: BookOpen },
        { label: "Tools", value: data?.tools.length ?? 0, icon: Wrench },
        { label: "Recent executions", value: data?.executions.length ?? 0, icon: Activity },
      ]} action={<button type="button" onClick={() => setRevision(v => v + 1)} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700"><RefreshCw size={16} />{t("Refresh")}</button>} />
      <HRPageTabs value={view} onChange={setView} items={[
        { id: "overview", label: "Overview", icon: LayoutDashboard },
        { id: "resources", label: "Manage resources", icon: SlidersHorizontal },
        { id: "executions", label: "Executions", icon: Play },
      ]} />
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {view === "overview" && (error ? null : !data ? <p>{t("Loading overview…")}</p> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {[
            { title: "Agents", rows: data.agents.map(a => [a.agent_name, a.is_active ? a.execution_status : "Inactive"]) },
            { title: "Knowledge", rows: data.knowledge.map(k => [k.title, k.is_published ? "Published" : "Draft"]) },
            { title: "Tools", rows: data.tools.map(t => [t.tool_name, t.is_active ? t.tool_type : "Inactive"]) },
            { title: "Recent executions", rows: data.executions.map(e => [e.agent__agent_name, `${e.status} · ${new Date(e.started_at).toLocaleString()}`]) },
          ].map(section => (
            <section key={section.title} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <h2 className="mb-3 text-lg font-semibold text-slate-900">{t(section.title)}</h2>
              {section.rows.length ? section.rows.map(([name, status], index) => (
                <div key={index} className="flex flex-wrap justify-between gap-3 border-t border-slate-100 py-3 text-sm">
                  <span className="font-medium text-slate-800">{name}</span><span className="text-slate-500">{status}</span>
                </div>
              )) : <p className="text-sm text-slate-500">No entries yet.</p>}
            </section>
          ))}
        </div>
      ))}
      {view === "resources" && <ResourceManager onChange={() => setRevision(value => value + 1)} />}
      {view === "executions" && <ExecutionManager agents={data?.agents || []} />}
    </main>
  );
}
