"use client";

import { useEffect, useState } from "react";
import {
  PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend,
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
} from "recharts";
import { UiBox, UiH3, UiText, UiTabs, UiTabList, UiTab, UiTabPanel, UiSkeleton, UiBadge, UiTable, UiTableHead, UiTableBody, UiTableRow, UiTh, UiTd } from "@/components/product-ui";
import { dashboardApi } from "@/lib/crm-api";

interface SourcesChartProps {
  dateRange?: number;
  owner?: string;
}

const COLORS = ['#16734A', '#2C9667', '#8AD0AC', '#AA8B52', '#786B45', '#9C9D89', '#3B82F6', '#8B5CF6', '#06B6D4', '#F59E0B'];

export function SourcesChart({ dateRange = 30, owner }: SourcesChartProps) {
  const [data, setData] = useState<Array<{ source: string; count: number; qualified: number; converted: number; conversion_rate: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      setError('');
      try {
        const sources = await dashboardApi.sources();
        setData(sources || []);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load sources data');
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

  if (!data.length) {
    return (
      <UiBox sx={{ p: 3, border: '1px solid', borderColor: 'divider', borderRadius: 2, minHeight: 300, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <UiText color="text.secondary">No lead source data available</UiText>
      </UiBox>
    );
  }

  const CustomTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      const item = payload[0].payload;
      return (
        <UiBox sx={{ bg: 'background.paper', border: '1px solid', borderColor: 'divider', borderRadius: 1, p: 2, boxShadow: 3 }}>
          <UiText variant="body2" weight="medium" sx={{ mb: 1 }}>{item.source}</UiText>
          <UiBox sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, fontSize: 12 }}>
            <UiBox sx={{ display: 'flex', gap: 2 }}>
              <UiText color="text.secondary">Leads:</UiText>
              <UiText weight="medium">{item.count}</UiText>
            </UiBox>
            <UiBox sx={{ display: 'flex', gap: 2 }}>
              <UiText color="text.secondary">Qualified:</UiText>
              <UiText weight="medium">{item.qualified}</UiText>
            </UiBox>
            <UiBox sx={{ display: 'flex', gap: 2 }}>
              <UiText color="text.secondary">Converted:</UiText>
              <UiText weight="medium">{item.converted}</UiText>
            </UiBox>
            <UiBox sx={{ display: 'flex', gap: 2 }}>
              <UiText color="text.secondary">Conversion:</UiText>
              <UiText weight="medium" style={{ color: item.conversion_rate > 20 ? '#10B981' : item.conversion_rate > 10 ? '#F59E0B' : '#EF4444' }}>
                {item.conversion_rate.toFixed(1)}%
              </UiText>
            </UiBox>
          </UiBox>
        </UiBox>
      );
    }
    return null;
  };

  return (
    <UiBox sx={{ p: 3, border: '1px solid', borderColor: 'divider', borderRadius: 2, minHeight: 300 }}>
      <UiH3 sx={{ mb: 3 }}>Lead Sources</UiH3>

      <UiTabs defaultValue="pie" variant="fullWidth" sx={{ mb: 3 }}>
        <UiTabList>
          <UiTab value="pie">Distribution</UiTab>
          <UiTab value="bar">Comparison</UiTab>
          <UiTab value="table">Details</UiTab>
        </UiTabList>

        <UiTabPanel value="pie">
          <UiBox sx={{ display: 'flex', gap: 4 }}>
            <UiBox sx={{ flex: 1, minWidth: 0 }}>
              <ResponsiveContainer width="100%" height={280}>
                <PieChart>
                  <Pie
                    data={data.slice(0, 8)}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={100}
                    paddingAngle={2}
                    dataKey="count"
                    nameKey="source"
                    label={({ source, count, percent }) => `${source} ${(percent * 100).toFixed(1)}%`}
                    labelLine={false}
                  >
                    {data.slice(0, 8).map((_, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip content={<CustomTooltip />} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </UiBox>
            <UiBox sx={{ width: 200, display: 'flex', flexDirection: 'column', gap: 1 }}>
              {data.slice(0, 8).map((item, index) => (
                <UiBox key={item.source} sx={{ display: 'flex', alignItems: 'center', gap: 1, p: 1, bg: 'background.default', borderRadius: 1 }}>
                  <UiBox
                    sx={{
                      width: 10,
                      height: 10,
                      borderRadius: '50%',
                      bg: COLORS[index % COLORS.length],
                    }}
                  />
                  <UiText variant="caption" sx={{ flex: 1, textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                    {item.source}
                  </UiText>
                  <UiBadge variant="outlined" size="small">{item.count}</UiBadge>
                </UiBox>
              ))}
            </UiBox>
          </UiBox>
        </UiTabPanel>

        <UiTabPanel value="bar">
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={data} layout="vertical" margin={{ top: 10, right: 30, left: 120, bottom: 0 }}>
              <XAxis type="number" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
              <YAxis type="category" dataKey="source" width={140} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" horizontal={false} />
              <Tooltip content={<CustomTooltip />} />
              <Legend />
              <Bar dataKey="count" stackId="a" fill="#16734A" name="Leads" radius={[0, 4, 4, 0]} />
              <Bar dataKey="qualified" stackId="a" fill="#10B981" name="Qualified" radius={[0, 4, 4, 0]} />
              <Bar dataKey="converted" stackId="a" fill="#059669" name="Converted" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </UiTabPanel>

        <UiTabPanel value="table">
          <UiBox sx={{ overflowX: 'auto' }}>
            <UiTable>
              <UiTableHead>
                <UiTableRow>
                  <UiTh>Source</UiTh>
                  <UiTh style={{ textAlign: 'right' }}>Leads</UiTh>
                  <UiTh style={{ textAlign: 'right' }}>Qualified</UiTh>
                  <UiTh style={{ textAlign: 'right' }}>Converted</UiTh>
                  <UiTh style={{ textAlign: 'right' }}>Conversion Rate</UiTh>
                  <UiTh>Performance</UiTh>
                </UiTableRow>
              </UiTableHead>
              <UiTableBody>
                {data.map((item, index) => (
                  <UiTableRow key={item.source} hover>
                    <UiTd>
                      <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <UiBox
                          sx={{
                            width: 8,
                            height: 8,
                            borderRadius: '50%',
                            bg: COLORS[index % COLORS.length],
                          }}
                        />
                        <UiText variant="body2" weight="medium">{item.source}</UiText>
                      </UiBox>
                    </UiTd>
                    <UiTd style={{ textAlign: 'right' }}>
                      <UiText variant="body2">{item.count.toLocaleString()}</UiText>
                    </UiTd>
                    <UiTd style={{ textAlign: 'right' }}>
                      <UiText variant="body2">{item.qualified.toLocaleString()}</UiText>
                    </UiTd>
                    <UiTd style={{ textAlign: 'right' }}>
                      <UiText variant="body2">{item.converted.toLocaleString()}</UiText>
                    </UiTd>
                    <UiTd style={{ textAlign: 'right' }}>
                      <UiBadge
                        variant={
                          item.conversion_rate > 20 ? 'success' :
                          item.conversion_rate > 10 ? 'warning' : 'default'
                        }
                        size="small"
                      >
                        {item.conversion_rate.toFixed(1)}%
                      </UiBadge>
                    </UiTd>
                    <UiTd>
                      <UiBox sx={{ display: 'flex', gap: 0.5 }}>
                        <UiBadge variant="outlined" size="small">
                          {Math.round(item.count / data.reduce((s, d) => s + d.count, 0) * 100)}% of leads
                        </UiBadge>
                        {item.converted > 0 && (
                          <UiBadge variant="outlined" size="small">
                            {Math.round(item.converted / data.reduce((s, d) => s + d.converted, 0) * 100)}% of revenue
                          </UiBadge>
                        )}
                      </UiBox>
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