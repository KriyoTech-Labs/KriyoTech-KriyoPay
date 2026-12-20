"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Workflow, CheckCircle2, FileText, ListChecks, Play, Plus } from "lucide-react";
import { hrField, hrButton, hrSecondary } from "@/components/hr-workspace";
import { HRPageOverview, HRPageTabs } from "@/components/hr-page-overview";
import { apiFetch } from "@/lib/api";
import { WorkflowRuns } from "./workflow-runs";

type Step = { name: string; node_type: string; task_type: string; action_type: string; condition_field?: string; condition_value?: string; true_target?: number | null };
type Draft = { id?: string; name: string; description: string; trigger_type: string; status?: string; editable?: boolean; nodes: Step[] };
type Choices = Record<"triggers" | "nodes" | "tasks" | "actions", Record<string, string>>;
const step = (type: string): Step => ({ name: type, node_type: type, task_type: "", action_type: "" });
const resetTargets = (nodes: Step[]) => nodes.map(node => ({ ...node, true_target: null }));

export default function WorkflowPage() {
  const [rows, setRows] = useState<Draft[]>([]);
  const [view, setView] = useState<"builder" | "runs">("builder");
  const [choices, setChoices] = useState<Choices | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const response = await apiFetch("/hr/workflows");
      if (!response.ok) throw new Error("Unable to load workflows.");
      const data = await response.json();
      setRows(data.workflows);
      setChoices(data.choices);
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to load workflows."); }
  }
  useEffect(() => { void load(); }, []);

  function updateStep(index: number, values: Partial<Step>) {
    if (draft) setDraft({ ...draft, nodes: draft.nodes.map((node, i) => i === index ? { ...node, ...values } : node) });
  }
  function move(index: number, offset: number) {
    if (!draft) return;
    const nodes = [...draft.nodes];
    [nodes[index], nodes[index + offset]] = [nodes[index + offset], nodes[index]];
    setDraft({ ...draft, nodes: resetTargets(nodes) });
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    setBusy(true);
    setError("");
    try {
      const response = await apiFetch(draft.id ? `/hr/workflows/${draft.id}` : "/hr/workflows", {
        method: draft.id ? "PATCH" : "POST",
        body: JSON.stringify({ name: draft.name, description: draft.description, trigger_type: draft.trigger_type, nodes: draft.nodes }),
      });
      if (!response.ok) throw new Error(JSON.stringify(await response.json()));
      setDraft(null);
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to save."); }
    finally { setBusy(false); }
  }

  return (
    <main className="w-full min-w-0 space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <HRPageOverview title="HR workflow builder" description="Design, publish and monitor HR workflows." metrics={[
        { label: "Workflows", value: rows.length, icon: Workflow },
        { label: "Active workflows", value: rows.filter(row => row.status === "active").length, icon: CheckCircle2 },
        { label: "Drafts", value: rows.filter(row => row.status === "draft").length, icon: FileText },
        { label: "Workflow steps", value: rows.reduce((sum, row) => sum + row.nodes.length, 0), icon: ListChecks },
      ]} />
      <HRPageTabs value={view} onChange={setView} items={[
        { id: "builder", label: "Workflow builder", icon: Workflow },
        { id: "runs", label: "Workflow runs", icon: Play },
      ]} />
      {error && <p role="alert" className="text-red-600">{error}</p>}
      {view === "builder" && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        {!draft ? <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="text-lg font-semibold text-slate-900">Workflow definitions</h2>
              <p className="text-sm text-slate-500">Manage drafts and published workflows.</p></div>
          <button className={hrButton} disabled={!choices} onClick={() => setDraft({
            name: "", description: "", trigger_type: Object.keys(choices?.triggers || {})[0] || "",
            nodes: [step("start"), step("end")],
          })}><Plus size={16} /> New draft</button>
          </div>
          {!rows.length && <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500">No workflows yet.</p>}
          {rows.map(row => <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <span>{row.name} · {row.status}</span>
            {row.editable && <button className={hrSecondary} onClick={() => setDraft(row)}>Edit</button>}
            {row.editable && row.id && <button className={hrSecondary} onClick={async () => {
              if (!window.confirm("Publish this workflow? Published workflows cannot be edited.")) return;
              try {
                const response = await apiFetch(`/hr/workflows/${row.id}/publish`, { method: "POST" });
                if (!response.ok) throw new Error(JSON.stringify(await response.json()));
                await load();
              } catch (err) { setError(err instanceof Error ? err.message : "Unable to publish."); }
            }}>Publish</button>}
          </div>)}
        </> : choices && <form className="space-y-4" onSubmit={save}>
          <label>Name<input className={hrField} required value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
          <label>Description<input className={hrField} value={draft.description} onChange={e => setDraft({ ...draft, description: e.target.value })} /></label>
          <label>Trigger<select className={hrField} value={draft.trigger_type} onChange={e => setDraft({ ...draft, trigger_type: e.target.value })}>
            {Object.entries(choices.triggers).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
          <h2 className="text-lg font-semibold">Steps</h2>
          {draft.nodes.map((node, index) => <div key={index} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <p className="font-semibold">Step {index + 1}</p>
            <input className={hrField} required aria-label="Step name" value={node.name} onChange={e => updateStep(index, { name: e.target.value })} />
            {index > 0 && index < draft.nodes.length - 1 && <>
              <select className={hrField} aria-label="Step type" value={node.node_type} onChange={e => updateStep(index, { node_type: e.target.value, task_type: "", action_type: "" })}>
                {Object.entries(choices.nodes).filter(([key]) => key === "condition" || key === "approval" || key === "task" || key === node.node_type).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
              {node.node_type === "condition" && <div className="space-y-2">
                <label>Input field<input className={hrField} required value={node.condition_field || ""} onChange={e => updateStep(index, { condition_field: e.target.value })} /></label>
                <label>Equals<input className={hrField} value={node.condition_value || ""} onChange={e => updateStep(index, { condition_value: e.target.value })} /></label>
                <label>When true, jump to<select className={hrField} required value={node.true_target ?? ""} onChange={e => updateStep(index, { true_target: Number(e.target.value) })}>
                  <option value="">Select later step</option>
                  {draft.nodes.map((target, i) => i > index + 1 && <option key={i} value={i}>{i + 1}. {target.name}</option>)}
                </select></label>
                <p className="text-xs text-slate-500">When false, execution continues to the next step.</p>
              </div>}
              {(node.node_type === "task" || node.node_type === "action") && <select className={hrField} aria-label="Operation"
                value={node.node_type === "task" ? node.task_type : node.action_type}
                onChange={e => updateStep(index, node.node_type === "task" ? { task_type: e.target.value } : { action_type: e.target.value })}>
                <option value="">Select operation</option>
                {Object.entries(node.node_type === "task" ? choices.tasks : choices.actions)
                  .filter(([key]) => node.node_type !== "task" || ["leave_request", "employee_notify", "onboarding_start", "offboarding_start"].includes(key))
                  .map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>}
              <div className="flex gap-2">
                <button type="button" className={hrSecondary} disabled={index === 1} onClick={() => move(index, -1)}>Up</button>
                <button type="button" className={hrSecondary} disabled={index === draft.nodes.length - 2} onClick={() => move(index, 1)}>Down</button>
                <button type="button" className={hrSecondary} onClick={() => setDraft({ ...draft, nodes: resetTargets(draft.nodes.filter((_, i) => i !== index)) })}>Remove</button>
              </div>
            </>}
          </div>)}
          <button type="button" className={hrSecondary} disabled={draft.nodes.length >= 50} onClick={() => {
            const nodes = [...draft.nodes]; nodes.splice(nodes.length - 1, 0, step("approval")); setDraft({ ...draft, nodes: resetTargets(nodes) });
          }}>Add step</button>
          <div className="flex gap-2">
            <button className={hrButton} disabled={busy}>Save draft</button>
            <button className={hrSecondary} type="button" onClick={() => setDraft(null)}>Cancel</button>
          </div>
        </form>}
      </section>}
      {view === "runs" && <WorkflowRuns workflows={rows.filter(row => row.status === "active" && row.id).map(row => ({ id: row.id!, name: row.name }))} />}
    </main>
  );
}
