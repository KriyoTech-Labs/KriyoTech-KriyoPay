"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { apiFetch } from "@/lib/api";
import { hrField, hrButton, hrSecondary } from "@/components/hr-workspace";

type Run = {
  id: string; workflow_id: string; status: string; current_step: string; started_at: string;
  logs: { node__name: string; status: string; error_message: string }[];
};

export function WorkflowRuns({ workflows }: { workflows: { id: string; name: string }[] }) {
  const [runs, setRuns] = useState<Run[]>([]);
  const [workflow, setWorkflow] = useState("");
  const [input, setInput] = useState("{}");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const response = await apiFetch("/hr/workflows/runs");
    if (!response.ok) throw new Error("Unable to load workflow runs.");
    setRuns(await response.json());
  }, []);
  useEffect(() => { void load().catch(err => setError(String(err.message || err))); }, [load]);

  async function send(path: string, body: object) {
    setBusy(true);
    setError("");
    try {
      const response = await apiFetch(path, { method: "POST", body: JSON.stringify(body) });
      if (!response.ok) throw new Error(JSON.stringify(await response.json()));
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Workflow request failed."); }
    finally { setBusy(false); }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    try {
      const parsed = JSON.parse(input);
      if (!parsed || Array.isArray(parsed) || typeof parsed !== "object") throw new Error("Input must be a JSON object.");
      void send(`/hr/workflows/${workflow}/run`, { input: parsed });
    } catch (err) { setError(err instanceof Error ? err.message : "Invalid JSON."); }
  }
  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <h2 className="text-lg font-semibold text-slate-900">Workflow runs</h2>
      <form className="space-y-3" onSubmit={submit}>
        <label>Published workflow<select className={hrField} required value={workflow} onChange={e => setWorkflow(e.target.value)}>
          <option value="">Select workflow</option>
          {workflows.map(row => <option value={row.id} key={row.id}>{row.name}</option>)}
        </select></label>
        <label>Input fields as JSON<textarea className={hrField} value={input} onChange={e => setInput(e.target.value)} rows={3} required /></label>
        <p className="text-xs text-slate-500">HR tasks require employee_id. Leave tasks also require a leave object with leave_type_id, start_date, end_date and reason.</p>
        <button className={hrButton} disabled={busy || !workflow}>Run workflow</button>
      </form>
      {error && <p role="alert" className="text-red-600">{error}</p>}
      {runs.map(run => <article key={run.id} className="space-y-2 border-t py-3">
        <p className="font-medium">{workflows.find(w => w.id === run.workflow_id)?.name || "Workflow"} · {run.status}</p>
        <p className="text-sm">{new Date(run.started_at).toLocaleString()} · {run.current_step}</p>
        <p className="text-sm text-slate-500">{run.logs.map(log => `${log.node__name} (${log.status})`).join(" → ")}</p>
        {run.logs.filter(log => log.error_message).map((log, i) => <p key={i} className="text-sm text-red-600">{log.node__name}: {log.error_message}</p>)}
        {run.status === "paused" && <div className="flex gap-2">
          {(["approve", "reject"] as const).map(decision => <button key={decision} className={hrSecondary} disabled={busy}
            onClick={() => void send(`/hr/workflows/runs/${run.id}/decision`, { decision })}>{decision}</button>)}
        </div>}
      </article>)}
    </section>
  );
}
