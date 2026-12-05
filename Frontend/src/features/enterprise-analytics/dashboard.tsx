"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { Fragment, useCallback, useContext, useEffect, useState } from "react";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import { ArrowDown, ArrowRight, ArrowUp, Building2, CalendarDays, Download, GitBranch, GripVertical, RefreshCw, Settings2, X } from "lucide-react";
import { WorkspaceAccessContext } from "@/components/workspace-access-context";
import { LoadingTrack } from "@/components/workspace-loading";
import { accessToken, activeBranchId, apiFetch, setActiveBranchId, workspaceKey } from "@/lib/api";
import { apiError, financialDate, financialErrorMessage, formatMoney } from "@/lib/finance";
import { canShowNavigation } from "@/lib/navigation-access";
import { authStorage } from "@/lib/partner";
import { downloadFile } from "./download";
import { defaults, filterParams, periods, readFilters, validRange, type Filters } from "./filters";
import type { AnalyticsData, AnalyticsMetric } from "./types";
import { WidgetBoundary } from "./widget-boundary";
import { BusinessQuestions } from "./questions";
import { ActivityCalendar } from "./calendar";
import styles from "./dashboard.module.css";

const ChartContent = dynamic(() => import("./charts"), {
  ssr: false,
  loading: () => <div className={styles.chartSkeleton} role="status">Loading chart…</div>,
});
function ChartPanel(props: React.ComponentProps<typeof ChartContent>) {
  return <WidgetBoundary><ChartContent {...props} /></WidgetBoundary>;
}

const number = new Intl.NumberFormat("en-IN");
const chartNames = {
  trend: "Performance trends", activity: "Workflow distribution", cash: "Recorded cash activity",
  aging: "Receivable and payable aging", comparison: "Business comparisons",
  calendar: "Activity calendar", insights: "Kriyo Intelligence", actions: "Action center", records: "Recent journal entries",
};
type Widget = keyof typeof chartNames;
type WidgetSize = "default" | "half" | "full";
const defaultLayout = Object.keys(chartNames) as Widget[];
const kpiPriority = ["ledger_revenue", "ledger_expenses", "ledger_result", "invoice_uploads", "transport_bookings", "delivered_trips", "supplier_overdue"];
const windowLabel = (start: string, end: string) => start === end ? financialDate(start) : `${financialDate(start)} – ${financialDate(end)}`;
const reportingDate = (value: string, timezone: string) => value.includes("T")
  ? new Intl.DateTimeFormat("en-IN", { timeZone: timezone, day: "numeric", month: "short", year: "numeric" }).format(new Date(value))
  : financialDate(value);

function loadLayout(key: string): Widget[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) || "null");
    if (Array.isArray(saved)) return Array.from(new Set(saved.filter((id): id is Widget => typeof id === "string" && Object.hasOwn(chartNames, id))));
  } catch { /* Storage can be unavailable in private browsing. */ }
  return defaultLayout;
}

function Sparkline({ metric }: { metric: AnalyticsMetric }) {
  if (!metric.records || metric.points.length < 2) return null;
  const values = metric.points.map(point => Number(point.value));
  const low = Math.min(...values);
  const high = Math.max(...values);
  const points = values.map((value, index) => `${index * 83 / (values.length - 1)},${22 - (value - low) * 20 / (high - low || 1)}`).join(" ");
  return <svg className={styles.spark} viewBox="0 0 85 24" width="85" height="24" aria-hidden="true">
    <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
  </svg>;
}

function KPI({ metric, currency, canLink }: { metric: AnalyticsMetric; currency: string; canLink: boolean }) {
  const formatted = (value: string | number) => metric.unit === "money" ? formatMoney(String(value), currency)
    : `${number.format(Number(value))}${metric.unit === "percent" ? "%" : ""}`;
  const change = metric.change;
  return <article className={styles.kpi}>
    <div className={styles.kpiHeading}>
      {canLink ? <Link href={metric.href}>{metric.label}<ArrowRight size={14} aria-hidden /></Link> : <span>{metric.label}</span>}
      <details className={styles.definition}><summary aria-label={`Definition of ${metric.label}`}>ⓘ</summary><p>{metric.definition}</p></details>
    </div>
    <strong className={styles.kpiValue}>{metric.value === null ? "—" : formatted(metric.value)}</strong>
    <p className={styles.printMeta}>{metric.definition}</p>
    <div className={styles.kpiFooter}>
      <span>
        {metric.snapshot ? "Current snapshot" : metric.value === null ? "No recorded activity" : change !== null ?
          <span className={metric.direction === "up" && change !== 0 ? change > 0 ? styles.positive : styles.negative : undefined}>
            {change > 0 && <ArrowUp size={13} aria-hidden />}{change < 0 && <ArrowDown size={13} aria-hidden />}
            {change > 0 ? "+" : ""}{change}% vs prior
          </span> : metric.previous === 0 || metric.previous === "0.00" ? "Prior period: 0" : "Selected period"}
        {metric.previous !== null && change !== null && <small>Prior {formatted(metric.previous)}</small>}
      </span>
      <Sparkline metric={metric} />
    </div>
  </article>;
}

export default function EnterpriseAnalytics() {
  const access = useContext(WorkspaceAccessContext);
  const accessStamp = access ? JSON.stringify(access) : "";
  const [filters, setFilters] = useState<Filters>(defaults);
  const [applied, setApplied] = useState<Filters>(defaults);
  const [tab, setTab] = useState("overview");
  const [initialized, setInitialized] = useState(false);
  const [branch, setBranch] = useState("");
  const [workspaces, setWorkspaces] = useState<{ workspace_key: string; tenant: string; role: string }[]>([]);
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState("");
  const [exportError, setExportError] = useState("");
  const [customize, setCustomize] = useState(false);
  const [layout, setLayout] = useState<Widget[]>(defaultLayout);
  const [widgetSizes, setWidgetSizes] = useState<Partial<Record<Widget, WidgetSize>>>({});
  const [dragged, setDragged] = useState<Widget | null>(null);
  const [severity, setSeverity] = useState("all");
  const [alertSort, setAlertSort] = useState("priority");
  const [lookup, setLookup] = useState("");
  const [liveRefresh, setLiveRefresh] = useState(false);
  const viewer = (access as { id?: string } | null)?.id;
  const layoutKey = viewer ? `kriyoconnect:analytics:layout:${workspaceKey()}:${viewer}` : "";

  useEffect(() => {
    const readLocation = () => {
      const params = new URLSearchParams(window.location.search);
      const saved = readFilters(params);
      setFilters(saved);
      setApplied(saved);
      setLookup(saved.lookup);
      setTab(params.get("view") || "overview");
    };
    const readBranch = () => {
      setData(null);
      setBranch(activeBranchId());
      setRefresh(value => value + 1);
      setFilters(previous => ({ ...previous, value: "", lookup: "" }));
      setApplied(previous => ({ ...previous, value: "", lookup: "" }));
      setLookup("");
      const url = new URL(window.location.href);
      url.searchParams.delete("value");
      url.searchParams.delete("lookup");
      window.history.replaceState(null, "", url);
    };
    readLocation();
    setBranch(activeBranchId());
    setInitialized(true);
    window.addEventListener("popstate", readLocation);
    window.addEventListener("kriyopay:branch-change", readBranch);
    if (accessToken()) void apiFetch("/auth/workspaces").then(async response => {
      if (response.ok) setWorkspaces(await response.json());
    }).catch(() => {});
    const timer = window.setInterval(() => setElapsed(Date.now()), 30000);
    return () => {
      window.removeEventListener("popstate", readLocation);
      window.removeEventListener("kriyopay:branch-change", readBranch);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!layoutKey) return;
    setLayout(loadLayout(layoutKey));
    try {
      const stored = JSON.parse(localStorage.getItem(`${layoutKey}:sizes`) || "{}");
      if (stored && typeof stored === "object") setWidgetSizes(stored);
    } catch { setWidgetSizes({}); }
  }, [layoutKey]);

  useEffect(() => {
    if (!liveRefresh) return;
    const refreshVisibleReport = () => { if (!document.hidden) setRefresh(value => value + 1); };
    const timer = window.setInterval(refreshVisibleReport, 90000);
    return () => window.clearInterval(timer);
  }, [liveRefresh]);

  const query = filterParams(applied).toString();
  useEffect(() => {
    if (!initialized) return;
    if (!validRange(readFilters(new URLSearchParams(query)))) {
      setData(null); setLoading(false); setError("Choose a valid custom range of up to 366 days.");
      return;
    }
    let active = true;
    setLoading(true);
    setError("");
    const controller = new AbortController();
    async function load() {
      try {
        if (!accessToken()) throw new Error("Sign in to view workspace analytics.");
        const response = await apiFetch(`/analytics/overview?${query}`, { signal: controller.signal });
        const body = await response.json().catch(() => null);
        if (!active) return;
        if (!response.ok) {
          if (response.status < 500) setData(null);
          const detail = Array.isArray(body?.non_field_errors) ? body.non_field_errors[0] : null;
          throw new Error(detail || apiError(body, "Analytics could not be loaded. Try again."));
        }
        if (!Array.isArray(body?.sections)) throw new Error("Analytics could not be loaded. Try again.");
        setData(body);
        setElapsed(Date.now());
      } catch (err) {
        if (active) setError(financialErrorMessage(err, "Analytics could not be loaded. Try again."));
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; controller.abort(); };
  }, [initialized, query, branch, refresh, accessStamp]);

  const updateLocation = useCallback((next: Filters, view: string) => {
    const params = filterParams(next);
    params.delete("lookup");
    if (view !== "overview") params.set("view", view);
    window.history.replaceState(null, "", `?${params}`);
  }, []);
  function apply(next: Filters) {
    setFilters(next);
    setLookup(next.lookup);
    if (!validRange(next)) return;
    if (filterParams(next).toString() !== query) setData(null);
    setApplied(next);
    updateLocation(next, tab);
  }
  function saveLayout(next: Widget[]) {
    setLayout(next);
    if (layoutKey) {
      try { localStorage.setItem(layoutKey, JSON.stringify(next)); } catch { /* Layout still applies in this session. */ }
    }
  }
  function moveWidget(id: Widget, offset: number) {
    const index = layout.indexOf(id);
    const target = index + offset;
    if (index < 0 || target < 0 || target >= layout.length) return;
    const next = [...layout];
    [next[index], next[target]] = [next[target], next[index]];
    saveLayout(next);
  }
  function resizeWidget(id: Widget, size: WidgetSize) {
    const sizes = { ...widgetSizes, [id]: size };
    saveWidgetSizes(sizes);
  }
  function saveWidgetSizes(sizes: Partial<Record<Widget, WidgetSize>>) {
    setWidgetSizes(sizes);
    if (layoutKey) {
      try { localStorage.setItem(`${layoutKey}:sizes`, JSON.stringify(sizes)); } catch { /* Keep session preferences. */ }
    }
  }
  function widgetStyle(id: Widget, fallback: "wide" | "narrow" | "half" | "full") {
    const size = widgetSizes[id];
    return styles[size === "half" || size === "full" ? size : fallback];
  }
  function dropWidget(target: Widget) {
    if (!dragged || dragged === target || !layout.includes(target)) return;
    const next = layout.filter(id => id !== dragged);
    next.splice(layout.indexOf(target), 0, dragged);
    saveLayout(next);
    setDragged(null);
  }
  function switchOrganization(key: string) {
    const choice = workspaces.find(workspace => workspace.workspace_key === key);
    if (!choice || key === workspaceKey()) return;
    authStorage.removeItem("kriyopay_branch");
    authStorage.setItem("kriyopay_workspace", key);
    if (choice.role === "DRIVER") {
      window.location.assign("/fleet/driver");
      return;
    }
    const url = new URL(window.location.href);
    for (const param of ["dimension", "value", "lookup", "view"]) url.searchParams.delete(param);
    window.location.assign(url);
  }
  async function exportReport(kind: string) {
    setExportError("");
    setExporting(kind);
    try {
      const response = await apiFetch(`/analytics/overview?${query}&export=${kind}`, { cache: "no-store" });
      if (!response.ok) throw new Error("The report could not be exported. Try again.");
      const filename = response.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1];
      downloadFile(await response.blob(), filename || `kriyoconnect-analytics.${kind}`);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "The report could not be exported.");
    } finally {
      setExporting("");
    }
  }

  const section = data?.sections.find(item => item.id === tab);
  const metrics = data?.sections.flatMap(item => item.metrics) || [];
  const allSelected = section?.metrics || metrics;
  const overview = !section;
  const kpis = overview ? [...metrics].sort((a, b) => {
    const score = (id: string) => kpiPriority.includes(id) ? kpiPriority.indexOf(id) : kpiPriority.length;
    return score(a.id) - score(b.id);
  }).slice(0, 6) : allSelected;
  const ledger = allSelected.filter(metric => metric.id === "ledger_revenue" || metric.id === "ledger_expenses");
  const activity = allSelected.filter(metric => metric.unit === "count" && metric.points.length).slice(0, 4);
  const money = allSelected.filter(metric => metric.unit === "money" && metric.points.length);
  const cash = allSelected.filter(metric => ["supplier_paid", "transport_collected"].includes(metric.id));
  const trend = overview && !ledger.some(metric => metric.records) && activity.some(metric => metric.records)
    ? activity : ledger.length ? ledger : activity.length ? activity : money;
  const breakdown = section?.breakdown || (overview ? data?.sections.find(item => item.breakdown?.items.length && item.id !== "customers")?.breakdown : null);
  const comparison = data?.comparisons?.[section?.id || "finance"];
  const fresh = data ? elapsed - Date.parse(data.as_of) < 5 * 60000 && !error : false;
  const canLink = (href: string) => !access || canShowNavigation(href, access);
  const customPending = filters.period === "custom" && filterParams(filters).toString() !== query;
  const activeTab = tab === "intelligence" || tab === "actions" || section ? tab : "overview";

  function selectView(view: string) { setTab(view); updateLocation(applied, view); }
  function drillPeriod(date: string) {
    if (!data) return;
    const end = new Date(`${date}T00:00:00Z`);
    if (data.granularity === "month") end.setUTCMonth(end.getUTCMonth() + 1, 0);
    if (data.granularity === "week") end.setUTCDate(end.getUTCDate() + 6);
    const until = end.toISOString().slice(0, 10);
    apply({ ...applied, period: "custom", start: date < data.start ? data.start : date, end: until > data.end ? data.end : until });
  }

  function insightPanel() {
    return <section className={styles.panel}>
      <header className={styles.panelHeader}><div><h2>Kriyo Intelligence</h2><p>Rule-based findings from current records</p></div></header>
      {!data?.insights.length ? <div className={styles.findingEmpty}>No active findings in your current scope.</div> :
        <ul className={styles.findings}>{data.insights.map(insight => <li key={insight.title}>
          <span data-severity={insight.severity} className={styles.badge}>{insight.severity}</span>
          <div><h3>{insight.title}</h3><p>{number.format(insight.count)} matching records · {insight.method} · {reportingDate(data.as_of, data.timezone)}</p><p>{insight.impact}</p></div>
          <button type="button" className={styles.link} onClick={() => { setSeverity(insight.severity); selectView("actions"); }}>View records <ArrowRight size={14} /></button>
        </li>)}</ul>}
      {data?.forecast && <div className={styles.forecast}>
        <h3>Estimated trip deliveries</h3>
        <strong>{number.format(data.forecast.estimate)} trips</strong>
        <p>{windowLabel(data.forecast.start, data.forecast.end)} · Backtested range {data.forecast.low}–{data.forecast.high}</p>
        <p>Four-week average. Average error {data.forecast.mae} trips across {data.forecast.validation_weeks} checks, compared with {data.forecast.baseline_mae} for repeating the prior week.</p>
        <p>Use the range to review dispatch capacity.</p>
        {canLink(data.forecast.href) && <Link className={styles.link} href={data.forecast.href}>Open trip records <ArrowRight size={14} /></Link>}
      </div>}
      {data?.forecast && activeTab === "intelligence" && <div className={styles.forecastChart}>
        <ChartPanel title="Delivery forecast and recent history" detail="Observed weekly deliveries and the estimated next week"
          comparison={{ title: "Delivery forecast", unit: "count", rows: [
            ...data.forecast.history.slice(-6).map(week => ({
              label: financialDate(week.start).replace(/ \d{4}$/, ""),
              values: { Observed: week.actual, Low: null, Estimate: null, High: null },
            })),
            { label: "Forecast", values: { Observed: null, Low: data.forecast.low, Estimate: data.forecast.estimate, High: data.forecast.high } },
          ] }} currency={data.currency} canExport={data.export_allowed} />
      </div>}
      {data?.financial_forecasts?.map(forecast => <div className={styles.forecast} key={forecast.id}>
        <h3>{forecast.title} forecast</h3>
        <strong>{formatMoney(forecast.estimate, data.currency)}</strong>
        <p>{windowLabel(forecast.start, forecast.end)} · Observed-error range {formatMoney(forecast.low, data.currency)} to {formatMoney(forecast.high, data.currency)}</p>
        <p>Three-month average from closed ledger periods. Average backtest error {formatMoney(forecast.mae, data.currency)} across {forecast.validation_months} months.</p>
        <p>Review the posted accounts before using this estimate for planning.</p>
        {canLink(forecast.href) && <Link className={styles.link} href={forecast.href}>Open journal entries <ArrowRight size={14} /></Link>}
      </div>)}
    </section>;
  }
  function recentPanel() {
    if (!data?.recent?.length) return null;
    return <section className={styles.panel}>
      <header className={styles.panelHeader}><div><h2>Recent journal entries</h2><p>Latest six entries in the reporting period</p></div></header>
      <div className={styles.tableWrap}><table className={styles.table}>
        <caption className="sr-only">Recent journal entries</caption>
        <thead><tr><th scope="col">Entry</th><th scope="col">Date</th><th scope="col">Status</th><th scope="col">Debits in scope</th></tr></thead>
        <tbody>{data.recent.map(record => <tr key={record.id}>
          <td>{canLink(record.href) ? <Link href={record.href} className={styles.link}>{record.label}<ArrowRight size={13} /></Link> : record.label}</td>
          <td>{financialDate(record.date)}</td><td>{record.status === "REVERSED" ? "Reversed" : "Posted"}</td>
          <td>{formatMoney(record.amount, data.currency)}</td>
        </tr>)}</tbody>
      </table></div>
    </section>;
  }
  function actionPanel() {
    const actions = (data?.alerts || []).filter(row => severity === "all" || row.severity === severity);
    if (alertSort === "recent") actions.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    return <section className={styles.panel}>
      <header className={styles.panelHeader}><div><h2>Action center</h2><p>Current deadlines and review queues · Up to five records per rule</p></div>
        <div className={styles.actions}>
          <select className={styles.control} aria-label="Action severity" value={severity} onChange={event => setSeverity(event.target.value)}>
            <option value="all">All priorities</option><option value="critical">Critical</option><option value="high">High</option><option value="medium">Medium</option>
          </select>
          <select className={styles.control} aria-label="Sort actions" value={alertSort} onChange={event => setAlertSort(event.target.value)}>
            <option value="priority">Priority</option><option value="recent">Most recent</option>
          </select>
        </div>
      </header>
      {!actions.length ? <div className={styles.empty}>No records need attention at this priority.</div> :
        <div className={styles.tableWrap}><table className={styles.table}>
          <caption className="sr-only">Records requiring action</caption>
          <thead><tr><th scope="col">Record</th><th scope="col">Reason</th><th scope="col">Date</th><th scope="col">Priority</th></tr></thead>
          <tbody>{actions.map(row => <tr key={`${row.id}-${row.reason}`}>
            <td>{canLink(row.href) ? <Link className={styles.link} href={row.href}>{row.title}<ArrowRight size={13} /></Link> : row.title}</td>
            <td>{row.reason}</td><td>{row.date && data ? reportingDate(row.date, data.timezone) : "—"}</td><td><span data-severity={row.severity} className={styles.badge}>{row.severity}</span></td>
          </tr>)}</tbody>
        </table></div>}
    </section>;
  }

  return <main className={styles.dashboard}>
    <header className={styles.masthead}>
      <div>
        <h1>Enterprise control tower</h1>
        <p>Monitor financial performance, business operations, and work that needs attention.</p>
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.control} disabled={loading} onClick={() => setRefresh(value => value + 1)}><RefreshCw size={16} />{loading ? "Refreshing…" : "Refresh"}</button>
        <button type="button" className={styles.control} disabled={!data} onClick={() => setCustomize(true)}><Settings2 size={16} />Customize</button>
        {data?.export_allowed && <label className={styles.export}>
          <Download size={16} aria-hidden />
          <select aria-label="Export analytics report" value="" disabled={Boolean(exporting) || loading || Boolean(error)}
            onChange={event => event.target.value === "print" ? window.print() : void exportReport(event.target.value)}>
            <option value="" disabled>{exporting ? "Exporting…" : "Export report"}</option>
            <option value="csv">Download CSV</option><option value="xlsx">Download Excel</option><option value="pdf">Download PDF</option><option value="print">Print this view</option>
          </select>
        </label>}
      </div>
    </header>
    <section className={styles.command} aria-label="Reporting filters">
      <div className={styles.filters}>
        <label><span><Building2 size={14} />Organization</span>
          <select className={styles.control} aria-label="Organization" value={data?.workspace || (initialized ? workspaceKey() : "")} onChange={event => switchOrganization(event.target.value)}
            disabled={workspaces.length <= 1}>
            {workspaces.length ? workspaces.map(workspace => <option key={workspace.workspace_key} value={workspace.workspace_key}>{workspace.tenant}</option>)
              : <option value={data?.workspace || (initialized ? workspaceKey() : "")}>{data?.organization || "Current workspace"}</option>}
          </select>
        </label>
        <label><span><GitBranch size={14} />Branch</span>
          <select className={styles.control} aria-label="Branch" value={branch} disabled={!data?.branches.length && !branch}
            onChange={event => setActiveBranchId(event.target.value)}>
            <option value="">All authorized branches</option>
            {branch && !data?.branches.some(item => item.id === branch) && <option value={branch}>Selected branch</option>}
            {data?.branches.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label><span><CalendarDays size={14} />Reporting period</span>
          <select className={styles.control} aria-label="Reporting period" value={filters.period} onChange={event => {
            const period = event.target.value as Filters["period"];
            if (period === "custom") setFilters({ ...filters, period, start: data?.start || "", end: data?.end || "" });
            else apply({ ...filters, period });
          }}>{Object.entries(periods).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
        </label>
        <label><span>Group by</span><select className={styles.control} aria-label="Group by" value={filters.granularity}
          onChange={event => apply({ ...filters, granularity: event.target.value as Filters["granularity"] })}>
          <option value="auto">Automatic</option><option value="day">Day</option><option value="week">Week</option><option value="month">Month</option>
        </select></label>
        <label className={styles.compare}><input type="checkbox" checked={filters.compare} onChange={event => apply({ ...filters, compare: event.target.checked })} />Compare with prior period</label>
        <label className={styles.compare}><input type="checkbox" checked={liveRefresh} onChange={event => setLiveRefresh(event.target.checked)} />Auto-refresh</label>
        <button type="button" className={styles.link} onClick={() => apply(defaults)}>Reset reporting filters</button>
      </div>
      {(data?.dimension?.available.length || filters.dimension) && <div className={styles.dimensions}>
        <div className={styles.filters}>
          <label><span>Business dimension</span>
            <select className={styles.control} aria-label="Business dimension" value={filters.dimension}
              onChange={event => apply({ ...filters, dimension: event.target.value, value: "", lookup: "" })}>
              <option value="">All business records</option>
              {filters.dimension && !data?.dimension?.available.some(item => item.id === filters.dimension) &&
                <option value={filters.dimension}>Selected dimension</option>}
              {data?.dimension?.available.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </label>
          {filters.dimension && <>
            <label><span>Filter value</span>
              <select className={styles.control} aria-label="Business filter value" value={filters.value} disabled={loading}
                onChange={event => apply({ ...filters, value: event.target.value })}>
                <option value="">All values</option>
                {filters.value && !data?.dimension?.options.some(item => item.value === filters.value) &&
                  <option value={filters.value}>Selected value</option>}
                {data?.dimension?.options.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </label>
            {!["status", "category"].includes(filters.dimension) && <form className={styles.lookup} onSubmit={event => {
              event.preventDefault();
              apply({ ...filters, lookup: lookup.trim() });
            }}>
              <label><span>Find a filter value</span>
                <input className={styles.control} type="search" value={lookup} onChange={event => setLookup(event.target.value)} maxLength={100} />
              </label>
              <button type="submit" className={styles.control} disabled={loading}>Find</button>
            </form>}
          </>}
        </div>
        {data?.dimension?.value && <p className={styles.muted}>Showing metrics that support {data.dimension.label} in this scope.</p>}
      </div>}
      {filters.period === "custom" && <form className={styles.custom} onSubmit={event => { event.preventDefault(); apply(filters); }}>
        <label>Start date<input className={styles.control} type="date" required value={filters.start} onChange={event => setFilters({ ...filters, start: event.target.value })} /></label>
        <label>End date<input className={styles.control} type="date" required min={filters.start || undefined} value={filters.end} onChange={event => setFilters({ ...filters, end: event.target.value })} /></label>
        <button type="submit" className={styles.primary} disabled={!validRange(filters) || !customPending}>Apply range</button>
      </form>}
      {data && <div className={styles.scope}>
        <span>{windowLabel(data.start, data.end)}{data.previous && ` · vs ${windowLabel(data.previous.start, data.previous.end)}`}</span>
        <span className={styles.freshness} data-fresh={fresh}><i />{fresh ? "Updated" : "Stale"} {new Date(data.as_of).toLocaleTimeString("en-IN", { timeZone: data.timezone, hour: "2-digit", minute: "2-digit" })} · {data.timezone} · {data.currency}</span>
      </div>}
    </section>
    {(error || exportError) && <div role="alert" className={styles.error}>{error || exportError}
      {error && <button type="button" className={styles.control} onClick={() => setRefresh(value => value + 1)}>Retry</button>}
    </div>}
    {loading && !data && <div className={styles.loading}>
      <div className={styles.loadingStatus}><span role="status">Loading workspace analytics…</span><LoadingTrack /></div>
      <div className={styles.kpis} aria-hidden="true">
        {defaultLayout.slice(0, 4).map(id => <div key={id} className={styles.loadingMetric}><span /><span /></div>)}
      </div>
    </div>}
    {data && <>
      <div className={styles.printMeta}>{data.organization} · {data.branch?.name || "All authorized branches"} · {windowLabel(data.start, data.end)}
        {data.dimension?.value && ` · ${data.dimension.label}`} · Generated {data.as_of}</div>
      <nav className={styles.navigation} aria-label="Analytics sections">
        {[{ id: "overview", label: "Executive overview" }, ...data.sections, { id: "intelligence", label: "Kriyo Intelligence" },
          { id: "actions", label: "Action center" }].map(item => <button type="button" key={item.id}
          aria-current={activeTab === item.id ? "page" : undefined} onClick={() => selectView(item.id)}>{item.label}</button>)}
        {data.export_allowed && canLink("/reports") && <Link href="/reports">Reports <ArrowRight size={13} /></Link>}
      </nav>
      {activeTab === "intelligence" ? <>
        <BusinessQuestions key={`${query}-${branch}-${data.as_of}`} data={data} canLink={canLink}
          showActions={() => { setSeverity("all"); selectView("actions"); }} />
        {insightPanel()}
      </> : activeTab === "actions" ? actionPanel() : <>
        {kpis.length > 0 ? <div className={styles.kpis}>{kpis.map(metric => <KPI key={metric.id} metric={metric} currency={data.currency} canLink={canLink(metric.href)} />)}</div> :
          <div className={styles.empty}>No analytics modules are available for this workspace role.</div>}
        <div className={styles.grid}>
          {layout.map(widget => {
            if (widget === "trend" && trend.length) return <div key={widget} className={widgetStyle(widget, breakdown ? "wide" : "full")}><ChartPanel
              key={`${query}-${activeTab}-trend`} title={trend === ledger ? "Revenue and expenses" : "Period activity"}
              detail={`Reporting period by ${data.granularity}`} metrics={trend} currency={data.currency} canExport={data.export_allowed} onBucket={drillPeriod} /></div>;
            if (widget === "activity" && breakdown) return <div key={widget} className={widgetStyle(widget, trend.length ? "narrow" : "full")}><ChartPanel
              key={`${query}-${activeTab}-distribution`} title={breakdown.title} detail="Records in the selected period"
              distribution={breakdown} currency={data.currency} canExport={data.export_allowed} /></div>;
            if (widget === "cash" && cash.length) return <div key={widget} className={widgetStyle(widget, data.aging ? "half" : "full")}><ChartPanel
              key={`${query}-${activeTab}-cash`} title="Recorded cash activity" detail="Receipts and supplier payments recorded in INR"
              metrics={cash} currency={data.currency} canExport={data.export_allowed} onBucket={drillPeriod} /></div>;
            if (widget === "aging" && (overview || section?.id === "finance") && data.aging) return <div key={widget} className={widgetStyle(widget, cash.length ? "half" : "full")}><ChartPanel
              key={`${branch}-aging`} title="Receivable and payable aging" detail="Current open balances by invoice due date"
              aging={data.aging} currency={data.currency} canExport={data.export_allowed} /></div>;
            if (widget === "comparison" && comparison && (!overview || comparison.rows.length > 1)) return <Fragment key={widget}>
              <div className={widgetStyle(widget, "full")}><ChartPanel
                key={`${query}-${activeTab}-comparison`} title={comparison.title}
                detail={section?.id === "sales" ? "Quotation milestones for the selected creation cohort" : "Comparison within the selected reporting scope"}
                comparison={overview || section?.id === "finance" ? {
                  ...comparison,
                  rows: comparison.rows.map(row => ({ ...row, key: data.branches.some(item => item.id === row.key) ? row.key : null })),
                } : comparison} currency={data.currency} canExport={data.export_allowed}
                onCategory={overview || section?.id === "finance" ? key => {
                  if (data.branches.some(item => item.id === key)) setActiveBranchId(key);
                } : undefined} /></div>
              {section?.id === "finance" && ["waterfall", "departments", "revenue_changes"].map(id => {
                const comparison = data.comparisons?.[id];
                return comparison?.rows.length ? <div key={id} className={widgetStyle(widget, "half")}>
                  <ChartPanel key={`${query}-${id}`} title={comparison.title} detail="Largest recorded contributions in scope"
                    comparison={comparison} currency={data.currency} canExport={data.export_allowed}
                    onCategory={id === "departments" ? value => apply({ ...applied, dimension: "department", value, lookup: "" }) : undefined} />
                </div> : null;
              })}
            </Fragment>;
            if (widget === "calendar" && data.calendar && (overview || section?.id === data.calendar.section)) {
              return <div key={widget} className={widgetStyle(widget, "full")}><WidgetBoundary>
                <ActivityCalendar data={data.calendar} key={`${query}-${branch}`}
                  drill={date => apply({ ...applied, period: "custom", start: date, end: date, granularity: "day" })} />
              </WidgetBoundary></div>;
            }
            if (widget === "insights" && overview) return <div key={widget} className={widgetStyle(widget, "full")}>{insightPanel()}</div>;
            if (widget === "actions" && overview) return <div key={widget} className={widgetStyle(widget, "full")}>{actionPanel()}</div>;
            if (widget === "records" && data.recent?.length && (overview || section?.id === "finance")) {
              return <div key={widget} className={widgetStyle(widget, "full")}>{recentPanel()}</div>;
            }
            return null;
          })}
        </div>
      </>}
    </>}
    <Dialog open={customize} onClose={() => setCustomize(false)} maxWidth="sm" fullWidth>
      <DialogTitle className={styles.panelHeader}>Customize dashboard<button type="button" className={styles.iconButton} aria-label="Close customization" onClick={() => setCustomize(false)}><X size={18} /></button></DialogTitle>
      <DialogContent>
        <p className={styles.muted}>Choose, reorder, and resize widgets for your workspace on this device.</p>
        <div className={styles.preferences}>{[...layout, ...defaultLayout.filter(id => !layout.includes(id))].map(id => <div key={id}
          onDragOver={event => { if (dragged && layout.includes(id)) event.preventDefault(); }}
          onDrop={event => { event.preventDefault(); dropWidget(id); }}>
          <label>
            {layout.includes(id) && <span draggable className={styles.grip} title="Drag to reorder"
              onDragStart={event => { event.dataTransfer.setData("text/plain", id); setDragged(id); }}
              onDragEnd={() => setDragged(null)}><GripVertical size={16} aria-hidden /></span>}
            <input type="checkbox" checked={layout.includes(id)} onChange={event => saveLayout(event.target.checked ? [...layout, id] : layout.filter(item => item !== id))} />{chartNames[id]}
          </label>
          <div className={styles.actions}>
            <select className={styles.control} aria-label={`Width of ${chartNames[id]}`} value={widgetSizes[id] || "default"}
              disabled={!layout.includes(id)} onChange={event => resizeWidget(id, event.target.value as WidgetSize)}>
              <option value="default">Default width</option><option value="half">Half width</option><option value="full">Full width</option>
            </select>
            <button type="button" className={styles.iconButton} aria-label={`Move ${chartNames[id]} up`} disabled={layout.indexOf(id) <= 0} onClick={() => moveWidget(id, -1)}><ArrowUp size={15} /></button>
            <button type="button" className={styles.iconButton} aria-label={`Move ${chartNames[id]} down`}
              disabled={!layout.includes(id) || layout.indexOf(id) === layout.length - 1} onClick={() => moveWidget(id, 1)}><ArrowDown size={15} /></button>
          </div>
        </div>)}</div>
        <button type="button" className={styles.control} onClick={() => { saveLayout(defaultLayout); saveWidgetSizes({}); }}>Restore default layout</button>
      </DialogContent>
    </Dialog>
  </main>;
}
