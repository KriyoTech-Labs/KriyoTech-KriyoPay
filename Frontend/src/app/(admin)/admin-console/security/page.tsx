"use client";
import React, { useCallback, useEffect, useState } from "react";
import { ProviderMessage } from "@/components/provider-message";
import { useLanguage } from "@/components/language-provider";
import { ContentSkeleton } from "@/components/content-skeleton";
import {
  UiAlert,
  UiBox,
  UiButton,
  UiH1,
  UiH2,
  UiInput as Input,
  UiLabel,
  UiSection,
  UiSelect,
  UiSmall,
  UiSpan,
  UiStrong,
  UiTable,
  UiTableHead,
  UiTableBody,
  UiTableRow,
  UiTh,
  UiTd,
  UiText,
} from "@/components/admin/admin-ui";
import { apiFetch } from "@/lib/api";
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  Users,
  Activity,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  Plus,
  RefreshCw,
  Calendar,
  BarChart3,
  AlertTriangle,
  Shield,
  Lock,
  AlertCircle,
  Search,
  Filter,
  X,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Download,
  Bell,
  UserCheck,
  UserX,
  Clock,
  Globe,
  MapPin,
  ShieldCheck,
  Eye,
  Edit,
  Trash2,
  MoreHorizontal,
} from "lucide-react";
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";

const COLORS = [
  "#16734A",
  "#3B82F6",
  "#F59E0B",
  "#EF4444",
  "#8B5CF6",
  "#EC4899",
  "#06B6D4",
  "#84CC16",
];

interface SecurityDashboardData {
  failed_logins: {
    last_24h: number;
    last_7d: number;
    top_emails: Array<{ email: string; count: number }>;
    top_ips: Array<{ ip_address: string; count: number }>;
    reasons: Array<{ failure_reason: string; count: number }>;
  };
  sessions: {
    active: number;
    last_24h: number;
    mfa_verified: number;
  };
  gdpr: {
    pending: number;
    overdue: number;
    last_7d: number;
  };
  alerts: {
    open: number;
    critical: number;
    high: number;
    last_24h: number;
  };
}

interface FailedLoginListResponse {
  results: Array<{
    id: string;
    email: string;
    ip_address: string;
    failure_reason: string;
    failure_reason_display: string;
    staff_email: string | null;
    user_agent: string;
    created_at: string;
  }>;
  page: number;
  pages: number;
  total: number;
}

interface AdminSessionListResponse {
  results: Array<{
    id: string;
    staff_email: string;
    staff_name: string;
    staff_role: string;
    ip_address: string;
    ip_country: string;
    ip_city: string;
    user_agent: string;
    is_current: boolean;
    mfa_verified: boolean;
    is_active: boolean;
    created_at: string;
    last_activity_at: string | null;
    expires_at: string | null;
    revoked_at: string | null;
    revoked_by: string | null;
  }>;
  page: number;
  pages: number;
  total: number;
}

interface GDPRRequestListResponse {
  results: Array<{
    id: string;
    tenant_name: string;
    tenant_id: string;
    request_type: string;
    status: string;
    requested_by: string | null;
    assigned_to: string | null;
    due_at: string | null;
    created_at: string;
    updated_at: string;
    completed_at: string | null;
  }>;
  page: number;
  pages: number;
  total: number;
}

interface SecurityAlertListResponse {
  results: Array<{
    id: string;
    alert_type: string;
    severity: string;
    title: string;
    description: string;
    staff_email: string | null;
    ip_address: string | null;
    is_resolved: boolean;
    created_at: string;
    acknowledged_at: string | null;
    resolved_at: string | null;
  }>;
  page: number;
  pages: number;
  total: number;
}

interface FailedLoginStatsResponse {
  daily: Array<{ date: string; count: number }>;
  by_reason: Array<{ failure_reason: string; count: number }>;
  by_ip: Array<{ ip_address: string; count: number }>;
  by_email: Array<{ email: string; count: number }>;
}

const REASON_LABELS: Record<string, string> = {
  INVALID_CREDENTIALS: "Invalid credentials",
  MFA_REQUIRED: "MFA required but not configured",
  MFA_FAILED: "MFA verification failed",
  ACCOUNT_LOCKED: "Account locked",
  ACCOUNT_INACTIVE: "Account inactive",
  NOT_STAFF: "Not an admin staff account",
  MFA_CHALLENGE_EXPIRED: "MFA challenge expired",
  MFA_CHALLENGE_INVALID: "MFA challenge invalid",
  RATE_LIMITED: "Rate limited",
};

const ALERT_TYPE_LABELS: Record<string, string> = {
  BRUTE_FORCE: "Brute Force Attack",
  CREDENTIAL_STUFFING: "Credential Stuffing",
  MFA_BYPASS_ATTEMPT: "MFA Bypass Attempt",
  SUSPICIOUS_IP: "Suspicious IP Activity",
  MULTIPLE_FAILED_MFA: "Multiple Failed MFA",
  ACCOUNT_TAKEOVER: "Possible Account Takeover",
  API_ABUSE: "API Key Abuse",
  DATA_EXFILTRATION: "Possible Data Exfiltration",
};

// Translated versions for display
const getReasonLabel = (reason: string, t: (message: string) => string) =>
  t(REASON_LABELS[reason] || reason);
const getAlertTypeLabel = (type: string, t: (message: string) => string) =>
  t(ALERT_TYPE_LABELS[type] || type);

const SEVERITY_COLORS: Record<string, string> = {
  LOW: "bg-blue-100 text-blue-800 border-blue-200",
  MEDIUM: "bg-amber-100 text-amber-800 border-amber-200",
  HIGH: "bg-orange-100 text-orange-800 border-orange-200",
  CRITICAL: "bg-rose-100 text-rose-800 border-rose-200",
};

const GDPR_STATUS_COLORS: Record<string, string> = {
  PENDING: "bg-amber-100 text-amber-800 border-amber-200",
  IN_PROGRESS: "bg-blue-100 text-blue-800 border-blue-200",
  COMPLETED: "bg-emerald-100 text-emerald-800 border-emerald-200",
  REJECTED: "bg-rose-100 text-rose-800 border-rose-200",
  CANCELLED: "bg-slate-100 text-slate-800 border-slate-200",
};

const GDPR_TYPE_LABELS: Record<string, string> = {
  ACCESS: "Data Access",
  DELETION: "Data Deletion",
  PORTABILITY: "Data Portability",
  RECTIFICATION: "Rectification",
  RESTRICTION: "Processing Restriction",
  OBJECTION: "Objection to Processing",
};

const SEVERITY_ICON: Record<string, React.ElementType> = {
  LOW: Info,
  MEDIUM: AlertTriangle,
  HIGH: AlertCircle,
  CRITICAL: Shield,
};

function Info({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4" />
      <path d="M12 8h.01" />
    </svg>
  );
}

const MetricCard = ({
  label,
  value,
  change,
  changeLabel,
  icon: Icon,
  color = "text-forest",
  bg = "bg-mint",
  loading = false,
}: {
  label: string;
  value: string | number;
  change?: string;
  changeLabel?: string;
  icon: React.ElementType;
  color?: string;
  bg?: string;
  loading?: boolean;
}) => (
  <UiBox className="rounded-xl border border-line bg-white p-5">
    <UiBox className="flex items-center justify-between">
      <UiBox>
        <UiText className="text-xs text-slate-500">{label}</UiText>
        <UiH2 className="mt-1 text-2xl font-bold">
          {loading ? (
            <span className="animate-pulse bg-slate-200 h-8 w-24 rounded inline-block" />
          ) : (
            value
          )}
        </UiH2>
      </UiBox>
      <UiBox className={`rounded-xl ${bg} p-3`}>
        <Icon size={24} className={color} />
      </UiBox>
    </UiBox>
    {change && (
      <UiBox className="mt-3 flex items-center gap-1.5">
        <UiSpan
          className={`text-sm font-semibold ${change.startsWith("+") ? "text-emerald-600" : change.startsWith("-") ? "text-rose-600" : "text-slate-500"}`}
        >
          {change}
        </UiSpan>
        {changeLabel && (
          <UiSmall className="text-slate-500">{changeLabel}</UiSmall>
        )}
      </UiBox>
    )}
  </UiBox>
);

const SeverityBadge = ({ severity }: { severity: string }) => (
  <UiSpan
    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${SEVERITY_COLORS[severity] || "bg-slate-100 text-slate-800"}`}
  >
    {severity}
  </UiSpan>
);

const GDPRStatusBadge = ({ status }: { status: string }) => (
  <UiSpan
    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${GDPR_STATUS_COLORS[status] || "bg-slate-100 text-slate-800"}`}
  >
    {status.replace("_", " ")}
  </UiSpan>
);

const GDPRTypeBadge = ({ type }: { type: string }) => (
  <UiSpan className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-800 border border-slate-200">
    {GDPR_TYPE_LABELS[type] || type}
  </UiSpan>
);

export default function AdminSecurityPage() {
  const { t } = useLanguage();
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [timeRange, setTimeRange] = useState("7");
  const [activeTab, setActiveTab] = useState<
    "overview" | "failed-logins" | "sessions" | "gdpr" | "alerts"
  >("overview");

  // Data states
  const [dashboard, setDashboard] = useState<SecurityDashboardData | null>(
    null,
  );
  const [failedLoginStats, setFailedLoginStats] =
    useState<FailedLoginStatsResponse | null>(null);
  const [failedLogins, setFailedLogins] = useState<
    FailedLoginListResponse["results"]
  >([]);
  const [failedLoginsLoading, setFailedLoginsLoading] = useState(false);
  const [failedLoginsPage, setFailedLoginsPage] = useState(1);
  const [failedLoginsTotal, setFailedLoginsTotal] = useState(0);
  const [failedLoginsFilters, setFailedLoginsFilters] = useState({
    email: "",
    ip: "",
    reason: "",
    since: "",
    until: "",
  });

  const [sessions, setSessions] = useState<AdminSessionListResponse["results"]>(
    [],
  );
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsPage, setSessionsPage] = useState(1);
  const [sessionsTotal, setSessionsTotal] = useState(0);
  const [sessionsFilters, setSessionsFilters] = useState({
    staff_id: "",
    is_active: "",
    mfa_verified: "",
    ip: "",
  });

  const [gdprRequests, setGdprRequests] = useState<
    GDPRRequestListResponse["results"]
  >([]);
  const [gdprLoading, setGdprLoading] = useState(false);
  const [gdprPage, setGdprPage] = useState(1);
  const [gdprTotal, setGdprTotal] = useState(0);
  const [gdprFilters, setGdprFilters] = useState({
    tenant_id: "",
    status: "",
    type: "",
  });

  const [alerts, setAlerts] = useState<SecurityAlertListResponse["results"]>(
    [],
  );
  const [alertsLoading, setAlertsLoading] = useState(false);
  const [alertsPage, setAlertsPage] = useState(1);
  const [alertsTotal, setAlertsTotal] = useState(0);
  const [alertsFilters, setAlertsFilters] = useState({
    severity: "",
    type: "",
    is_resolved: "",
    staff_id: "",
    since: "",
  });

  const loadDashboard = useCallback(async () => {
    try {
      const response = await apiFetch(`/admin/security/dashboard`);
      if (!response.ok) throw new Error("Failed to load dashboard");
      setDashboard(await response.json());
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not load dashboard",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const loadFailedLoginStats = useCallback(async () => {
    try {
      const response = await apiFetch(
        `/admin/security/failed-logins/stats?days=${timeRange}`,
      );
      if (!response.ok) throw new Error("Failed to load failed login stats");
      setFailedLoginStats(await response.json());
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not load failed login stats",
      );
    }
  }, [timeRange]);

  const loadFailedLogins = useCallback(async () => {
    setFailedLoginsLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(failedLoginsPage),
        page_size: "50",
      });
      Object.entries(failedLoginsFilters).forEach(([key, value]) => {
        if (value) params.set(key, value);
      });
      const response = await apiFetch(
        `/admin/security/failed-logins?${params.toString()}`,
      );
      if (!response.ok) throw new Error("Failed to load failed logins");
      const data = await response.json();
      setFailedLogins(data.results);
      setFailedLoginsTotal(data.total);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not load failed logins",
      );
    } finally {
      setFailedLoginsLoading(false);
    }
  }, [failedLoginsPage, failedLoginsFilters]);

  const loadSessions = useCallback(async () => {
    setSessionsLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(sessionsPage),
        page_size: "50",
      });
      Object.entries(sessionsFilters).forEach(([key, value]) => {
        if (value) params.set(key, value);
      });
      const response = await apiFetch(
        `/admin/security/sessions?${params.toString()}`,
      );
      if (!response.ok) throw new Error("Failed to load sessions");
      const data = await response.json();
      setSessions(data.results);
      setSessionsTotal(data.total);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not load sessions",
      );
    } finally {
      setSessionsLoading(false);
    }
  }, [sessionsPage, sessionsFilters]);

  const loadGdprRequests = useCallback(async () => {
    setGdprLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(gdprPage),
        page_size: "50",
      });
      Object.entries(gdprFilters).forEach(([key, value]) => {
        if (value) params.set(key, value);
      });
      const response = await apiFetch(
        `/admin/security/gdpr-requests?${params.toString()}`,
      );
      if (!response.ok) throw new Error("Failed to load GDPR requests");
      const data = await response.json();
      setGdprRequests(data.results);
      setGdprTotal(data.total);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not load GDPR requests",
      );
    } finally {
      setGdprLoading(false);
    }
  }, [gdprPage, gdprFilters]);

  const loadAlerts = useCallback(async () => {
    setAlertsLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(alertsPage),
        page_size: "50",
      });
      Object.entries(alertsFilters).forEach(([key, value]) => {
        if (value) params.set(key, value);
      });
      const response = await apiFetch(
        `/admin/security/alerts?${params.toString()}`,
      );
      if (!response.ok) throw new Error("Failed to load alerts");
      const data = await response.json();
      setAlerts(data.results);
      setAlertsTotal(data.total);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not load alerts",
      );
    } finally {
      setAlertsLoading(false);
    }
  }, [alertsPage, alertsFilters]);

  const revokeSession = async (sessionId: string) => {
    if (!confirm("Revoke this admin session?")) return;
    try {
      const response = await apiFetch(
        `/admin/security/sessions/${sessionId}/revoke`,
        {
          method: "POST",
          body: JSON.stringify({ reason: "Revoked by admin" }),
        },
      );
      if (!response.ok) throw new Error("Failed to revoke session");
      setMessage("Session revoked successfully");
      loadSessions();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not revoke session",
      );
    }
  };

  const acknowledgeAlert = async (alertId: string) => {
    try {
      const response = await apiFetch(
        `/admin/security/alerts/${alertId}/acknowledge`,
        {
          method: "PATCH",
          body: JSON.stringify({ acknowledged: true }),
        },
      );
      if (!response.ok) throw new Error("Failed to acknowledge alert");
      setMessage("Alert acknowledged");
      loadAlerts();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not acknowledge alert",
      );
    }
  };

  const resolveAlert = async (alertId: string) => {
    const notes = prompt("Resolution notes (optional):");
    if (notes === null) return;
    try {
      const response = await apiFetch(
        `/admin/security/alerts/${alertId}/resolve`,
        {
          method: "PATCH",
          body: JSON.stringify({ is_resolved: true, resolved_notes: notes }),
        },
      );
      if (!response.ok) throw new Error("Failed to resolve alert");
      setMessage("Alert resolved");
      loadAlerts();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not resolve alert",
      );
    }
  };

  useEffect(() => {
    void loadDashboard();
    void loadFailedLoginStats();
    void loadFailedLogins();
    void loadSessions();
    void loadGdprRequests();
    void loadAlerts();
  }, [
    loadDashboard,
    loadFailedLoginStats,
    loadFailedLogins,
    loadSessions,
    loadGdprRequests,
    loadAlerts,
  ]);

  if (loading)
    return (
      <ContentSkeleton
        variant="cards"
        label={t("Loading security dashboard")}
      />
    );

  return (
    <UiBox className="mx-auto w-full max-w-[1600px]">
      <UiBox className="flex flex-wrap items-end justify-between gap-4">
        <UiBox>
          <UiText className="text-[10px] font-bold uppercase tracking-[.15em] text-forest">
            {t("Super Admin")}
          </UiText>
          <UiH1 className="mt-1.5 text-3xl font-bold">
            {t("Security Dashboard")}
          </UiH1>
          <UiText className="mt-1.5 max-w-3xl text-sm leading-6 text-slate-500">
            {t(
              "Monitor failed logins, admin sessions, GDPR requests, and security alerts in real-time.",
            )}
          </UiText>
        </UiBox>
        <UiBox className="flex items-center gap-2">
          <UiLabel className="text-xs font-semibold">
            {t("Time Range")}
            <UiSelect
              value={timeRange}
              onChange={(e) => setTimeRange(e.target.value)}
              className="mt-1.5 min-h-10 w-[160px] rounded-lg border border-line bg-white px-3 text-sm"
            >
              <option value="7">{t("7 days")}</option>
              <option value="30">{t("30 days")}</option>
              <option value="90">{t("90 days")}</option>
            </UiSelect>
          </UiLabel>
          <UiButton
            className="border px-3 py-2"
            onClick={() => {
              loadDashboard();
              loadFailedLoginStats();
              loadFailedLogins();
              loadSessions();
              loadGdprRequests();
              loadAlerts();
            }}
          >
            <RefreshCw size={16} className="mr-1" /> {t("Refresh")}
          </UiButton>
        </UiBox>
      </UiBox>

      {message && (
        <UiAlert
          role="status"
          className="mt-4 rounded-lg border border-line bg-white p-3 text-sm"
        >
          <ProviderMessage message={message} />
        </UiAlert>
      )}

      {/* Tab Navigation */}
      <UiBox className="mt-6 border-b border-line">
        <nav className="flex gap-1" aria-label="Security dashboard sections">
          {[
            { id: "overview", label: t("Overview"), icon: Activity },
            {
              id: "failed-logins",
              label: t("Failed Logins"),
              icon: AlertTriangle,
            },
            { id: "sessions", label: t("Admin Sessions"), icon: Users },
            { id: "gdpr", label: t("GDPR Requests"), icon: Shield },
            { id: "alerts", label: t("Security Alerts"), icon: Bell },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setActiveTab(id as typeof activeTab)}
              className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-t-lg transition-colors ${
                activeTab === id
                  ? "bg-white border-b-2 border-forest text-forest"
                  : "text-slate-500 hover:text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Icon size={16} /> {label}
            </button>
          ))}
        </nav>
      </UiBox>

      {/* OVERVIEW TAB */}
      {activeTab === "overview" && dashboard && (
        <UiSection className="mt-6" aria-label="Security Overview">
          {/* Key Metrics Row */}
          <UiBox className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
            <MetricCard
              label={t("Failed Logins (24h)")}
              value={dashboard.failed_logins.last_24h}
              icon={AlertTriangle}
              color="text-rose-600"
              bg="bg-rose-50"
            />
            <MetricCard
              label={t("Failed Logins (7d)")}
              value={dashboard.failed_logins.last_7d}
              icon={TrendingUp}
              color="text-rose-600"
              bg="bg-rose-50"
            />
            <MetricCard
              label={t("Active Sessions")}
              value={dashboard.sessions.active}
              icon={Users}
              color="text-blue-600"
              bg="bg-blue-50"
            />
            <MetricCard
              label={t("MFA Verified Sessions")}
              value={dashboard.sessions.mfa_verified}
              icon={ShieldCheck}
              color="text-emerald-600"
              bg="bg-emerald-50"
            />
            <MetricCard
              label={t("Open GDPR Requests")}
              value={dashboard.gdpr.pending}
              change={
                dashboard.gdpr.overdue > 0
                  ? `+${dashboard.gdpr.overdue} overdue`
                  : undefined
              }
              changeLabel={t("overdue")}
              icon={Shield}
              color="text-amber-600"
              bg="bg-amber-50"
            />
            <MetricCard
              label={t("Open Security Alerts")}
              value={dashboard.alerts.open}
              change={
                dashboard.alerts.critical > 0
                  ? `${dashboard.alerts.critical} critical`
                  : undefined
              }
              changeLabel={t("critical")}
              icon={Bell}
              color={
                dashboard.alerts.critical > 0 ? "text-rose-600" : "text-forest"
              }
              bg={dashboard.alerts.critical > 0 ? "bg-rose-50" : "bg-mint"}
            />
          </UiBox>

          {/* Charts Row */}
          <UiBox className="mt-6 grid gap-6 lg:grid-cols-2">
            {/* Failed Login Trend Chart */}
            <UiBox className="rounded-xl border border-line bg-white p-5">
              <UiH2 className="font-bold mb-3">
                {t("Failed Login Attempts (Last 30 Days)")}
              </UiH2>
              <div className="h-[300px]">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={failedLoginStats?.daily ?? []}
                    margin={{ top: 10, right: 30, left: 0, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient
                        id="colorFailed"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="5%"
                          stopColor="#EF4444"
                          stopOpacity={0.3}
                        />
                        <stop
                          offset="95%"
                          stopColor="#EF4444"
                          stopOpacity={0}
                        />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="#E2E8F0"
                    />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 10, fill: "#64748B" }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: "#64748B" }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      formatter={(value) => [
                        typeof value === "number"
                          ? value.toLocaleString()
                          : "—",
                        "Failed Logins",
                      ]}
                    />
                    <Area
                      type="monotone"
                      dataKey="count"
                      stroke="#EF4444"
                      fillOpacity={1}
                      fill="url(#colorFailed)"
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </UiBox>

            {/* Alert Severity Distribution */}
            <UiBox className="rounded-xl border border-line bg-white p-5">
              <UiH2 className="font-bold mb-3">
                {t("Security Alerts by Severity")}
              </UiH2>
              <div className="h-[300px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={[
                        {
                          name: "Critical",
                          value: dashboard.alerts.critical,
                          fill: "#EF4444",
                        },
                        {
                          name: "High",
                          value: dashboard.alerts.high,
                          fill: "#F59E0B",
                        },
                        {
                          name: "Medium",
                          value: Math.max(
                            0,
                            dashboard.alerts.open -
                              dashboard.alerts.critical -
                              dashboard.alerts.high,
                          ),
                          fill: "#3B82F6",
                        },
                        { name: "Low", value: 0, fill: "#16734A" },
                      ].filter((d) => d.value > 0)}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={100}
                      label={({ name, percent }) =>
                        `${name} ${((percent ?? 0) * 100).toFixed(0)}%`
                      }
                      labelLine={false}
                    >
                      {[
                        {
                          name: "Critical",
                          value: dashboard.alerts.critical,
                          fill: "#EF4444",
                        },
                        {
                          name: "High",
                          value: dashboard.alerts.high,
                          fill: "#F59E0B",
                        },
                        {
                          name: "Medium",
                          value: Math.max(
                            0,
                            dashboard.alerts.open -
                              dashboard.alerts.critical -
                              dashboard.alerts.high,
                          ),
                          fill: "#3B82F6",
                        },
                        { name: "Low", value: 0, fill: "#16734A" },
                      ]
                        .filter((d) => d.value > 0)
                        .map((_, i) => (
                          <Cell
                            key={`cell-${i}`}
                            fill={COLORS[i % COLORS.length]}
                          />
                        ))}
                    </Pie>
                    <Tooltip
                      formatter={(value) => [
                        typeof value === "number" ? value.toString() : "—",
                        "Alerts",
                      ]}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <div className="flex items-center gap-1.5 text-sm text-slate-600">
                  <span className="w-3 h-3 rounded bg-rose-600" /> Critical
                </div>
                <div className="flex items-center gap-1.5 text-sm text-slate-600">
                  <span className="w-3 h-3 rounded bg-amber-600" /> High
                </div>
                <div className="flex items-center gap-1.5 text-sm text-slate-600">
                  <span className="w-3 h-3 rounded bg-blue-600" /> Medium
                </div>
                <div className="flex items-center gap-1.5 text-sm text-slate-600">
                  <span className="w-3 h-3 rounded bg-emerald-600" /> Low
                </div>
              </div>
            </UiBox>
          </UiBox>

          {/* Top Failed Emails & IPs */}
          <UiBox className="mt-6 grid gap-6 lg:grid-cols-2">
            <UiBox className="rounded-xl border border-line bg-white p-5">
              <UiH2 className="font-bold mb-3">
                {t("Top Failed Email Addresses (24h)")}
              </UiH2>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {dashboard.failed_logins.top_emails.length === 0 ? (
                  <UiText className="text-sm text-slate-500 text-center py-4">
                    {t("No failed logins in the last 24 hours")}
                  </UiText>
                ) : (
                  dashboard.failed_logins.top_emails.map((item, i) => (
                    <UiBox
                      key={item.email}
                      className="flex items-center justify-between py-2 border-b last:border-0"
                    >
                      <UiBox className="flex items-center gap-3">
                        <UiSpan className="text-xs font-medium text-slate-500 w-6 text-right">
                          {i + 1}.
                        </UiSpan>
                        <UiText className="font-medium text-sm break-all max-w-[200px]">
                          {item.email}
                        </UiText>
                      </UiBox>
                      <UiBox className="flex items-center gap-2">
                        <UiSpan className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-100 text-rose-800">
                          {item.count}
                        </UiSpan>
                      </UiBox>
                    </UiBox>
                  ))
                )}
              </div>
            </UiBox>

            <UiBox className="rounded-xl border border-line bg-white p-5">
              <UiH2 className="font-bold mb-3">
                {t("Top Failed IP Addresses (24h)")}
              </UiH2>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {dashboard.failed_logins.top_ips.length === 0 ? (
                  <UiText className="text-sm text-slate-500 text-center py-4">
                    {t("No failed logins in the last 24 hours")}
                  </UiText>
                ) : (
                  dashboard.failed_logins.top_ips.map((item, i) => (
                    <UiBox
                      key={item.ip_address}
                      className="flex items-center justify-between py-2 border-b last:border-0"
                    >
                      <UiBox className="flex items-center gap-3">
                        <UiSpan className="text-xs font-medium text-slate-500 w-6 text-right">
                          {i + 1}.
                        </UiSpan>
                        <UiText className="font-medium text-sm font-mono">
                          {item.ip_address}
                        </UiText>
                      </UiBox>
                      <UiBox className="flex items-center gap-2">
                        <UiSpan className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-100 text-rose-800">
                          {item.count}
                        </UiSpan>
                      </UiBox>
                    </UiBox>
                  ))
                )}
              </div>
            </UiBox>
          </UiBox>

          {/* Failed Login Reasons Breakdown */}
          <UiBox className="mt-6 rounded-xl border border-line bg-white p-5">
            <UiH2 className="font-bold mb-3">{t("Failure Reasons (24h)")}</UiH2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {dashboard.failed_logins.reasons.map((reason) => (
                <UiBox
                  key={reason.failure_reason}
                  className="rounded-lg border border-line p-4"
                >
                  <UiText className="text-xs text-slate-500">
                    {getReasonLabel(reason.failure_reason, t)}
                  </UiText>
                  <UiH2 className="mt-1 text-2xl font-bold text-rose-600">
                    {reason.count}
                  </UiH2>
                </UiBox>
              ))}
            </div>
          </UiBox>
        </UiSection>
      )}

      {/* FAILED LOGINS TAB */}
      {activeTab === "failed-logins" && (
        <UiSection className="mt-6" aria-label="Failed Login Attempts">
          <UiBox className="flex flex-wrap items-end justify-between gap-4 mb-4">
            <UiBox>
              <UiH2 className="font-bold">{t("Failed Login Attempts")}</UiH2>
              <UiText className="mt-1 text-xs text-slate-500">
                {t("Monitor and investigate failed authentication attempts")}
              </UiText>
            </UiBox>
            <UiButton
              variant="outline"
              size="sm"
              disabled={failedLoginsLoading}
              onClick={loadFailedLogins}
            >
              <RefreshCw className="mr-2 size-4" />
              {t("Refresh")}
            </UiButton>
          </UiBox>

          {/* Filters */}
          <UiBox className="rounded-xl border border-line bg-white p-4 mb-4">
            <UiBox className="flex flex-wrap items-end gap-4">
              <UiLabel className="flex-1 min-w-[200px] text-xs font-semibold">
                {t("Email")}
                <Input
                  placeholder={t("Filter by email…")}
                  value={failedLoginsFilters.email}
                  onChange={(e) =>
                    setFailedLoginsFilters((f) => ({
                      ...f,
                      email: e.target.value,
                      page: 1,
                    }))
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line px-3 text-sm"
                />
              </UiLabel>
              <UiLabel className="flex-1 min-w-[180px] text-xs font-semibold">
                {t("IP Address")}
                <Input
                  placeholder={t("Filter by IP…")}
                  value={failedLoginsFilters.ip}
                  onChange={(e) =>
                    setFailedLoginsFilters((f) => ({
                      ...f,
                      ip: e.target.value,
                      page: 1,
                    }))
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line px-3 text-sm"
                />
              </UiLabel>
              <UiLabel className="min-w-[180px] text-xs font-semibold">
                {t("Failure Reason")}
                <UiSelect
                  value={failedLoginsFilters.reason}
                  onChange={(e) =>
                    setFailedLoginsFilters((f) => ({
                      ...f,
                      reason: e.target.value,
                      page: 1,
                    }))
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                >
                  <option value="">{t("All reasons")}</option>
                  {Object.entries(REASON_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {t(label)}
                    </option>
                  ))}
                </UiSelect>
              </UiLabel>
              <UiLabel className="min-w-[160px] text-xs font-semibold">
                {t("Since")}
                <Input
                  type="date"
                  value={failedLoginsFilters.since}
                  onChange={(e) =>
                    setFailedLoginsFilters((f) => ({
                      ...f,
                      since: e.target.value,
                      page: 1,
                    }))
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line px-3 text-sm"
                />
              </UiLabel>
              <UiLabel className="min-w-[160px] text-xs font-semibold">
                {t("Until")}
                <Input
                  type="date"
                  value={failedLoginsFilters.until}
                  onChange={(e) =>
                    setFailedLoginsFilters((f) => ({
                      ...f,
                      until: e.target.value,
                      page: 1,
                    }))
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line px-3 text-sm"
                />
              </UiLabel>
              <UiButton
                variant="outline"
                onClick={() =>
                  setFailedLoginsFilters({
                    email: "",
                    ip: "",
                    reason: "",
                    since: "",
                    until: "",
                  })
                }
              >
                <X className="mr-1 size-4" /> {t("Clear")}
              </UiButton>
            </UiBox>
          </UiBox>

          {/* Table */}
          <div className="overflow-x-auto">
            <UiTable className="w-full">
              <UiTableHead>
                <UiTableRow className="bg-slate-50">
                  <UiTh className="text-left">{t("Time")}</UiTh>
                  <UiTh className="text-left">{t("Email")}</UiTh>
                  <UiTh className="text-left">{t("IP Address")}</UiTh>
                  <UiTh className="text-left">{t("Failure Reason")}</UiTh>
                  <UiTh className="text-left">{t("Staff")}</UiTh>
                  <UiTh className="text-left">{t("User Agent")}</UiTh>
                </UiTableRow>
              </UiTableHead>
              <UiTableBody>
                {failedLoginsLoading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <UiTableRow key={i}>
                      <UiTd colSpan={6}>
                        <div className="h-9 animate-pulse bg-slate-100 rounded" />
                      </UiTd>
                    </UiTableRow>
                  ))
                ) : failedLogins.length === 0 ? (
                  <UiTableRow>
                    <UiTd
                      colSpan={6}
                      className="text-center py-8 text-slate-500"
                    >
                      {t("No failed login attempts found")}
                    </UiTd>
                  </UiTableRow>
                ) : (
                  failedLogins.map((login) => (
                    <UiTableRow key={login.id} className="hover:bg-slate-50/50">
                      <UiTd className="text-sm text-slate-600 whitespace-nowrap">
                        {new Date(login.created_at).toLocaleString("en-IN", {
                          hour12: false,
                        })}
                      </UiTd>
                      <UiTd className="font-medium text-sm break-all max-w-[200px]">
                        {login.email}
                      </UiTd>
                      <UiTd className="text-sm font-mono">
                        {login.ip_address}
                      </UiTd>
                      <UiTd>
                        <SeverityBadge
                          severity={
                            REASON_LABELS[login.failure_reason]
                              ? "MEDIUM"
                              : "LOW"
                          }
                        />
                        <UiText className="mt-1 text-xs text-slate-500">
                          {getReasonLabel(login.failure_reason, t)}
                        </UiText>
                      </UiTd>
                      <UiTd className="text-sm">
                        {login.staff_email || (
                          <UiSpan className="text-slate-400">—</UiSpan>
                        )}
                      </UiTd>
                      <UiTd className="text-sm text-slate-500 max-w-[200px] truncate">
                        {login.user_agent || "—"}
                      </UiTd>
                    </UiTableRow>
                  ))
                )}
              </UiTableBody>
            </UiTable>
          </div>

          {/* Pagination */}
          <UiBox className="mt-4 flex items-center justify-between">
            <UiText className="text-sm text-slate-500">
              {t("Showing {value1} of {value2} records", {
                value1: String(
                  Math.min(failedLoginsPage * 50, failedLoginsTotal),
                ),
                value2: String(failedLoginsTotal),
              })}
            </UiText>
            <UiBox className="flex gap-2">
              <UiButton
                variant="outline"
                size="sm"
                disabled={failedLoginsPage <= 1}
                onClick={() => setFailedLoginsPage((p) => p - 1)}
              >
                <ChevronLeft size={16} /> {t("Previous")}
              </UiButton>
              <UiButton
                variant="outline"
                size="sm"
                disabled={failedLoginsPage * 50 >= failedLoginsTotal}
                onClick={() => setFailedLoginsPage((p) => p + 1)}
              >
                {t("Next")} <ChevronRight size={16} />
              </UiButton>
            </UiBox>
          </UiBox>
        </UiSection>
      )}

      {/* SESSIONS TAB */}
      {activeTab === "sessions" && (
        <UiSection className="mt-6" aria-label="Admin Sessions">
          <UiBox className="flex flex-wrap items-end justify-between gap-4 mb-4">
            <UiBox>
              <UiH2 className="font-bold">{t("Active Admin Sessions")}</UiH2>
              <UiText className="mt-1 text-xs text-slate-500">
                {t("Monitor and manage active admin sessions")}
              </UiText>
            </UiBox>
            <UiButton
              variant="outline"
              size="sm"
              disabled={sessionsLoading}
              onClick={loadSessions}
            >
              <RefreshCw className="mr-2 size-4" />
              {t("Refresh")}
            </UiButton>
          </UiBox>

          {/* Filters */}
          <UiBox className="rounded-xl border border-line bg-white p-4 mb-4">
            <UiBox className="flex flex-wrap items-end gap-4">
              <UiLabel className="flex-1 min-w-[180px] text-xs font-semibold">
                {t("IP Address")}
                <Input
                  placeholder={t("Filter by IP…")}
                  value={sessionsFilters.ip}
                  onChange={(e) =>
                    setSessionsFilters((f) => ({
                      ...f,
                      ip: e.target.value,
                      page: 1,
                    }))
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line px-3 text-sm"
                />
              </UiLabel>
              <UiLabel className="min-w-[180px] text-xs font-semibold">
                {t("Status")}
                <UiSelect
                  value={sessionsFilters.is_active}
                  onChange={(e) =>
                    setSessionsFilters((f) => ({
                      ...f,
                      is_active: e.target.value,
                      page: 1,
                    }))
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                >
                  <option value="">{t("All")}</option>
                  <option value="true">{t("Active")}</option>
                  <option value="false">{t("Inactive/Expired")}</option>
                </UiSelect>
              </UiLabel>
              <UiLabel className="min-w-[180px] text-xs font-semibold">
                {t("MFA Verified")}
                <UiSelect
                  value={sessionsFilters.mfa_verified}
                  onChange={(e) =>
                    setSessionsFilters((f) => ({
                      ...f,
                      mfa_verified: e.target.value,
                      page: 1,
                    }))
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                >
                  <option value="">{t("All")}</option>
                  <option value="true">{t("Yes")}</option>
                  <option value="false">{t("No")}</option>
                </UiSelect>
              </UiLabel>
              <UiButton
                variant="outline"
                onClick={() =>
                  setSessionsFilters({
                    staff_id: "",
                    is_active: "",
                    mfa_verified: "",
                    ip: "",
                  })
                }
              >
                <X className="mr-1 size-4" /> {t("Clear")}
              </UiButton>
            </UiBox>
          </UiBox>

          {/* Table */}
          <div className="overflow-x-auto">
            <UiTable className="w-full">
              <UiTableHead>
                <UiTableRow className="bg-slate-50">
                  <UiTh className="text-left">{t("Admin")}</UiTh>
                  <UiTh className="text-left">{t("Role")}</UiTh>
                  <UiTh className="text-left">{t("IP / Location")}</UiTh>
                  <UiTh className="text-left">{t("MFA")}</UiTh>
                  <UiTh className="text-left">{t("Status")}</UiTh>
                  <UiTh className="text-left">{t("Created")}</UiTh>
                  <UiTh className="text-left">{t("Last Activity")}</UiTh>
                  <UiTh className="text-left">{t("Actions")}</UiTh>
                </UiTableRow>
              </UiTableHead>
              <UiTableBody>
                {sessionsLoading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <UiTableRow key={i}>
                      <UiTd colSpan={8}>
                        <div className="h-9 animate-pulse bg-slate-100 rounded" />
                      </UiTd>
                    </UiTableRow>
                  ))
                ) : sessions.length === 0 ? (
                  <UiTableRow>
                    <UiTd
                      colSpan={8}
                      className="text-center py-8 text-slate-500"
                    >
                      {t("No admin sessions found")}
                    </UiTd>
                  </UiTableRow>
                ) : (
                  sessions.map((session) => (
                    <UiTableRow
                      key={session.id}
                      className="hover:bg-slate-50/50"
                    >
                      <UiTd className="font-medium text-sm">
                        {session.staff_name}
                      </UiTd>
                      <UiTd>
                        <UiSpan
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            session.staff_role === "SUPER_ADMIN"
                              ? "bg-purple-100 text-purple-800"
                              : session.staff_role === "ADMIN"
                                ? "bg-blue-100 text-blue-800"
                                : session.staff_role === "SUPPORT"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : session.staff_role === "BILLING_ADMIN"
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-slate-100 text-slate-800"
                          }`}
                        >
                          {session.staff_role}
                        </UiSpan>
                      </UiTd>
                      <UiTd className="text-sm">
                        <UiBox className="flex items-center gap-1">
                          <Globe size={12} className="text-slate-400" />
                          <span className="font-mono">
                            {session.ip_address}
                          </span>
                        </UiBox>
                        {(session.ip_country || session.ip_city) && (
                          <UiBox className="flex items-center gap-1 mt-1">
                            <MapPin size={10} className="text-slate-400" />
                            <span className="text-xs text-slate-500">
                              {[session.ip_city, session.ip_country]
                                .filter(Boolean)
                                .join(", ")}
                            </span>
                          </UiBox>
                        )}
                      </UiTd>
                      <UiTd>
                        {session.mfa_verified ? (
                          <UiBox className="flex items-center gap-1.5 text-emerald-600">
                            <ShieldCheck size={14} />
                            <UiSpan className="text-sm font-medium">
                              MFA Verified
                            </UiSpan>
                          </UiBox>
                        ) : (
                          <UiBox className="flex items-center gap-1.5 text-amber-600">
                            <AlertTriangle size={14} />
                            <UiSpan className="text-sm font-medium">
                              MFA Pending
                            </UiSpan>
                          </UiBox>
                        )}
                      </UiTd>
                      <UiTd>
                        {session.is_active ? (
                          <UiSpan className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                            Active
                          </UiSpan>
                        ) : (
                          <UiSpan className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-800">
                            Inactive
                          </UiSpan>
                        )}
                        {session.is_current && (
                          <UiSpan className="ml-1 inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-100 text-blue-800">
                            {t("Current")}
                          </UiSpan>
                        )}
                      </UiTd>
                      <UiTd className="text-sm text-slate-600 whitespace-nowrap">
                        {new Date(session.created_at).toLocaleString("en-IN", {
                          hour12: false,
                        })}
                      </UiTd>
                      <UiTd className="text-sm text-slate-500">
                        {session.last_activity_at
                          ? new Date(session.last_activity_at).toLocaleString(
                              "en-IN",
                              { hour12: false },
                            )
                          : "—"}
                      </UiTd>
                      <UiTd>
                        {session.is_active && !session.is_current && (
                          <UiButton
                            variant="destructive"
                            size="sm"
                            onClick={() => revokeSession(session.id)}
                            disabled={sessionsLoading}
                          >
                            <UserX size={14} className="mr-1" /> {t("Revoke")}
                          </UiButton>
                        )}
                        {session.revoked_at && (
                          <UiText className="text-xs text-slate-500">
                            {t("Revoked by {value1} at {value2}", {
                              value1: session.revoked_by || "—",
                              value2: new Date(
                                session.revoked_at,
                              ).toLocaleString("en-IN", { hour12: false }),
                            })}
                          </UiText>
                        )}
                      </UiTd>
                    </UiTableRow>
                  ))
                )}
              </UiTableBody>
            </UiTable>
          </div>

          {/* Pagination */}
          <UiBox className="mt-4 flex items-center justify-between">
            <UiText className="text-sm text-slate-500">
              {t("Showing {value1} of {value2} records", {
                value1: String(Math.min(sessionsPage * 50, sessionsTotal)),
                value2: String(sessionsTotal),
              })}
            </UiText>
            <UiBox className="flex gap-2">
              <UiButton
                variant="outline"
                size="sm"
                disabled={sessionsPage <= 1}
                onClick={() => setSessionsPage((p) => p - 1)}
              >
                <ChevronLeft size={16} /> {t("Previous")}
              </UiButton>
              <UiButton
                variant="outline"
                size="sm"
                disabled={sessionsPage * 50 >= sessionsTotal}
                onClick={() => setSessionsPage((p) => p + 1)}
              >
                {t("Next")} <ChevronRight size={16} />
              </UiButton>
            </UiBox>
          </UiBox>
        </UiSection>
      )}

      {/* GDPR REQUESTS TAB */}
      {activeTab === "gdpr" && (
        <UiSection className="mt-6" aria-label="GDPR Requests">
          <UiBox className="flex flex-wrap items-end justify-between gap-4 mb-4">
            <UiBox>
              <UiH2 className="font-bold">
                {t("GDPR Data Subject Requests")}
              </UiH2>
              <UiText className="mt-1 text-xs text-slate-500">
                {t(
                  "Track and manage data access, deletion, and portability requests",
                )}
              </UiText>
            </UiBox>
            <UiButton
              variant="outline"
              size="sm"
              disabled={gdprLoading}
              onClick={loadGdprRequests}
            >
              <RefreshCw className="mr-2 size-4" />
              {t("Refresh")}
            </UiButton>
          </UiBox>

          {/* Filters */}
          <UiBox className="rounded-xl border border-line bg-white p-4 mb-4">
            <UiBox className="flex flex-wrap items-end gap-4">
              <UiLabel className="flex-1 min-w-[200px] text-xs font-semibold">
                {t("Status")}
                <UiSelect
                  value={gdprFilters.status}
                  onChange={(e) =>
                    setGdprFilters((f) => ({
                      ...f,
                      status: e.target.value,
                      page: 1,
                    }))
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                >
                  <option value="">{t("All statuses")}</option>
                  <option value="PENDING">{t("Pending")}</option>
                  <option value="IN_PROGRESS">{t("In Progress")}</option>
                  <option value="COMPLETED">{t("Completed")}</option>
                  <option value="REJECTED">{t("Rejected")}</option>
                  <option value="CANCELLED">{t("Cancelled")}</option>
                </UiSelect>
              </UiLabel>
              <UiLabel className="flex-1 min-w-[200px] text-xs font-semibold">
                {t("Request Type")}
                <UiSelect
                  value={gdprFilters.type}
                  onChange={(e) =>
                    setGdprFilters((f) => ({
                      ...f,
                      type: e.target.value,
                      page: 1,
                    }))
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                >
                  <option value="">{t("All types")}</option>
                  <option value="ACCESS">{t("Data Access")}</option>
                  <option value="DELETION">{t("Data Deletion")}</option>
                  <option value="PORTABILITY">{t("Data Portability")}</option>
                  <option value="RECTIFICATION">{t("Rectification")}</option>
                  <option value="RESTRICTION">
                    {t("Processing Restriction")}
                  </option>
                  <option value="OBJECTION">
                    {t("Objection to Processing")}
                  </option>
                </UiSelect>
              </UiLabel>
              <UiButton
                variant="outline"
                onClick={() =>
                  setGdprFilters({ tenant_id: "", status: "", type: "" })
                }
              >
                <X className="mr-1 size-4" /> {t("Clear")}
              </UiButton>
            </UiBox>
          </UiBox>

          {/* Table */}
          <div className="overflow-x-auto">
            <UiTable className="w-full">
              <UiTableHead>
                <UiTableRow className="bg-slate-50">
                  <UiTh className="text-left">{t("Company")}</UiTh>
                  <UiTh className="text-left">{t("Type")}</UiTh>
                  <UiTh className="text-left">{t("Status")}</UiTh>
                  <UiTh className="text-left">{t("Requested By")}</UiTh>
                  <UiTh className="text-left">{t("Assigned To")}</UiTh>
                  <UiTh className="text-left">{t("Due Date")}</UiTh>
                  <UiTh className="text-left">{t("Created")}</UiTh>
                  <UiTh className="text-left">{t("Completed")}</UiTh>
                </UiTableRow>
              </UiTableHead>
              <UiTableBody>
                {gdprLoading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <UiTableRow key={i}>
                      <UiTd colSpan={8}>
                        <div className="h-9 animate-pulse bg-slate-100 rounded" />
                      </UiTd>
                    </UiTableRow>
                  ))
                ) : gdprRequests.length === 0 ? (
                  <UiTableRow>
                    <UiTd
                      colSpan={8}
                      className="text-center py-8 text-slate-500"
                    >
                      {t("No GDPR requests found")}
                    </UiTd>
                  </UiTableRow>
                ) : (
                  gdprRequests.map((request) => (
                    <UiTableRow
                      key={request.id}
                      className="hover:bg-slate-50/50"
                    >
                      <UiTd className="font-medium text-sm">
                        {request.tenant_name}
                      </UiTd>
                      <UiTd>
                        <GDPRTypeBadge type={request.request_type} />
                      </UiTd>
                      <UiTd>
                        <GDPRStatusBadge status={request.status} />
                      </UiTd>
                      <UiTd className="text-sm">
                        {request.requested_by || (
                          <UiSpan className="text-slate-400">—</UiSpan>
                        )}
                      </UiTd>
                      <UiTd className="text-sm">
                        {request.assigned_to || (
                          <UiSpan className="text-slate-400">—</UiSpan>
                        )}
                      </UiTd>
                      <UiTd className="text-sm text-slate-600">
                        {request.due_at
                          ? new Date(request.due_at).toLocaleDateString("en-IN")
                          : "—"}
                        {request.due_at &&
                          new Date(request.due_at) < new Date() &&
                          request.status === "PENDING" && (
                            <UiSpan className="ml-1 inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-semibold bg-rose-100 text-rose-800">
                              {t("OVERDUE")}
                            </UiSpan>
                          )}
                      </UiTd>
                      <UiTd className="text-sm text-slate-600 whitespace-nowrap">
                        {new Date(request.created_at).toLocaleString("en-IN", {
                          hour12: false,
                        })}
                      </UiTd>
                      <UiTd className="text-sm text-slate-500">
                        {request.completed_at
                          ? new Date(request.completed_at).toLocaleString(
                              "en-IN",
                              { hour12: false },
                            )
                          : "—"}
                      </UiTd>
                    </UiTableRow>
                  ))
                )}
              </UiTableBody>
            </UiTable>
          </div>

          {/* Pagination */}
          <UiBox className="mt-4 flex items-center justify-between">
            <UiText className="text-sm text-slate-500">
              {t("Showing {value1} of {value2} records", {
                value1: String(Math.min(gdprPage * 50, gdprTotal)),
                value2: String(gdprTotal),
              })}
            </UiText>
            <UiBox className="flex gap-2">
              <UiButton
                variant="outline"
                size="sm"
                disabled={gdprPage <= 1}
                onClick={() => setGdprPage((p) => p - 1)}
              >
                <ChevronLeft size={16} /> {t("Previous")}
              </UiButton>
              <UiButton
                variant="outline"
                size="sm"
                disabled={gdprPage * 50 >= gdprTotal}
                onClick={() => setGdprPage((p) => p + 1)}
              >
                {t("Next")} <ChevronRight size={16} />
              </UiButton>
            </UiBox>
          </UiBox>
        </UiSection>
      )}

      {/* SECURITY ALERTS TAB */}
      {activeTab === "alerts" && (
        <UiSection className="mt-6" aria-label="Security Alerts">
          <UiBox className="flex flex-wrap items-end justify-between gap-4 mb-4">
            <UiBox>
              <UiH2 className="font-bold">{t("Security Alerts")}</UiH2>
              <UiText className="mt-1 text-xs text-slate-500">
                {t("Monitor and respond to suspicious activity alerts")}
              </UiText>
            </UiBox>
            <UiButton
              variant="outline"
              size="sm"
              disabled={alertsLoading}
              onClick={loadAlerts}
            >
              <RefreshCw className="mr-2 size-4" />
              {t("Refresh")}
            </UiButton>
          </UiBox>

          {/* Filters */}
          <UiBox className="rounded-xl border border-line bg-white p-4 mb-4">
            <UiBox className="flex flex-wrap items-end gap-4">
              <UiLabel className="min-w-[180px] text-xs font-semibold">
                {t("Severity")}
                <UiSelect
                  value={alertsFilters.severity}
                  onChange={(e) =>
                    setAlertsFilters((f) => ({
                      ...f,
                      severity: e.target.value,
                      page: 1,
                    }))
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                >
                  <option value="">{t("All severities")}</option>
                  <option value="CRITICAL">{t("Critical")}</option>
                  <option value="HIGH">{t("High")}</option>
                  <option value="MEDIUM">{t("Medium")}</option>
                  <option value="LOW">{t("Low")}</option>
                </UiSelect>
              </UiLabel>
              <UiLabel className="min-w-[200px] text-xs font-semibold">
                {t("Alert Type")}
                <UiSelect
                  value={alertsFilters.type}
                  onChange={(e) =>
                    setAlertsFilters((f) => ({
                      ...f,
                      type: e.target.value,
                      page: 1,
                    }))
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                >
                  <option value="">{t("All types")}</option>
                  {Object.entries(ALERT_TYPE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {t(label)}
                    </option>
                  ))}
                </UiSelect>
              </UiLabel>
              <UiLabel className="min-w-[180px] text-xs font-semibold">
                {t("Status")}
                <UiSelect
                  value={alertsFilters.is_resolved}
                  onChange={(e) =>
                    setAlertsFilters((f) => ({
                      ...f,
                      is_resolved: e.target.value,
                      page: 1,
                    }))
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                >
                  <option value="">{t("All")}</option>
                  <option value="false">{t("Open")}</option>
                  <option value="true">{t("Resolved")}</option>
                </UiSelect>
              </UiLabel>
              <UiLabel className="min-w-[160px] text-xs font-semibold">
                {t("Since")}
                <Input
                  type="date"
                  value={alertsFilters.since}
                  onChange={(e) =>
                    setAlertsFilters((f) => ({
                      ...f,
                      since: e.target.value,
                      page: 1,
                    }))
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line px-3 text-sm"
                />
              </UiLabel>
              <UiButton
                variant="outline"
                onClick={() =>
                  setAlertsFilters({
                    severity: "",
                    type: "",
                    is_resolved: "",
                    staff_id: "",
                    since: "",
                  })
                }
              >
                <X className="mr-1 size-4" /> {t("Clear")}
              </UiButton>
            </UiBox>
          </UiBox>

          {/* Table */}
          <div className="overflow-x-auto">
            <UiTable className="w-full">
              <UiTableHead>
                <UiTableRow className="bg-slate-50">
                  <UiTh className="text-left">{t("Time")}</UiTh>
                  <UiTh className="text-left">{t("Type")}</UiTh>
                  <UiTh className="text-left">{t("Severity")}</UiTh>
                  <UiTh className="text-left">{t("Title")}</UiTh>
                  <UiTh className="text-left">{t("Staff")}</UiTh>
                  <UiTh className="text-left">{t("IP")}</UiTh>
                  <UiTh className="text-left">{t("Status")}</UiTh>
                  <UiTh className="text-left">{t("Actions")}</UiTh>
                </UiTableRow>
              </UiTableHead>
              <UiTableBody>
                {alertsLoading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <UiTableRow key={i}>
                      <UiTd colSpan={8}>
                        <div className="h-9 animate-pulse bg-slate-100 rounded" />
                      </UiTd>
                    </UiTableRow>
                  ))
                ) : alerts.length === 0 ? (
                  <UiTableRow>
                    <UiTd
                      colSpan={8}
                      className="text-center py-8 text-slate-500"
                    >
                      {t("No security alerts found")}
                    </UiTd>
                  </UiTableRow>
                ) : (
                  alerts.map((alert) => (
                    <UiTableRow key={alert.id} className="hover:bg-slate-50/50">
                      <UiTd className="text-sm text-slate-600 whitespace-nowrap">
                        {new Date(alert.created_at).toLocaleString("en-IN", {
                          hour12: false,
                        })}
                      </UiTd>
                      <UiTd>
                        <UiText className="font-medium text-sm">
                          {getAlertTypeLabel(alert.alert_type, t)}
                        </UiText>
                      </UiTd>
                      <UiTd>
                        <SeverityBadge severity={alert.severity} />
                      </UiTd>
                      <UiTd className="max-w-[300px]">
                        <UiText className="font-medium text-sm">
                          {alert.title}
                        </UiText>
                        <UiText className="text-xs text-slate-500 truncate max-w-[300px]">
                          {alert.description}
                        </UiText>
                      </UiTd>
                      <UiTd className="text-sm">
                        {alert.staff_email || (
                          <UiSpan className="text-slate-400">—</UiSpan>
                        )}
                      </UiTd>
                      <UiTd className="text-sm font-mono">
                        {alert.ip_address || "—"}
                      </UiTd>
                      <UiTd>
                        {alert.is_resolved ? (
                          <UiSpan className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                            {t("Resolved")}
                          </UiSpan>
                        ) : alert.acknowledged_at ? (
                          <UiSpan className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-100 text-blue-800">
                            {t("Acknowledged")}
                          </UiSpan>
                        ) : (
                          <UiSpan className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-100 text-rose-800">
                            {t("Open")}
                          </UiSpan>
                        )}
                      </UiTd>
                      <UiTd>
                        <UiBox className="flex items-center gap-1">
                          {!alert.is_resolved && !alert.acknowledged_at && (
                            <UiButton
                              size="sm"
                              variant="outline"
                              onClick={() => acknowledgeAlert(alert.id)}
                              disabled={alertsLoading}
                            >
                              <Eye size={14} className="mr-1" />{" "}
                              {t("Acknowledge")}
                            </UiButton>
                          )}
                          {!alert.is_resolved && (
                            <UiButton
                              size="sm"
                              variant="default"
                              onClick={() => resolveAlert(alert.id)}
                              disabled={alertsLoading}
                            >
                              <ShieldCheck size={14} className="mr-1" />{" "}
                              {t("Resolve")}
                            </UiButton>
                          )}
                          {alert.is_resolved && (
                            <UiText className="text-xs text-emerald-600">
                              {t("Resolved at {value1}", {
                                value1: alert.resolved_at
                                  ? new Date(alert.resolved_at).toLocaleString(
                                      "en-IN",
                                      { hour12: false },
                                    )
                                  : "—",
                              })}
                            </UiText>
                          )}
                        </UiBox>
                      </UiTd>
                    </UiTableRow>
                  ))
                )}
              </UiTableBody>
            </UiTable>
          </div>

          {/* Pagination */}
          <UiBox className="mt-4 flex items-center justify-between">
            <UiText className="text-sm text-slate-500">
              {t("Showing {value1} of {value2} records", {
                value1: String(Math.min(alertsPage * 50, alertsTotal)),
                value2: String(alertsTotal),
              })}
            </UiText>
            <UiBox className="flex gap-2">
              <UiButton
                variant="outline"
                size="sm"
                disabled={alertsPage <= 1}
                onClick={() => setAlertsPage((p) => p - 1)}
              >
                <ChevronLeft size={16} /> {t("Previous")}
              </UiButton>
              <UiButton
                variant="outline"
                size="sm"
                disabled={alertsPage * 50 >= alertsTotal}
                onClick={() => setAlertsPage((p) => p + 1)}
              >
                {t("Next")} <ChevronRight size={16} />
              </UiButton>
            </UiBox>
          </UiBox>
        </UiSection>
      )}
    </UiBox>
  );
}
