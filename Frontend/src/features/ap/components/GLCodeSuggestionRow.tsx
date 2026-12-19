"use client";

import { Chip, Stack, Typography, Box } from "@mui/material";
import { StatusBadge } from "@/components/status-badge";

export interface GLCodeSuggestionRowProps {
  glCode: string;
  glName: string;
  confidence: number;
  alternatives?: Array<{ code: string; count: number }>;
  onSelect?: (code: string) => void;
}

export function GLCodeSuggestionRow({
  glCode,
  glName,
  confidence,
  alternatives,
  onSelect,
}: GLCodeSuggestionRowProps) {
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
      <Chip
        label={glCode}
        size="small"
        variant="outlined"
        sx={{ fontWeight: 600 }}
      />
      <Typography variant="body2">{glName}</Typography>
      <StatusBadge
        status={
          confidence >= 0.8
            ? "High confidence"
            : confidence >= 0.6
              ? "Medium confidence"
              : "Low confidence"
        }
        tone={
          confidence >= 0.8
            ? "success"
            : confidence >= 0.6
              ? "warning"
              : "critical"
        }
        label={
          confidence >= 0.8 ? "High" : confidence >= 0.6 ? "Medium" : "Low"
        }
      />
      {alternatives && alternatives.length > 0 && (
        <Stack direction="row" spacing={1}>
          {alternatives.map((a, i) => (
            <Chip
              key={i}
              label={`${a.code}`}
              size="small"
              variant="outlined"
              sx={{ fontSize: "0.65rem" }}
            />
          ))}
        </Stack>
      )}
    </Box>
  );
}
