"use client";

import { Skeleton, Box, Grid } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";

export interface LoadingSkeletonProps {
  variant?: "text" | "circular" | "rectangular" | "table" | "card" | "list";
  rows?: number;
  columns?: number;
  height?: number | string;
  width?: number | string;
  sx?: SxProps<Theme>;
  animation?: "pulse" | "wave" | false;
}

export function LoadingSkeleton({
  variant = "text",
  rows = 5,
  columns = 3,
  height,
  width,
  sx,
  animation = "pulse",
}: LoadingSkeletonProps) {
  const skeletonAnimation =
    animation === "pulse" ? "pulse" : animation === "wave" ? "wave" : "none";

  const baseSx: SxProps<Theme> = {
    "@keyframes pulse": {
      "0%": { opacity: 1 },
      "50%": { opacity: 0.4 },
      "100%": { opacity: 1 },
    },
    "@keyframes wave": {
      "0%": { transform: "translateX(-100%)" },
      "100%": { transform: "translateX(100%)" },
    },
    "& .MuiSkeleton-root": {
      animation:
        skeletonAnimation === "pulse"
          ? "pulse 1.5s ease-in-out infinite"
          : skeletonAnimation === "wave"
            ? "wave 1.5s ease-in-out infinite"
            : "none",
    },
  };

  const renderTextLines = (count: number) => (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5, ...sx }}>
      {Array.from({ length: count }).map((_, i) => (
        <Skeleton
          key={i}
          variant="text"
          width={width ?? (i === count - 1 ? "60%" : "100%")}
          height={height ?? 16}
          animation={animation}
        />
      ))}
    </Box>
  );

  const renderTable = () => (
    <Box sx={sx}>
      <Skeleton
        variant="rectangular"
        width="100%"
        height={40}
        animation={animation}
        sx={{ mb: 2, borderRadius: 1 }}
      />
      <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
        {Array.from({ length: rows }).map((_, i) => (
          <Box
            key={i}
            sx={{
              display: "flex",
              gap: 2,
              alignItems: "center",
              minHeight: 52,
              px: 2,
              py: 1,
              borderBottom: "1px solid",
              borderColor: "divider",
            }}
          >
            {Array.from({ length: columns }).map((_, j) => (
              <Skeleton
                key={j}
                variant={j === 0 ? "circular" : "rectangular"}
                width={j === 0 ? 40 : "100%"}
                height={j === 0 ? 40 : 16}
                animation={animation}
                sx={{ flex: 1, minWidth: 0 }}
              />
            ))}
          </Box>
        ))}
      </Box>
    </Box>
  );

  const renderCard = () => (
    <Grid container spacing={3} sx={sx}>
      {Array.from({ length: rows }).map((_, i) => (
        <Grid key={i} size={{ xs: 12, sm: 6, lg: 4 }}>
          <Box
            sx={{
              p: 3,
              border: "1px solid",
              borderColor: "divider",
              borderRadius: 2,
              height: "100%",
              display: "flex",
              flexDirection: "column",
              gap: 2,
            }}
          >
            <Skeleton
              variant="rectangular"
              width="60%"
              height={28}
              animation={animation}
            />
            <Skeleton
              variant="rectangular"
              width="100%"
              height={16}
              animation={animation}
            />
            <Skeleton
              variant="rectangular"
              width="80%"
              height={16}
              animation={animation}
            />
            <Box sx={{ mt: "auto", display: "flex", gap: 2 }}>
              <Skeleton
                variant="rectangular"
                width={100}
                height={36}
                animation={animation}
              />
              <Skeleton
                variant="rectangular"
                width={100}
                height={36}
                animation={animation}
              />
            </Box>
          </Box>
        </Grid>
      ))}
    </Grid>
  );

  const renderList = () => (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1, ...sx }}>
      {Array.from({ length: rows }).map((_, i) => (
        <Box
          key={i}
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 2,
            p: 2,
            borderBottom: "1px solid",
            borderColor: "divider",
          }}
        >
          <Skeleton
            variant="circular"
            width={48}
            height={48}
            animation={animation}
          />
          <Box
            sx={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              gap: 1,
              minWidth: 0,
            }}
          >
            <Skeleton
              variant="text"
              width="40%"
              height={20}
              animation={animation}
            />
            <Skeleton
              variant="text"
              width="60%"
              height={14}
              animation={animation}
            />
          </Box>
          <Skeleton
            variant="rectangular"
            width={80}
            height={32}
            animation={animation}
          />
        </Box>
      ))}
    </Box>
  );

  switch (variant) {
    case "circular":
      return (
        <Skeleton
          variant="circular"
          width={width ?? 40}
          height={height ?? 40}
          animation={animation}
          sx={sx}
        />
      );
    case "rectangular":
      return (
        <Skeleton
          variant="rectangular"
          width={width ?? "100%"}
          height={height ?? 100}
          animation={animation}
          sx={sx}
        />
      );
    case "table":
      return renderTable();
    case "card":
      return renderCard();
    case "list":
      return renderList();
    case "text":
    default:
      return renderTextLines(rows);
  }
}
