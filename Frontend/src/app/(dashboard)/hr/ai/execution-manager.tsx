"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { apiFetch } from "@/lib/api";
import { hrField, hrButton, hrSecondary } from "@/components/hr-workspace";

type Agent = { id: string; agent_name: string; is_active: boolean };
type Execution = { id: string; agent_name: string; prompt: string; status: string; output: string; error: string; started_at: string };

export function ExecutionManager({ agents }: { agents: Agent[] }) {
  const [rows, setRows] = useState<Execution[]>([]);
  const [agent, setAgent] = useState("");
  const [prompt, setPrompt] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const response = await apiFetch("/hr/ai/executions");
    if (!response.ok) throw new Error("Unable to load executions.");
    setRows(await response.json());
  }, []);
  useEffect(() => { void load().catch(err => setError(String(err.message || err))); }, [load]);

  async function send(path: string, body: object) {
    setBusy(true);
    setError("");
    try {
      const response = await apiFetch(path, { method: "POST", body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || JSON.stringify(data));
      await load();
      if (path === "/hr/ai/executions") setPrompt("");
    } catch (err) { setError(err instanceof Error ? err.message : "Request failed."); }
    finally { setBusy(false); }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    void send("/hr/ai/executions", { agent_id: agent, prompt });
  }
  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <h2 className="text-lg font-semibold text-slate-900">AI executions</h2>
      <p className="text-sm text-slate-500">Generate text using a configured NVIDIA agent. Requests requiring approval must be reviewed by another HR administrator.</p>
      {error && <p role="alert" className="text-red-600">{error}</p>}
      <form className="space-y-3" onSubmit={submit}>
        <label>Agent<select className={hrField} required value={agent} onChange={e => setAgent(e.target.value)}>
          <option value="">Select agent</option>
          {agents.filter(a => a.is_active).map(a => <option key={a.id} value={a.id}>{a.agent_name}</option>)}
        </select></label>
        <label>Prompt<textarea className={hrField} required maxLength={8000} rows={3} value={prompt} onChange={e => setPrompt(e.target.value)} /></label>
        <button className={hrButton} disabled={busy || !agent}>Submit request</button>
      </form>
      <h3 className="font-semibold">Recent requests</h3>
      {rows.map(row => <article className="space-y-2 border-t py-3" key={row.id}>
        <p className="font-medium">{row.agent_name} · {row.status} · {new Date(row.started_at).toLocaleString()}</p>
        <p className="whitespace-pre-wrap text-sm">{row.prompt}</p>
        {row.output && <p className="whitespace-pre-wrap rounded bg-slate-100 p-3 text-sm text-slate-900">{row.output}</p>}
        {row.error && <p className="text-red-600">{row.error}</p>}
        {row.status === "pending" && <div className="flex gap-2">
          {(["approve", "reject"] as const).map(decision => <button key={decision} className={hrSecondary} disabled={busy}
            onClick={() => void send(`/hr/ai/executions/${row.id}/decision`, { decision })}>{decision}</button>)}
        </div>}
      </article>)}
    </section>
  );
}
