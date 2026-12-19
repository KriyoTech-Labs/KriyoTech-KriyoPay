"use client";
import { useMemo } from "react";
import { createMantisTheme } from "@/mantis/theme";
import { usePartnerBrand } from "@/components/partner-brand";
import { useLanguage } from "@/components/language-provider";

import { ThemeProvider } from "@mui/material/styles";
import CssBaseline from "@mui/material/CssBaseline";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { enUS } from "@mui/x-date-pickers/locales";
import "dayjs/locale/hi";
import "dayjs/locale/mr";

const pickerText =
  enUS.components.MuiLocalizationProvider.defaultProps.localeText;

export function MuiProvider({ children }: { children: React.ReactNode }) {
  const { primary_color } = usePartnerBrand();
  const { language, t } = useLanguage();
  const theme = useMemo(
    () => createMantisTheme(primary_color),
    [primary_color],
  );
  const dateText = useMemo(
    () =>
      language === "en"
        ? undefined
        : Object.fromEntries(
            Object.entries(pickerText)
              .filter(([, value]) => typeof value === "string")
              .map(([key, value]) => [key, t(value as string)]),
          ),
    [language, t],
  );

  return (
    <ThemeProvider theme={theme}>
      <LocalizationProvider
        dateAdapter={AdapterDayjs}
        adapterLocale={language}
        localeText={dateText}
      >
        <CssBaseline />
        {children}
      </LocalizationProvider>
    </ThemeProvider>
  );
}
