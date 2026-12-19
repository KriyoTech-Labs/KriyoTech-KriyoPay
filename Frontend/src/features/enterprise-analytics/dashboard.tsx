"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import {
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useState,
  useMemo,
  type ReactNode,
} from "react";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import Grid from "@mui/material/Grid";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import Select from "@mui/material/Select";
import MenuItem from "@mui/material/MenuItem";
import FormControl from "@mui/material/FormControl";
import InputLabel from "@mui/material/InputLabel";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";

import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Paper from "@mui/material/Paper";
import Divider from "@mui/material/Divider";
import { BarChart } from "@mui/x-charts/BarChart";
import { LineChart } from "@mui/x-charts/LineChart";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Building2,
  CalendarDays,
  Download,
  GitBranch,
  GripVertical,
  RefreshCw,
  Settings2,
  X,
  Filter,
} from "lucide-react";
import { WorkspaceAccessContext } from "@/components/workspace-access-context";
import { LoadingTrack } from "@/components/workspace-loading";
import {
  accessToken,
  activeBranchId,
  apiFetch,
  setActiveBranchId,
  workspaceKey,
} from "@/lib/api";
import {
  apiError,
  financialDate,
  financialErrorMessage,
  formatMoney,
} from "@/lib/finance";
import { canShowNavigation } from "@/lib/navigation-access";
import { authStorage } from "@/lib/partner";
import { downloadFile } from "./download";
import {
  defaults,
  filterParams,
  periods,
  readFilters,
  validRange,
  type Filters,
} from "./filters";
import type { AnalyticsData, AnalyticsMetric } from "./types";
import { WidgetBoundary } from "./widget-boundary";
import { BusinessQuestions } from "./questions";
import { ActivityCalendar } from "./calendar";
import { MainCard } from "@/mantis";

const number = new Intl.NumberFormat("en-IN");
const chartNames = {
  trend: "Performance trends",
  activity: "Workflow distribution",
  cash: "Recorded cash activity",
  aging: "Receivable and payable aging",
  comparison: "Business comparisons",
  calendar: "Activity calendar",
  insights: "Kriyo Intelligence",
  actions: "Action center",
  records: "Recent journal entries",
};
type Widget = keyof typeof chartNames;
type WidgetSize = "default" | "half" | "full";
const defaultLayout = Object.keys(chartNames) as Widget[];
const kpiPriority = [
  "ledger_revenue",
  "ledger_expenses",
  "ledger_result",
  "invoice_uploads",
  "transport_bookings",
  "delivered_trips",
  "supplier_overdue",
];
const windowLabel = (start: string, end: string) =>
  start === end
    ? financialDate(start)
    : `${financialDate(start)} – ${financialDate(end)}`;
const reportingDate = (value: string, timezone: string) =>
  value.includes("T")
    ? new Intl.DateTimeFormat("en-IN", {
        timeZone: timezone,
        day: "numeric",
        month: "short",
        year: "numeric",
      }).format(new Date(value))
    : financialDate(value);

function loadLayout(key: string): Widget[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) || "null");
    if (Array.isArray(saved))
      return Array.from(
        new Set(
          saved.filter(
            (id): id is Widget =>
              typeof id === "string" && Object.hasOwn(chartNames, id),
          ),
        ),
      );
  } catch {
    /* Storage can be unavailable in private browsing. */
  }
  return defaultLayout;
}

function Sparkline({ metric }: { metric: AnalyticsMetric }) {
  if (!metric.records || metric.points.length < 2) return null;
  const values = metric.points.map((point) => Number(point.value));
  const low = Math.min(...values);
  const high = Math.max(...values);
  const points = values
    .map(
      (value, index) =>
        `${(index * 83) / (values.length - 1)},${22 - ((value - low) * 20) / (high - low || 1)}`,
    )
    .join(" ");
  return (
    <svg
      viewBox="0 0 85 24"
      width="85"
      height="24"
      aria-hidden="true"
      style={{ display: "block" }}
    >
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

function KPI({
  metric,
  currency,
  canLink,
}: {
  metric: AnalyticsMetric;
  currency: string;
  canLink: boolean;
}) {
  const formatted = (value: string | number) =>
    metric.unit === "money"
      ? formatMoney(String(value), currency)
      : `${number.format(Number(value))}${metric.unit === "percent" ? "%" : ""}`;
  const change = metric.change;
  return (
    <MainCard
      variant="outlined"
      sx={{ height: "100%", display: "flex", flexDirection: "column" }}
    >
      <Stack sx={{ gap: 1, flex: 1 }}>
        <Stack
          direction="row"
          sx={{
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 1,
          }}
        >
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography
              variant="subtitle1"
              color="text.secondary"
              sx={{ mb: 0.5 }}
            >
              {metric.label}
            </Typography>
            {canLink ? (
              <Box
                component={Link}
                href={metric.href}
                sx={{ textDecoration: "none", color: "inherit" }}
              >
                {metric.label}
                <ArrowRight size={14} aria-hidden />
              </Box>
            ) : (
              <span>{metric.label}</span>
            )}
            <details>
              <summary aria-label={`Definition of ${metric.label}`}>ⓘ</summary>
              <p>{metric.definition}</p>
            </details>
          </Box>
        </Stack>
        <Typography variant="h4" sx={{ fontWeight: 600 }}>
          {metric.value === null ? "—" : formatted(metric.value)}
        </Typography>
      </Stack>
      <Divider sx={{ my: 1 }} />
      <Stack
        direction="row"
        sx={{
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 1,
        }}
      >
        <Stack direction="row" sx={{ gap: 1, alignItems: "center" }}>
          {metric.snapshot ? (
            <Typography variant="caption" color="text.secondary">
              Current snapshot
            </Typography>
          ) : metric.value === null ? (
            <Typography variant="caption" color="text.secondary">
              No recorded activity
            </Typography>
          ) : change !== null ? (
            <Stack direction="row" sx={{ gap: 0.5, alignItems: "center" }}>
              {change > 0 && <ArrowUp size={13} aria-hidden />}
              {change < 0 && <ArrowDown size={13} aria-hidden />}
              <Typography
                variant="caption"
                sx={{
                  fontWeight: 600,
                  color:
                    change > 0
                      ? "success.main"
                      : change < 0
                        ? "error.main"
                        : "text.secondary",
                }}
              >
                {change > 0 ? "+" : ""}
                {change}% vs prior
              </Typography>
            </Stack>
          ) : metric.previous === 0 || metric.previous === "0.00" ? (
            <Typography variant="caption" color="text.secondary">
              Prior period: 0
            </Typography>
          ) : (
            <Typography variant="caption" color="text.secondary">
              Selected period
            </Typography>
          )}
          {metric.previous !== null && change !== null && (
            <Typography variant="caption" color="text.secondary">
              Prior {formatted(metric.previous)}
            </Typography>
          )}
        </Stack>
        <Sparkline metric={metric} />
      </Stack>
    </MainCard>
  );
}

function DashboardChartPanel({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <MainCard variant="outlined" sx={{ height: "100%" }}>
      <Stack sx={{ gap: 1.5 }}>
        <Box>
          <Typography variant="h6" sx={{ fontWeight: 650 }}>
            {title}
          </Typography>
          {description && (
            <Typography variant="body2" color="text.secondary">
              {description}
            </Typography>
          )}
        </Box>
        {children}
      </Stack>
    </MainCard>
  );
}

const chartColors = [
  "#3478D4",
  "#34BFC0",
  "#7A6CE0",
  "#E6A23C",
  "#D76868",
  "#608D73",
];

export default function EnterpriseAnalytics() {
  const access = useContext(WorkspaceAccessContext);
  const accessStamp = access ? JSON.stringify(access) : "";
  const [filters, setFilters] = useState<Filters>(defaults);
  const [applied, setApplied] = useState<Filters>(defaults);
  const [tab, setTab] = useState("overview");
  const [initialized, setInitialized] = useState(false);
  const [branch, setBranch] = useState("");
  const [workspaces, setWorkspaces] = useState<
    { workspace_key: string; tenant: string; role: string }[]
  >([]);
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState("");
  const [exportError, setExportError] = useState("");
  const [customize, setCustomize] = useState(false);
  const [layout, setLayout] = useState<Widget[]>(defaultLayout);
  const [widgetSizes, setWidgetSizes] = useState<
    Partial<Record<Widget, WidgetSize>>
  >({});
  const [dragged, setDragged] = useState<Widget | null>(null);
  const [severity, setSeverity] = useState("all");
  const [alertSort, setAlertSort] = useState("priority");
  const [lookup, setLookup] = useState("");
  const [liveRefresh, setLiveRefresh] = useState(false);
  const viewer = (access as { id?: string } | null)?.id;
  const layoutKey = viewer
    ? `kriyoconnect:analytics:layout:${workspaceKey()}:${viewer}`
    : "";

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
      setRefresh((value) => value + 1);
      setFilters((previous) => ({ ...previous, value: "", lookup: "" }));
      setApplied((previous) => ({ ...previous, value: "", lookup: "" }));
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
    if (accessToken())
      void apiFetch("/auth/workspaces")
        .then(async (response) => {
          if (response.ok) setWorkspaces(await response.json());
        })
        .catch(() => {});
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
      const stored = JSON.parse(
        localStorage.getItem(`${layoutKey}:sizes`) || "{}",
      );
      if (stored && typeof stored === "object") setWidgetSizes(stored);
    } catch {
      setWidgetSizes({});
    }
  }, [layoutKey]);

  useEffect(() => {
    if (!liveRefresh) return;
    const refreshVisibleReport = () => {
      if (!document.hidden) setRefresh((value) => value + 1);
    };
    const timer = window.setInterval(refreshVisibleReport, 90000);
    return () => window.clearInterval(timer);
  }, [liveRefresh]);

  const query = filterParams(applied).toString();
  useEffect(() => {
    if (!initialized) return;
    if (!validRange(readFilters(new URLSearchParams(query)))) {
      setData(null);
      setLoading(false);
      setError("Choose a valid custom range of up to 366 days.");
      return;
    }
    let active = true;
    setLoading(true);
    setError("");
    const controller = new AbortController();
    async function load() {
      try {
        if (!accessToken())
          throw new Error("Sign in to view workspace analytics.");
        const response = await apiFetch(`/analytics/overview?${query}`, {
          signal: controller.signal,
        });
        const body = await response.json().catch(() => null);
        if (!active) return;
        if (!response.ok) {
          if (response.status < 500) setData(null);
          const detail = Array.isArray(body?.non_field_errors)
            ? body.non_field_errors[0]
            : null;
          throw new Error(
            detail ||
              apiError(body, "Analytics could not be loaded. Try again."),
          );
        }
        if (!Array.isArray(body?.sections))
          throw new Error("Analytics could not be loaded. Try again.");
        setData(body);
        setElapsed(Date.now());
      } catch (err) {
        if (active)
          setError(
            financialErrorMessage(
              err,
              "Analytics could not be loaded. Try again.",
            ),
          );
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
      controller.abort();
    };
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
      try {
        localStorage.setItem(layoutKey, JSON.stringify(next));
      } catch {
        /* Layout still applies in this session. */
      }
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
      try {
        localStorage.setItem(`${layoutKey}:sizes`, JSON.stringify(sizes));
      } catch {
        /* Keep session preferences. */
      }
    }
  }
  function widgetStyle(
    id: Widget,
    fallback: "wide" | "narrow" | "half" | "full",
  ) {
    const size = widgetSizes[id];
    return size === "half" || size === "full" ? size : fallback;
  }
  function dropWidget(target: Widget) {
    if (!dragged || dragged === target || !layout.includes(target)) return;
    const next = layout.filter((id) => id !== dragged);
    next.splice(layout.indexOf(target), 0, dragged);
    saveLayout(next);
    setDragged(null);
  }
  function switchOrganization(key: string) {
    const choice = workspaces.find(
      (workspace) => workspace.workspace_key === key,
    );
    if (!choice || key === workspaceKey()) return;
    authStorage.removeItem("kriyopay_branch");
    authStorage.setItem("kriyopay_workspace", key);
    if (choice.role === "DRIVER") {
      window.location.assign("/fleet/driver");
      return;
    }
    const url = new URL(window.location.href);
    for (const param of ["dimension", "value", "lookup", "view"])
      url.searchParams.delete(param);
    window.location.assign(url);
  }
  async function exportReport(kind: string) {
    setExportError("");
    setExporting(kind);
    try {
      const response = await apiFetch(
        `/analytics/overview?${query}&export=${kind}`,
        { cache: "no-store" },
      );
      if (!response.ok)
        throw new Error("The report could not be exported. Try again.");
      const filename = response.headers
        .get("Content-Disposition")
        ?.match(/filename="([^"]+)"/)?.[1];
      downloadFile(
        await response.blob(),
        filename || `kriyoconnect-analytics.${kind}`,
      );
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : "The report could not be exported.",
      );
    } finally {
      setExporting("");
    }
  }

  const section = data?.sections.find((item) => item.id === tab);
  const metrics = data?.sections.flatMap((item) => item.metrics) || [];
  const allSelected = section?.metrics || metrics;
  const overview = !section;
  const kpis = overview
    ? [...metrics]
        .sort((a, b) => {
          const score = (id: string) =>
            kpiPriority.includes(id)
              ? kpiPriority.indexOf(id)
              : kpiPriority.length;
          return score(a.id) - score(b.id);
        })
        .slice(0, 6)
    : allSelected;
  const ledger = allSelected.filter(
    (metric) =>
      metric.id === "ledger_revenue" || metric.id === "ledger_expenses",
  );
  const activity = allSelected
    .filter((metric) => metric.unit === "count" && metric.points.length)
    .slice(0, 4);
  const money = allSelected.filter(
    (metric) => metric.unit === "money" && metric.points.length,
  );
  const cash = allSelected.filter((metric) =>
    ["supplier_paid", "transport_collected"].includes(metric.id),
  );
  const trend =
    overview &&
    !ledger.some((metric) => metric.records) &&
    activity.some((metric) => metric.records)
      ? activity
      : ledger.length
        ? ledger
        : activity.length
          ? activity
          : money;
  const breakdown =
    section?.breakdown ||
    (overview
      ? data?.sections.find(
          (item) => item.breakdown?.items.length && item.id !== "customers",
        )?.breakdown
      : null);
  const comparison = data?.comparisons?.[section?.id || "finance"];
  const fresh = data
    ? elapsed - Date.parse(data.as_of) < 5 * 60000 && !error
    : false;
  const canLink = (href: string) => !access || canShowNavigation(href, access);
  const customPending =
    filters.period === "custom" && filterParams(filters).toString() !== query;
  const activeTab =
    tab === "intelligence" || tab === "actions" || section ? tab : "overview";

  function selectView(view: string) {
    setTab(view);
    updateLocation(applied, view);
  }
  function drillPeriod(date: string) {
    if (!data) return;
    const end = new Date(`${date}T00:00:00Z`);
    if (data.granularity === "month") end.setUTCMonth(end.getUTCMonth() + 1, 0);
    if (data.granularity === "week") end.setUTCDate(end.getUTCDate() + 6);
    const until = end.toISOString().slice(0, 10);
    apply({
      ...applied,
      period: "custom",
      start: date < data.start ? data.start : date,
      end: until > data.end ? data.end : until,
    });
  }

  function insightPanel() {
    return (
      <MainCard variant="outlined">
        <Stack sx={{ gap: 2, p: 2 }}>
          <Stack
            direction="row"
            sx={{
              justifyContent: "space-between",
              alignItems: "flex-start",
              flexWrap: "wrap",
              gap: 1,
            }}
          >
            <Box>
              <Typography variant="h6">Kriyo Intelligence</Typography>
              <Typography variant="body2" color="text.secondary">
                Rule-based findings from current records
              </Typography>
            </Box>
          </Stack>
          {!data?.insights.length ? (
            <Typography variant="body2" color="text.secondary">
              No active findings in your current scope.
            </Typography>
          ) : (
            <Stack sx={{ gap: 2 }}>
              {data.insights.map((insight) => (
                <Paper key={insight.title} variant="outlined" sx={{ p: 2 }}>
                  <Stack
                    direction="row"
                    sx={{
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      flexWrap: "wrap",
                      gap: 2,
                    }}
                  >
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Stack
                        direction="row"
                        sx={{ gap: 1, alignItems: "center", flexWrap: "wrap" }}
                      >
                        <Chip
                          label={insight.severity}
                          size="small"
                          color={
                            insight.severity === "critical"
                              ? "error"
                              : insight.severity === "high"
                                ? "warning"
                                : "info"
                          }
                        />
                        <Typography variant="h6">{insight.title}</Typography>
                      </Stack>
                      <Typography
                        variant="body2"
                        color="text.secondary"
                        sx={{ mt: 1 }}
                      >
                        {number.format(insight.count)} matching records ·{" "}
                        {insight.method} ·{" "}
                        {reportingDate(data.as_of, data.timezone)}
                      </Typography>
                      <Typography variant="body2" sx={{ mt: 1 }}>
                        {insight.impact}
                      </Typography>
                    </Box>
                    <Button
                      size="small"
                      startIcon={<ArrowRight size={14} />}
                      onClick={() => {
                        setSeverity(insight.severity);
                        selectView("actions");
                      }}
                    >
                      View records
                    </Button>
                  </Stack>
                </Paper>
              ))}
            </Stack>
          )}
          {data?.forecast && (
            <Paper variant="outlined" sx={{ p: 2, mt: 2 }}>
              <Stack sx={{ gap: 1 }}>
                <Typography variant="h6">Estimated trip deliveries</Typography>
                <Typography variant="h4">
                  {number.format(data.forecast.estimate)} trips
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {windowLabel(data.forecast.start, data.forecast.end)} ·
                  Backtested range {data.forecast.low}–{data.forecast.high}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Four-week average. Average error {data.forecast.mae} trips
                  across {data.forecast.validation_weeks} checks, compared with{" "}
                  {data.forecast.baseline_mae} for repeating the prior week.
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Use the range to review dispatch capacity.
                </Typography>
                {canLink(data.forecast.href) && (
                  <Box
                    component={Link}
                    href={data.forecast.href}
                    sx={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 0.5,
                      mt: 1,
                    }}
                  >
                    Open trip records <ArrowRight size={14} />
                  </Box>
                )}
              </Stack>
            </Paper>
          )}
          {data?.forecast && activeTab === "intelligence" && (
            <MainCard variant="outlined" sx={{ mt: 2 }}>
              <Typography variant="h6" sx={{ fontWeight: 650 }}>
                Estimated trip deliveries
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Recorded weekly deliveries and the estimate for{" "}
                {windowLabel(data.forecast.start, data.forecast.end)}.
              </Typography>
              <BarChart
                height={300}
                xAxis={[
                  {
                    scaleType: "band",
                    data: [
                      ...data.forecast.history.map((point) =>
                        reportingDate(point.start, data.timezone),
                      ),
                      reportingDate(data.forecast.start, data.timezone),
                    ],
                    tickLabelStyle: { fontSize: 11 },
                  },
                ]}
                yAxis={[{ min: 0, tickMinStep: 1 }]}
                series={[
                  {
                    data: [
                      ...data.forecast.history.map((point) => point.actual),
                      data.forecast.estimate,
                    ],
                    label: "Trips",
                    color: chartColors[1],
                  },
                ]}
                margin={{ top: 18, bottom: 36, left: 12, right: 18 }}
              />
            </MainCard>
          )}
          {data?.financial_forecasts?.map((forecast) => (
            <Paper key={forecast.id} variant="outlined" sx={{ p: 2, mt: 2 }}>
              <Stack sx={{ gap: 1 }}>
                <Typography variant="h6">{forecast.title} forecast</Typography>
                <Typography variant="h4">
                  {formatMoney(forecast.estimate, data.currency)}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {windowLabel(forecast.start, forecast.end)} · Observed-error
                  range {formatMoney(forecast.low, data.currency)} to{" "}
                  {formatMoney(forecast.high, data.currency)}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Three-month average from closed ledger periods. Average
                  backtest error {formatMoney(forecast.mae, data.currency)}{" "}
                  across {forecast.validation_months} months.
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Review the posted accounts before using this estimate for
                  planning.
                </Typography>
                {canLink(forecast.href) && (
                  <Box
                    component={Link}
                    href={forecast.href}
                    sx={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 0.5,
                      mt: 1,
                    }}
                  >
                    Open journal entries <ArrowRight size={14} />
                  </Box>
                )}
              </Stack>
            </Paper>
          ))}
        </Stack>
      </MainCard>
    );
  }

  function recentPanel() {
    if (!data?.recent?.length) return null;
    return (
      <MainCard variant="outlined">
        <Stack sx={{ gap: 2, p: 2 }}>
          <Stack
            direction="row"
            sx={{
              justifyContent: "space-between",
              alignItems: "flex-start",
              flexWrap: "wrap",
              gap: 1,
            }}
          >
            <Box>
              <Typography variant="h6">Recent journal entries</Typography>
              <Typography variant="body2" color="text.secondary">
                Latest six entries in the reporting period
              </Typography>
            </Box>
          </Stack>
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Entry</TableCell>
                  <TableCell>Date</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell align="right">Debits in scope</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {data.recent.map((record) => (
                  <TableRow key={record.id} hover>
                    <TableCell>
                      {canLink(record.href) ? (
                        <Box
                          component={Link}
                          href={record.href}
                          sx={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 0.5,
                            textDecoration: "none",
                            color: "inherit",
                          }}
                        >
                          {record.label} <ArrowRight size={13} />
                        </Box>
                      ) : (
                        record.label
                      )}
                    </TableCell>
                    <TableCell>{financialDate(record.date)}</TableCell>
                    <TableCell>
                      {record.status === "REVERSED" ? "Reversed" : "Posted"}
                    </TableCell>
                    <TableCell align="right">
                      {formatMoney(record.amount, data.currency)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Stack>
      </MainCard>
    );
  }

  function actionPanel() {
    const actions = (data?.alerts || []).filter(
      (row) => severity === "all" || row.severity === severity,
    );
    if (alertSort === "recent")
      actions.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    return (
      <MainCard variant="outlined">
        <Stack sx={{ gap: 2, p: 2 }}>
          <Stack
            direction="row"
            sx={{
              justifyContent: "space-between",
              alignItems: "flex-start",
              flexWrap: "wrap",
              gap: 2,
            }}
          >
            <Box>
              <Typography variant="h6">Action center</Typography>
              <Typography variant="body2" color="text.secondary">
                Current deadlines and review queues · Up to five records per
                rule
              </Typography>
            </Box>
            <Stack direction="row" sx={{ gap: 1 }}>
              <FormControl size="small" sx={{ minWidth: 150 }}>
                <InputLabel>Action severity</InputLabel>
                <Select
                  value={severity}
                  onChange={(event) => setSeverity(event.target.value)}
                  label="Action severity"
                >
                  <MenuItem value="all">All priorities</MenuItem>
                  <MenuItem value="critical">Critical</MenuItem>
                  <MenuItem value="high">High</MenuItem>
                  <MenuItem value="medium">Medium</MenuItem>
                </Select>
              </FormControl>
              <FormControl size="small" sx={{ minWidth: 150 }}>
                <InputLabel>Sort actions</InputLabel>
                <Select
                  value={alertSort}
                  onChange={(event) => setAlertSort(event.target.value)}
                  label="Sort actions"
                >
                  <MenuItem value="priority">Priority</MenuItem>
                  <MenuItem value="recent">Most recent</MenuItem>
                </Select>
              </FormControl>
            </Stack>
          </Stack>
          {!actions.length ? (
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ textAlign: "center", py: 4 }}
            >
              No records need attention at this priority.
            </Typography>
          ) : (
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Record</TableCell>
                    <TableCell>Reason</TableCell>
                    <TableCell>Date</TableCell>
                    <TableCell>Priority</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {actions.map((row) => (
                    <TableRow key={`${row.id}-${row.reason}`} hover>
                      <TableCell>
                        {canLink(row.href) ? (
                          <Box
                            component={Link}
                            href={row.href}
                            sx={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 0.5,
                              textDecoration: "none",
                              color: "inherit",
                            }}
                          >
                            {row.title} <ArrowRight size={13} />
                          </Box>
                        ) : (
                          row.title
                        )}
                      </TableCell>
                      <TableCell>{row.reason}</TableCell>
                      <TableCell>
                        {row.date && data
                          ? reportingDate(row.date, data.timezone)
                          : "—"}
                      </TableCell>
                      <TableCell>
                        <Chip
                          label={row.severity}
                          size="small"
                          color={
                            row.severity === "critical"
                              ? "error"
                              : row.severity === "high"
                                ? "warning"
                                : "info"
                          }
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Stack>
      </MainCard>
    );
  }

  const gridWidgetSizes: Record<
    WidgetSize,
    { xs: number; sm: number; md: number; lg: number; xl: number }
  > = {
    default: { xs: 12, sm: 6, md: 6, lg: 4, xl: 3 },
    half: { xs: 12, sm: 12, md: 6, lg: 6, xl: 6 },
    full: { xs: 12, sm: 12, md: 12, lg: 12, xl: 12 },
  };

  return (
    <Box component="main" sx={{ p: { xs: 2, sm: 3 }, maxWidth: "100%" }}>
      <Stack sx={{ gap: 3, width: "100%" }}>
        <Paper variant="outlined" sx={{ p: 3 }}>
          <Stack
            direction="row"
            sx={{
              justifyContent: "space-between",
              alignItems: "flex-start",
              flexWrap: "wrap",
              gap: 2,
            }}
          >
            <Box>
              <Typography variant="h4" sx={{ fontWeight: 600 }}>
                Enterprise control tower
              </Typography>
              <Typography variant="body1" color="text.secondary">
                Monitor financial performance, business operations, and work
                that needs attention.
              </Typography>
            </Box>
            <Stack
              direction="row"
              sx={{ gap: 1, alignItems: "center", flexWrap: "wrap" }}
            >
              <Button
                variant="outlined"
                startIcon={<RefreshCw size={16} />}
                disabled={loading}
                onClick={() => setRefresh((value) => value + 1)}
              >
                {loading ? "Refreshing…" : "Refresh"}
              </Button>
              <Button
                variant="outlined"
                startIcon={<Settings2 size={16} />}
                disabled={!data}
                onClick={() => setCustomize(true)}
              >
                Customize
              </Button>
              {data?.export_allowed && (
                <FormControl size="small" sx={{ minWidth: 200 }}>
                  <InputLabel id="export-label">Export report</InputLabel>
                  <Select
                    labelId="export-label"
                    value={exporting}
                    onChange={(event) =>
                      event.target.value === "print"
                        ? window.print()
                        : void exportReport(event.target.value)
                    }
                    disabled={Boolean(exporting) || loading || Boolean(error)}
                    label="Export analytics report"
                  >
                    <MenuItem value="" disabled>
                      {exporting ? "Exporting…" : "Export report"}
                    </MenuItem>
                    <MenuItem value="csv">
                      <Stack
                        direction="row"
                        sx={{ gap: 1, alignItems: "center" }}
                      >
                        <Download size={16} aria-hidden />
                        Download CSV
                      </Stack>
                    </MenuItem>
                    <MenuItem value="xlsx">
                      <Stack
                        direction="row"
                        sx={{ gap: 1, alignItems: "center" }}
                      >
                        <Download size={16} aria-hidden />
                        Download Excel
                      </Stack>
                    </MenuItem>
                    <MenuItem value="pdf">
                      <Stack
                        direction="row"
                        sx={{ gap: 1, alignItems: "center" }}
                      >
                        <Download size={16} aria-hidden />
                        Download PDF
                      </Stack>
                    </MenuItem>
                    <MenuItem value="print">
                      <Stack
                        direction="row"
                        sx={{ gap: 1, alignItems: "center" }}
                      >
                        <Download size={16} aria-hidden />
                        Print this view
                      </Stack>
                    </MenuItem>
                  </Select>
                </FormControl>
              )}
            </Stack>
          </Stack>
        </Paper>

        <Paper variant="outlined" sx={{ p: 3 }}>
          <Stack sx={{ gap: 2, flexWrap: "wrap" }}>
            <Stack
              direction="row"
              sx={{ flexWrap: "wrap", gap: 2, alignItems: "center" }}
            >
              <FormControl size="small" sx={{ minWidth: 200 }}>
                <InputLabel>Organization</InputLabel>
                <Select
                  value={data?.workspace || (initialized ? workspaceKey() : "")}
                  onChange={(event) => switchOrganization(event.target.value)}
                  disabled={workspaces.length <= 1}
                  label="Organization"
                >
                  {workspaces.length ? (
                    workspaces.map((workspace) => (
                      <MenuItem
                        key={workspace.workspace_key}
                        value={workspace.workspace_key}
                      >
                        {workspace.tenant}
                      </MenuItem>
                    ))
                  ) : (
                    <MenuItem
                      value={
                        data?.workspace || (initialized ? workspaceKey() : "")
                      }
                    >
                      {data?.organization || "Current workspace"}
                    </MenuItem>
                  )}
                </Select>
              </FormControl>
              <FormControl size="small" sx={{ minWidth: 200 }}>
                <InputLabel>Branch</InputLabel>
                <Select
                  value={branch}
                  onChange={(event) => setActiveBranchId(event.target.value)}
                  disabled={!data?.branches.length && !branch}
                  label="Branch"
                >
                  <MenuItem value="">All authorized branches</MenuItem>
                  {branch &&
                    !data?.branches.some((item) => item.id === branch) && (
                      <MenuItem value={branch}>Selected branch</MenuItem>
                    )}
                  {data?.branches.map((item) => (
                    <MenuItem key={item.id} value={item.id}>
                      {item.name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl size="small" sx={{ minWidth: 200 }}>
                <InputLabel>Reporting period</InputLabel>
                <Select
                  value={filters.period}
                  onChange={(event) => {
                    const period = event.target.value as Filters["period"];
                    if (period === "custom")
                      setFilters({
                        ...filters,
                        period,
                        start: data?.start || "",
                        end: data?.end || "",
                      });
                    else apply({ ...filters, period });
                  }}
                  label="Reporting period"
                >
                  {Object.entries(periods).map(([id, label]) => (
                    <MenuItem key={id} value={id}>
                      {label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl size="small" sx={{ minWidth: 150 }}>
                <InputLabel>Group by</InputLabel>
                <Select
                  value={filters.granularity}
                  onChange={(event) =>
                    apply({
                      ...filters,
                      granularity: event.target.value as Filters["granularity"],
                    })
                  }
                  label="Group by"
                >
                  <MenuItem value="auto">Automatic</MenuItem>
                  <MenuItem value="day">Day</MenuItem>
                  <MenuItem value="week">Week</MenuItem>
                  <MenuItem value="month">Month</MenuItem>
                </Select>
              </FormControl>
            </Stack>
            <Stack
              direction="row"
              sx={{ flexWrap: "wrap", gap: 2, alignItems: "center" }}
            >
              <FormControlLabel
                control={
                  <Checkbox
                    checked={filters.compare}
                    onChange={(event) =>
                      apply({ ...filters, compare: event.target.checked })
                    }
                  />
                }
                label="Compare with prior period"
              />
              <FormControlLabel
                control={
                  <Checkbox
                    checked={liveRefresh}
                    onChange={(event) => setLiveRefresh(event.target.checked)}
                  />
                }
                label="Auto-refresh"
              />
              <Button
                variant="text"
                size="small"
                onClick={() => apply(defaults)}
              >
                Reset reporting filters
              </Button>
            </Stack>
            {(data?.dimension?.available.length || filters.dimension) && (
              <Stack sx={{ gap: 2, flexWrap: "wrap" }}>
                <Stack
                  direction="row"
                  sx={{ flexWrap: "wrap", gap: 2, alignItems: "center" }}
                >
                  <FormControl size="small" sx={{ minWidth: 250 }}>
                    <InputLabel>Business dimension</InputLabel>
                    <Select
                      value={filters.dimension}
                      onChange={(event) =>
                        apply({
                          ...filters,
                          dimension: event.target.value,
                          value: "",
                          lookup: "",
                        })
                      }
                      label="Business dimension"
                    >
                      <MenuItem value="">All business records</MenuItem>
                      {filters.dimension &&
                        !data?.dimension?.available.some(
                          (item) => item.id === filters.dimension,
                        ) && (
                          <MenuItem value={filters.dimension}>
                            Selected dimension
                          </MenuItem>
                        )}
                      {data?.dimension?.available.map((item) => (
                        <MenuItem key={item.id} value={item.id}>
                          {item.label}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                  {filters.dimension && (
                    <>
                      <FormControl size="small" sx={{ minWidth: 200 }}>
                        <InputLabel>Filter value</InputLabel>
                        <Select
                          value={filters.value}
                          disabled={loading}
                          onChange={(event) =>
                            apply({ ...filters, value: event.target.value })
                          }
                          label="Business filter value"
                        >
                          <MenuItem value="">All values</MenuItem>
                          {filters.value &&
                            !data?.dimension?.options.some(
                              (item) => item.value === filters.value,
                            ) && (
                              <MenuItem value={filters.value}>
                                Selected value
                              </MenuItem>
                            )}
                          {data?.dimension?.options.map((item) => (
                            <MenuItem key={item.value} value={item.value}>
                              {item.label}
                            </MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                      {!["status", "category"].includes(filters.dimension) && (
                        <FormControl size="small" sx={{ minWidth: 200 }}>
                          <InputLabel>Find a filter value</InputLabel>
                          <input
                            value={lookup}
                            onChange={(event) => setLookup(event.target.value)}
                            onKeyDown={(event) =>
                              event.key === "Enter" &&
                              (event.preventDefault(),
                              apply({ ...filters, lookup: lookup.trim() }))
                            }
                            placeholder="Search..."
                            type="search"
                            maxLength={100}
                            style={{
                              width: "100%",
                              padding: "8px 12px",
                              border: "1px solid",
                              borderColor: "var(--mui-palette-divider)",
                              borderRadius: 8,
                              fontSize: "0.875rem",
                            }}
                          />
                        </FormControl>
                      )}
                    </>
                  )}
                </Stack>
                {data?.dimension?.value && (
                  <Typography variant="caption" color="text.secondary">
                    Showing metrics that support {data.dimension.label} in this
                    scope.
                  </Typography>
                )}
              </Stack>
            )}
            {filters.period === "custom" && (
              <Stack
                direction="row"
                sx={{ flexWrap: "wrap", gap: 2, alignItems: "center" }}
              >
                <FormControl size="small" sx={{ minWidth: 180 }}>
                  <InputLabel>Start date</InputLabel>
                  <input
                    type="date"
                    required
                    value={filters.start}
                    onChange={(event) =>
                      setFilters({ ...filters, start: event.target.value })
                    }
                    style={{
                      width: "100%",
                      padding: "8px 12px",
                      border: "1px solid",
                      borderColor: "var(--mui-palette-divider)",
                      borderRadius: 8,
                      fontSize: "0.875rem",
                    }}
                  />
                </FormControl>
                <FormControl size="small" sx={{ minWidth: 180 }}>
                  <InputLabel>End date</InputLabel>
                  <input
                    type="date"
                    required
                    min={filters.start || undefined}
                    value={filters.end}
                    onChange={(event) =>
                      setFilters({ ...filters, end: event.target.value })
                    }
                    style={{
                      width: "100%",
                      padding: "8px 12px",
                      border: "1px solid",
                      borderColor: "var(--mui-palette-divider)",
                      borderRadius: 8,
                      fontSize: "0.875rem",
                    }}
                  />
                </FormControl>
                <Button
                  variant="contained"
                  disabled={!validRange(filters) || !customPending}
                  onClick={(event) => {
                    event.preventDefault();
                    apply(filters);
                  }}
                >
                  Apply range
                </Button>
              </Stack>
            )}
            {data && (
              <Stack
                direction="row"
                sx={{
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 1,
                }}
              >
                <Typography variant="body2" color="text.secondary">
                  {windowLabel(data.start, data.end)}
                  {data.previous &&
                    ` · vs ${windowLabel(data.previous.start, data.previous.end)}`}
                </Typography>
                <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
                  <Box
                    sx={{
                      width: 8,
                      height: 8,
                      borderRadius: "50%",
                      bgcolor: fresh ? "success.main" : "warning.main",
                      animation: fresh ? "pulse 2s infinite" : "none",
                    }}
                  />
                  <Typography variant="caption" color="text.secondary">
                    {fresh ? "Updated" : "Stale"}{" "}
                    {new Date(data.as_of).toLocaleTimeString("en-IN", {
                      timeZone: data.timezone,
                      hour: "2-digit",
                      minute: "2-digit",
                    })}{" "}
                    · {data.timezone} · {data.currency}
                  </Typography>
                </Stack>
              </Stack>
            )}
          </Stack>
        </Paper>

        {(error || exportError) && (
          <Paper variant="outlined" sx={{ p: 2, borderColor: "error.main" }}>
            <Stack
              direction="row"
              sx={{
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 1,
              }}
            >
              <Typography variant="body1" color="error.main">
                {error || exportError}
              </Typography>
              {error && (
                <Button
                  size="small"
                  onClick={() => setRefresh((value) => value + 1)}
                >
                  Retry
                </Button>
              )}
            </Stack>
          </Paper>
        )}

        {loading && !data && (
          <Paper variant="outlined" sx={{ p: 3 }}>
            <Stack sx={{ gap: 2, alignItems: "center" }}>
              <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
                <span role="status">Loading workspace analytics…</span>
                <LoadingTrack />
              </Stack>
              <Grid container spacing={2}>
                {defaultLayout.slice(0, 4).map((id) => (
                  <Grid key={id} size={{ xs: 12, sm: 6 }}>
                    <Paper variant="outlined" sx={{ p: 2, height: 120 }}>
                      <Stack direction="row" sx={{ gap: 2 }}>
                        <Box
                          sx={{
                            width: 48,
                            height: 48,
                            borderRadius: 2,
                            bgcolor: "action.hover",
                          }}
                        />
                        <Stack sx={{ gap: 1, justifyContent: "center" }}>
                          <Box
                            sx={{
                              height: 16,
                              width: "60%",
                              borderRadius: 1,
                              bgcolor: "action.hover",
                            }}
                          />
                          <Box
                            sx={{
                              height: 12,
                              width: "40%",
                              borderRadius: 1,
                              bgcolor: "action.hover",
                            }}
                          />
                        </Stack>
                      </Stack>
                    </Paper>
                  </Grid>
                ))}
              </Grid>
            </Stack>
          </Paper>
        )}

        {data && (
          <>
            <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
              <Typography variant="caption" color="text.secondary">
                {data.organization} ·{" "}
                {data.branch?.name || "All authorized branches"} ·{" "}
                {windowLabel(data.start, data.end)}
                {data.dimension?.value && ` · ${data.dimension.label}`} ·
                Generated {data.as_of}
              </Typography>
            </Paper>

            <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
              <Stack
                direction="row"
                sx={{ flexWrap: "wrap", gap: 1, alignItems: "center" }}
              >
                {[
                  { id: "overview", label: "Executive overview" },
                  ...data.sections,
                  { id: "intelligence", label: "Kriyo Intelligence" },
                  { id: "actions", label: "Action center" },
                ].map((item) => (
                  <Button
                    key={item.id}
                    variant={activeTab === item.id ? "contained" : "outlined"}
                    size="small"
                    onClick={() => selectView(item.id)}
                    aria-current={activeTab === item.id ? "page" : undefined}
                  >
                    {item.label}
                  </Button>
                ))}
                {data.export_allowed && canLink("/reports") && (
                  <Box
                    component={Link}
                    href="/reports"
                    sx={{ textDecoration: "none" }}
                  >
                    <Button
                      variant="text"
                      size="small"
                      startIcon={<ArrowRight size={13} />}
                    >
                      Reports
                    </Button>
                  </Box>
                )}
              </Stack>
            </Paper>

            {activeTab === "intelligence" ? (
              <>
                <BusinessQuestions
                  key={`${query}-${branch}-${data.as_of}`}
                  data={data}
                  canLink={canLink}
                  showActions={() => {
                    setSeverity("all");
                    selectView("actions");
                  }}
                />
                {insightPanel()}
              </>
            ) : activeTab === "actions" ? (
              actionPanel()
            ) : (
              <>
                {kpis.length > 0 ? (
                  <Grid container spacing={3}>
                    {kpis.map((metric) => (
                      <Grid key={metric.id} size={{ xs: 12, sm: 6, lg: 4 }}>
                        <KPI
                          metric={metric}
                          currency={data.currency}
                          canLink={canLink(metric.href)}
                        />
                      </Grid>
                    ))}
                  </Grid>
                ) : (
                  <Paper variant="outlined" sx={{ p: 4, textAlign: "center" }}>
                    <Typography variant="body1" color="text.secondary">
                      No analytics modules are available for this workspace
                      role.
                    </Typography>
                  </Paper>
                )}

                <Grid container spacing={3} sx={{ mt: 2 }}>
                  {layout.map((widget) => {
                    const size =
                      widgetSizes[widget] ||
                      (widget === "trend" ||
                      widget === "activity" ||
                      widget === "cash" ||
                      widget === "aging" ||
                      widget === "comparison"
                        ? "half"
                        : "default");
                    const gridSize = gridWidgetSizes[size];
                    if (widget === "trend" && trend.length)
                      return (
                        <Grid key={widget} {...gridSize}>
                          <DashboardChartPanel
                            title={chartNames.trend}
                            description={windowLabel(data.start, data.end)}
                          >
                            <LineChart
                              height={320}
                              grid={{ horizontal: true }}
                              xAxis={[
                                {
                                  scaleType: "point",
                                  data: trend[0].points.map((point) =>
                                    reportingDate(point.date, data.timezone),
                                  ),
                                  tickLabelStyle: { fontSize: 11 },
                                },
                              ]}
                              yAxis={[{ min: 0, tickMinStep: 1 }]}
                              series={trend.map((metric, index) => ({
                                id: metric.id,
                                label: metric.label,
                                data: metric.points.map((point) =>
                                  Number(point.value),
                                ),
                                color: chartColors[index % chartColors.length],
                                area: true,
                                showMark: false,
                                valueFormatter: (value) =>
                                  metric.unit === "money"
                                    ? formatMoney(
                                        String(value ?? 0),
                                        data.currency,
                                      )
                                    : number.format(Number(value ?? 0)),
                              }))}
                              margin={{
                                top: 18,
                                bottom: 34,
                                left: 12,
                                right: 18,
                              }}
                            />
                          </DashboardChartPanel>
                        </Grid>
                      );
                    if (widget === "activity" && breakdown?.items.length)
                      return (
                        <Grid key={widget} {...gridSize}>
                          <DashboardChartPanel
                            title={breakdown.title}
                            description={chartNames.activity}
                          >
                            <BarChart
                              layout="horizontal"
                              height={320}
                              yAxis={[
                                {
                                  scaleType: "band",
                                  data: breakdown.items
                                    .slice(0, 8)
                                    .map((item) => item.label),
                                  tickLabelStyle: { fontSize: 11 },
                                },
                              ]}
                              xAxis={[{ min: 0, tickMinStep: 1 }]}
                              series={[
                                {
                                  data: breakdown.items
                                    .slice(0, 8)
                                    .map((item) => item.value),
                                  label: breakdown.title,
                                  color: chartColors[0],
                                },
                              ]}
                              margin={{
                                top: 12,
                                bottom: 28,
                                left: 12,
                                right: 24,
                              }}
                            />
                          </DashboardChartPanel>
                        </Grid>
                      );
                    if (widget === "cash" && cash.length)
                      return (
                        <Grid key={widget} {...gridSize}>
                          <DashboardChartPanel
                            title={chartNames.cash}
                            description={windowLabel(data.start, data.end)}
                          >
                            <LineChart
                              height={320}
                              grid={{ horizontal: true }}
                              xAxis={[
                                {
                                  scaleType: "point",
                                  data: cash[0].points.map((point) =>
                                    reportingDate(point.date, data.timezone),
                                  ),
                                  tickLabelStyle: { fontSize: 11 },
                                },
                              ]}
                              yAxis={[{ min: 0, tickMinStep: 1 }]}
                              series={cash.map((metric, index) => ({
                                id: metric.id,
                                label: metric.label,
                                data: metric.points.map((point) =>
                                  Number(point.value),
                                ),
                                color:
                                  chartColors[(index + 1) % chartColors.length],
                                area: true,
                                showMark: false,
                                valueFormatter: (value) =>
                                  formatMoney(
                                    String(value ?? 0),
                                    data.currency,
                                  ),
                              }))}
                              margin={{
                                top: 18,
                                bottom: 34,
                                left: 12,
                                right: 18,
                              }}
                            />
                          </DashboardChartPanel>
                        </Grid>
                      );
                    if (
                      widget === "aging" &&
                      (overview || section?.id === "finance") &&
                      data.aging
                    )
                      return (
                        <Grid key={widget} {...gridSize}>
                          <DashboardChartPanel title={chartNames.aging}>
                            <BarChart
                              layout="horizontal"
                              height={320}
                              yAxis={[
                                {
                                  scaleType: "band",
                                  data: data.aging.labels,
                                  tickLabelStyle: { fontSize: 11 },
                                },
                              ]}
                              xAxis={[{ min: 0, tickMinStep: 1 }]}
                              series={Object.entries(data.aging.series).map(
                                ([label, values], index) => ({
                                  id: label,
                                  label,
                                  data: values.map(Number),
                                  stack: "aging",
                                  color:
                                    chartColors[index % chartColors.length],
                                  valueFormatter: (value) =>
                                    formatMoney(
                                      String(value ?? 0),
                                      data.currency,
                                    ),
                                }),
                              )}
                              margin={{
                                top: 12,
                                bottom: 28,
                                left: 12,
                                right: 24,
                              }}
                            />
                          </DashboardChartPanel>
                        </Grid>
                      );
                    if (widget === "comparison" && comparison?.rows.length)
                      return (
                        <Grid key={widget} {...gridSize}>
                          <DashboardChartPanel
                            title={comparison.title}
                            description={chartNames.comparison}
                          >
                            <BarChart
                              layout="horizontal"
                              height={320}
                              yAxis={[
                                {
                                  scaleType: "band",
                                  data: comparison.rows.map((row) => row.label),
                                  tickLabelStyle: { fontSize: 11 },
                                },
                              ]}
                              xAxis={[{ tickMinStep: 1 }]}
                              series={Array.from(
                                new Set(
                                  comparison.rows.flatMap((row) =>
                                    Object.keys(row.values),
                                  ),
                                ),
                              ).map((label, index) => ({
                                id: label,
                                label,
                                data: comparison.rows.map((row) =>
                                  Number(row.values[label] ?? 0),
                                ),
                                color: chartColors[index % chartColors.length],
                                valueFormatter: (value) =>
                                  comparison.unit === "money"
                                    ? formatMoney(
                                        String(value ?? 0),
                                        data.currency,
                                      )
                                    : number.format(Number(value ?? 0)),
                              }))}
                              margin={{
                                top: 12,
                                bottom: 28,
                                left: 12,
                                right: 24,
                              }}
                            />
                          </DashboardChartPanel>
                        </Grid>
                      );
                    if (
                      widget === "calendar" &&
                      data.calendar &&
                      (overview || section?.id === data.calendar.section)
                    ) {
                      return (
                        <Grid key={widget} {...gridSize}>
                          <MainCard variant="outlined" sx={{ height: "100%" }}>
                            <ActivityCalendar
                              data={data.calendar}
                              key={`${query}-${branch}`}
                              drill={(date) =>
                                apply({
                                  ...applied,
                                  period: "custom",
                                  start: date,
                                  end: date,
                                  granularity: "day",
                                })
                              }
                            />
                          </MainCard>
                        </Grid>
                      );
                    }
                    if (widget === "insights" && overview)
                      return (
                        <Grid key={widget} {...gridSize}>
                          {insightPanel()}
                        </Grid>
                      );
                    if (widget === "actions" && overview)
                      return (
                        <Grid key={widget} {...gridSize}>
                          {actionPanel()}
                        </Grid>
                      );
                    if (
                      widget === "records" &&
                      data.recent?.length &&
                      (overview || section?.id === "finance")
                    ) {
                      return (
                        <Grid key={widget} {...gridSize}>
                          {recentPanel()}
                        </Grid>
                      );
                    }
                    return null;
                  })}
                </Grid>
              </>
            )}

            <Dialog
              open={customize}
              onClose={() => setCustomize(false)}
              maxWidth="sm"
              fullWidth
            >
              <DialogTitle>
                <Stack
                  direction="row"
                  sx={{
                    justifyContent: "space-between",
                    alignItems: "center",
                    width: "100%",
                  }}
                >
                  <Typography variant="h6">Customize dashboard</Typography>
                  <IconButton onClick={() => setCustomize(false)}>
                    <X size={18} />
                  </IconButton>
                </Stack>
              </DialogTitle>
              <DialogContent>
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ mb: 2 }}
                >
                  Choose, reorder, and resize widgets for your workspace on this
                  device.
                </Typography>
                <Stack sx={{ gap: 1 }}>
                  {[
                    ...layout,
                    ...defaultLayout.filter((id) => !layout.includes(id)),
                  ].map((id) => (
                    <Paper key={id} variant="outlined" sx={{ p: 2 }}>
                      <Stack
                        direction="row"
                        sx={{
                          justifyContent: "space-between",
                          alignItems: "center",
                          flexWrap: "wrap",
                          gap: 1,
                        }}
                      >
                        <Stack
                          direction="row"
                          sx={{ alignItems: "center", gap: 1 }}
                        >
                          {layout.includes(id) && (
                            <Box
                              sx={{
                                cursor: "grab",
                                p: 1,
                                color: "text.secondary",
                              }}
                              draggable
                              onDragStart={(event) => {
                                event.dataTransfer.setData("text/plain", id);
                                setDragged(id);
                              }}
                              onDragEnd={() => setDragged(null)}
                            >
                              <GripVertical size={16} />
                            </Box>
                          )}
                          <FormControlLabel
                            control={
                              <Checkbox
                                checked={layout.includes(id)}
                                onChange={(event) =>
                                  saveLayout(
                                    event.target.checked
                                      ? [...layout, id]
                                      : layout.filter((item) => item !== id),
                                  )
                                }
                              />
                            }
                            label={chartNames[id]}
                          />
                        </Stack>
                        <Stack
                          direction="row"
                          sx={{ gap: 1, alignItems: "center" }}
                        >
                          <FormControl size="small" sx={{ minWidth: 130 }}>
                            <InputLabel>Width</InputLabel>
                            <Select
                              value={widgetSizes[id] || "default"}
                              disabled={!layout.includes(id)}
                              onChange={(event) =>
                                resizeWidget(
                                  id,
                                  event.target.value as WidgetSize,
                                )
                              }
                            >
                              <MenuItem value="default">Default width</MenuItem>
                              <MenuItem value="half">Half width</MenuItem>
                              <MenuItem value="full">Full width</MenuItem>
                            </Select>
                          </FormControl>
                          <IconButton
                            size="small"
                            onClick={() => moveWidget(id, -1)}
                            disabled={layout.indexOf(id) <= 0}
                            aria-label={`Move ${chartNames[id]} up`}
                          >
                            <ArrowUp size={15} />
                          </IconButton>
                          <IconButton
                            size="small"
                            onClick={() => moveWidget(id, 1)}
                            disabled={
                              !layout.includes(id) ||
                              layout.indexOf(id) === layout.length - 1
                            }
                            aria-label={`Move ${chartNames[id]} down`}
                          >
                            <ArrowDown size={15} />
                          </IconButton>
                        </Stack>
                      </Stack>
                    </Paper>
                  ))}
                </Stack>
                <Button
                  variant="outlined"
                  onClick={() => {
                    saveLayout(defaultLayout);
                    saveWidgetSizes({});
                  }}
                >
                  Restore default layout
                </Button>
              </DialogContent>
            </Dialog>
          </>
        )}
      </Stack>
    </Box>
  );
}
