"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Plug, CheckCircle2, ShieldCheck, RefreshCw, Plus, Link2 } from "lucide-react";
import { hrField, hrButton, hrSecondary } from "@/components/hr-workspace";
import { HRPageOverview, HRPageTabs } from "@/components/hr-page-overview";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Integration = {
  id: string;
  name: string;
  api_base_url: string;
  client_id: string;
  status: string;
  last_sync_at: string | null;
  last_sync_records_processed: number;
  last_sync_records_successful: number;
  last_sync_records_failed: number;
  is_active: boolean;
  is_verified: boolean;
  sync_direction: string;
};

const endpoint = "/kriyoconnect/integrations";

async function readResponse(response: Response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || data.detail || "The integration request failed.");
  }
  return data;
}

export default function KriyoConnectPage() {
  const { t } = useLanguage();
  const [view, setView] = useState<"connections" | "new">("connections");
  const [rows, setRows] = useState<Integration[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await readResponse(await apiFetch(endpoint));
      setRows(Array.isArray(data) ? data : data.results || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load integrations.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await readResponse(await apiFetch(endpoint, {
        method: "POST",
        body: JSON.stringify(values),
      }));
      form.reset();
      setMessage("Integration created.");
      setView("connections");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create integration.");
    } finally {
      setBusy(false);
    }
  }

  async function action(id: string, name: "test-connection" | "disconnect" | "sync-employees" | "sync-departments" | "sync-designations", retry = false) {
    if (name.startsWith("sync-") && !window.confirm("Send these HR records to the configured KriyoConnect API?")) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const data = await readResponse(await apiFetch(`${endpoint}/${id}/${name}`, {
        method: "POST", body: retry ? JSON.stringify({ retry_failed: true }) : undefined,
      }));
      setMessage(data.summary
        ? `Processed ${data.summary.records_processed}: ${data.summary.records_successful} succeeded, ${data.summary.records_failed} failed.`
        : data.message || "Action completed.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Integration action failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="w-full min-w-0 space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <HRPageOverview title="KriyoConnect integration" description="Manage connections and synchronize HR records." metrics={[
        { label: "Connections", value: rows.length, icon: Plug },
        { label: "Connected", value: rows.filter((row) => row.status === "connected").length, icon: CheckCircle2 },
        { label: "Verified", value: rows.filter(row => row.is_verified).length, icon: ShieldCheck },
        { label: "Failed records", value: rows.reduce((sum, row) => sum + (row.last_sync_records_failed ?? 0), 0), icon: RefreshCw },
      ]} action={<button type="button" className={hrButton} onClick={() => setView("new")}><Plus size={16} /> {t("Add connection")}</button>} />
      <HRPageTabs value={view} onChange={setView} items={[
        { id: "connections", label: "Connections", icon: Link2 },
        { id: "new", label: "Add connection", icon: Plus },
      ]} />
      {error && <p role="alert" className="text-red-600">{error}</p>}
      {message && <p role="status" className="text-green-700">{message}</p>}
      {view === "connections" && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="mb-4 text-lg font-semibold">Connections</h2>
        {loading ? <p>Loading connections…</p> : rows.length === 0 ? <p>No connections configured.</p> : rows.map((row) => (
          <div key={row.id} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold text-slate-900">{row.name}</h3>
              <span className={["rounded-full px-3 py-1 text-xs font-semibold", row.status === "connected" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"].join(" ")}>{row.status}</span>
            </div>
            <p className="break-all text-sm text-slate-600">{row.api_base_url}</p>
            {row.last_sync_at && <p className="text-xs text-slate-500">Last sync {new Date(row.last_sync_at).toLocaleString()} · {row.last_sync_records_successful}/{row.last_sync_records_processed} succeeded · {row.last_sync_records_failed} failed</p>}
            <div className="flex flex-wrap gap-3">
              <button className="rounded border px-3 py-2" disabled={busy} onClick={() => void action(row.id, "test-connection")}>Test connection</button>
              <button className="rounded border px-3 py-2" disabled={busy || row.status === "disconnected"} onClick={() => void action(row.id, "disconnect")}>Disconnect</button>
              {(["employees", "departments", "designations"] as const).map(kind => (
                <button key={kind} className="rounded border px-3 py-2 disabled:opacity-50"
                  disabled={busy || !row.is_active || !row.is_verified || row.status !== "connected" || row.sync_direction !== "hr_to_kriyoconnect"}
                  onClick={() => void action(row.id, `sync-${kind}`)}>Sync {kind}</button>
              ))}
              {row.last_sync_records_failed > 0 && (["employees", "departments", "designations"] as const).map(kind => (
                <button key={kind} className="rounded border px-3 py-2" disabled={busy || !row.is_active || !row.is_verified}
                  onClick={() => void action(row.id, `sync-${kind}`, true)}>Retry failed {kind}</button>
              ))}
            </div>
          </div>
        ))}
      </section>}
      {view === "new" && <section className="max-w-3xl rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="mb-4 text-lg font-semibold">Add connection</h2>
        <form onSubmit={create} className="grid gap-4 md:grid-cols-2">
          <label>Connection name<input className={hrField} name="name" required maxLength={200} /></label>
          <label>API base URL<input className={hrField} name="api_base_url" type="url" required /></label>
          <label>Client ID<input className={hrField} name="client_id" required /></label>
          <label>Client secret<input className={hrField} name="client_secret" type="password" autoComplete="new-password" required /></label>
          <label>Access token<input className={hrField} name="access_token" type="password" autoComplete="new-password" /></label>
          <button disabled={busy} className={hrButton + " self-end"}>Create connection</button>
        </form>
      </section>}
    </main>
  );
}
