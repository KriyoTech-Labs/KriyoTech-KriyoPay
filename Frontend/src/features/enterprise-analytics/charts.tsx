"use client";

import { useRef, useState } from "react";
import Dialog from "@mui/material/Dialog";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import { LineChart } from "@mui/x-charts/LineChart";
import { PieChart } from "@mui/x-charts/PieChart";
import { BarChart } from "@mui/x-charts/BarChart";
import { Download, Maximize2, X } from "lucide-react";
import { brandColors } from "@/lib/brand-colors";
import { financialDate, formatMoney } from "@/lib/finance";
import { downloadFile } from "./download";
import { LedgerWaterfall } from "./waterfall";
import type {
  AnalyticsData,
  AnalyticsMetric,
  Comparison,
  Distribution,
} from "./types";
import styles from "./dashboard.module.css";

const colors = [
  brandColors.green,
  brandColors.chartSecondary,
  "#936726",
  "#883D58",
  "#47726F",
  "#545484",
  "#697357",
  "#385347",
];
const count = new Intl.NumberFormat("en-IN");
const compact = new Intl.NumberFormat("en-IN", {
  notation: "compact",
  maximumFractionDigits: 1,
});

function exportChart(container: HTMLDivElement | null, title: string) {
  const svg = container?.querySelector<SVGSVGElement>(
    "svg.MuiChartsSvgLayer-root, svg[data-analytics-plot]",
  );
  if (!svg) return;
  const copy = svg.cloneNode(true) as SVGSVGElement;
  const originals = [svg, ...Array.from(svg.querySelectorAll("*"))];
  [copy, ...Array.from(copy.querySelectorAll("*"))].forEach((target, index) => {
    const computed = window.getComputedStyle(originals[index]);
    for (const property of [
      "fill",
      "fill-opacity",
      "stroke",
      "stroke-width",
      "stroke-opacity",
      "font-family",
      "font-size",
      "font-weight",
      "opacity",
    ]) {
      (target as SVGElement).style.setProperty(
        property,
        computed.getPropertyValue(property),
      );
    }
  });
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const size = svg.getBoundingClientRect();
  copy.setAttribute("width", String(size.width));
  copy.setAttribute("height", String(size.height));
  const label = document.createElementNS(copy.namespaceURI, "title");
  label.textContent = title;
  copy.prepend(label);
  downloadFile(
    new Blob([copy.outerHTML], { type: "image/svg+xml" }),
    `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.svg`,
  );
}

export default function ChartPanel({
  title,
  detail,
  metrics = [],
  distribution,
  aging,
  comparison,
  currency,
  canExport,
  onBucket,
  onCategory,
}: {
  title: string;
  detail: string;
  metrics?: AnalyticsMetric[];
  distribution?: Distribution;
  aging?: NonNullable<AnalyticsData["aging"]>;
  comparison?: Comparison;
  currency: string;
  canExport: boolean;
  onBucket?: (date: string) => void;
  onCategory?: (key: string) => void;
}) {
  const [table, setTable] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [windowSize, setWindowSize] = useState(0);
  const [windowStart, setWindowStart] = useState(0);
  const inline = useRef<HTMLDivElement>(null);
  const fullscreen = useRef<HTMLDivElement>(null);
  const series = metrics.filter((metric) => metric.records > 0);
  const items = distribution?.items.filter((item) => item.value > 0) || [];
  const allDates = series[0]?.points.map((point) => point.date) || [];
  const dates = allDates.slice(
    windowStart,
    windowSize ? windowStart + windowSize : undefined,
  );
  const visible = series.filter((metric) => !hidden.includes(metric.id));
  const money = series[0]?.unit === "money";
  const categories =
    aging?.labels || comparison?.rows.map((row) => row.label) || [];
  const barSeries = aging
    ? Object.entries(aging.series)
    : Object.keys(comparison?.rows[0]?.values || {}).map(
        (label) =>
          [label, comparison!.rows.map((row) => row.values[label])] as const,
      );
  const monetaryBar = Boolean(aging || comparison?.unit === "money");
  const hasData =
    series.length > 0 ||
    items.length > 0 ||
    barSeries.some(([, values]) => values.some((value) => Number(value) !== 0));
  const formatBar = (point: string | number | null) =>
    point === null
      ? "—"
      : monetaryBar
        ? formatMoney(String(point), currency)
        : count.format(Number(point));
  const value = (metric: AnalyticsMetric, index: number) => {
    const point = metric.points[windowStart + index]?.value;
    return metric.unit === "money"
      ? formatMoney(String(point), currency)
      : count.format(Number(point));
  };
  function labelForRow(label: string, index: number) {
    const key = comparison?.rows[index].key;
    return key && onCategory ? (
      <button
        type="button"
        className={styles.link}
        onClick={() => onCategory(key)}
      >
        {label}
      </button>
    ) : (
      label
    );
  }

  function content(height: number, container: typeof inline) {
    if (!hasData)
      return (
        <div className={styles.empty}>
          No records match this reporting period.
        </div>
      );
    if (table)
      return (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <caption className="sr-only">{title}</caption>
            {aging || comparison ? (
              <>
                <thead>
                  <tr>
                    <th scope="col">{aging ? "Age" : "Category"}</th>
                    {barSeries.map(([label]) => (
                      <th key={label} scope="col">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {categories.map((label, index) => (
                    <tr key={`${label}-${index}`}>
                      <td>{labelForRow(label, index)}</td>
                      {barSeries.map(([name, values]) => (
                        <td key={name}>{formatBar(values[index])}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </>
            ) : distribution ? (
              <>
                <thead>
                  <tr>
                    <th scope="col">Category</th>
                    <th scope="col">Records</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, index) => (
                    <tr key={index}>
                      <td>{item.label}</td>
                      <td>{count.format(item.value)}</td>
                    </tr>
                  ))}
                </tbody>
              </>
            ) : (
              <>
                <thead>
                  <tr>
                    <th scope="col">Bucket start</th>
                    {visible.map((metric) => (
                      <th scope="col" key={metric.id}>
                        {metric.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {dates.map((date, index) => (
                    <tr key={date}>
                      <td>
                        {onBucket ? (
                          <button
                            type="button"
                            className={styles.link}
                            onClick={() => onBucket(date)}
                          >
                            {financialDate(date)}
                          </button>
                        ) : (
                          financialDate(date)
                        )}
                      </td>
                      {visible.map((metric) => (
                        <td key={metric.id}>{value(metric, index)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </>
            )}
          </table>
        </div>
      );
    return (
      <div ref={container} className={styles.chart} aria-label={title}>
        {comparison?.kind === "waterfall" ? (
          <LedgerWaterfall comparison={comparison} currency={currency} />
        ) : comparison?.kind === "funnel" ? (
          <BarChart
            height={height}
            layout="horizontal"
            skipAnimation
            hideLegend
            yAxis={[{ scaleType: "band", data: categories, width: 72 }]}
            xAxis={[
              {
                tickMinStep: 1,
                valueFormatter: (amount: number) => compact.format(amount),
              },
            ]}
            series={barSeries.map(([label, values]) => ({
              label,
              data: values.map((value) =>
                value === null ? null : Number(value),
              ),
              color: colors[0],
              valueFormatter: (amount) => count.format(amount ?? 0),
            }))}
          />
        ) : aging || comparison ? (
          <BarChart
            height={height}
            skipAnimation
            grid={{ horizontal: true }}
            xAxis={[
              {
                scaleType: "band",
                data: categories.map((_, index) => index),
                tickLabelStyle: { fontSize: 10 },
                valueFormatter: (index: number) => categories[index] || "",
              },
            ]}
            yAxis={[
              {
                width: 60,
                valueFormatter: (amount: number) => compact.format(amount),
              },
            ]}
            onItemClick={
              onCategory
                ? (_, item) => {
                    const key = comparison?.rows[item.dataIndex].key;
                    if (key) onCategory(key);
                  }
                : undefined
            }
            series={barSeries.map(([label, values], index) => ({
              label,
              data: values.map((value) =>
                value === null ? null : Number(value),
              ),
              color: colors[index],
              valueFormatter: (_, context) =>
                formatBar(values[context.dataIndex]),
            }))}
          />
        ) : distribution ? (
          <PieChart
            height={height}
            hideLegend
            skipAnimation
            series={[
              {
                innerRadius: 52,
                paddingAngle: 2,
                cornerRadius: 3,
                data: items.map((item, index) => ({
                  ...item,
                  id: index,
                  color: colors[index % colors.length],
                })),
              },
            ]}
          />
        ) : (
          <LineChart
            height={height}
            hideLegend
            skipAnimation
            grid={{ horizontal: true }}
            xAxis={[
              {
                scaleType: "point",
                data: dates,
                height: 31,
                tickLabelStyle: { fontSize: 11 },
                tickInterval: dates.filter(
                  (_, index) =>
                    index % Math.max(1, Math.ceil(dates.length / 5)) === 0,
                ),
                valueFormatter: (date) =>
                  financialDate(date).replace(/ \d{4}$/, ""),
              },
            ]}
            yAxis={[
              {
                width: money ? 62 : 42,
                valueFormatter: (number: number) => compact.format(number),
                tickMinStep: money ? undefined : 1,
              },
            ]}
            series={visible.map((metric) => ({
              id: metric.id,
              label: metric.label,
              data: metric.points
                .slice(windowStart, windowStart + dates.length)
                .map((point) => Number(point.value)),
              color: colors[series.indexOf(metric) % colors.length],
              showMark: dates.length <= 7,
              area: visible.length === 1,
              curve: "linear" as const,
              valueFormatter: (_, context) => value(metric, context.dataIndex),
            }))}
            sx={{
              "& .MuiAreaElement-root": { fillOpacity: 0.12 },
              "& .MuiLineElement-root": { strokeWidth: 2.4 },
            }}
            margin={{ left: 2, right: 20, top: 12, bottom: 5 }}
            onAxisClick={(_, item) => setSelected(item?.dataIndex ?? null)}
          />
        )}
      </div>
    );
  }

  function legend() {
    if (aging || comparison) return null;
    if (distribution)
      return (
        <ul className={styles.legend}>
          {items.map((item, index) => (
            <li key={index}>
              <i style={{ background: colors[index % colors.length] }} />
              {item.label} <strong>{count.format(item.value)}</strong>
            </li>
          ))}
        </ul>
      );
    return (
      <div className={styles.legend} aria-label="Chart series">
        {series.map((metric, index) => (
          <button
            type="button"
            key={metric.id}
            aria-pressed={!hidden.includes(metric.id)}
            disabled={visible.length === 1 && visible[0].id === metric.id}
            onClick={() =>
              setHidden((previous) =>
                previous.includes(metric.id)
                  ? previous.filter((id) => id !== metric.id)
                  : [...previous, metric.id],
              )
            }
          >
            <i style={{ background: colors[index % colors.length] }} />
            {metric.label}
          </button>
        ))}
      </div>
    );
  }

  const toggle = (
    <button
      type="button"
      className={styles.control}
      onClick={() => setTable(!table)}
    >
      {table ? "Chart view" : "Table view"}
    </button>
  );
  function pan(offset: number) {
    setWindowStart((current) =>
      Math.max(0, Math.min(allDates.length - windowSize, current + offset)),
    );
    setSelected(null);
  }
  return (
    <section className={styles.panel}>
      <header className={styles.panelHeader}>
        <div>
          <h2>{title}</h2>
          <p>{detail}</p>
        </div>
        {hasData && (
          <div className={styles.actions}>
            {toggle}
            <button
              type="button"
              className={styles.iconButton}
              aria-label={`Expand ${title}`}
              onClick={() => setExpanded(true)}
            >
              <Maximize2 size={16} />
            </button>
            {canExport && !table && (
              <button
                type="button"
                className={styles.iconButton}
                aria-label={`Download ${title} chart`}
                onClick={() => exportChart(inline.current, title)}
              >
                <Download size={16} />
              </button>
            )}
          </div>
        )}
      </header>
      {content(235, inline)}
      {hasData && legend()}
      {selected !== null && dates[selected] && !table && (
        <p
          className={styles.selection}
          style={{ borderColor: brandColors.border }}
        >
          <strong>{financialDate(dates[selected])}</strong> ·{" "}
          {visible
            .map((metric) => `${metric.label} ${value(metric, selected)}`)
            .join(" · ")}
          {onBucket && (
            <button
              type="button"
              className={styles.link}
              onClick={() => onBucket(dates[selected])}
            >
              Use this reporting period
            </button>
          )}
          <button
            type="button"
            className={styles.iconButton}
            aria-label="Clear chart selection"
            onClick={() => setSelected(null)}
          >
            <X size={14} />
          </button>
        </p>
      )}
      <Dialog
        open={expanded}
        onClose={() => setExpanded(false)}
        maxWidth="lg"
        fullWidth
      >
        <DialogTitle className={styles.panelHeader}>
          {title}
          <button
            type="button"
            className={styles.iconButton}
            aria-label="Close expanded chart"
            onClick={() => setExpanded(false)}
          >
            <X size={18} />
          </button>
        </DialogTitle>
        <DialogContent>
          <div className={styles.actions}>
            {toggle}
            {canExport && !table && (
              <button
                type="button"
                className={styles.control}
                onClick={() => exportChart(fullscreen.current, title)}
              >
                Download chart
              </button>
            )}
            {allDates.length > 14 && (
              <>
                <select
                  className={styles.control}
                  aria-label="Chart zoom"
                  value={windowSize}
                  onChange={(event) => {
                    const length = Number(event.target.value);
                    setWindowSize(length);
                    setWindowStart(
                      length ? Math.max(0, allDates.length - length) : 0,
                    );
                    setSelected(null);
                  }}
                >
                  <option value="0">Full period</option>
                  <option value="14">14 buckets</option>
                  {allDates.length > 30 && (
                    <option value="30">30 buckets</option>
                  )}
                </select>
                {windowSize > 0 && (
                  <>
                    <button
                      type="button"
                      className={styles.control}
                      disabled={windowStart === 0}
                      onClick={() => pan(-windowSize)}
                    >
                      Earlier
                    </button>
                    <button
                      type="button"
                      className={styles.control}
                      disabled={windowStart + windowSize >= allDates.length}
                      onClick={() => pan(windowSize)}
                    >
                      Later
                    </button>
                  </>
                )}
              </>
            )}
          </div>
          {expanded && content(420, fullscreen)}
          {expanded && legend()}
        </DialogContent>
      </Dialog>
    </section>
  );
}
