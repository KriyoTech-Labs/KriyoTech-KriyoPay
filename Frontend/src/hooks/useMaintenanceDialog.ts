"use client";

import { useDialogs } from "@/components/dialogs";
import { useCallback } from "react";

export function useMaintenanceDialog() {
  const dialogs = useDialogs();

  const promptRepairReason = useCallback(
    async (t: (key: string) => string) => {
      const reason = (
        await dialogs.input(
          t("Describe the repair or safety checks completed."),
        )
      )?.trim();
      return reason;
    },
    [dialogs],
  );

  return { promptRepairReason };
}
