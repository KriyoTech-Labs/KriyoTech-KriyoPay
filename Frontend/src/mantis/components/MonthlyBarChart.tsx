"use client";

import { useTheme } from "@mui/material/styles";
import { axisClasses, barClasses, BarChart } from "@mui/x-charts";

interface MonthlyBarChartProps {
  data?: number[];
  xLabels?: string[];
  height?: number;
}

export function MonthlyBarChart({
  data = [80, 95, 70, 42, 65, 55, 78],
  xLabels = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"],
  height = 380,
}: MonthlyBarChartProps) {
  const theme = useTheme();

  return (
    <BarChart
      hideLegend
      height={height}
      series={[{ data, label: "Series-1" }]}
      xAxis={[
        {
          data: xLabels,
          scaleType: "band",
          tickSize: 7,
          disableLine: true,
          categoryGapRatio: 0.4,
        },
      ]}
      yAxis={[{ position: "none" }]}
      slotProps={{ bar: { rx: 5, ry: 5 } }}
      axisHighlight={{ x: "none" }}
      margin={{ left: 20, right: 20 }}
      colors={[theme.palette.info.light]}
      sx={{
        [`& .${barClasses.element}:hover`]: { opacity: 0.6 },
        [`& .${axisClasses.root}.${axisClasses.directionX} .${axisClasses.tick}`]:
          { stroke: "transparent" },
      }}
    />
  );
}
