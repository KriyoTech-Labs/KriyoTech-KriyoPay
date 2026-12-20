"use client";

import { useEffect, useState, type FormEvent } from "react";
import { apiFetch } from "@/lib/api";
import { hrField, hrButton, hrSecondary } from "@/components/hr-workspace";

type Field = { name: string; label: string; type?: "text" | "long" | "check"; options?: string[]; required?: boolean };
const configs = {
  agents: [
    { name: "agent_name", label: "Agent name", required: true },
    { name: "description", label: "Description" },
    { name: "instructions", label: "Instructions", type: "long", required: true },
    { name: "model_provider", label: "Provider", options: ["nvidia", "gemini", "openai", "local"] },
    { name: "model_name", label: "Model", required: true },
    { name: "require_human_approval", label: "Require human approval", type: "check" },
    { name: "is_active", label: "Active", type: "check" },
  ],
  knowledge: [
    { name: "title", label: "Title", required: true },
    { name: "content", label: "Content", type: "long", required: true },
    { name: "content_type", label: "Type", options: ["policy", "faq", "procedure", "regulation", "announcement"] },
    { name: "audience", label: "Audience", options: ["hr", "management", "all", "department"] },
    { name: "is_published", label: "Published", type: "check" },
    { name: "is_active", label: "Active", type: "check" },
  ],
  tools: [
    { name: "tool_name", label: "Tool name", required: true },
    { name: "tool_type", label: "Type", options: ["api_call", "db_query", "file_op", "email_send", "sms_send", "voice_call", "calendar", "report_gen"] },
    { name: "description", label: "Description", required: true },
    { name: "endpoint_url", label: "Endpoint URL" },
    { name: "requires_approval", label: "Requires approval", type: "check" },
    { name: "is_active", label: "Active", type: "check" },
  ],
} satisfies Record<string, Field[]>;
type Kind = keyof typeof configs;
type Row = Record<string, string | boolean>;

export function ResourceManager({ onChange }: { onChange: () => void }) {
  const [kind, setKind] = useState<Kind>("agents");
  const [rows, setRows] = useState<Row[]>([]);
  const [draft, setDraft] = useState<Row | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const endpoint = `/hr/ai/resources/${kind}`;

  useEffect(() => {
    let active = true;
    setRows([]);
    setDraft(null);
    setError("");
    void apiFetch(endpoint).then(async response => {
      if (!response.ok) throw new Error("Unable to load resources.");
      const data = await response.json() as Row[];
      if (active) setRows(data);
    }).catch(err => { if (active) setError(String(err.message || err)); });
    return () => { active = false; };
  }, [endpoint]);

  function add() {
    const initial: Row = { is_active: true, is_published: false, require_human_approval: true };
    for (const field of configs[kind] as Field[]) {
      if (field.options) initial[field.name] = field.options[0];
    }
    if (kind === "agents") initial.model_name = "nvidia/nemotron-3-ultra-550b-a55b";
    setError("");
    setDraft(initial);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    setBusy(true);
    setError("");
    try {
      const response = await apiFetch(draft.id ? `${endpoint}/${draft.id}` : endpoint, {
        method: draft.id ? "PATCH" : "POST",
        body: JSON.stringify(draft),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(JSON.stringify(result));
      setRows(current => draft.id ? current.map(row => row.id === draft.id ? result : row) : [result, ...current]);
      setDraft(null);
      onChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save.");
    } finally { setBusy(false); }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <h2 className="text-lg font-semibold text-slate-900">Manage AI resources</h2>
      <div className="flex gap-2">
        {(Object.keys(configs) as Kind[]).map(k => (
          <button key={k} className={k === kind ? hrButton : hrSecondary} disabled={busy} onClick={() => setKind(k)}>{k}</button>
        ))}
      </div>
      {error && <p role="alert" className="text-red-600">{error}</p>}
      {draft ? (
        <form onSubmit={save} className="grid gap-4">
          {(configs[kind] as Field[]).map(field => (
            <label key={field.name} className="text-sm font-medium">
              {field.label}
              {field.type === "check" ? (
                <input className="ml-3" type="checkbox" checked={Boolean(draft[field.name])} onChange={e => setDraft({ ...draft, [field.name]: e.target.checked })} />
              ) : field.options ? (
                <select className={hrField} value={String(draft[field.name] ?? "")} onChange={e => setDraft({ ...draft, [field.name]: e.target.value })}>
                  {field.options.map(option => <option key={option}>{option}</option>)}
                </select>
              ) : field.type === "long" ? (
                <textarea className={hrField} rows={5} required={field.required} value={String(draft[field.name] ?? "")} onChange={e => setDraft({ ...draft, [field.name]: e.target.value })} />
              ) : (
                <input className={hrField} required={field.required} value={String(draft[field.name] ?? "")} onChange={e => setDraft({ ...draft, [field.name]: e.target.value })} />
              )}
            </label>
          ))}
          <div className="flex gap-2">
            <button className={hrButton} disabled={busy}>Save</button>
            <button className={hrSecondary} type="button" disabled={busy} onClick={() => setDraft(null)}>Cancel</button>
          </div>
        </form>
      ) : (
        <>
          <button className={hrButton} onClick={add}>Add {kind === "knowledge" ? "entry" : kind.slice(0, -1)}</button>
          {rows.map(row => (
            <div className="flex items-center justify-between border-t py-2" key={String(row.id)}>
              <span>{String(row.agent_name || row.title || row.tool_name)}</span>
              <button className={hrSecondary} onClick={() => setDraft(row)}>Edit</button>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
