export type AnalyticsMetric = {
  id: string;
  label: string;
  definition: string;
  href: string;
  unit: "count" | "money" | "percent";
  value: string | number | null;
  previous: string | number | null;
  change: number | null;
  direction: "up" | "neutral";
  records: number;
  snapshot?: boolean;
  points: { date: string; value: string | number }[];
};

export type Distribution = {
  title: string;
  items: { label: string; value: number }[];
};
export type Comparison = {
  title: string;
  unit: "count" | "money";
  kind?: "funnel" | "waterfall";
  rows: {
    key?: string | null;
    label: string;
    values: Record<string, string | number | null>;
  }[];
};
export type AnalyticsSection = {
  id: string;
  label: string;
  metrics: AnalyticsMetric[];
  breakdown: Distribution | null;
};
type Branch = { id: string; name: string };
export type AnalyticsData = {
  organization: string;
  workspace: string;
  role: string;
  branch: Branch | null;
  branches: Branch[];
  as_of: string;
  start: string;
  end: string;
  previous: { start: string; end: string } | null;
  timezone: string;
  currency: string;
  granularity: "day" | "week" | "month";
  sections: AnalyticsSection[];
  dimension?: {
    available: { id: string; label: string }[];
    id: string;
    value: string;
    label: string;
    options: { value: string; label: string }[];
  };
  alerts: {
    id: string;
    title: string;
    reason: string;
    severity: string;
    priority: number;
    date: string | null;
    href: string;
  }[];
  insights: {
    title: string;
    count: number;
    severity: string;
    priority: number;
    impact: string;
    method: string;
    href: string;
  }[];
  forecast: {
    start: string;
    end: string;
    estimate: number;
    low: number;
    high: number;
    mae: number;
    baseline_mae: number;
    validation_weeks: number;
    history: { start: string; actual: number }[];
    href: string;
  } | null;
  financial_forecasts?: {
    id: "revenue" | "expenses";
    title: string;
    start: string;
    end: string;
    estimate: string;
    low: string;
    high: string;
    mae: string;
    baseline_mae: string;
    validation_months: number;
    href: string;
  }[];
  aging: { labels: string[]; series: Record<string, string[]> } | null;
  recent?: {
    id: string;
    label: string;
    date: string;
    status: string;
    amount: string;
    href: string;
  }[];
  comparisons?: Record<string, Comparison>;
  calendar?: {
    section: string;
    title: string;
    days: { date: string; count: number }[];
  } | null;
  export_allowed: boolean;
};
