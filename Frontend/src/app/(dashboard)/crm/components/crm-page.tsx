"use client";

import { useId, type FormEventHandler, type ReactNode } from "react";
import { Avatar, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Paper, Stack, Typography } from "@mui/material";
import type { Theme } from "@mui/material/styles";
import { X, type LucideIcon } from "lucide-react";
import { UiH1 } from "@/components/product-ui";

export function CrmPage({ title, description, icon: Icon, action, children }: {
  title: string; description: string; icon: LucideIcon; action?: ReactNode; children: ReactNode;
}) {
  return (
    <Box component="main" sx={{ width: "100%", minWidth: 0, px: { xs: 2, md: 3 }, py: 3 }}>
      <Box component="header" sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 2, mb: 3 }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", minWidth: 0 }}>
          <Avatar variant="rounded" sx={{ bgcolor: "var(--brand-selected, #f1f8f4)", color: "primary.main" }}><Icon size={21} aria-hidden="true" /></Avatar>
          <Box><UiH1>{title}</UiH1><Typography variant="body2" color="text.secondary">{description}</Typography></Box>
        </Stack>
        {action}
      </Box>
      {children}
    </Box>
  );
}

export function CrmPanel({ title, description, action, controls, children }: {
  title: string; description?: ReactNode; action?: ReactNode; controls?: ReactNode; children: ReactNode;
}) {
  const id = useId();
  return (
    <Paper component="section" variant="outlined" aria-labelledby={id} sx={{ minWidth: 0, borderRadius: 2, overflow: "hidden" }}>
      <Box component="header" sx={{ p: 2, borderBottom: "1px solid", borderColor: "divider" }}>
        <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 1 }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography component="h2" id={id} variant="subtitle1" sx={{ fontWeight: 700 }}>{title}</Typography>
            {description && <Typography component="div" variant="body2" color="text.secondary">{description}</Typography>}
          </Box>
          {action}
        </Box>
        {controls && <Box sx={{ mt: 1.5, ...crmFields, gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "minmax(0, 360px) minmax(0, 230px)" } }}>{controls}</Box>}
      </Box>
      {children}
    </Paper>
  );
}

export const crmFields = {
  display: "grid", gap: 1.5, minWidth: 0,
  gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" },
  "& > div": { minWidth: 0 },
  "& label": { display: "block", mb: 0.5, fontSize: 13, fontWeight: 600 },
  "& .MuiFormControl-root": { width: "100%" },
};

export const crmTable = (theme: Theme) => ({
  [theme.breakpoints.down("md")]: {
    display: "block",
    "& thead": { display: "none" },
    "& tbody, & tbody tr, & tbody td": { display: "block" },
    "& tbody tr": { p: 1.5, borderBottom: "1px solid", borderColor: "divider" },
    "& tbody tr:last-of-type": { borderBottom: 0 },
    "& tbody td": { px: 0, py: 0.75, borderBottom: 0 },
    "& td[data-label]::before": { content: "attr(data-label)", display: "block", mb: 0.25, color: "text.secondary", fontSize: 12, fontWeight: 600 },
  },
});

export function CrmEditor({ title, description, icon: Icon, onClose, onSubmit, busy, disabled, submitLabel, children }: {
  title: string; description?: string; icon: LucideIcon; onClose: () => void;
  onSubmit: FormEventHandler<HTMLFormElement>; busy: boolean; disabled?: boolean; submitLabel: string; children: ReactNode;
}) {
  const id = useId();
  return (
    <Dialog open onClose={busy ? undefined : onClose} aria-labelledby={id} fullWidth maxWidth="md"
      slotProps={{ paper: { sx: { maxWidth: 680, m: { xs: 1.5, sm: 3 }, width: { xs: "calc(100% - 24px)", sm: "100%" }, maxHeight: "calc(100dvh - 32px)", bgcolor: "background.paper" } } }}>
      <Box component="form" onSubmit={onSubmit} sx={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
        <DialogTitle component="div" sx={{ display: "flex", alignItems: "center", gap: 1.5, px: { xs: 2, sm: 3 }, py: 2, bgcolor: "var(--brand-selected, #f1f8f4)", borderBottom: "1px solid", borderColor: "divider" }}>
          <Avatar variant="rounded" sx={{ bgcolor: "background.paper", color: "primary.main" }}><Icon size={20} aria-hidden="true" /></Avatar>
          <Box sx={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
            <Typography component="h2" id={id} sx={{ fontSize: 21, lineHeight: 1.2, fontWeight: 700 }}>{title}</Typography>
            {description && <Typography variant="body2" color="text.secondary">{description}</Typography>}
          </Box>
          <IconButton type="button" aria-label="Close form" onClick={onClose} disabled={busy}><X size={20} aria-hidden="true" /></IconButton>
        </DialogTitle>
        <DialogContent sx={{ minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", "&&": { px: { xs: 2, sm: 3 }, py: 2 } }}>
          {children}
        </DialogContent>
        <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 1.75, borderTop: "1px solid", borderColor: "divider", "& > button": { flex: { xs: 1, sm: "0 0 auto" } } }}>
          <Button type="button" variant="outlined" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={busy || disabled}>{busy ? "Saving…" : submitLabel}</Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}

export function CrmFieldset({ title, children }: { title: string; children: ReactNode }) {
  return <Box component="fieldset" sx={{ minWidth: 0, m: 0, px: 1.5, py: 1.5, border: "1px solid", borderColor: "divider", borderRadius: 2,
    "& + fieldset": { mt: 2 }, "& legend": { px: 0.75, fontSize: 14, fontWeight: 700 } }}>
    <legend>{title}</legend>{children}
  </Box>;
}
