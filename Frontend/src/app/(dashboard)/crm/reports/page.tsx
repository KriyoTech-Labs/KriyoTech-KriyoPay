"use client";

import { useEffect, useState, type ComponentProps } from "react";
import { Box, FormControl, InputLabel, MenuItem, Select, Typography } from "@mui/material";
import { BarChart3, BriefcaseBusiness, Clock3, Target, TrendingUp, Trophy, Users } from "lucide-react";
import { UiAlert } from "@/components/product-ui";
import { DashboardMetrics, dashboardApi } from "@/lib/crm-api";
import { CrmPage } from "../components/crm-page";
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
  const [days, setDays] = useState(30);

  useEffect(() => {
    let active = true;
    dashboardApi.metrics()
      .then((result) => active && setMetrics(result))
      .catch((reason: unknown) => active && setError(reason instanceof Error ? reason.message : "Could not load sales metrics."));
    return () => {
      active = false;
    };
  }, []);

  const status: ComponentProps<typeof MetricCard>[] = [];

  return (
    <CrmPage title="Reports & analytics" icon={BarChart3} description="Track lead quality, pipeline health, and sales performance.">
      {error && <UiAlert className="rose" sx={{ mb: 2 }}>{error}</UiAlert>}
      <Box component="section" aria-labelledby="crm-report-overview" sx={{ mb: 3 }}>
        <Typography component="h2" variant="subtitle1" id="crm-report-overview" sx={{ mb: 1, fontWeight: 700 }}>Workspace overview</Typography>
        <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))", md: "repeat(3, minmax(0, 1fr))", xl: "repeat(6, minmax(0, 1fr))" } }}>
          {status.map((stat: ComponentProps<typeof MetricCard>) => <MetricCard key={stat.title} {...stat} />)}
        </Box>
      </Box>
      <Box component="section" aria-labelledby="crm-report-trends" sx={{ mb: 3 }}>
        <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 1.5, mb: 1.5 }}>
          <Box>
            <Typography component="h2" id="crm-report-trends" variant="subtitle1" sx={{ fontWeight: 700 }}>Sales trends</Typography>
            <Typography variant="body2" color="text.secondary">Lead and opportunity activity over the selected period.</Typography>
          </Box>
          <FormControl size="small" sx={{ minWidth: 155 }}>
            <InputLabel id="crm-report-period-label">Trend period</InputLabel>
            <Select labelId="crm-report-period-label" label="Trend period" value={days} onChange={(event) => setDays(Number(event.target.value))}>
              {[7, 30, 90].map((period) => <MenuItem key={period} value={period}>Last {period} days</MenuItem>)}
            </Select>
          </FormControl>
        </Box>
        <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "minmax(0, 1fr)", lg: "repeat(2, minmax(0, 1fr))" } }}>
          <LeadsChart dateRange={days} showDetails />
          <PipelineChart dateRange={days} showDetails />
        </Box>
      </Box>
      <Box component="section" aria-labelledby="crm-report-breakdown">
        <Typography component="h2" id="crm-report-breakdown" variant="subtitle1" sx={{ mb: 1.5, fontWeight: 700 }}>Sales breakdown</Typography>
        <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "minmax(0, 1fr)", lg: "repeat(2, minmax(0, 1fr))" } }}>
          <FunnelChart />
          <SourcesChart />
          <Box sx={{ gridColumn: "1 / -1", minWidth: 0 }}><PerformanceChart /></Box>
        </Box>
      </Box>
    </CrmPage>
  );
}
