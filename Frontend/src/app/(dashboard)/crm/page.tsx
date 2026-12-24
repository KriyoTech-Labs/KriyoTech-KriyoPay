"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Box, Button, Stack, Typography } from "@mui/material";
import {
  ArrowRight,
  BriefcaseBusiness,
  Clock3,
  ContactRound,
  Plus,
  Target,
  TrendingUp,
  Trophy,
  Users,
} from "lucide-react";
import {
  UiAlert,
  UiBox,
  UiGrid,
  UiGridItem,
  UiH1,
  UiInput,
  UiSelect,
  UiSkeleton,
  UiTab,
  UiTabList,
  UiTabPanel,
  UiTabs,
  UiText,
} from "@/components/product-ui";
import {
  DashboardMetrics,
  dashboardApi,
  leadsApi,
  opportunitiesApi,
} from "@/lib/crm-api";
import { MainCard } from "@/mantis";
import { FunnelChart } from "./components/FunnelChart";
import { LeadsChart } from "./components/LeadsChart";
import { MetricCard } from "./components/MetricCard";
import { PerformanceChart } from "./components/PerformanceChart";
import { PipelineChart } from "./components/PipelineChart";
import { RecentActivity } from "./components/RecentActivity";
import { SourcesChart } from "./components/SourcesChart";

const DATE_RANGES = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "180", label: "Last 6 months" },
  { value: "365", label: "Last year" },
  { value: "custom", label: "Custom range" },
];

const formatCurrency = (value?: string | null) =>
  `₹${Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

export default function SalesDashboardPage() {
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dateRange, setDateRange] = useState("30");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [ownerFilter, setOwnerFilter] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");
  const [industryFilter, setIndustryFilter] = useState("");
  const [activeTab, setActiveTab] = useState<"overview" | "leads" | "pipeline" | "revenue" | "activity">("overview");
  const [owners, setOwners] = useState<Array<{ id: string; name: string }>>([]);
  const [sources, setSources] = useState<string[]>([]);
  const [industries, setIndustries] = useState<string[]>([]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    dashboardApi
      .metrics()
      .then((data) => alive && setMetrics(data))
      .catch((reason: unknown) => alive && setError(reason instanceof Error ? reason.message : "Failed to load dashboard"))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [dateRange, customStart, customEnd, ownerFilter, sourceFilter, industryFilter]);

  useEffect(() => {
    let alive = true;
    Promise.all([leadsApi.list({ page_size: 1000 }), opportunitiesApi.list({ page_size: 1000 })])
      .then(([leadsRes, oppsRes]) => {
        if (!alive) return;
        const ownerSet = new Set<string>();
        const sourceSet = new Set<string>();
        const industrySet = new Set<string>();
        leadsRes.results.forEach((lead) => {
          if (lead.owner_name) ownerSet.add(lead.owner_name);
          if (lead.source) sourceSet.add(lead.source);
          if (lead.industry) industrySet.add(lead.industry);
        });
        oppsRes.results.forEach((opportunity) => opportunity.owner_name && ownerSet.add(opportunity.owner_name));
        setOwners(Array.from(ownerSet).sort().map((name) => ({ id: name, name })));
        setSources(Array.from(sourceSet).sort());
        setIndustries(Array.from(industrySet).sort());
      })
      .catch((reason) => console.error("Failed to load CRM filter options:", reason));
    return () => { alive = false; };
  }, []);

  const rangeDays = dateRange === "custom" ? undefined : Number(dateRange);
  const metricCards = [
    { title: "Total leads", value: metrics?.total_leads ?? 0, icon: Users, color: "primary" as const, trend: metrics ? `${metrics.new_leads} added recently` : undefined, trendUp: true },
    { title: "Qualified leads", value: metrics?.qualified_leads ?? 0, icon: Target, color: "success" as const, trend: metrics ? `${Math.round((metrics.qualified_leads / (metrics.total_leads || 1)) * 100)}% of leads` : undefined, trendUp: true },
    { title: "Open opportunities", value: metrics?.active_opportunities ?? 0, icon: BriefcaseBusiness, color: "info" as const, trend: metrics ? `${formatCurrency(metrics.pipeline_value)} pipeline` : undefined, trendUp: true },
    { title: "Win rate", value: `${metrics?.conversion_rate ?? 0}%`, icon: TrendingUp, color: "warning" as const, trend: metrics ? `${metrics.won_deals} won · ${metrics.lost_deals} lost` : undefined, trendUp: (metrics?.won_deals ?? 0) >= (metrics?.lost_deals ?? 0) },
    { title: "Deals won", value: metrics?.won_deals ?? 0, icon: Trophy, color: "success" as const, trend: metrics ? `${formatCurrency(metrics.avg_deal_size)} avg. deal` : undefined, trendUp: true },
    { title: "Tasks due", value: metrics?.upcoming_tasks ?? 0, icon: Clock3, color: metrics && metrics.upcoming_tasks > 10 ? "error" as const : "primary" as const, trend: metrics && metrics.upcoming_tasks > 10 ? "Needs attention" : "On track", trendUp: !(metrics && metrics.upcoming_tasks > 10) },
  ];

  if (loading) {
    return (
      <UiBox className="crm-home min-h-screen w-full min-w-0 px-4 py-5 md:px-6 md:py-7">
        <UiSkeleton variant="rectangular" height={94} sx={{ mb: 2, borderRadius: 2 }} />
        <UiBox sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 1.5, mb: 2 }}>
          {[...Array(6)].map((_, index) => <UiSkeleton key={index} variant="rectangular" height={132} sx={{ borderRadius: 2 }} />)}
        </UiBox>
        <UiSkeleton variant="rectangular" height={380} sx={{ borderRadius: 2 }} />
      </UiBox>
    );
  }

  return (
    <UiBox className="crm-home min-h-screen w-full min-w-0 px-4 py-5 md:px-6 md:py-7">
      <UiBox className="mx-auto w-full min-w-0 max-w-[1600px]">
        <Box sx={{ display: "flex", alignItems: { xs: "flex-start", md: "center" }, justifyContent: "space-between", gap: 2, flexWrap: "wrap", mb: 2.5 }}>
          <Box>
            <Typography variant="overline" sx={{ color: "primary.main", fontWeight: 750, letterSpacing: ".12em" }}>KRIYO CONNECT · SALES</Typography>
            <UiH1 sx={{ mt: .25, fontSize: { xs: "1.8rem", md: "2.1rem" }, fontWeight: 750, letterSpacing: "-.035em" }}>Sales overview</UiH1>
            <UiText color="text.secondary" sx={{ mt: .45 }}>Track your pipeline, keep prospects moving, and spot the next opportunity.</UiText>
          </Box>
          <Stack direction="row" spacing={1}>
            <Button component={Link} href="/crm/opportunities" variant="outlined" endIcon={<ArrowRight size={16} />}>View pipeline</Button>
            <Button component={Link} href="/crm/leads" variant="contained" startIcon={<Plus size={16} />}>Add lead</Button>
          </Stack>
        </Box>

        <MainCard sx={{ mb: 2, borderRadius: 2 }} contentSX={{ p: 1.5, "&:last-child": { pb: 1.5 } }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.25, flexWrap: "wrap" }}>
            <UiSelect value={dateRange} onChange={(event) => setDateRange(event.target.value)} options={DATE_RANGES} label="Period" style={{ minWidth: 170 }} />
            {dateRange === "custom" && <>
              <UiInput type="date" aria-label="Start date" value={customStart} onChange={(event) => setCustomStart(event.target.value)} style={{ width: 155 }} />
              <Typography variant="body2" color="text.secondary">to</Typography>
              <UiInput type="date" aria-label="End date" value={customEnd} onChange={(event) => setCustomEnd(event.target.value)} style={{ width: 155 }} />
            </>}
            <UiSelect value={ownerFilter} onChange={(event) => setOwnerFilter(event.target.value)} options={owners.map((owner) => ({ value: owner.id, label: owner.name }))} placeholder="All owners" style={{ minWidth: 160 }} />
            <UiSelect value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value)} options={sources.map((source) => ({ value: source, label: source }))} placeholder="All sources" style={{ minWidth: 155 }} />
            <UiSelect value={industryFilter} onChange={(event) => setIndustryFilter(event.target.value)} options={industries.map((industry) => ({ value: industry, label: industry }))} placeholder="All industries" style={{ minWidth: 160 }} />
            <Typography variant="caption" color="text.secondary" sx={{ ml: "auto", px: 1 }}>Pipeline {formatCurrency(metrics?.pipeline_value)}</Typography>
          </Box>
        </MainCard>

        {error && <UiAlert className="rose" sx={{ mb: 2 }}>{error}</UiAlert>}

        <UiGrid container spacing={1.5} sx={{ mb: 2.5 }}>
          {metricCards.map((card) => <UiGridItem key={card.title} xs={12} sm={6} lg={4} xl={2}><MetricCard {...card} /></UiGridItem>)}
        </UiGrid>

        <UiTabs value={activeTab} onValueChange={setActiveTab} sx={{ mb: 2 }}>
          <UiTabList>
            <UiTab value="overview">Overview</UiTab>
            <UiTab value="leads">Lead insights</UiTab>
            <UiTab value="pipeline">Pipeline</UiTab>
            <UiTab value="revenue">Revenue</UiTab>
            <UiTab value="activity">Activity</UiTab>
          </UiTabList>
          <UiTabPanel value="overview">
            <UiGrid container spacing={2}>
              <UiGridItem xs={12} lg={8}><LeadsChart dateRange={rangeDays} owner={ownerFilter} /></UiGridItem>
              <UiGridItem xs={12} lg={4}><FunnelChart dateRange={rangeDays} owner={ownerFilter} /></UiGridItem>
              <UiGridItem xs={12} lg={8}><PipelineChart dateRange={rangeDays} owner={ownerFilter} /></UiGridItem>
              <UiGridItem xs={12} lg={4}><SourcesChart dateRange={rangeDays} owner={ownerFilter} /></UiGridItem>
              <UiGridItem xs={12} lg={7}><RecentActivity /></UiGridItem>
              <UiGridItem xs={12} lg={5}>
                <MainCard sx={{ height: "100%", borderRadius: 2 }} contentSX={{ p: 2.25 }}>
                  <Typography variant="subtitle1" fontWeight={700}>Sales shortcuts</Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: .4, mb: 1.5 }}>Get to the records you work with every day.</Typography>
                  {[
                    { href: "/crm/leads", title: "Leads", detail: "Qualify new prospects", icon: Users },
                    { href: "/crm/companies", title: "Companies", detail: "Grow key accounts", icon: BriefcaseBusiness },
                    { href: "/crm/contacts", title: "Contacts", detail: "Know your people", icon: ContactRound },
                    { href: "/crm/activities", title: "Activities", detail: "Manage follow-ups", icon: Clock3 },
                  ].map(({ href, title, detail, icon: Icon }) => <Box component={Link} href={href} key={href} sx={{ display: "flex", alignItems: "center", gap: 1.25, px: 1, py: 1.1, borderRadius: 1.5, color: "text.primary", textDecoration: "none", "&:hover": { bgcolor: "action.hover" } }}>
                    <Box sx={{ display: "grid", placeItems: "center", width: 34, height: 34, borderRadius: 1, bgcolor: "primary.light", color: "primary.dark" }}><Icon size={17} /></Box>
                    <Box sx={{ flex: 1 }}><Typography variant="body2" fontWeight={650}>{title}</Typography><Typography variant="caption" color="text.secondary">{detail}</Typography></Box>
                    <ArrowRight size={15} color="#87948b" />
                  </Box>)}
                </MainCard>
              </UiGridItem>
            </UiGrid>
          </UiTabPanel>
          <UiTabPanel value="leads"><UiGrid container spacing={2}><UiGridItem xs={12} lg={8}><LeadsChart dateRange={rangeDays} owner={ownerFilter} showDetails /></UiGridItem><UiGridItem xs={12} lg={4}><SourcesChart dateRange={rangeDays} owner={ownerFilter} /></UiGridItem><UiGridItem xs={12} lg={6}><FunnelChart dateRange={rangeDays} owner={ownerFilter} /></UiGridItem><UiGridItem xs={12} lg={6}><RecentActivity /></UiGridItem></UiGrid></UiTabPanel>
          <UiTabPanel value="pipeline"><UiGrid container spacing={2}><UiGridItem xs={12} lg={8}><PipelineChart dateRange={rangeDays} owner={ownerFilter} showDetails /></UiGridItem><UiGridItem xs={12} lg={4}><RecentActivity type="opportunity" /></UiGridItem></UiGrid></UiTabPanel>
          <UiTabPanel value="revenue"><UiGrid container spacing={2}><UiGridItem xs={12} lg={8}><PipelineChart dateRange={rangeDays} owner={ownerFilter} showRevenue /></UiGridItem><UiGridItem xs={12} lg={4}><PerformanceChart dateRange={rangeDays} /></UiGridItem></UiGrid></UiTabPanel>
          <UiTabPanel value="activity"><UiGrid container spacing={2}><UiGridItem xs={12} lg={6}><RecentActivity type="task" /></UiGridItem><UiGridItem xs={12} lg={6}><RecentActivity type="communication" /></UiGridItem><UiGridItem xs={12}><PerformanceChart dateRange={rangeDays} /></UiGridItem></UiGrid></UiTabPanel>
        </UiTabs>
      </UiBox>
    </UiBox>
  );
}
