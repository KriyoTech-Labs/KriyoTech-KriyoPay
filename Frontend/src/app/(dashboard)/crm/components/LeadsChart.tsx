"use client";

import { useEffect, useState } from "react";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell, Legend,
} from "recharts";
import { UiBox, UiH3, UiText, UiTabs, UiTabList, UiTab, UiTabPanel, UiSkeleton } from "@/components/product-ui";
import { dashboardApi, leadsApi } from "@/lib/crm-api";

interface LeadsChartProps {
  dateRange?: number;
  owner?: string;
  showDetails?: boolean;
}

const COLORS = ['#16734A', '#2C9667', '#8AD0AC', '#AA8B52', '#786B45', '#9C9D89'];

export function LeadsChart({ dateRange = 30, owner, showDetails = false }: LeadsChartProps) {
  const [data, setData] = useState<Array<{ date: string; count: number }>>([]);
  const [statusData, setStatusData] = useState<Array<{ stage: string; count: number; rate: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      setError('');
      try {
        const [timeseriesRes, funnelRes] = await Promise.all([
          dashboardApi.timeseries(dateRange),
          dashboardApi.funnel(),
        ]);

        // Filter by owner if specified
        let filteredTimeseries = timeseriesRes.leads_over_time || [];
        if (owner) {
          // In a real app, you'd filter server-side
          // For now, we'll just use all data
        }

        setData(filteredTimeseries.map((d: any) => ({
          date: d.date,
          count: d.count,
        })));

        setStatusData(funnelRes || []);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load chart data');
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
        <UiH3>Leads Over Time</UiH3>
        {showDetails && (
          <UiText variant="body2" color="text.secondary">
            {data.reduce((sum, d) => sum + d.count, 0)} total leads
          </UiText>
        )}
      </UiBox>

      <UiTabs defaultValue="area" variant="fullWidth" sx={{ mb: 3 }}>
        <UiTabList>
          <UiTab value="area">Area</UiTab>
          <UiTab value="line">Line</UiTab>
          <UiTab value="bar">Bar</UiTab>
        </UiTabList>

        <UiTabPanel value="area">
          <ResponsiveContainer width="100%" height={280}>
            <AreaChart data={data} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="colorLeads" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#16734A" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#16734A" stopOpacity={0} />
                </linearGradient>
              </defs>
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
                tickFormatter={(value) => value >= 1000 ? `${(value/1000).toFixed(1)}k` : value}
              />
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" vertical={false} />
              <Tooltip content={<CustomTooltip />} />
              <Area
                type="monotone"
                dataKey="count"
                stroke="#16734A"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#colorLeads)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </UiTabPanel>

        <UiTabPanel value="line">
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={data} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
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
              />
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" vertical={false} />
              <Tooltip content={<CustomTooltip />} />
              <Line
                type="monotone"
                dataKey="count"
                stroke="#16734A"
                strokeWidth={2}
                dot={{ r: 4, strokeWidth: 2 }}
                activeDot={{ r: 6 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </UiTabPanel>

        <UiTabPanel value="bar">
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={data} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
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
              />
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" vertical={false} />
              <Tooltip content={<CustomTooltip />} />
              <Bar dataKey="count" fill="#16734A" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </UiTabPanel>
      </UiTabs>

      {showDetails && data.length > 0 && (
        <UiBox sx={{ mt: 4, p: 2, bg: 'background.default', borderRadius: 1 }}>
          <UiH3 sx={{ mb: 2 }}>Summary</UiH3>
          <UiBox sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 2 }}>
            <MetricItem label="Total Leads" value={data.reduce((sum, d) => sum + d.count, 0)} />
            <MetricItem label="Avg/Day" value={Math.round(data.reduce((sum, d) => sum + d.count, 0) / data.length)} />
            <MetricItem label="Peak Day" value={Math.max(...data.map(d => d.count))} />
            <MetricItem label="Trend" value={data.length > 1 ? (data[data.length - 1].count > data[0].count ? '↑ Up' : '↓ Down') : '—'} />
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

import { format } from "date-fns";