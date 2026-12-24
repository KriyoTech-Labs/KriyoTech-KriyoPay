"use client";

import { useEffect, useState } from "react";
import { Box, Typography } from "@mui/material";
import { BarChart3, BriefcaseBusiness, Clock3, Target, TrendingUp, Trophy, Users } from "lucide-react";
import { UiAlert, UiBox, UiGrid, UiGridItem, UiH1, UiText } from "@/components/product-ui";
import { DashboardMetrics, dashboardApi } from "@/lib/crm-api";
import { MainCard } from "@/mantis";
import { FunnelChart } from "../components/FunnelChart";
import { LeadsChart } from "../components/LeadsChart";
import { MetricCard } from "../components/MetricCard";
import { PerformanceChart } from "../components/PerformanceChart";
import { PipelineChart } from "../components/PipelineChart";
import { SourcesChart } from "../components/SourcesChart";

const currency = (value?: string | null) =>
  `₹${Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

export default function CrmReportsPage() {
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    dashboardApi.metrics()
      .then((result) => active && setMetrics(result))
      .catch((reason: unknown) => active && setError(reason instanceof Error ? reason.message : "Could not load sales metrics."));
    return () => { active = false; };
  }, []);

  const stats = [
    { title: "Total leads", value: metrics?.total_leads ?? "—", icon: Users, color: "primary" as const, trend: metrics ? `${metrics.new_leads} new leads` : undefined },
    { title: "Qualified", value: metrics?.qualified_leads ?? "—", icon: Target, color: "success" as const, trend: metrics ? `${Math.round(metrics.qualified_leads / (metrics.total_leads || 1) * 100)}% of total` : undefined },
    { title: "Open pipeline", value: metrics ? currency(metrics.pipeline_value) : "—", icon: BriefcaseBusiness, color: "info" as const, trend: metrics ? `${metrics.active_opportunities} opportunities` : undefined },
    { title: "Conversion rate", value: metrics ? `${metrics.conversion_rate}%` : "—", icon: TrendingUp, color: "warning" as const, trend: metrics ? `${metrics.won_deals} deals won` : undefined },
    { title: "Won deals", value: metrics?.won_deals ?? "—", icon: Trophy, color: "success" as const, trend: metrics ? `${currency(metrics.avg_deal_size)} avg. deal` : undefined },
    { title: "Tasks due", value: metrics?.upcoming_tasks ?? "—", icon: Clock3, color: "primary" as const, trend: "Open follow-ups" },
  ];

  return (
    <UiBox className="crm-home min-h-screen w-full min-w-0 px-4 py-5 md:px-6 md:py-7">
      <UiBox className="mx-auto w-full min-w-0 max-w-[1600px]">
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, mb: 2.5 }}>
          <Box sx={{ width: 42, height: 42, display: "grid", placeItems: "center", borderRadius: 1.5, bgcolor: "primary.light", color: "primary.dark" }}><BarChart3 size={21} /></Box>
          <Box>
            <Typography variant="overline" sx={{ color: "primary.main", fontWeight: 750, letterSpacing: ".12em" }}>KRIYO CONNECT · CRM</Typography>
            <UiH1 sx={{ mt: .1, fontSize: { xs: "1.75rem", md: "2rem" }, fontWeight: 750, letterSpacing: "-.035em" }}>Reports &amp; Analytics</UiH1>
            <UiText color="text.secondary" sx={{ mt: .35 }}>Understand lead quality, pipeline health, and sales performance.</UiText>
          </Box>
        </Box>

        {error && <UiAlert className="rose" sx={{ mb: 2 }}>{error}</UiAlert>}

        <UiGrid container spacing={1.5} sx={{ mb: 2.5 }}>
          {stats.map((stat) => <UiGridItem key={stat.title} xs={12} sm={6} lg={4} xl={2}><MetricCard {...stat} /></UiGridItem>)}
        </UiGrid>

        <MainCard sx={{ mb: 2, borderRadius: 2 }} contentSX={{ p: 2, "&:last-child": { pb: 2 } }}>
          <Typography variant="subtitle1" fontWeight={700}>Sales performance</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: .35 }}>Lead activity and opportunity movement over the last 30 days.</Typography>
        </MainCard>
        <UiGrid container spacing={2}>
          <UiGridItem xs={12} lg={8}><LeadsChart dateRange={30} showDetails /></UiGridItem>
          <UiGridItem xs={12} lg={4}><FunnelChart dateRange={30} /></UiGridItem>
          <UiGridItem xs={12} lg={8}><PipelineChart dateRange={30} showDetails /></UiGridItem>
          <UiGridItem xs={12} lg={4}><SourcesChart dateRange={30} /></UiGridItem>
          <UiGridItem xs={12}><PerformanceChart dateRange={30} /></UiGridItem>
        </UiGrid>
      </UiBox>
    </UiBox>
  );
}
