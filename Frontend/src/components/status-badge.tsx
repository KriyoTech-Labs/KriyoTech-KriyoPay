"use client";

import { UiSpan } from "@/components/product-ui";
import { translateStatus, useLanguage } from "@/components/language-provider";
const tones: Record<string, string> = {
  MATCHED: "bg-emerald-50 text-emerald-700",
  REVIEW_REQUIRED: "bg-amber-50 text-amber-700",
  EXCEPTION: "bg-rose-50 text-rose-700",
  APPROVAL_PENDING: "bg-blue-50 text-blue-700",
  PAYMENT_READY: "bg-emerald-50 text-emerald-700",
  EXPORTED: "bg-slate-100 text-slate-600",
};
export type StatusTone =
  "neutral" | "information" | "warning" | "success" | "critical";
export function StatusBadge({
  status,
  tone,
  label,
}: {
  status: string;
  tone?: StatusTone;
  label?: string;
}) {
  const { t } = useLanguage();
  if (tone)
    return (
      <span className="enterprise-status" data-tone={tone}>
        {label ?? translateStatus(status, t)}
      </span>
    );
  return (
    <UiSpan
      className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${tones[status] || "bg-slate-100 text-slate-600"}`}
    >
      {translateStatus(status, t)}
    </UiSpan>
  );
}
