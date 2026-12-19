/** Forest & Linen. Keep the shared CSS tokens in globals.css aligned. */
export const brandColors = {
  green: "#16734A",
  cream: "#E8DCC4",
  ink: "#1F3D2B",
  muted: "#526458",
  canvas: "#FFFFFF",
  surface: "#FFFFFF",
  subtle: "#F0F4F1",
  border: "#DCE5E0",
  controlBorder: "#778D7F",
  selected: "#E2F0E5",
  disabled: "#E8EDE9",
  chartSecondary: "#3E647C",
  greenScale: {
    50: "#EFFAF3",
    100: "#DCF2E4",
    200: "#B9E4CB",
    300: "#8AD0AC",
    400: "#55B487",
    500: "#2C9667",
    600: "#228057",
    700: "#16734A",
    800: "#115C3B",
    900: "#0D4A30",
    950: "#082C1D",
  },
  chart: ["#16734A", "#2C9667", "#8AD0AC", "#AA8B52", "#786B45", "#9C9D89"],
} as const;

export const paymentStatusColors = {
  paid: { bgcolor: "#EAF6EE", color: "#17633D" },
  partial: { bgcolor: "#F2ECFC", color: "#5C3B8D" },
  pending: { bgcolor: "#EAF0F6", color: "#3C546E" },
  overdue: { bgcolor: "#FFF1D8", color: "#854708" },
  failed: { bgcolor: "#FDEBEC", color: "#9C272D" },
  cancelled: { bgcolor: "#F0F1F3", color: "#535A65" },
} as const;
