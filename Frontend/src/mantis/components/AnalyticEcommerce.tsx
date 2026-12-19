"use client";

import { forwardRef, type ReactNode } from "react";
import Chip from "@mui/material/Chip";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import Box from "@mui/material/Box";
import type { CardProps } from "@mui/material/Card";
import { MainCard } from "./main-card";
import { ArrowUpward, ArrowDownward } from "@mui/icons-material";

interface AnalyticEcommerceProps extends Omit<
  CardProps,
  "title" | "component"
> {
  component?: "div" | "section" | "article";
  color?: "primary" | "secondary" | "success" | "warning" | "error" | "info";
  title: string;
  count: string;
  percentage?: number;
  isLoss?: boolean;
  extra?: string;
  icon?: ReactNode;
  description?: string;
  children?: ReactNode;
}

export const AnalyticEcommerce = forwardRef<
  HTMLDivElement,
  AnalyticEcommerceProps
>(function AnalyticEcommerce(
  {
    color = "primary",
    title,
    count,
    percentage,
    isLoss,
    extra,
    icon,
    description,
    children,
    ...props
  },
  ref,
) {
  const TrendIcon = isLoss ? ArrowDownward : ArrowUpward;

  return (
    <MainCard ref={ref} contentSX={{ p: 2.25 }} {...props}>
      <Stack
        direction="row"
        sx={{
          gap: 1,
          alignItems: "flex-start",
          justifyContent: "space-between",
        }}
      >
        <Stack sx={{ gap: 0.5, minWidth: 0 }}>
          <Typography variant="h6" sx={{ color: "text.secondary" }}>
            {title}
          </Typography>
          <Stack direction="row" sx={{ alignItems: "center" }}>
            <Typography variant="h4" sx={{ color: "inherit" }}>
              {count}
            </Typography>
            {percentage !== undefined && (
              <Chip
                variant="outlined"
                color={color}
                icon={
                  <TrendIcon
                    style={{
                      fontSize: "0.75rem",
                      color: "inherit",
                      marginLeft: 0,
                      marginRight: 0,
                    }}
                  />
                }
                label={`${percentage}%`}
                sx={{ ml: 1.25, pl: 1 }}
                size="small"
              />
            )}
          </Stack>
        </Stack>
        {icon && (
          <Box sx={{ color: `${color}.main`, flexShrink: 0, pt: 0.25 }}>
            {icon}
          </Box>
        )}
      </Stack>
      {description && (
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ display: "block", pt: 1.5 }}
        >
          {description}
        </Typography>
      )}
      {extra && (
        <Box sx={{ pt: 2.25 }}>
          <Typography variant="caption" sx={{ color: "text.secondary" }}>
            You made an extra{" "}
            <Typography variant="caption" sx={{ color: `${color}.main` }}>
              {extra}
            </Typography>{" "}
            this year
          </Typography>
        </Box>
      )}
      {children}
    </MainCard>
  );
});
