"use client";

import { forwardRef, type ReactNode } from "react";
import Card, { type CardProps } from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import CardHeader from "@mui/material/CardHeader";
import Divider from "@mui/material/Divider";
import type { SxProps, Theme } from "@mui/material/styles";
import customShadows from "../theme/custom-shadows";

// Adapted from Mantis v2.2.0 next/src/components/MainCard.jsx.
type MainCardProps = Omit<CardProps, "title"> & {
  component?: "div" | "section" | "article";
  border?: boolean;
  boxShadow?: boolean;
  withContent?: boolean;
  contentSX?: SxProps<Theme>;
  divider?: boolean;
  secondary?: ReactNode;
  subheader?: ReactNode;
  title?: ReactNode;
};

export const MainCard = forwardRef<HTMLDivElement, MainCardProps>(
  function MainCard(
    {
      component = "div",
      border = true,
      boxShadow,
      children,
      withContent = true,
      contentSX,
      divider = true,
      elevation = 0,
      secondary,
      subheader,
      sx,
      title,
      ...props
    },
    ref,
  ) {
    return (
      <Card
        component={component}
        elevation={elevation}
        ref={ref}
        sx={[
          (theme) => ({
            position: "relative",
            ...(border && { border: "1px solid", borderColor: "divider" }),
            borderRadius: 1,
            ...(boxShadow && { boxShadow: customShadows(theme.palette).z1 }),
          }),
          ...(Array.isArray(sx) ? sx : [sx ?? {}]),
        ]}
        {...props}
      >
        {title && (
          <CardHeader
            sx={{ p: 2.5 }}
            title={title}
            action={secondary}
            subheader={subheader}
            slotProps={{
              title: { variant: "subtitle1" },
              action: { sx: { m: "0 auto", alignSelf: "center" } },
            }}
          />
        )}
        {title && divider && <Divider />}
        {withContent ? (
          <CardContent sx={contentSX}>{children}</CardContent>
        ) : (
          children
        )}
      </Card>
    );
  },
);
