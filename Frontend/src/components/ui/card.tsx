"use client";

import { forwardRef, type HTMLAttributes } from "react";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import MuiCardContent from "@mui/material/CardContent";
import MuiCardActions from "@mui/material/CardActions";
import { MainCard } from "@/mantis/components/main-card";

type SectionProps = HTMLAttributes<HTMLDivElement>;
export const Card = forwardRef<HTMLDivElement, SectionProps>(
  function Card(props, ref) {
    return <MainCard ref={ref} withContent={false} {...props} />;
  },
);
export const CardHeader = forwardRef<HTMLDivElement, SectionProps>(
  function CardHeader(props, ref) {
    return (
      <Box
        ref={ref}
        sx={{ display: "flex", flexDirection: "column", gap: 0.5, p: 2.5 }}
        {...props}
      />
    );
  },
);
export const CardTitle = forwardRef<HTMLDivElement, SectionProps>(
  function CardTitle(props, ref) {
    return (
      <Typography component="div" variant="subtitle1" ref={ref} {...props} />
    );
  },
);
export const CardDescription = forwardRef<HTMLDivElement, SectionProps>(
  function CardDescription(props, ref) {
    return (
      <Typography
        component="div"
        variant="body2"
        color="text.secondary"
        ref={ref}
        {...props}
      />
    );
  },
);
export const CardContent = forwardRef<HTMLDivElement, SectionProps>(
  function CardContent(props, ref) {
    return <MuiCardContent ref={ref} {...props} />;
  },
);
export const CardFooter = forwardRef<HTMLDivElement, SectionProps>(
  function CardFooter(props, ref) {
    return <MuiCardActions ref={ref} sx={{ px: 2.5, pb: 2.5 }} {...props} />;
  },
);
