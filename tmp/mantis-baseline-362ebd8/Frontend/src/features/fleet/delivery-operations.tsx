"use client";

import { useCallback, useContext, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, CalendarClock, CheckCircle2, CircleAlert, RefreshCw, Truck } from "lucide-react";
import { EnterprisePage } from "@/components/enterprise-page";
import { StatusBadge, type StatusTone } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { WorkspaceAccessContext } from "@/components/workspace-access-context";
import { apiFetch } from "@/lib/api";
import { canOpenWorkspacePage } from "@/lib/navigation-access";

type Action = "arrive" | "complete" | "fail" | "schedule";
type Outcome = "DELIVERED" | "FAILED";
type CustomerNotice = { id: string; event: string; label: string; status: string; channel: string; updated_at: string };
type Attempt = {
  id: string; number: number; outcome: Outcome; reason_label: string; note: string; occurred_at: string;
  retry_starts_at: string | null; retry_ends_at: string | null;
  customer_notices?: CustomerNotice[];
};
type Delivery = {
  stop_id: string | null; order_number: string; address: string; status: string; planned_at: string | null;
  first_attempt: Outcome | null; actions: Action[]; attempts: Attempt[];
};
type Trip = { id: string; trip_number: string; vehicle: string; driver: string; deliveries: Delivery[] };
type Register = {
  count: number; next: string | null; previous: string | null; results: Trip[]; reasons: Record<string, string>; writable: boolean;
  metrics: { first_attempt_rate: string | null; attempted: number; first_delivered: number; redelivered: number };
};

const statuses: Record<string, [string, StatusTone]> = {
  NEEDS_SCHEDULING: ["Needs redelivery", "critical"], SCHEDULED: ["Redelivery scheduled", "information"],
  DELIVERED: ["Delivered", "success"], ARRIVED: ["Arrived", "information"], READY: ["Ready for delivery", "neutral"],
  WAITING_FOR_STOP: ["Earlier stop pending", "neutral"], SKIPPED: ["Skipped", "neutral"], INACTIVE: ["Trip inactive", "neutral"],
};
const actionLabel: Record<Action, string> = {
  arrive: "Mark arrived", complete: "Confirm delivery", fail: "Record failed attempt", schedule: "Schedule redelivery",
};
const noticeLabels: Record<string, [string, StatusTone]> = {
  PENDING: ["Queued", "information"], PROCESSING: ["Sending", "information"], ACCEPTED: ["Provider accepted", "information"],
  SENT: ["Sent", "information"], DELIVERED: ["Delivered", "success"], READ: ["Read", "success"],
  FAILED: ["Failed", "critical"], UNKNOWN: ["Needs verification", "warning"], CANCELLED: ["Cancelled", "neutral"],
};
const inputClass = "block min-h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm";
const localDate = (date: string) => new Date(date).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
function dateInput(iso: string | null | undefined) {
  if (!iso) return "";
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

async function request<T>(path: string, body?: object): Promise<T> {
  const response = await apiFetch(path, body ? { method: "POST", body: JSON.stringify(body) } : { cache: "no-store" });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const cause = data?.error || data?.detail || data?.non_field_errors?.[0];
    const fieldError = data && Object.values(data).find(value => Array.isArray(value) && typeof value[0] === "string");
    throw new Error(typeof cause === "string" ? cause : Array.isArray(fieldError) ? fieldError[0] : "Could not update delivery operations.");
  }
  return data as T;
}

function DeliveryCard({ trip, delivery, writable, reasons, onUpdated }: {
  trip: Trip; delivery: Delivery; writable: boolean; reasons: Record<string, string>; onUpdated: () => Promise<void>;
}) {
  const [action, setAction] = useState<Action | null>(null);
  const latest = delivery.attempts[0];
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [signature, setSignature] = useState("");
  const [confirmHours, setConfirmHours] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [label, tone] = statuses[delivery.status] || statuses.INACTIVE;

  function choose(next: Action) {
    setError(""); setMessage(""); setAction(next);
    if (next === "schedule") {
      setStart(dateInput(latest?.retry_starts_at)); setEnd(dateInput(latest?.retry_ends_at));
      setConfirmHours(false);
    }
    if (next === "fail") { setReason(""); setNote(""); }
    if (next === "complete") setSignature("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action || saving || !delivery.actions.includes(action)) return;
    setSaving(true); setError("");
    const base = "/fleet/trips/" + trip.id;
    try {
      if (action === "fail") {
        await request(base + "/delivery-attempts", { action, ...(delivery.stop_id ? { stop_id: delivery.stop_id } : {}),
          attempt_number: latest ? latest.number + 1 : 1, reason, note });
      } else if (action === "schedule") {
        await request(base + "/delivery-attempts", { action, ...(delivery.stop_id ? { stop_id: delivery.stop_id } : {}),
          attempt_id: latest?.id, starts_at: new Date(start).toISOString(), ends_at: new Date(end).toISOString(),
          driver_hours_confirmed: confirmHours });
      } else if (delivery.stop_id) {
        await request(base + "/stops/" + delivery.stop_id + "/" + action, {});
      } else {
        await request(base + "/complete", { delivery_signature_name: signature });
      }
      setMessage({ arrive: "Arrival recorded.", complete: "Delivery confirmed.", fail: "Failed attempt recorded.", schedule: "Redelivery scheduled." }[action]);
      setAction(null);
      await onUpdated();
    } catch (error) { setError(error instanceof Error ? error.message : "Could not save this delivery."); }
    finally { setSaving(false); }
  }

  return <section aria-label={"Delivery " + delivery.order_number} className="space-y-3 rounded-lg border border-[var(--brand-border)] bg-[var(--brand-surface)] p-3">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <h3 className="font-semibold">{delivery.order_number}</h3>
        <p className="break-words text-sm text-[var(--brand-muted)]">{delivery.address}</p>
        {delivery.planned_at && !latest?.retry_starts_at && <p className="mt-1 text-xs text-[var(--brand-muted)]">
          Planned <time dateTime={delivery.planned_at}>{localDate(delivery.planned_at)}</time>
        </p>}
      </div>
      <StatusBadge status={delivery.status} label={label} tone={tone} />
    </div>
    {delivery.first_attempt && <p className="text-sm">First attempt {delivery.first_attempt === "DELIVERED" ? "succeeded" : "failed"}</p>}
    {latest?.retry_starts_at && latest.retry_ends_at && <p className="flex items-start gap-2 rounded-md bg-[var(--brand-subtle)] p-2 text-sm">
      <CalendarClock className="mt-0.5 shrink-0" size={16} aria-hidden /> <span>Retry window <time dateTime={latest.retry_starts_at}>{localDate(latest.retry_starts_at)}</time>
        {" to "}<time dateTime={latest.retry_ends_at}>{localDate(latest.retry_ends_at)}</time></span>
    </p>}
    {delivery.attempts.length > 0 && <details className="text-sm" open={delivery.attempts.length <= 2}>
      <summary className="cursor-pointer font-medium">Attempt history</summary>
      <ol className="mt-2 space-y-2">
        {delivery.attempts.map(attempt => <li key={attempt.id} className="border-l-2 border-[var(--brand-border)] pl-3">
          <p><strong>Attempt {attempt.number}</strong> · {attempt.outcome === "FAILED" ? attempt.reason_label : "Delivered"}</p>
          <time className="text-xs text-[var(--brand-muted)]" dateTime={attempt.occurred_at}>{localDate(attempt.occurred_at)}</time>
          {attempt.note && <p className="break-words text-[var(--brand-muted)]">{attempt.note}</p>}
          {attempt.outcome === "FAILED" && <div className="mt-2 space-y-1">
            <p className="text-xs font-semibold text-[var(--brand-muted)]">Customer updates</p>
            {attempt.customer_notices?.length ? <ul className="space-y-1">
              {attempt.customer_notices.map(notice => {
                const [label, tone] = noticeLabels[notice.status] || [notice.status, "neutral"];
                return <li key={notice.id} className="flex flex-wrap items-center gap-2 text-xs">
                  <span>{notice.label} · {notice.channel === "WHATSAPP" ? "WhatsApp" : "Email"}</span>
                  <StatusBadge status={notice.status} label={label} tone={tone} />
                </li>;
              })}
            </ul> : <p className="text-xs text-[var(--brand-muted)]">No customer updates queued for this attempt.</p>}
          </div>}
        </li>)}
      </ol>
    </details>}
    {message && <p className="text-sm font-medium text-forest" role="status">{message}</p>}
    {writable && delivery.actions.length > 0 && (action && delivery.actions.includes(action) ?
      <form onSubmit={submit} className="space-y-3 rounded-md bg-[var(--brand-subtle)] p-3" aria-label={actionLabel[action]}>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {action === "fail" && <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm font-medium"><span>Failure reason</span>
            <select required className={inputClass} value={reason} onChange={event => setReason(event.target.value)}>
              <option value="">Choose a reason</option>
              {Object.entries(reasons).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm font-medium"><span>Attempt note{reason === "OTHER" ? "" : " (optional)"}</span>
            <textarea className={inputClass} maxLength={500} rows={2} required={reason === "OTHER"} value={note} onChange={event => setNote(event.target.value)} />
          </label>
        </div>}
        {action === "schedule" && <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm font-medium"><span>Window starts</span>
            <input required type="datetime-local" className={inputClass} value={start} onChange={event => setStart(event.target.value)} />
          </label>
          <label className="space-y-1 text-sm font-medium"><span>Window ends</span>
            <input required type="datetime-local" className={inputClass} value={end} min={start || undefined} onChange={event => setEnd(event.target.value)} />
          </label>
          <label className="flex items-start gap-2 text-sm sm:col-span-2">
            <input type="checkbox" className="mt-0.5" checked={confirmHours} onChange={event => setConfirmHours(event.target.checked)} />
            <span>I verified the driver’s working hours for this window if no roster shift is recorded.</span>
          </label>
        </div>}
        {action === "complete" && !delivery.stop_id && <label className="space-y-1 text-sm font-medium"><span>Recipient name (optional)</span>
          <input className={inputClass} maxLength={160} value={signature} onChange={event => setSignature(event.target.value)} />
        </label>}
        {action === "complete" && <p className="text-sm">Confirm that the recipient accepted this delivery.</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant={action === "fail" ? "destructive" : "default"} disabled={saving}>
            {saving ? "Saving…" : action === "schedule" ? "Save redelivery window" : action === "fail" ? "Save failed attempt" : actionLabel[action]}
          </Button>
          <Button type="button" variant="ghost" disabled={saving} onClick={() => { setAction(null); setError(""); }}>Back</Button>
        </div>
      </form> : <div className="flex flex-wrap gap-2">
        {delivery.actions.map(next => <Button key={next} type="button" size="sm"
          variant={next === "fail" || next === "schedule" && delivery.status === "SCHEDULED" ? "outline" : "default"}
          onClick={() => choose(next)}>{next === "schedule" && delivery.status === "SCHEDULED" ? "Change retry window" : actionLabel[next]}</Button>)}
      </div>)}
  </section>;
}

export default function DeliveryOperations() {
  const access = useContext(WorkspaceAccessContext);
  const [tripFilter, setTripFilter] = useState("");
  const [view, setView] = useState("all");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [branchRevision, setBranchRevision] = useState(0);
  const [refreshRevision, setRefreshRevision] = useState(0);
  const [data, setData] = useState<Register | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const syncTrip = () => {
      const value = new URLSearchParams(window.location.search).get("trip") || "";
      if (/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) setTripFilter(value);
      else setTripFilter("");
    };
    const switchBranch = () => { setData(null); setPage(1); setBranchRevision(revision => revision + 1); };
    syncTrip();
    window.addEventListener("popstate", syncTrip);
    window.addEventListener("kriyopay:branch-change", switchBranch);
    return () => {
      window.removeEventListener("popstate", syncTrip);
      window.removeEventListener("kriyopay:branch-change", switchBranch);
    };
  }, []);

  const getData = useCallback(() => {
    const query = new URLSearchParams({ page: String(page), search, view });
    if (tripFilter) query.set("trip", tripFilter);
    return request<Register>("/fleet/delivery-operations?" + query);
  }, [page, search, view, tripFilter]);

  useEffect(() => {
    let current = true;
    setLoading(true); setError("");
    getData().then(value => { if (current) setData(value); })
      .catch(error => { if (current) setError(error.message); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [getData, branchRevision, refreshRevision]);

  async function refresh() {
    setRefreshRevision(revision => revision + 1);
  }

  function clearTrip() {
    setTripFilter(""); setPage(1);
    const url = new URL(window.location.href);
    url.searchParams.delete("trip");
    window.history.replaceState(window.history.state, "", url);
  }

  const metrics = data?.metrics;
  const back = canOpenWorkspacePage("/control-tower", access);
  return <EnterprisePage className="bg-[var(--brand-canvas)]" title="Delivery Operations"
    description="Record delivery attempts, schedule retries, and track first-attempt success."
    actions={<>
      {back && <Button variant="outline" asChild><Link href="/control-tower"><ArrowLeft /> Control Tower</Link></Button>}
      {canOpenWorkspacePage("/fleet/customer-notifications", access) && <Button variant="outline" asChild>
        <Link href="/fleet/customer-notifications">Customer notifications</Link>
      </Button>}
      {canOpenWorkspacePage("/fleet/customer-portal", access) && <Button variant="outline" asChild>
        <Link href="/fleet/customer-portal">Shipment contacts</Link>
      </Button>}
      <Button type="button" variant="outline" disabled={loading} onClick={() => void refresh()}><RefreshCw /> Refresh</Button>
    </>}>
    <section aria-label="Delivery metrics" className="grid gap-3 sm:grid-cols-3">
      <div className="enterprise-panel p-4">
        <p className="flex items-center gap-2 text-sm text-[var(--brand-muted)]"><CheckCircle2 size={16} aria-hidden /> First-attempt delivery rate</p>
        <p className="mt-1 text-2xl font-semibold">{metrics?.first_attempt_rate != null ? metrics.first_attempt_rate + "%" : "—"}</p>
        <p className="mt-1 text-xs text-[var(--brand-muted)]">{metrics?.attempted ? metrics.first_delivered + " of " + metrics.attempted + " first attempts succeeded" : "No recorded first attempts"}</p>
      </div>
      <div className="enterprise-panel p-4">
        <p className="flex items-center gap-2 text-sm text-[var(--brand-muted)]"><CircleAlert size={16} aria-hidden /> First attempts failed</p>
        <p className="mt-1 text-2xl font-semibold">{metrics ? metrics.attempted - metrics.first_delivered : "—"}</p>
      </div>
      <div className="enterprise-panel p-4">
        <p className="flex items-center gap-2 text-sm text-[var(--brand-muted)]"><Truck size={16} aria-hidden /> Delivered after retry</p>
        <p className="mt-1 text-2xl font-semibold">{metrics?.redelivered ?? "—"}</p>
      </div>
    </section>
    <p className="text-xs text-[var(--brand-muted)]">Metrics cover recorded outcomes in the selected branch over the last 30 days. Each delivery stop or direct order counts once for the first-attempt rate.</p>
    <div className="enterprise-panel p-4">
      <form className="flex flex-wrap items-end gap-3" onSubmit={event => { event.preventDefault(); setSearch(searchInput); setPage(1); }}>
        <label className="space-y-1 text-sm font-medium"><span>Search trips or orders</span>
          <input type="search" className={inputClass} value={searchInput} onChange={event => setSearchInput(event.target.value)} />
        </label>
        <label className="space-y-1 text-sm font-medium"><span>Delivery view</span>
          <select className={inputClass} value={view} onChange={event => { setView(event.target.value); setPage(1); }}>
            <option value="all">Active and recorded</option><option value="active">In progress</option>
            <option value="needs-retry">Needs redelivery scheduling</option>
          </select>
        </label>
        <Button type="submit" variant="outline">Search</Button>
        {tripFilter && <Button type="button" variant="ghost" onClick={clearTrip}>Show all trips</Button>}
      </form>
    </div>
    {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
    {loading && <p className="text-sm text-[var(--brand-muted)]" role="status">Loading deliveries…</p>}
    {data && !data.results.length && !loading && <p className="enterprise-panel p-4 text-sm text-[var(--brand-muted)]">No deliveries match this view.</p>}
    {data?.results.map(trip =>
      <article key={branchRevision + "/" + trip.id} className="enterprise-panel space-y-3 p-4">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">{trip.trip_number}</h2>
          <p className="text-sm text-[var(--brand-muted)]">{trip.vehicle} · {trip.driver}</p>
        </header>
        {trip.deliveries.map(delivery => <DeliveryCard key={delivery.stop_id || "direct"} trip={trip} delivery={delivery}
          writable={data.writable && access?.workspace_writable !== false} reasons={data.reasons} onUpdated={refresh} />)}
      </article>,
    )}
    {!!data?.count && <nav aria-label="Delivery pages" className="flex flex-wrap items-center justify-end gap-2">
      <span className="mr-auto text-sm text-[var(--brand-muted)]">{data.count} trips · Page {page}</span>
      <Button variant="outline" disabled={!data.previous || loading} onClick={() => setPage(page - 1)}>Previous</Button>
      <Button variant="outline" disabled={!data.next || loading} onClick={() => setPage(page + 1)}>Next</Button>
    </nav>}
  </EnterprisePage>;
}
