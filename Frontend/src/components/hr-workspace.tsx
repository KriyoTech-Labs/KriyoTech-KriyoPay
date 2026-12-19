"use client";

import { Search, Users, type LucideIcon } from "lucide-react";
import { useLanguage } from "@/components/language-provider";

export const hrField =
  "mt-1.5 min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15";
export const hrCard =
  "min-w-0 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_3px_16px_rgba(15,23,42,0.035)] sm:p-6";
export const hrButton =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#155a45] px-4 text-sm font-semibold text-white hover:bg-[#104a39] disabled:cursor-not-allowed disabled:opacity-50";
export const hrSecondary =
  "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50";

export function HRWorkspaceHeader({
  title,
  description,
  metrics,
}: {
  title: string;
  description: string;
  metrics: { label: string; value: number; icon: LucideIcon }[];
}) {
  const { t } = useLanguage();
  return (
    <header className="relative isolate overflow-hidden rounded-[26px] bg-[#123c31] px-5 py-6 text-white shadow-[0_14px_40px_rgba(15,55,43,0.13)] sm:px-7 sm:py-7">
      <div
        aria-hidden="true"
        className="absolute -right-20 -top-32 -z-10 size-80 rounded-full border-[42px] border-white/[0.045]"
      />
      <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.07] px-3 py-1.5 text-xs font-medium">
        <Users size={14} />
        {t("People operations")}
      </div>
      <h1 className="text-3xl font-semibold tracking-tight sm:text-[2.1rem]">
        {t(title)}
      </h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-emerald-50/75">
        {t(description)}
      </p>
      <div
        className={
          "mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 " +
          (metrics.length === 3 ? "lg:grid-cols-3" : "lg:grid-cols-4")
        }
      >
        {metrics.map(({ label, value, icon: Icon }) => (
          <div
            key={label}
            className="flex items-center gap-3 bg-[#123c31]/90 px-3.5 py-3"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/[0.08] text-emerald-100">
              <Icon size={17} />
            </span>
            <div>
              <p className="text-[11px] text-emerald-50/70">{t(label)}</p>
              <p className="text-lg font-semibold">{value}</p>
            </div>
          </div>
        ))}
      </div>
    </header>
  );
}

export function HRPanelHeading({
  title,
  description,
  icon: Icon,
}: {
  title: string;
  description: string;
  icon: LucideIcon;
}) {
  const { t } = useLanguage();
  return (
    <div className="flex items-start gap-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-800">
        <Icon size={19} />
      </span>
      <div>
        <h2 className="text-lg font-semibold text-slate-900">{t(title)}</h2>
        <p className="mt-1 text-sm text-slate-500">{t(description)}</p>
      </div>
    </div>
  );
}

export function HRSearch({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  const { t } = useLanguage();
  return (
    <label className="flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-slate-500 focus-within:ring-2 focus-within:ring-emerald-600/20">
      <Search size={16} />
      <input
        aria-label={t(label)}
        placeholder={t(label)}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-w-0 flex-1 bg-transparent text-sm text-slate-800 outline-none"
      />
    </label>
  );
}
