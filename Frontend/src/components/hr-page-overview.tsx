"use client";

import { ArrowUpRight, Users, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useLanguage } from "@/components/language-provider";

export function HRPageOverview({ title, description, metrics, action }: {
  title: string;
  description: string;
  metrics: { label: string; value: string | number; icon: LucideIcon; detail?: string }[];
  action?: ReactNode;
}) {
  const { t } = useLanguage();
  const tones = [
    "bg-emerald-50 text-emerald-700", "bg-sky-50 text-sky-700",
    "bg-amber-50 text-amber-700", "bg-violet-50 text-violet-700",
  ];
  return (
    <header className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">
            <Users size={15} /> {t("People operations")}
          </p>
          <h1 className="text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">{t(title)}</h1>
          <p className="mt-1.5 text-sm text-slate-500">{t(description)}</p>
        </div>
        {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
      </div>
      {metrics.length > 0 && <div className={["grid grid-cols-2 gap-3", metrics.length === 3 ? "lg:grid-cols-3" : "lg:grid-cols-4"].join(" ")}>
        {metrics.map(({ label, value, icon: Icon, detail }, index) => (
          <div key={label} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex items-start justify-between gap-2">
              <span className={["grid size-10 shrink-0 place-items-center rounded-xl", tones[index % tones.length]].join(" ")}>
                <Icon size={19} />
              </span>
              <span className="text-2xl font-semibold tabular-nums tracking-tight text-slate-950">{value}</span>
            </div>
            <p className="mt-3 text-sm font-semibold text-slate-800">{t(label)}</p>
            {detail && <p className="mt-0.5 text-xs text-slate-500">{t(detail)}</p>}
          </div>
        ))}
      </div>}
    </header>
  );
}

export function HRPageTabs<T extends string>({ items, value, onChange }: {
  items: { id: T; label: string; icon: LucideIcon; count?: number }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const { t } = useLanguage();
  return (
    <nav aria-label={t("Page sections")} className="flex gap-1 overflow-x-auto border-b border-slate-200">
      {items.map(({ id, label, icon: Icon, count }) => (
        <button key={id} type="button" aria-current={value === id ? "page" : undefined} onClick={() => onChange(id)}
          className={["inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-sm font-semibold sm:px-4",
            value === id ? "border-emerald-700 text-emerald-800" : "border-transparent text-slate-500 hover:text-slate-800"].join(" ")}>
          <Icon size={16} /> {t(label)}
          {count !== undefined && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{count}</span>}
        </button>
      ))}
    </nav>
  );
}
