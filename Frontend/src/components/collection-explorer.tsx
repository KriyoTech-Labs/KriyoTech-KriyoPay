"use client";
import { useLanguage } from "@/components/language-provider";

import { useState, type ReactNode } from "react";
import Box from "@mui/material/Box";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import ToggleButton from "@mui/material/ToggleButton";
import { LayoutList, Table2 } from "lucide-react";
import { RecordDataGrid } from "@/components/record-data-grid";

type Presentation = "cards" | "table";

export function CollectionExplorer({
  rows,
  recordPrefix,
  onOpen,
  loadedPage,
  presentation,
  onPresentationChange,
  children,
}: {
  rows: Record<string, unknown>[];
  recordPrefix: string;
  onOpen?: (id: string) => void;
  loadedPage?: boolean;
  presentation?: Presentation;
  onPresentationChange?: (value: Presentation) => void;
  children: ReactNode;
}) {
  const { t } = useLanguage();
  const [localView, setLocalView] = useState<Presentation>("cards");
  const view = presentation ?? localView;
  const setView = onPresentationChange ?? setLocalView;
  return (
    <Box sx={{ minWidth: 0 }}>
      <ToggleButtonGroup
        value={view}
        exclusive
        size="small"
        aria-label={t("List presentation")}
        onChange={(_, next: Presentation | null) => {
          if (next) setView(next);
        }}
        sx={{ mb: 2 }}
      >
        <ToggleButton value="cards">
          <LayoutList size={16} style={{ marginRight: 6 }} />
          {t("Cards")}
        </ToggleButton>
        <ToggleButton value="table">
          <Table2 size={16} style={{ marginRight: 6 }} />
          {t("Table")}
        </ToggleButton>
      </ToggleButtonGroup>
      {view === "table" && (
        <RecordDataGrid
          rows={rows}
          loadedPage={loadedPage}
          columns={
            rows[0]
              ? Object.keys(rows[0]).filter((field) => field !== "id")
              : []
          }
          onOpenRecord={(id) => {
            onOpen?.(id);
            setView("cards");
            requestAnimationFrame(() =>
              requestAnimationFrame(() => {
                const record = document.getElementById(`${recordPrefix}${id}`);
                record?.scrollIntoView({ block: "start", behavior: "auto" });
                record?.focus();
              }),
            );
          }}
        />
      )}
      <Box
        sx={{
          display: view === "cards" ? "block" : "none",
          "& > article": { mb: 2 },
        }}
      >
        {children}
      </Box>
    </Box>
  );
}
