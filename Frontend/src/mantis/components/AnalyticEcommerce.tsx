"use client";

import { forwardRef, type ReactNode } from "react";
import Chip from "@mui/material/Chip";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import Box from "@mui/material/Box";
import { MainCard } from "./main-card";
import { ArrowUpward, ArrowDownward } from "@mui/icons-material";

interface AnalyticEcommerceProps {
  color?: "primary" | "secondary" | "success" | "warning" | "error" | "info";
  title: string;
  count: string;
  percentage?: number;
  isLoss?: boolean;
  extra?: string;
  children?: ReactNode;
}

export const AnalyticEcommerce = forwardRef<HTMLDivElement, AnalyticEcommerceProps>(
  function AnalyticEcommerce({
    color = "primary",
    title,
    count,
    percentage,
    isLoss,
    extra,
    children,
    ...props
  }, ref) {
    const TrendIcon = isLoss ? ArrowDownward : ArrowUpward;

    return (
      <MainCard
        ref={ref}
        contentSX={{ p: 2.25 }}
        {...props}
      >
        <Stack sx={{ gap: 0.5 }}>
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
                icon={<TrendIcon style={{ fontSize: "0.75rem", color: "inherit", marginLeft: 0, marginRight: 0 }} />}
                label={`${percentage}%`}
                sx={{ ml: 1.25, pl: 1 }}
                size="small"
              />
            )}
          </Stack>
        </Stack>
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
  }
);