"use client";

import { Box, Alert, Stack, Chip, Typography } from "@mui/material";

export interface DuplicateWarningBannerProps {
  type: "EXACT_INVOICE_NUMBER_PENDING" | "NEAR_DUPLICATE";
  confidence: number;
  reasons: string[];
  candidate_invoice?: string;
  onDismiss?: () => void;
}

export function DuplicateWarningBanner({
  type,
  confidence,
  reasons,
  candidate_invoice,
  onDismiss,
}: DuplicateWarningBannerProps) {
  const tone = type === "EXACT_INVOICE_NUMBER_PENDING" ? "error" : "warning";

  return (
    <Box
      sx={{
        my: 2,
        p: 2,
        borderRadius: 1,
        border: 1,
        borderColor: tone + ".500",
      }}
    >
      <Alert severity={tone} sx={{ mb: 1 }}>
        <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
          <Chip
            label={
              type === "EXACT_INVOICE_NUMBER_PENDING"
                ? "🔍 Duplicate"
                : "⚠️ Near-Duplicate"
            }
            size="small"
          />
          <Typography variant="body2">
            {type === "EXACT_INVOICE_NUMBER_PENDING"
              ? `Invoice may be duplicate of #${candidate_invoice}`
              : `Potential duplicate detected (confidence ${confidence.toFixed(2)}):`}
          </Typography>
        </Stack>
      </Alert>
      <Typography
        variant="body1"
        color="text.secondary"
        sx={{ fontSize: "0.8rem" }}
      >
        {reasons.map((r, i) => `${i + 1}. ${r}`).join(" • ")}
      </Typography>
      {candidate_invoice && (
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ mt: 1, fontStyle: "italic" }}
        >
          Candidate: Invoice #{candidate_invoice}
        </Typography>
      )}
    </Box>
  );
}
