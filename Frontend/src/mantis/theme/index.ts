import { createTheme } from "@mui/material/styles";
import { financeTokens } from "@/lib/finance-design";
import { brandColors, paymentStatusColors } from "@/lib/brand-colors";
import mantisTypography from "./typography";
import cardContent from "./card-content";
import tableHead from "./table-head";
import tabs from "./tabs";

export function createMantisTheme(primaryColor: string = brandColors.green) {
  const theme = createTheme({
    breakpoints: { values: { xs: 0, sm: 640, md: 768, lg: 1024, xl: 1280 } },
    palette: {
      primary: { main: primaryColor },
      secondary: {
        main: brandColors.subtle,
        light: brandColors.canvas,
        dark: brandColors.selected,
        contrastText: brandColors.ink,
      },
      success: { main: financeTokens.success },
      warning: { main: financeTokens.warning },
      error: { main: financeTokens.error },
      info: { main: financeTokens.info },
      background: {
        default: financeTokens.background,
        paper: financeTokens.surface,
      },
      text: { primary: financeTokens.ink, secondary: financeTokens.muted },
      divider: financeTokens.border,
      action: {
        hover: brandColors.subtle,
        selected: brandColors.selected,
        focus: brandColors.selected,
        disabled: brandColors.muted,
        disabledBackground: brandColors.disabled,
      },
    },
    typography: mantisTypography("var(--font-sans)"),
    mixins: { toolbar: { minHeight: 60, paddingTop: 8, paddingBottom: 8 } },
    shape: { borderRadius: 6 },
    components: {
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: ({ theme }) => ({
            minHeight: financeTokens.controlHeight,
            gap: 6,
            "&.Mui-focusVisible": {
              outline: `2px solid ${theme.palette.primary.main}`,
              outlineOffset: 2,
            },
            "&.MuiButton-contained.MuiButton-colorPrimary:not(.Mui-disabled)": {
              "&:active": { backgroundColor: theme.palette.primary.dark },
            },
          }),
        },
      },
      MuiCssBaseline: {
        styleOverrides: {
          "@media (prefers-reduced-motion: reduce)": {
            "*, *::before, *::after": {
              animationDuration: "0.01ms !important",
              transitionDuration: "0.01ms !important",
            },
          },
        },
      },
      MuiTextField: { defaultProps: { size: "small", variant: "outlined" } },
      MuiInputBase: {
        styleOverrides: { root: { fontSize: 13 }, input: { minWidth: 0 } },
      },
      MuiPaper: {
        styleOverrides: { outlined: { borderColor: financeTokens.border } },
      },
      MuiDrawer: {
        styleOverrides: {
          paper: {
            backgroundColor: brandColors.surface,
            borderColor: brandColors.border,
          },
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: { backgroundColor: brandColors.surface },
          notchedOutline: { borderColor: brandColors.controlBorder },
        },
      },
      MuiAlert: {
        styleOverrides: {
          standard: {
            "&.MuiAlert-colorSuccess": {
              backgroundColor: paymentStatusColors.paid.bgcolor,
              color: paymentStatusColors.paid.color,
            },
            "&.MuiAlert-colorWarning": {
              backgroundColor: paymentStatusColors.overdue.bgcolor,
              color: paymentStatusColors.overdue.color,
            },
            "&.MuiAlert-colorError": {
              backgroundColor: paymentStatusColors.failed.bgcolor,
              color: paymentStatusColors.failed.color,
            },
            "&.MuiAlert-colorInfo": {
              backgroundColor: paymentStatusColors.pending.bgcolor,
              color: paymentStatusColors.pending.color,
            },
          },
        },
      },
      MuiTableCell: {
        styleOverrides: {
          root: { fontSize: 12, borderColor: brandColors.border },
          head: { fontWeight: 700, background: brandColors.subtle },
        },
      },
      MuiDialog: { styleOverrides: { paper: { borderRadius: 16 } } },
      MuiLink: { defaultProps: { underline: "hover" } },
    },
  });
  return createTheme(theme, {
    components: { ...cardContent(), ...tabs(), ...tableHead(theme) },
  });
}
