"use client";

import { useEffect, useState } from "react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  LineChart, Line, PieChart, Pie, Cell, Legend,
} from "recharts";
import { UiBox, UiH3, UiText, UiTabs, UiTabList, UiTab, UiTabPanel, UiSkeleton, UiBadge, UiTable, UiTableHead, UiTableBody, UiTableRow, UiTh, UiTd } from "@/components/product-ui";
import { dashboardApi } from "@/lib/crm-api";

interface PerformanceChartProps {
  dateRange?: number;
}

const COLORS = ['#16734A', '#2C9667', '#8AD0AC', '#AA8B52', '#786B45', '#9C9D89', '#3B82F6', '#8B5CF6', '#06B6D4', '#F59E0B'];

export function PerformanceChart({ dateRange = 30 }: PerformanceChartProps) {
  const [data, setData] = useState<Array<{ user_id: string; user_name: string; leads_created: number; leads_qualified: number; opportunities_created: number; deals_won: number; revenue_won: string; activities_count: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      setError('');
      try {
        const perf = await dashboardApi.performance();
        setData(perf || []);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load performance data');
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [dateRange]);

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

  if (!data.length) {
    return (
      <UiBox sx={{ p: 3, border: '1px solid', borderColor: 'divider', borderRadius: 2, minHeight: 300, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <UiText color="text.secondary">No performance data available</UiText>
      </UiBox>
    );
  }

  const CustomTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      return (
        <UiBox sx={{ bg: 'background.paper', border: '1px solid', borderColor: 'divider', borderRadius: 1, p: 2, boxShadow: 3 }}>
          <UiText variant="body2" weight="medium" sx={{ mb: 1 }}>{payload[0].payload.user_name}</UiText>
          {payload.map((entry: any) => (
            <UiBox key={entry.dataKey} sx={{ display: 'flex', gap: 2, fontSize: 12 }}>
              <UiBox
                sx={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  bg: entry.color,
                }}
              />
              <UiText color="text.secondary">{entry.name}:</UiText>
              <UiText weight="medium">{entry.value}</UiText>
            </UiBox>
          ))}
        </UiBox>
      );
    }
    return null;
  };

  return (
    <UiBox sx={{ p: 3, border: '1px solid', borderColor: 'divider', borderRadius: 2, minHeight: 300 }}>
      <UiH3 sx={{ mb: 3 }}>Team Performance</UiH3>

      <UiTabs defaultValue="revenue" variant="fullWidth" sx={{ mb: 3 }}>
        <UiTabList>
          <UiTab value="revenue">Revenue</UiTab>
          <UiTab value="deals">Deals Won</UiTab>
          <UiTab value="leads">Leads</UiTab>
          <UiTab value="activity">Activity</UiTab>
          <UiTab value="table">Leaderboard</UiTab>
        </UiTabList>

        <UiTabPanel value="revenue">
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={data.sort((a, b) => parseFloat(b.revenue_won) - parseFloat(a.revenue_won))} layout="vertical" margin={{ top: 10, right: 30, left: 100, bottom: 0 }}>
              <XAxis type="number" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={(v) => `₹${(Number(v)/100000).toFixed(1)}L`} />
              <YAxis type="category" dataKey="user_name" width={120} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" horizontal={false} />
              <Tooltip content={<CustomTooltip />} />
              <Bar dataKey="revenue_won" fill="#10B981" radius={[0, 4, 4, 0]} name="Revenue Won" label={{ position: 'right', formatter: (v) => `₹${(Number(v)/100000).toFixed(1)}L`, fontSize: 11 }} />
            </BarChart>
          </ResponsiveContainer>
        </UiTabPanel>

        <UiTabPanel value="deals">
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={data.sort((a, b) => b.deals_won - a.deals_won)} layout="vertical" margin={{ top: 10, right: 30, left: 100, bottom: 0 }}>
              <XAxis type="number" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
              <YAxis type="category" dataKey="user_name" width={120} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" horizontal={false} />
              <Tooltip content={<CustomTooltip />} />
              <Bar dataKey="deals_won" fill="#16734A" radius={[0, 4, 4, 0]} name="Deals Won" />
            </BarChart>
          </ResponsiveContainer>
        </UiTabPanel>

        <UiTabPanel value="leads">
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={data.sort((a, b) => b.leads_created - a.leads_created)} layout="vertical" margin={{ top: 10, right: 30, left: 100, bottom: 0 }}>
              <XAxis type="number" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
              <YAxis type="category" dataKey="user_name" width={120} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" horizontal={false} />
              <Tooltip content={<CustomTooltip />} />
              <Legend />
              <Bar dataKey="leads_created" stackId="a" fill="#3B82F6" name="Created" radius={[0, 4, 4, 0]} />
              <Bar dataKey="leads_qualified" stackId="a" fill="#10B981" name="Qualified" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </UiTabPanel>

        <UiTabPanel value="activity">
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={data.sort((a, b) => b.activities_count - a.activities_count)} layout="vertical" margin={{ top: 10, right: 30, left: 100, bottom: 0 }}>
              <XAxis type="number" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
              <YAxis type="category" dataKey="user_name" width={120} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" horizontal={false} />
              <Tooltip content={<CustomTooltip />} />
              <Bar dataKey="activities_count" fill="#8B5CF6" radius={[0, 4, 4, 0]} name="Activities" />
            </BarChart>
          </ResponsiveContainer>
        </UiTabPanel>

        <UiTabPanel value="table">
          <UiBox sx={{ overflowX: 'auto' }}>
            <UiTable>
              <UiTableHead>
                <UiTableRow>
                  <UiTh>Rank</UiTh>
                  <UiTh>Sales Rep</UiTh>
                  <UiTh style={{ textAlign: 'right' }}>Leads Created</UiTh>
                  <UiTh style={{ textAlign: 'right' }}>Qualified</UiTh>
                  <UiTh style={{ textAlign: 'right' }}>Opps Created</UiTh>
                  <UiTh style={{ textAlign: 'right' }}>Deals Won</UiTh>
                  <UiTh style={{ textAlign: 'right' }}>Revenue Won</UiTh>
                  <UiTh style={{ textAlign: 'right' }}>Activities</UiTh>
                  <UiTh>Qualification Rate</UiTh>
                </UiTableRow>
              </UiTableHead>
              <UiTableBody>
                {data
                  .sort((a, b) => parseFloat(b.revenue_won) - parseFloat(a.revenue_won))
                  .map((rep, index) => (
                    <UiTableRow key={rep.user_id} hover>
                      <UiTd>
                        <UiBadge variant={index < 3 ? 'success' : 'outlined'} size="small">
                          #{index + 1}
                        </UiBadge>
                      </UiTd>
                      <UiTd>
                        <UiText variant="body2" weight="medium">{rep.user_name}</UiText>
                      </UiTd>
                      <UiTd style={{ textAlign: 'right' }}>
                        <UiText variant="body2">{rep.leads_created}</UiText>
                      </UiTd>
                      <UiTd style={{ textAlign: 'right' }}>
                        <UiBadge variant="outlined" size="small">{rep.leads_qualified}</UiBadge>
                      </UiTd>
                      <UiTd style={{ textAlign: 'right' }}>
                        <UiText variant="body2">{rep.opportunities_created}</UiText>
                      </UiTd>
                      <UiTd style={{ textAlign: 'right' }}>
                        <UiBadge variant={rep.deals_won > 0 ? 'success' : 'outlined'} size="small">{rep.deals_won}</UiBadge>
                      </UiTd>
                      <UiTd style={{ textAlign: 'right' }}>
                        <UiText variant="body2" weight="medium">
                          ₹{(parseFloat(rep.revenue_won)/100000).toFixed(1)}L
                        </UiText>
                      </UiTd>
                      <UiTd style={{ textAlign: 'right' }}>
                        <UiText variant="body2">{rep.activities_count}</UiText>
                      </UiTd>
                      <UiTd>
                        <UiBadge
                          variant={
                            rep.leads_created > 0 && rep.leads_qualified / rep.leads_created > 0.3 ? 'success' :
                            rep.leads_created > 0 && rep.leads_qualified / rep.leads_created > 0.15 ? 'warning' : 'outlined'
                          }
                          size="small"
                        >
                          {rep.leads_created > 0 ? `${(rep.leads_qualified / rep.leads_created * 100).toFixed(1)}%` : '—'}
                        </UiBadge>
                      </UiTd>
                    </UiTableRow>
                  ))}
              </UiTableBody>
            </UiTable>
          </UiBox>
        </UiTabPanel>
      </UiTabs>
    </UiBox>
  );
}