"use client";

import { LucideIcon } from "lucide-react";
import { UiBadge, UiBox, UiH1, UiText } from "@/components/product-ui";

interface MetricCardProps {
  title: string;
  value: string | number;
  icon: LucideIcon;
  color: "primary" | "success" | "warning" | "error" | "info";
  trend?: string;
  trendUp?: boolean;
}

const COLOR_STYLES: Record<MetricCardProps["color"], { bg: string; fg: string; ring: string }> = {
  primary: { bg: "#edf4ef", fg: "#285f42", ring: "#d7e8dc" },
  success: { bg: "#eaf6ef", fg: "#26764a", ring: "#d3ebdb" },
  warning: { bg: "#fff5e6", fg: "#a46012", ring: "#f4e4c8" },
  error: { bg: "#fff0ef", fg: "#a5413d", ring: "#f2d9d7" },
  info: { bg: "#edf4f8", fg: "#35677e", ring: "#d8e7ee" },
};

export function MetricCard({ title, value, icon: Icon, color, trend, trendUp = true }: MetricCardProps) {
  const tone = COLOR_STYLES[color];
  return (
    <UiBox sx={{
      height: "100%",
      minHeight: 132,
      p: 2,
      border: "1px solid",
      borderColor: "divider",
      borderRadius: 2,
      bgcolor: "background.paper",
      display: "flex",
      flexDirection: "column",
      justifyContent: "space-between",
      gap: 1.5,
      transition: "border-color .18s ease, box-shadow .18s ease, transform .18s ease",
      "&:hover": { borderColor: tone.ring, boxShadow: "0 7px 20px rgba(31,61,43,.07)", transform: "translateY(-1px)" },
    }}>
      <UiBox sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
        <UiText variant="body2" color="text.secondary" weight="medium">{title}</UiText>
        <UiBox sx={{ width: 34, height: 34, flex: "0 0 auto", borderRadius: 1.25, display: "grid", placeItems: "center", bgcolor: tone.bg, color: tone.fg, boxShadow: `inset 0 0 0 1px ${tone.ring}` }}>
          <Icon size={17} strokeWidth={2} aria-hidden="true" />
        </UiBox>
      </UiBox>
      <UiBox>
        <UiH1 sx={{ fontSize: "1.8rem", lineHeight: 1.1, fontWeight: 720, letterSpacing: "-.035em" }}>{value}</UiH1>
        {trend && <UiBadge variant={trendUp ? "success" : "error"} size="small" className="mt-2 w-fit">{trend}</UiBadge>}
      </UiBox>
    </UiBox>
  );
}
