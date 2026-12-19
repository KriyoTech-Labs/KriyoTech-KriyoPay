export const periods = {
  last30: "Last 30 days",
  today: "Today",
  yesterday: "Yesterday",
  last7: "Last 7 days",
  last90: "Last 90 days",
  month: "Current month",
  previous_month: "Previous month",
  quarter: "Current quarter",
  previous_quarter: "Previous quarter",
  financial_year: "Current financial year",
  previous_financial_year: "Previous financial year",
  custom: "Custom range",
} as const;

export type Filters = {
  period: keyof typeof periods;
  start: string;
  end: string;
  compare: boolean;
  granularity: "auto" | "day" | "week" | "month";
  dimension: string;
  value: string;
  lookup: string;
};

export const defaults: Filters = {
  period: "last30",
  start: "",
  end: "",
  compare: true,
  granularity: "auto",
  dimension: "",
  value: "",
  lookup: "",
};

export function readFilters(params: URLSearchParams): Filters {
  const period = params.get("period") || defaults.period;
  const granularity = params.get("granularity");
  const start = params.get("start") || "";
  const end = params.get("end") || "";
  return {
    period: Object.hasOwn(periods, period)
      ? (period as Filters["period"])
      : defaults.period,
    start,
    end,
    compare: params.get("compare") !== "false",
    granularity:
      granularity === "day" || granularity === "week" || granularity === "month"
        ? granularity
        : "auto",
    dimension: params.get("dimension") || "",
    value: params.get("dimension") ? params.get("value") || "" : "",
    lookup: params.get("dimension") ? params.get("lookup") || "" : "",
  };
}

export function filterParams(filters: Filters) {
  const params = new URLSearchParams({
    period: filters.period,
    compare: String(filters.compare),
    granularity: filters.granularity,
  });
  if (filters.period === "custom") {
    params.set("start", filters.start);
    params.set("end", filters.end);
  }
  if (filters.dimension) {
    params.set("dimension", filters.dimension);
    if (filters.value) params.set("value", filters.value);
    if (filters.lookup) params.set("lookup", filters.lookup);
  }
  return params;
}

export function validRange(filters: Filters) {
  if (filters.period !== "custom") return true;
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  return (
    iso.test(filters.start) &&
    iso.test(filters.end) &&
    filters.start <= filters.end &&
    Date.parse(filters.end) - Date.parse(filters.start) <= 365 * 86400000
  );
}
