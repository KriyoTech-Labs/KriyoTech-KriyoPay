import { brandColors, paymentStatusColors } from "./brand-colors";

export const financeTokens = {
  brand: brandColors.green,
  secondary: brandColors.cream,
  ink: brandColors.ink,
  muted: brandColors.muted,
  surface: brandColors.surface,
  background: brandColors.canvas,
  border: brandColors.border,
  success: paymentStatusColors.paid.color,
  warning: paymentStatusColors.overdue.color,
  error: paymentStatusColors.failed.color,
  info: paymentStatusColors.pending.color,
  radius: 10,
  spacing: [4, 8, 12, 16, 24, 32],
  controlHeight: 40,
} as const;
