"use client";

import { useEffect, useState } from "react";
import { ArrowDownRight, ArrowRight, Users } from "lucide-react";
import { UiBox, UiH3, UiText, UiSkeleton } from "@/components/product-ui";
import { dashboardApi } from "@/lib/crm-api";

interface FunnelChartProps {
  dateRange?: number;
  owner?: string;
}

type FunnelStage = { stage: string; count: number; rate: number };

const STAGE_COLORS: Record<string, string> = {
  "Total Leads": "#286746",
  New: "#3274d9",
  Contacted: "#7858cb",
  Responded: "#198da8",
  Qualified: "#29976c",
  Converted: "#16734a",
  Lost: "#d34d4d",
};
const FALLBACK_COLORS = ["#286746", "#3274d9", "#7858cb", "#198da8", "#29976c", "#16734a", "#d34d4d"];

export function FunnelChart({ dateRange = 30, owner }: FunnelChartProps) {
  const [data, setData] = useState<FunnelStage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    dashboardApi
      .funnel()
      .then((funnel) => active && setData(funnel || []))
      .catch((reason: unknown) => active && setError(reason instanceof Error ? reason.message : "Failed to load funnel data"))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [dateRange, owner]);

  if (loading) {
    return <UiBox sx={{ p: 2.5, border: "1px solid", borderColor: "divider", borderRadius: 2, minHeight: 360 }}>
      <UiSkeleton variant="text" width="45%" height={30} sx={{ mb: 1 }} />
      <UiSkeleton variant="rectangular" height={275} sx={{ borderRadius: 1.5 }} />
    </UiBox>;
  }

  if (error) {
    return <UiBox sx={{ p: 3, border: "1px solid", borderColor: "divider", borderRadius: 2, minHeight: 300, display: "grid", placeItems: "center" }}>
      <UiText color="text.secondary">{error}</UiText>
    </UiBox>;
  }

  if (!data.length) {
    return <UiBox sx={{ p: 3, border: "1px solid", borderColor: "divider", borderRadius: 2, minHeight: 300, display: "grid", placeItems: "center" }}>
      <UiText color="text.secondary">No funnel data available</UiText>
    </UiBox>;
  }

  const totalLeads = data.find((item) => item.stage === "Total Leads")?.count ?? data[0]?.count ?? 0;
  const insights = data.slice(1).map((item, index) => {
    const previous = data[index];
    const drop = previous?.count ? Math.max(0, ((previous.count - item.count) / previous.count) * 100) : 0;
    return { from: previous?.stage || "", to: item.stage, drop, color: STAGE_COLORS[item.stage] || FALLBACK_COLORS[index % FALLBACK_COLORS.length] };
  });

  return (
    <UiBox sx={{ p: { xs: 2, sm: 2.5 }, border: "1px solid", borderColor: "divider", borderRadius: 2, minHeight: 360, bgcolor: "background.paper" }}>
      <UiBox sx={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 2, mb: 2.5 }}>
        <UiBox>
          <UiH3 sx={{ fontSize: "1rem", fontWeight: 700 }}>Conversion funnel</UiH3>
          <UiText variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.4 }}>Lead volume across each sales stage</UiText>
        </UiBox>
        <UiBox sx={{ display: "inline-flex", alignItems: "center", gap: 0.75, px: 1.25, py: 0.75, border: "1px solid", borderColor: "divider", borderRadius: 99, bgcolor: "grey.50", whiteSpace: "nowrap" }}>
          <Users size={14} color="#526458" />
          <UiText variant="caption" weight="semibold">{totalLeads.toLocaleString()} leads</UiText>
        </UiBox>
      </UiBox>

      <UiBox sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(82px, 105px) minmax(0, 1fr) 44px", sm: "minmax(110px, 132px) minmax(0, 1fr) 60px" }, alignItems: "center", columnGap: { xs: 1, sm: 1.5 }, rowGap: 1.4 }}>
        {data.map((item, index) => {
          const color = STAGE_COLORS[item.stage] || FALLBACK_COLORS[index % FALLBACK_COLORS.length];
          const portion = totalLeads > 0 ? (item.count / totalLeads) * 100 : 0;
          const fill = item.count > 0 ? Math.max(portion, 3) : 0;
          return <UiBox key={item.stage} sx={{ display: "contents" }}>
            <UiBox sx={{ display: "flex", alignItems: "center", gap: 0.85, minWidth: 0 }}>
              <UiBox sx={{ width: 8, height: 8, flex: "0 0 auto", borderRadius: "50%", bgcolor: color }} />
              <UiText variant="body2" weight={index === 0 ? "semibold" : "medium"} sx={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: { xs: "0.75rem", sm: "0.82rem" } }}>{item.stage}</UiText>
            </UiBox>
            <UiBox sx={{ height: 14, overflow: "hidden", borderRadius: 99, bgcolor: "grey.100", position: "relative" }}>
              <UiBox sx={{ width: `${fill}%`, height: "100%", minWidth: item.count > 0 ? 8 : 0, borderRadius: 99, bgcolor: color, opacity: index === 0 ? 0.9 : 0.78, transition: "width .35s ease" }} />
            </UiBox>
            <UiText variant="body2" weight="semibold" sx={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{item.count.toLocaleString()}</UiText>
          </UiBox>;
        })}
      </UiBox>

      {totalLeads > 0 ? <>
        <UiBox sx={{ display: "flex", alignItems: "center", gap: 0.75, mt: 2.75, mb: 1.1 }}>
          <ArrowDownRight size={15} color="#526458" />
          <UiText variant="caption" weight="semibold" color="text.secondary">Stage drop-off</UiText>
        </UiBox>
        <UiBox sx={{ display: "flex", gap: 0.8, overflowX: "auto", pb: 0.25 }}>
          {insights.map((insight) => <UiBox key={`${insight.from}-${insight.to}`} sx={{ flex: "1 0 112px", minWidth: 0, px: 1.1, py: 0.9, border: "1px solid", borderColor: "divider", borderRadius: 1.5, bgcolor: "grey.50" }}>
            <UiText variant="caption" color="text.secondary" sx={{ display: "flex", alignItems: "center", gap: 0.5, whiteSpace: "nowrap" }}>
              <span>{insight.from}</span><ArrowRight size={11} /><span>{insight.to}</span>
            </UiText>
            <UiText variant="body2" weight="semibold" sx={{ mt: 0.35, color: insight.color }}>{insight.drop.toFixed(1)}% drop</UiText>
          </UiBox>)}
        </UiBox>
      </> : <UiBox sx={{ mt: 2.5, p: 1.5, borderRadius: 1.5, bgcolor: "grey.50", textAlign: "center" }}>
        <UiText variant="caption" color="text.secondary">Add leads to see how prospects move through your funnel.</UiText>
      </UiBox>}
    </UiBox>
  );
}
