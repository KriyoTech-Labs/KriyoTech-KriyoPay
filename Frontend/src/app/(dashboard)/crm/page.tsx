"use client";

import { useContext, useEffect, useId, useState } from "react";
import Link from "next/link";
import { Alert, Button, Skeleton } from "@mui/material";
import {
  Activity as ActivityIcon, ArrowRight, ArrowUpRight, Building2, CalendarDays,
  ChartNoAxesCombined, Clock3, ContactRound, Plus, Target, Trophy, UsersRound,
} from "lucide-react";
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { UiTab, UiTabList, UiTabPanel, UiTabs } from "@/components/product-ui";
import { WorkspaceAccessContext } from "@/components/workspace-access-context";
import { activitiesApi, dashboardApi, pipelinesApi, tasksApi, type DashboardScope } from "@/lib/crm-api";
import { canOpenWorkspacePage } from "@/lib/navigation-access";
import { FunnelChart } from "./components/FunnelChart";
import { PerformanceChart } from "./components/PerformanceChart";
import { PipelineChart } from "./components/PipelineChart";
import { SourcesChart } from "./components/SourcesChart";
import styles from "./dashboard.module.css";

const periods = [
  { days: 7, label: "Last 7 days" },
  { days: 30, label: "Last 30 days" },
  { days: 90, label: "Last 90 days" },
  { days: 180, label: "Last 6 months" },
  { days: 365, label: "Last year" },
];

const shortcuts = [
  { href: "/crm/leads", label: "Lead register", icon: UsersRound },
  { href: "/crm/companies", label: "Companies", icon: Building2 },
  { href: "/crm/contacts", label: "Contacts", icon: ContactRound },
  { href: "/crm/reports", label: "Reports & analytics", icon: ChartNoAxesCombined },
];

const currency = new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", maximumFractionDigits: 0,
});
const number = new Intl.NumberFormat("en-IN");
const shortDate = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" });
const chartDate = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const crmDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", dateStyle: "short" });
const formatChartDate = (date: string) => chartDate.format(new Date(`${date}T00:00:00Z`));

type Metrics = Awaited<ReturnType<typeof dashboardApi.metrics>>;
type Funnel = Awaited<ReturnType<typeof dashboardApi.funnel>>;
type Trend = Awaited<ReturnType<typeof dashboardApi.timeseries>>;
type Activity = Awaited<ReturnType<typeof activitiesApi.list>>["results"][number];

function DataMessage({ loading, failed, empty }: { loading: boolean; failed: boolean; empty: string }) {
  return loading
    ? <Skeleton variant="rounded" height={96} aria-label="Loading sales data" />
    : <p className={styles.message}>{failed ? "Could not load this data." : empty}</p>;
}

function SalesTrend({ mode = "leads" }: { mode?: "leads" | "revenue" }) {
  const [days, setDays] = useState(30);
  const [result, setResult] = useState<{ days: number; trend: Trend | null }>();
  const gradient = useId();
  const loading = result?.days !== days;
  const trend = loading ? undefined : result.trend;
  const revenue = mode === "revenue";

  useEffect(() => {
    let active = true;
    dashboardApi.timeseries(days).then(
      (trend) => { if (active) setResult({ days, trend }); },
      () => { if (active) setResult({ days, trend: null }); },
    );
    return () => { active = false; };
  }, [days]);

  const rows = revenue ? trend?.deals_won_over_time : trend?.leads_over_time;
  const values = new Map(rows?.map((row) => [row.date, "revenue" in row ? Number(row.revenue) : row.count]));
  const end = new Date(`${crmDate.format(new Date())}T00:00:00Z`).getTime();
  const points = Array.from({ length: days }, (_, index) => {
    const date = new Date(end - (days - 1 - index) * 86_400_000).toISOString().slice(0, 10);
    return { date, value: values.get(date) ?? 0 };
  });
  const total = points.reduce((sum, point) => sum + point.value, 0);
  const format = (value: number) => revenue ? currency.format(value) : number.format(value);
  // Aggregate longer ranges by week so daily spikes remain legible on smaller screens.
  const chartPoints = days <= 90 ? points : points.filter((_, index) => index % 7 === 0).map((point, index) => ({
    date: point.date,
    value: points.slice(index * 7, index * 7 + 7).reduce((sum, entry) => sum + entry.value, 0),
  }));

  return (
    <section className={styles.panel} aria-label={revenue ? "Won revenue trend" : "Lead trend"}>
      <header className={styles.panelHeader}>
        <div>
          <h2>{revenue ? "Won revenue" : "Lead activity"}</h2>
          <p>{revenue ? "Revenue from won deals" : "New leads created"}{days > 90 ? " · weekly totals" : ""}</p>
        </div>
        <label className={styles.period}>
          <CalendarDays size={15} aria-hidden="true" />
          <select aria-label={revenue ? "Revenue period" : "Lead activity period"} value={days} onChange={(event) => setDays(Number(event.target.value))}>
            {periods.map((period) => <option key={period.days} value={period.days}>{period.label}</option>)}
          </select>
        </label>
      </header>
      <div className={styles.trendValue} aria-live="polite">{trend ? format(total) : "—"}</div>
      <div className={styles.plot}>
        {loading || !trend || total === 0 ? (
          <DataMessage loading={loading} failed={trend === null} empty={revenue ? "No won revenue in this period." : "No new leads in this period."} />
        ) : (
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <AreaChart data={chartPoints} margin={{ top: 10, right: 8, bottom: 0, left: 0 }} accessibilityLayer>
              <defs>
                <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#27865f" stopOpacity={0.25} />
                  <stop offset="100%" stopColor="#27865f" stopOpacity={0.025} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="#e6eee8" strokeDasharray="4 4" />
              <XAxis dataKey="date" tickFormatter={formatChartDate} tickLine={false} axisLine={false} tickMargin={10} minTickGap={28} tick={{ fontSize: 11, fill: "#52695e" }} />
              <YAxis width={revenue ? 65 : 26} allowDecimals={false} tickLine={false} axisLine={false} tickFormatter={format} tick={{ fontSize: 11, fill: "#52695e" }} />
              <Tooltip labelFormatter={(label) => formatChartDate(String(label))} formatter={(value) => format(Number(value))} />
              <Area type="monotone" name={revenue ? "Won revenue" : "New leads"} dataKey="value" stroke="#17724e" strokeWidth={2.5} fill={`url(#${gradient})`} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}

function RecentSalesActivity({ activities, destination }: { activities: Activity[] | null | undefined; destination: boolean }) {
  return (
    <section className={styles.panel}>
      <header className={styles.panelHeader}>
        <div><h2>Recent activity</h2><p>Latest updates across your workspace</p></div>
        {destination && <Link className={styles.textLink} href="/crm/activities">View all <ArrowRight size={14} /></Link>}
      </header>
      {activities?.length ? (
        <ul className={styles.activityList}>
          {activities.map((activity) => (
            <li key={activity.id}>
              <span className={styles.activityIcon}><ActivityIcon size={16} aria-hidden="true" /></span>
              <div><strong>{activity.subject}</strong><span>{activity.kind.toLowerCase().replaceAll("_", " ")}</span></div>
              <time dateTime={activity.created_at}>{shortDate.format(new Date(activity.created_at))}</time>
            </li>
          ))}
        </ul>
      ) : <DataMessage loading={activities === undefined} failed={activities === null} empty="No sales activity yet." />}
    </section>
  );
}

function UpcomingFollowUps() {
  const [tasks, setTasks] = useState<Awaited<ReturnType<typeof tasksApi.upcoming>> | null>();

  useEffect(() => {
    let active = true;
    tasksApi.upcoming().then(
      (tasks) => { if (active) setTasks(tasks); },
      () => { if (active) setTasks(null); },
    );
    return () => { active = false; };
  }, []);

  return (
    <section className={styles.panel}>
      <header className={styles.panelHeader}><div><h2>Upcoming follow-ups</h2><p>Open tasks due in the next 7 days or already overdue</p></div></header>
      {tasks?.length ? (
        <ul className={styles.activityList}>
          {tasks.map((task) => (
            <li key={task.id}>
              <span className={styles.activityIcon}><Clock3 size={16} aria-hidden="true" /></span>
              <div><strong>{task.title}</strong><span>{task.priority.toLowerCase()} priority</span></div>
              {task.due_at && <time dateTime={task.due_at}>{shortDate.format(new Date(task.due_at))}</time>}
            </li>
          ))}
        </ul>
      ) : <DataMessage loading={tasks === undefined} failed={tasks === null} empty="No upcoming follow-ups." />}
    </section>
  );
}

export default function SalesDashboardPage() {
  const access = useContext(WorkspaceAccessContext);
  const [metrics, setMetrics] = useState<Metrics | null>();
  const [funnel, setFunnel] = useState<Funnel | null>();
  const [activities, setActivities] = useState<Activity[] | null>();
  const [retry, setRetry] = useState(0);
  const [scope, setScope] = useState<DashboardScope>({});
  const [draft, setDraft] = useState<DashboardScope>({});
  const [owners, setOwners] = useState<Awaited<ReturnType<typeof dashboardApi.performance>>>([]);
  const [pipelines, setPipelines] = useState<Awaited<ReturnType<typeof pipelinesApi.list>>>([]);
  const canViewPipeline = canOpenWorkspacePage("/crm/opportunities", access);
  const canAddLead = canOpenWorkspacePage("/crm/leads", access) && access?.role !== "AUDITOR" && access?.workspace_writable !== false;
  const canViewActivity = canOpenWorkspacePage("/crm/activities", access);
  const availableShortcuts = shortcuts.filter(({ href }) => canOpenWorkspacePage(href, access));

  useEffect(() => {
    let active = true;
    dashboardApi.metrics(scope).then(
      (metrics) => { if (active) setMetrics(metrics); },
      () => { if (active) setMetrics(null); },
    );
    dashboardApi.funnel(scope).then(
      (funnel) => { if (active) setFunnel(funnel); },
      () => { if (active) setFunnel(null); },
    );
    activitiesApi.list({ page_size: 5 }).then(
      ({ results }) => { if (active) setActivities(results); },
      () => { if (active) setActivities(null); },
    );
    return () => { active = false; };
  }, [retry, scope]);

  useEffect(() => {
    let active = true;
    dashboardApi.performance().then((rows) => { if (active) setOwners(rows); }, () => {});
    pipelinesApi.list().then((rows) => { if (active) setPipelines(rows); }, () => {});
    return () => { active = false; };
  }, []);

  const cards = [
    { title: "Total leads", value: metrics?.total_leads, detail: metrics && `${number.format(metrics.new_leads)} marked new`, icon: UsersRound, tone: "mint" },
    { title: "Qualified leads", value: metrics?.qualified_leads, detail: metrics && `${metrics.total_leads ? Math.round(metrics.qualified_leads / metrics.total_leads * 100) : 0}% of all leads`, icon: Target, tone: "teal" },
    { title: "Open opportunities", value: metrics?.active_opportunities, detail: metrics?.weighted_pipeline_value != null ? `${currency.format(Number(metrics.weighted_pipeline_value))} weighted` : null, icon: ChartNoAxesCombined, tone: "blue" },
    { title: "Won deals", value: metrics?.won_deals, detail: metrics
      ? `${number.format(metrics.lost_deals)} lost${metrics.avg_deal_size != null ? ` · ${currency.format(Number(metrics.avg_deal_size))} average win` : ""}`
      : null, icon: Trophy, tone: "amber" },
  ];

  return (
    <main className={styles.dashboard}>
      <header className={styles.heading}>
        <h1>Sales overview</h1>
        <div className={styles.actions}>
          {canViewPipeline && <Button component={Link} href="/crm/opportunities" variant="outlined" endIcon={<ArrowUpRight size={16} />}>View pipeline</Button>}
          {canAddLead && <Button component={Link} href="/crm/leads?new=1" variant="contained" disableElevation startIcon={<Plus size={17} />}>Add lead</Button>}
        </div>
      </header>

      {metrics === null && (
        <Alert severity="error" action={<Button onClick={() => { setMetrics(undefined); setRetry((attempt) => attempt + 1); }}>Retry</Button>}>
          Could not load sales metrics.
        </Alert>
      )}

      <form className={styles.scope} aria-label="Snapshot filters" onSubmit={(event) => {
        event.preventDefault();
        setMetrics(undefined);
        setFunnel(undefined);
        setScope({ ...draft });
      }}>
        <label>Owner<select value={draft.owner || ""} onChange={(event) => setDraft({ ...draft, owner: event.target.value })}><option value="">All owners</option>{owners.map((owner) => <option key={owner.user_id} value={owner.user_id}>{owner.user_name}</option>)}</select></label>
        <label>Deal pipeline<select value={draft.pipeline || ""} onChange={(event) => setDraft({ ...draft, pipeline: event.target.value })}><option value="">All pipelines</option>{pipelines.map((pipeline) => <option key={pipeline.id} value={pipeline.id}>{pipeline.name}</option>)}</select></label>
        <label>Created from<input type="date" value={draft.start_date || ""} max={draft.end_date || undefined} onChange={(event) => setDraft({ ...draft, start_date: event.target.value })} /></label>
        <label>Created to<input type="date" value={draft.end_date || ""} min={draft.start_date || undefined} onChange={(event) => setDraft({ ...draft, end_date: event.target.value })} /></label>
        <Button type="submit" size="small" variant="outlined">Apply</Button>
      </form>

      <section className={styles.hero} aria-label="Sales snapshot">
        <div className={styles.heroValue}>
          <h2>Open pipeline value</h2>
          <strong>{metrics ? currency.format(Number(metrics.pipeline_value)) : "—"}</strong>
          <p>{metrics ? `${number.format(metrics.active_opportunities)} open opportunities` : "Across your workspace"}</p>
        </div>
        <dl className={styles.heroStats}>
          <div><dt>Lead conversion</dt><dd>{metrics ? `${number.format(metrics.conversion_rate)}%` : "—"}</dd></div>
          <div><dt>Won revenue</dt><dd>{metrics?.won_revenue != null ? currency.format(Number(metrics.won_revenue)) : "—"}</dd></div>
          <div><dt>Overdue follow-ups</dt><dd>{metrics?.overdue_tasks != null ? number.format(metrics.overdue_tasks) : "—"}</dd></div>
        </dl>
      </section>

      <section className={styles.metrics} aria-label="Workspace sales metrics">
        {cards.map(({ title, value, detail, icon: Icon, tone }) => (
          <div key={title} className={styles.metric}>
            <span className={styles.metricIcon} data-tone={tone}><Icon size={19} aria-hidden="true" /></span>
            <span className={styles.metricLabel}>{title}</span>
            <strong className={styles.metricValue}>{value === undefined ? "—" : number.format(value)}</strong>
            {detail && <span className={styles.metricDetail}>{detail}</span>}
          </div>
        ))}
      </section>

      <UiTabs defaultValue="overview">
        <div className={styles.tabs}>
          <UiTabList aria-label="Sales dashboard views">
            <UiTab value="overview">Overview</UiTab>
            <UiTab value="leads">Lead insights</UiTab>
            <UiTab value="pipeline">Pipeline</UiTab>
            <UiTab value="revenue">Revenue</UiTab>
            <UiTab value="activity">Activity</UiTab>
          </UiTabList>
        </div>
        <UiTabPanel value="overview">
          <div className={styles.columns}>
            <SalesTrend />
            <section className={styles.panel}>
              <header className={styles.panelHeader}><div><h2>Lead status</h2><p>Current distribution across your register</p></div></header>
              {funnel?.[0]?.count ? (
                <ul className={styles.statusList}>
                  {funnel.slice(1).map(({ stage, count, rate }) => (
                    <li key={stage}>
                      <div><span>{stage}</span><strong>{number.format(count)}</strong></div>
                      <div className={styles.track} aria-hidden="true"><span style={{ width: `${rate}%` }} /></div>
                    </li>
                  ))}
                </ul>
              ) : <DataMessage loading={funnel === undefined} failed={funnel === null} empty="No leads to break down yet." />}
            </section>
            <RecentSalesActivity activities={activities} destination={canViewActivity} />
            {availableShortcuts.length > 0 && (
              <nav className={styles.panel} aria-label="CRM shortcuts">
                <header className={styles.panelHeader}><h2>Quick access</h2></header>
                <div className={styles.shortcutList}>
                  {availableShortcuts.map(({ href, label, icon: Icon }) => (
                    <Link href={href} key={href}><Icon size={17} aria-hidden="true" />{label}<ArrowUpRight size={15} aria-hidden="true" /></Link>
                  ))}
                </div>
              </nav>
            )}
          </div>
        </UiTabPanel>
        <UiTabPanel value="leads">
          <div className={styles.columns}><SalesTrend /><SourcesChart /><FunnelChart /></div>
        </UiTabPanel>
        <UiTabPanel value="pipeline"><PipelineChart showDetails /></UiTabPanel>
        <UiTabPanel value="revenue">
          <div className={styles.columns}><SalesTrend mode="revenue" /><PerformanceChart /></div>
        </UiTabPanel>
        <UiTabPanel value="activity">
          <div className={styles.columns}><RecentSalesActivity activities={activities} destination={canViewActivity} /><UpcomingFollowUps /></div>
        </UiTabPanel>
      </UiTabs>
    </main>
  );
}
