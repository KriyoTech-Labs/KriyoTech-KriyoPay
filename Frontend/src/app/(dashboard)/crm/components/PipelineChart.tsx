"use client";

import { useEffect, useState } from "react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend,
} from "recharts";
import { UiBox, UiH3, UiText, UiTabs, UiTabList, UiTab, UiTabPanel, UiSkeleton, UiBadge } from "@/components/product-ui";
import { dashboardApi, opportunitiesApi } from "@/lib/crm-api";
import { format } from "date-fns";

interface PipelineChartProps {
  dateRange?: number;
  owner?: string;
  showDetails?: boolean;
  showRevenue?: boolean;
}

const STAGE_COLORS: Record<string, string> = {
  'NEW': '#3B82F6',
  'DISCOVERY': '#8B5CF6',
  'REQUIREMENTS': '#06B6D4',
  'PROPOSAL': '#F59E0B',
  'NEGOTIATION': '#EF4444',
  'WON': '#10B981',
  'LOST': '#6B7280',
};

const COLORS = ['#16734A', '#2C9667', '#8AD0AC', '#AA8B52', '#786B45', '#9C9D89'];

export function PipelineChart({ dateRange = 30, owner, showDetails = false, showRevenue = false }: PipelineChartProps) {
  const [pipelineData, setPipelineData] = useState<Array<{ pipeline_id: string; pipeline_name: string; stages: Array<{ stage: string; count: number; total_value: string; probability: number; is_won: boolean; is_lost: boolean; color: string }> }>>([]);
  const [wonOverTime, setWonOverTime] = useState<Array<{ date: string; count: number; revenue: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<'stages' | 'revenue'>('stages');

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      setError('');
      try {
        const [pipelineRes, timeseriesRes] = await Promise.all([
          dashboardApi.pipeline(),
          dashboardApi.timeseries(dateRange),
        ]);
        setPipelineData(pipelineRes || []);
        setWonOverTime(timeseriesRes.deals_won_over_time || []);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load pipeline data');
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [dateRange, owner]);

  if (loading) {
    return (
      <UiBox sx={{ p: 3, border: '1px solid', borderColor: 'divider', borderRadius: 2, minHeight: 300 }}>
        <UiSkeleton variant="rectangular" height={40} sx={{ mb: 2 }} />
        <UiSkeleton variant="rectangular" height={260} />
      </UiBox>
    );
  }

  if (error) {
    return (
      <UiBox sx={{ p: 3, border: '1px solid', borderColor: 'divider', borderRadius: 2, minHeight: 300, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <UiText color="text.secondary">{error}</UiText>
      </UiBox>
    );
  }

  // Flatten stages from all pipelines
  const allStages = pipelineData.flatMap(p => 
    p.stages.map(s => ({
      ...s,
      pipeline: p.pipeline_name,
      total_value: parseFloat(s.total_value),
    }))
  );

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <UiBox sx={{ bg: 'background.paper', border: '1px solid', borderColor: 'divider', borderRadius: 1, p: 2, boxShadow: 3 }}>
          <UiText variant="body2" weight="medium" sx={{ mb: 1 }}>{label}</UiText>
          {payload.map((entry: any, index: number) => (
            <UiBox key={index} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <UiBox
                sx={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  bg: entry.color,
                }}
              />
              <UiText variant="body2">{entry.name}: {entry.value}</UiText>
            </UiBox>
          ))}
        </UiBox>
      );
    }
    return null;
  };

  return (
    <UiBox sx={{ p: 3, border: '1px solid', borderColor: 'divider', borderRadius: 2, minHeight: 300 }}>
      <UiBox sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
        <UiH3>{showRevenue ? 'Revenue Pipeline' : 'Pipeline by Stage'}</UiH3>
        <UiTabs value={activeTab} onValueChange={(value) => setActiveTab(value === "revenue" ? "revenue" : "stages")} variant="fullWidth">
          <UiTabList>
            <UiTab value="stages">By Stage</UiTab>
            <UiTab value="revenue">Revenue Trend</UiTab>
            <UiTab value="pipelines">By Pipeline</UiTab>
          </UiTabList>
        </UiTabs>
      </UiBox>

      <UiTabs value={activeTab} onValueChange={(value) => setActiveTab(value === "revenue" ? "revenue" : "stages")} variant="fullWidth">
        <UiTabPanel value="stages">
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={allStages} layout="vertical" margin={{ top: 10, right: 30, left: 80, bottom: 0 }}>
              <XAxis
                type="number"
                tick={{ fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(value) => value >= 1000 ? `₹${(value/100000).toFixed(1)}L` : `₹${value}`}
              />
              <YAxis
                type="category"
                dataKey="stage"
                width={100}
                tick={{ fontSize: 11 }}
                tickLine={false}
                axisLine={false}
              />
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" horizontal={false} />
              <Tooltip content={<CustomTooltip />} />
              <Bar
                dataKey="total_value"
                fill="#16734A"
                radius={[0, 4, 4, 0]}
                label={{ position: 'right', formatter: (v) => `₹${(Number(v)/100000).toFixed(1)}L`, fontSize: 11 }}
              />
            </BarChart>
          </ResponsiveContainer>

          <UiBox sx={{ mt: 3 }}>
            <UiText variant="body2" weight="medium" sx={{ mb: 2 }}>Stage Breakdown</UiText>
            <UiBox sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
              {allStages.map((stage) => (
                <UiBox key={stage.stage} sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2, py: 1, bg: 'background.default', borderRadius: 1 }}>
                  <UiBox
                    sx={{
                      width: 10,
                      height: 10,
                      borderRadius: '50%',
                      bg: stage.color || STAGE_COLORS[stage.stage] || '#16734A',
                    }}
                  />
                  <UiText variant="caption" weight="medium">{stage.stage}</UiText>
                  <UiBadge variant="outlined" size="small">
                    {stage.count} deals
                  </UiBadge>
                  <UiBadge variant="outlined" size="small">
                    ₹{(stage.total_value/100000).toFixed(1)}L
                  </UiBadge>
                  {stage.is_won && <UiBadge variant="success" size="small">Won</UiBadge>}
                  {stage.is_lost && <UiBadge variant="error" size="small">Lost</UiBadge>}
                </UiBox>
              ))}
            </UiBox>
          </UiBox>
        </UiTabPanel>

        <UiTabPanel value="revenue">
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={wonOverTime} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
              <XAxis
                dataKey="date"
                tickFormatter={(value) => format(new Date(value), 'MMM d')}
                tick={{ fontSize: 11 }}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                tick={{ fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(value) => `₹${(value/100000).toFixed(1)}L`}
              />
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" vertical={false} />
              <Tooltip content={<CustomTooltip />} />
              <Bar dataKey="revenue" fill="#10B981" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>

          <UiBox sx={{ mt: 3 }}>
            <UiText variant="body2" weight="medium" sx={{ mb: 2 }}>Won Deals Summary</UiText>
            <UiBox sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 2 }}>
              <MetricItem 
                label="Total Won" 
                value={wonOverTime.reduce((sum, d) => sum + d.count, 0)} 
              />
              <MetricItem 
                label="Total Revenue" 
                value={`₹${(wonOverTime.reduce((sum, d) => sum + parseFloat(d.revenue), 0)/100000).toFixed(1)}L`} 
              />
              <MetricItem 
                label="Avg Deal" 
                value={wonOverTime.length > 0 
                  ? `₹${(wonOverTime.reduce((sum, d) => sum + parseFloat(d.revenue), 0)/wonOverTime.reduce((sum, d) => sum + d.count, 0)/100000).toFixed(1)}L` 
                  : '—'} 
              />
              <MetricItem 
                label="Best Month" 
                value={wonOverTime.length > 0 
                  ? format(new Date(wonOverTime.reduce((max, d) => parseFloat(d.revenue) > parseFloat(max.revenue) ? d : max).date), 'MMM yyyy') 
                  : '—'} 
              />
            </UiBox>
          </UiBox>
        </UiTabPanel>

        <UiTabPanel value="pipelines">
          {pipelineData.length === 0 ? (
            <UiBox sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', py: 8, color: 'text.secondary' }}>
              No pipelines configured
            </UiBox>
          ) : (
            <UiBox sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 2 }}>
              {pipelineData.map((pipeline) => (
                <UiBox key={pipeline.pipeline_id} sx={{ p: 3, border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
                  <UiH3 sx={{ mb: 2 }}>{pipeline.pipeline_name}</UiH3>
                  <UiBox sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                    {pipeline.stages.map((stage) => (
                      <UiBox key={stage.stage} sx={{ display: 'flex', alignItems: 'center', gap: 2, p: 1, bg: 'background.default', borderRadius: 1 }}>
                        <UiBox
                          sx={{
                            width: 10,
                            height: 10,
                            borderRadius: '50%',
                            bg: stage.color,
                          }}
                        />
                        <UiBox sx={{ flex: 1, display: 'flex', alignItems: 'center', gap: 2, fontSize: 13 }}>
                          <UiText weight="medium" style={{ minWidth: 100 }}>{stage.stage}</UiText>
                          <UiBadge variant="outlined" size="small">{stage.count}</UiBadge>
                          <UiBadge variant="outlined" size="small">₹{(parseFloat(stage.total_value)/100000).toFixed(1)}L</UiBadge>
                          {stage.is_won && <UiBadge variant="success" size="small">Won</UiBadge>}
                          {stage.is_lost && <UiBadge variant="error" size="small">Lost</UiBadge>}
                        </UiBox>
                      </UiBox>
                    ))}
                  </UiBox>
                </UiBox>
              ))}
            </UiBox>
          )}
        </UiTabPanel>
      </UiTabs>

      {showDetails && allStages.length > 0 && (
        <UiBox sx={{ mt: 4, p: 2, bg: 'background.default', borderRadius: 1 }}>
          <UiText variant="body2" weight="medium" sx={{ mb: 2 }}>Pipeline Summary</UiText>
          <UiBox sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 2 }}>
            <MetricItem 
              label="Total Deals" 
              value={allStages.reduce((sum, s) => sum + s.count, 0)} 
            />
            <MetricItem 
              label="Pipeline Value" 
              value={`₹${(allStages.reduce((sum, s) => sum + s.total_value, 0)/100000).toFixed(1)}L`} 
            />
            <MetricItem 
              label="Weighted Value" 
              value={`₹${(allStages.reduce((sum, s) => sum + s.total_value * s.probability / 100, 0)/100000).toFixed(1)}L`} 
            />
            <MetricItem 
              label="Avg Deal Size" 
              value={`₹${(allStages.reduce((sum, s) => sum + s.total_value, 0) / Math.max(1, allStages.reduce((sum, s) => sum + s.count, 0)) / 100000).toFixed(1)}L`} 
            />
          </UiBox>
        </UiBox>
      )}
    </UiBox>
  );
}

function MetricItem({ label, value }: { label: string; value: string | number }) {
  return (
    <UiBox sx={{ textAlign: 'center', p: 2, bg: 'background.paper', borderRadius: 1 }}>
      <UiText variant="h6" weight="bold">{value}</UiText>
      <UiText variant="caption" color="text.secondary">{label}</UiText>
    </UiBox>
  );
}
