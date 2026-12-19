import { useId } from "react";
import { formatMoney } from "@/lib/finance";
import type { Comparison } from "./types";

const compact = new Intl.NumberFormat("en-IN", {
  notation: "compact",
  maximumFractionDigits: 1,
});

export function LedgerWaterfall({
  comparison,
  currency,
}: {
  comparison: Comparison;
  currency: string;
}) {
  const title = useId();
  let running = 0;
  const bars = comparison.rows.map((row, index) => {
    const amount = Number(row.values.Amount);
    const total = index === comparison.rows.length - 1;
    const start = total ? 0 : running;
    const end = start + amount;
    running = end;
    return {
      label: row.label,
      start,
      end,
      amount: String(row.values.Amount),
      total,
    };
  });
  const low = Math.min(0, ...bars.flatMap((bar) => [bar.start, bar.end]));
  const high = Math.max(0, ...bars.flatMap((bar) => [bar.start, bar.end]));
  const scale = high - low || 1;
  const y = (value: number) => 20 + (151 * (high - value)) / scale;
  const width = 510;
  const slot = (width - 70) / bars.length;
  const barWidth = Math.min(84, slot * 0.68);
  const x = (index: number) => 55 + index * slot + (slot - barWidth) / 2;

  return (
    <svg
      data-analytics-plot="waterfall"
      viewBox={`0 0 ${width} 213`}
      width="100%"
      height="235"
      role="img"
      aria-labelledby={title}
    >
      <title id={title}>{comparison.title}</title>
      {[high, high - scale / 2, low].map((value, index) => (
        <g key={index}>
          <line
            x1={55}
            x2={width - 15}
            y1={y(value)}
            y2={y(value)}
            stroke="var(--brand-border)"
          />
          <text
            x={48}
            y={y(value) + 4}
            textAnchor="end"
            fill="var(--brand-muted)"
            fontSize="11"
          >
            {compact.format(value)}
          </text>
        </g>
      ))}
      <line
        x1={55}
        x2={width - 15}
        y1={y(0)}
        y2={y(0)}
        stroke="var(--brand-control-border)"
      />
      {bars.map((bar, index) => (
        <g key={bar.label}>
          <title>
            {bar.label} · {formatMoney(bar.amount, currency)}
          </title>
          <rect
            x={x(index)}
            y={Math.min(y(bar.start), y(bar.end))}
            width={barWidth}
            height={Math.max(1, Math.abs(y(bar.start) - y(bar.end)))}
            rx="3"
            fill={
              bar.total
                ? "var(--brand-chart-secondary)"
                : bar.end < bar.start
                  ? "var(--brand-overdue-text)"
                  : "var(--brand-chart-primary)"
            }
          />
          {index < bars.length - 1 && (
            <line
              x1={x(index) + barWidth}
              x2={x(index + 1)}
              y1={y(bar.end)}
              y2={y(bar.end)}
              stroke="var(--brand-control-border)"
              strokeDasharray="4 3"
            />
          )}
          <text
            x={x(index) + barWidth / 2}
            y={195}
            textAnchor="middle"
            fill="var(--brand-text)"
            fontSize="12"
          >
            {bar.label}
          </text>
        </g>
      ))}
    </svg>
  );
}
