"use client";

import { useTheme } from "@mui/material/styles";
import {
  axisClasses,
  chartsGridClasses,
  LineChart,
  lineClasses,
} from "@mui/x-charts";

interface ReportAreaChartProps {
  data?: number[];
  labels?: string[];
  height?: number;
  color?: "primary" | "secondary" | "success" | "warning" | "error" | "info";
}

export function ReportAreaChart({
  data = [58, 115, 28, 83, 63, 75, 35],
  labels = ["Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  height = 340,
  color = "warning",
}: ReportAreaChartProps) {
  const theme = useTheme();

  return (
    <LineChart
      hideLegend
      grid={{ horizontal: true }}
      xAxis={[
        { data: labels, scaleType: "point", disableLine: true, tickSize: 7 },
      ]}
      yAxis={[{ tickMaxStep: 20, position: "none" }]}
      series={[
        {
          data,
          showMark: false,
          id: "ReportAreaChart",
          color: theme.palette[color].main,
          label: "Series 1",
        },
      ]}
      height={height}
      margin={{ top: 30, bottom: 25, left: 20, right: 20 }}
      sx={{
        [`& .${lineClasses.line}`]: { strokeWidth: 1 },
        [`& .${chartsGridClasses.line}`]: { strokeDasharray: "4 4" },
        [`& .${axisClasses.root}.${axisClasses.directionX} .${axisClasses.tick}`]:
          { stroke: "transparent" },
      }}
    />
  );
}
