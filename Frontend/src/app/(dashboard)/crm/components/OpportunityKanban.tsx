"use client";

import Link from "next/link";
import { useState } from "react";
import { Box, Chip, IconButton, MenuItem, TextField, Typography } from "@mui/material";
import { CalendarDays, Edit, Plus } from "lucide-react";
import { format, parseISO } from "date-fns";
import type { Opportunity, OpportunityStage, OpportunityStageTotal } from "@/lib/crm-api";

export const dealStages: { id: OpportunityStage; label: string }[] = [
  { id: "NEW", label: "New opportunity" },
  { id: "DISCOVERY", label: "Discovery" },
  { id: "REQUIREMENTS", label: "Requirements" },
  { id: "PROPOSAL", label: "Proposal" },
  { id: "NEGOTIATION", label: "Negotiation" },
  { id: "WON", label: "Closed won" },
  { id: "LOST", label: "Closed lost" },
];
export const opportunityCurrency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

export function OpportunityKanban({ opportunities, totals, order, writable, moving, onMove, onCreate, onEdit }: {
  opportunities: Opportunity[];
  totals: OpportunityStageTotal[];
  order: string[];
  writable: boolean;
  moving: string | null;
  onMove: (id: string, stage: OpportunityStage) => void;
  onCreate: (stage: OpportunityStage) => void;
  onEdit: (deal: Opportunity) => void;
}) {
  const [draggedId, setDraggedId] = useState("");
  const [target, setTarget] = useState<OpportunityStage>();
  const positions = new Map(order.map((id, index) => [id, index]));
  const configured = [...dealStages].sort((left, right) =>
    (positions.get(left.id) ?? order.length) - (positions.get(right.id) ?? order.length),
  );

  return (
    <Box role="region" aria-label="Opportunity board" tabIndex={0} sx={{
      display: "grid", gridAutoFlow: "column", gridAutoColumns: { xs: "min(290px, 90%)", md: "minmax(246px, 1fr)" },
      gap: 1.5, overflowX: "auto", p: 1.5, scrollSnapType: { xs: "x proximity", md: "none" },
      bgcolor: "background.default", "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: -2 },
    }}>
      {configured.map(({ id, label }) => {
        const stage = totals.find(({ stage }) => stage === id);
        const rows = opportunities.filter((deal) => deal.stage === id);
        const accent = id === "WON" ? "success.main" : id === "LOST" ? "error.main" : id === "NEGOTIATION" ? "warning.main" : "primary.main";
        return (
          <Box component="section" key={id} aria-label={label} data-target={target === id}
            sx={{
              minWidth: 0, scrollSnapAlign: "start", bgcolor: "action.hover", border: "1px solid",
              borderColor: "divider", borderTop: "3px solid", borderTopColor: accent, borderRadius: 2,
              '&[data-target="true"]': { borderColor: "primary.main", bgcolor: "var(--brand-selected, #f1f8f4)" },
            }}
            onDragOver={(event) => {
              if (!writable || !draggedId || moving) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              setTarget(id);
            }}
            onDragLeave={(event) => {
              if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setTarget(undefined);
            }}
            onDrop={(event) => {
              event.preventDefault();
              if (writable && draggedId && !moving) onMove(draggedId, id);
              setDraggedId("");
              setTarget(undefined);
            }}
          >
            <Box component="header" sx={{ px: 1.25, pt: 1, pb: 1.25, borderBottom: "1px solid", borderColor: "divider" }}>
              <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 0.75, minHeight: 34 }}>
                <Typography component="h3" variant="subtitle2" sx={{ fontWeight: 700, flex: 1 }}>{label}</Typography>
                <Chip label={stage?.count ?? rows.length} size="small" aria-label={`${stage?.count ?? rows.length} opportunities`} />
                {writable && <IconButton size="small" aria-label={`Add opportunity in ${label}`} onClick={() => onCreate(id)}><Plus size={16} aria-hidden="true" /></IconButton>}
              </Box>
              <Box component="dl" sx={{ m: 0, mt: 0.75, display: "grid", gap: 0.75, gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                "& dt": { color: "text.secondary", fontSize: 11 }, "& dd": { m: 0, fontWeight: 700, fontSize: 13, overflowWrap: "anywhere" },
              }}>
                <div><dt>Value</dt><dd>{opportunityCurrency.format(Number(stage?.total_value ?? 0))}</dd></div>
                <div><dt>Weighted value</dt><dd>{opportunityCurrency.format(Number(stage?.weighted_value ?? 0))}</dd></div>
              </Box>
            </Box>
            {rows.length ? (
              <Box component="ul" sx={{ display: "grid", gap: 1, m: 0, p: 1, listStyle: "none" }}>
                {rows.map((deal) => (
                  <Box component="li" key={deal.id} draggable={writable && !moving}
                    sx={{ minWidth: 0, p: 1.25, bgcolor: "background.paper", border: "1px solid", borderColor: "divider", borderRadius: 1.5,
                      '&[draggable="true"]': { cursor: "grab" }, "&:hover": { borderColor: "primary.light" },
                    }}
                    onDragStart={(event) => { event.dataTransfer.setData("text/plain", deal.id); event.dataTransfer.effectAllowed = "move"; setDraggedId(deal.id); }}
                    onDragEnd={() => { setDraggedId(""); setTarget(undefined); }}>
                    <Box sx={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 0.5 }}>
                      <Box sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
                        <Typography component={Link} href={`/crm/opportunities/${deal.id}`} variant="subtitle2" sx={{ fontWeight: 700, "&:hover": { textDecoration: "underline" } }}>{deal.name}</Typography>
                        {deal.company_name && <Typography variant="body2" color="text.secondary">{deal.company_name}</Typography>}
                      </Box>
                      {writable && <IconButton size="small" aria-label={`Edit ${deal.name}`} onClick={() => onEdit(deal)} disabled={moving === deal.id}><Edit size={15} aria-hidden="true" /></IconButton>}
                    </Box>
                    <Box sx={{ my: 1, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 0.5 }}>
                      <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>{opportunityCurrency.format(Number(deal.value))}</Typography>
                      <Chip size="small" label={`${deal.probability}% probability`} variant="outlined" />
                    </Box>
                    {deal.expected_close && <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, color: "text.secondary", mb: 1 }}>
                      <CalendarDays size={14} aria-hidden="true" />
                      <Typography variant="caption">Closes {format(parseISO(deal.expected_close), "MMM d, yyyy")}</Typography>
                    </Box>}
                    {writable && <TextField select label="Stage" size="small" value={deal.stage} disabled={Boolean(moving)}
                      onChange={(event) => onMove(deal.id, event.target.value as OpportunityStage)} fullWidth
                      slotProps={{ select: { inputProps: { "aria-label": `Stage for ${deal.name}` } } }}>
                      {dealStages.map((stage) => <MenuItem key={stage.id} value={stage.id}>{stage.label}</MenuItem>)}
                    </TextField>}
                  </Box>
                ))}
              </Box>
            ) : <Typography variant="body2" color="text.secondary" sx={{ p: 1.5 }}>{stage?.count ? "No opportunities on this page." : "No opportunities in this stage."}</Typography>}
          </Box>
        );
      })}
    </Box>
  );
}
