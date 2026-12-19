"use client";

import { useCallback, useState, type FormEvent } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { StatusBadge } from "@/mantis/components/StatusBadge";
import { TextField } from "@/mantis";
import {
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Stack,
  Typography,
  Box,
  IconButton,
  Alert,
  InputLabel,
  Select,
  MenuItem,
  FormControl,
} from "@mui/material";
import { Close as CloseIcon } from "@mui/icons-material";
import { MainCard } from "@/mantis";
import {
  CommercialPage,
  CommercialResults,
  CommercialSearch,
  commercialRequest,
  leadStages,
  useCloseOnBranchChange,
  useCommercialList,
  useCommercialWriteAccess,
  type Lead,
} from "@/features/commercial/workspace";

type Stage = Lead["stage"];
const stages = Object.entries(leadStages) as [Stage, string][];

function stageToVariant(
  stage: Stage,
):
  | "default"
  | "success"
  | "warning"
  | "error"
  | "info"
  | "pending"
  | "processing"
  | "completed"
  | "failed" {
  switch (stage) {
    case "WON":
      return "success";
    case "LOST":
      return "error";
    case "QUALIFIED":
      return "pending";
    case "PROPOSAL":
      return "info";
    case "NEW":
    default:
      return "default";
  }
}

const inputClass =
  "mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm";

export default function CRMPage() {
  const { t } = useLanguage();
  const canWrite = useCommercialWriteAccess();
  const [stage, setStage] = useState<Stage | "">("");
  const [search, setSearch] = useState("");
  const [editor, setEditor] = useState<Lead | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const list = useCommercialList<Lead>(
    "leads",
    new URLSearchParams({ search, stage }).toString(),
  );
  const current = editor && editor !== "new" ? editor : null;
  const closeEditor = useCallback(() => {
    setEditor(null);
    setError("");
  }, []);
  useCloseOnBranchChange(closeEditor);

  function open(record: Lead | "new") {
    setError("");
    setNotice("");
    setEditor(record);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const payload = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      await commercialRequest(current ? `leads/${current.id}` : "leads", {
        method: current ? "PATCH" : "POST",
        body: JSON.stringify(payload),
      });
      closeEditor();
      setNotice(current ? "Lead updated." : "Lead created.");
      list.refresh();
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Could not save the lead.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <CommercialPage
      title="CRM sales pipeline"
      description="Track prospects from first contact through quotation and decision."
      actions={
        <>
          <Button variant="outlined" component={Link} href="/fleet/customers">
            {t("Customer accounts")}
          </Button>
          {canWrite && (
            <Button onClick={() => open("new")}>
              <Plus size={16} />
              {t("New lead")}
            </Button>
          )}
        </>
      }
    >
      <section
        aria-label={t("Pipeline stages")}
        className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6"
      >
        {([["", "All leads"], ...stages] as const).map(([value, label]) => (
          <MainCard
            component="section"
            withContent={false}
            key={value}
            sx={{ overflow: "hidden" }}
          >
            <button
              type="button"
              aria-pressed={stage === value}
              className="w-full rounded-xl p-3 text-left text-sm font-medium outline-offset-4 aria-pressed:bg-mint aria-pressed:text-forest"
              onClick={() => {
                setStage(value);
                list.setPage(1);
              }}
            >
              <span>{t(label)}</span>
              <strong className="mt-1 block text-xl">
                {list.data
                  ? value
                    ? (list.data.stage_counts?.[value] ?? 0)
                    : Object.values(list.data.stage_counts ?? {}).reduce(
                        (sum, count) => sum + count,
                        0,
                      )
                  : "—"}
              </strong>
            </button>
          </MainCard>
        ))}
      </section>
      <CommercialSearch
        onSearch={(value) => {
          setSearch(value);
          list.setPage(1);
        }}
        onClear={
          stage
            ? () => {
                setStage("");
                list.setPage(1);
              }
            : undefined
        }
      />
      {notice && (
        <p role="status" className="text-sm text-forest">
          {t(notice)}
        </p>
      )}
      <CommercialResults {...list} filtered={Boolean(stage || search)}>
        {(leads) => (
          <div className="grid gap-3 sm:grid-cols-2">
            {leads.map((lead) => (
              <MainCard
                component="article"
                withContent={false}
                key={lead.id}
                className="min-w-0 space-y-3 rounded-xl bg-card p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 break-words">
                    <h2 className="font-semibold">{lead.title}</h2>
                    <p className="text-sm text-muted-foreground">
                      {lead.company_name} · {lead.branch_name}
                    </p>
                  </div>
                  <StatusBadge
                    label={t(leadStages[lead.stage])}
                    variant={stageToVariant(lead.stage)}
                    size="small"
                  />
                </div>
                {(lead.contact_name || lead.email || lead.phone) && (
                  <p className="break-words text-sm">
                    {[lead.contact_name, lead.email, lead.phone]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
                {lead.notes && (
                  <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">
                    {lead.notes}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {canWrite && (
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={() => open(lead)}
                    >
                      {t("Edit lead")}
                    </Button>
                  )}
                  <Button
                    size="small"
                    variant="outlined"
                    component={Link}
                    href={`/quotations?lead=${lead.id}`}
                  >
                    {t("View quotations")}
                  </Button>
                  {canWrite && lead.stage !== "LOST" && (
                    <Button
                      size="small"
                      component={Link}
                      href={`/quotations?lead=${lead.id}&new=1`}
                    >
                      {t("Create quotation")}
                    </Button>
                  )}
                </div>
              </MainCard>
            ))}
          </div>
        )}
      </CommercialResults>
      <Dialog
        open={editor !== null}
        onClose={() => {
          if (!busy) closeEditor();
        }}
        maxWidth="md"
        fullWidth
        slotProps={{ paper: { sx: { maxHeight: "90dvh", overflow: "auto" } } }}
      >
        <DialogTitle
          sx={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            px: 3,
            py: 2,
          }}
        >
          <Box>
            <Typography variant="h6">
              {t(current ? "Edit lead" : "New lead")}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              {t("Record the opportunity and contact details.")}
            </Typography>
          </Box>
          <IconButton
            onClick={() => {
              if (!busy) closeEditor();
            }}
            size="small"
            aria-label={t("Close")}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers sx={{ px: 3, pb: 2 }}>
          <form
            key={current?.id ?? "new"}
            onSubmit={save}
            className="grid gap-3 sm:grid-cols-2"
          >
            <TextField
              name="title"
              label={t("Opportunity title")}
              required
              inputProps={{ maxLength: 200, defaultValue: current?.title }}
              fullWidth
              size="small"
            />
            <TextField
              name="company_name"
              label={t("Company name")}
              required
              inputProps={{
                maxLength: 200,
                defaultValue: current?.company_name,
              }}
              fullWidth
              size="small"
            />
            <TextField
              name="contact_name"
              label={t("Contact name")}
              inputProps={{
                maxLength: 160,
                defaultValue: current?.contact_name,
              }}
              fullWidth
              size="small"
            />
            <TextField
              name="email"
              label={t("Email")}
              type="email"
              inputProps={{ defaultValue: current?.email }}
              fullWidth
              size="small"
            />
            <TextField
              name="phone"
              label={t("Phone")}
              type="tel"
              inputProps={{ maxLength: 40, defaultValue: current?.phone }}
              fullWidth
              size="small"
            />
            <FormControl fullWidth size="small" className="sm:col-span-2">
              <InputLabel shrink>{t("Stage")}</InputLabel>
              <Select
                name="stage"
                native
                defaultValue={current?.stage ?? "NEW"}
              >
                {stages.map(([value, label]) => (
                  <option key={value} value={value}>
                    {t(label)}
                  </option>
                ))}
              </Select>
            </FormControl>
            <TextField
              name="notes"
              label={t("Notes")}
              multiline
              minRows={3}
              maxRows={5}
              inputProps={{ maxLength: 4000, defaultValue: current?.notes }}
              fullWidth
              size="small"
              sx={{ gridColumn: "span 2" }}
            />
            {error && (
              <Alert severity="error" sx={{ mb: 2 }} className="sm:col-span-2">
                {t(error)}
              </Alert>
            )}
          </form>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button
            type="button"
            variant="outlined"
            disabled={busy}
            onClick={closeEditor}
          >
            {t("Cancel")}
          </Button>
          <Button type="submit" variant="contained" disabled={busy}>
            {t(busy ? "Saving…" : "Save lead")}
          </Button>
        </DialogActions>
      </Dialog>
    </CommercialPage>
  );
}
