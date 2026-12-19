"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { financialDate, formatMoney } from "@/lib/finance";
import type { AnalyticsData } from "./types";
import styles from "./dashboard.module.css";

type Answer = { text: string; href?: string };
const examples = [
  "Which overdue payments need attention?",
  "What contributed to the change in ledger revenue?",
  "Which department has the highest recorded expense?",
  "What is the delivery forecast?",
  "What are the projected ledger expenses?",
];

function answer(question: string, data: AnalyticsData): Answer {
  const text = question.toLowerCase();
  const period = `${financialDate(data.start)} to ${financialDate(data.end)}`;
  const metrics = data.sections.flatMap((section) => section.metrics);
  if (
    /forecast|projected|projection|next week/.test(text) &&
    /deliver|trip/.test(text)
  ) {
    const forecast = data.forecast;
    if (!forecast)
      return {
        text: "This scope has no delivery forecast that meets the history and backtest requirements.",
      };
    return {
      text: `The estimate is ${forecast.estimate} deliveries for ${financialDate(forecast.start)} to ${financialDate(forecast.end)}. The observed-error range is ${forecast.low} to ${forecast.high} deliveries. Backtesting averaged ${forecast.mae} trips of error across ${forecast.validation_weeks} weeks.`,
      href: forecast.href,
    };
  }
  if (
    /forecast|projected|projection|next month/.test(text) &&
    /revenue|expense|expenditure/.test(text)
  ) {
    const key = /expense|expenditure/.test(text) ? "expenses" : "revenue";
    const forecast = data.financial_forecasts?.find((row) => row.id === key);
    if (!forecast)
      return {
        text: "A closed-ledger forecast requires 12 consecutive closed months in this scope and an acceptable backtest.",
      };
    const money = (value: string) => formatMoney(value, data.currency);
    return {
      text: `The ${forecast.title.toLowerCase()} estimate for ${financialDate(forecast.start)} to ${financialDate(forecast.end)} is ${money(forecast.estimate)}. The observed-error range is ${money(forecast.low)} to ${money(forecast.high)}. The backtest averaged ${money(forecast.mae)} of error across ${forecast.validation_months} closed months.`,
      href: forecast.href,
    };
  }
  if (/department/.test(text) && /cost|expense|highest/.test(text)) {
    const leading = data.comparisons?.departments?.rows[0];
    if (!leading)
      return {
        text: `No departmental ledger expenses are recorded in your scope for ${period}.`,
      };
    return {
      text: `${leading.label} has the highest recorded expense for ${period}, at ${formatMoney(String(leading.values.Expenses), data.currency)}. The comparison uses posted expense and cost-of-goods-sold entries with a department.`,
      href: "/accounting?register=journal",
    };
  }
  if (/revenue/.test(text)) {
    const metric = metrics.find((row) => row.id === "ledger_revenue");
    if (metric?.value == null)
      return {
        text: `No posted ledger revenue is available in this scope for ${period}.`,
      };
    const current = formatMoney(String(metric.value), data.currency);
    const prior =
      metric.previous != null
        ? formatMoney(String(metric.previous), data.currency)
        : null;
    const top = data.comparisons?.revenue_changes?.rows[0];
    const comparison = prior ? ` The prior-period value was ${prior}.` : "";
    const contribution = top
      ? ` The largest recorded account change was ${top.label}, at ${formatMoney(String(top.values.Change), data.currency)}.`
      : "";
    return {
      text: `Posted ledger revenue was ${current} for ${period}.${comparison}${contribution}`,
      href: metric.href,
    };
  }
  if (/overdue|late|attention|risk|approval|stock/.test(text)) {
    const useOverdue = /overdue|payment|receivable|payable/.test(text);
    const customerOnly = /customer|receivable/.test(text);
    const supplierOnly = /supplier|payable/.test(text);
    const findings = data.insights.filter((item) => {
      if (customerOnly) return /customer.+overdue/i.test(item.title);
      if (supplierOnly) return /supplier.+overdue/i.test(item.title);
      return !useOverdue || /overdue/i.test(item.title);
    });
    if (!findings.length)
      return {
        text: "No matching active findings are available in your current authorized scope.",
      };
    return {
      text: findings
        .map((item) => `${item.title} (${item.count}). ${item.impact}`)
        .join(" "),
      href: "#analytics-actions",
    };
  }
  return {
    text: "Ask about recorded ledger revenue, departmental expenses, overdue records, or the delivery forecast. Answers use the data and reporting scope shown on this dashboard.",
  };
}

export function BusinessQuestions({
  data,
  showActions,
  canLink,
}: {
  data: AnalyticsData;
  showActions: () => void;
  canLink: (href: string) => boolean;
}) {
  const [question, setQuestion] = useState("");
  const [response, setResponse] = useState<Answer | null>(null);
  return (
    <section className={styles.panel}>
      <header className={styles.panelHeader}>
        <div>
          <h2>Ask about this report</h2>
          <p>
            Answers use authorized ledger and operations records in the current
            scope.
          </p>
        </div>
      </header>
      <form
        className={styles.questions}
        onSubmit={(event) => {
          event.preventDefault();
          if (question.trim()) setResponse(answer(question, data));
        }}
      >
        <label htmlFor="business-question" className="sr-only">
          Business question
        </label>
        <input
          id="business-question"
          type="search"
          className={styles.control}
          value={question}
          maxLength={220}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder="Ask a business question"
        />
        <button
          type="submit"
          className={styles.primary}
          disabled={!question.trim()}
        >
          Ask
        </button>
      </form>
      <div className={styles.examples} aria-label="Example questions">
        {examples.map((example) => (
          <button
            type="button"
            className={styles.control}
            key={example}
            onClick={() => {
              setQuestion(example);
              setResponse(answer(example, data));
            }}
          >
            {example}
          </button>
        ))}
      </div>
      {response && (
        <div className={styles.answer} role="status">
          <p>{response.text}</p>
          {response.href === "#analytics-actions" ? (
            <button type="button" className={styles.link} onClick={showActions}>
              View action center <ArrowRight size={14} />
            </button>
          ) : (
            response.href &&
            canLink(response.href) && (
              <Link className={styles.link} href={response.href}>
                View supporting records <ArrowRight size={14} />
              </Link>
            )
          )}
        </div>
      )}
    </section>
  );
}
