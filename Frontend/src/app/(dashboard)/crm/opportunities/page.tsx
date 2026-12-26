"use client";

import { useContext, useEffect, useState } from "react";
import { Alert, Avatar, Box, Button, Skeleton, Stack, TablePagination } from "@mui/material";
import { BriefcaseBusiness, Plus } from "lucide-react";
import { WorkspaceAccessContext } from "@/components/workspace-access-context";
import { opportunitiesApi, pipelinesApi, type Opportunity, type OpportunityStage, type Pipeline } from "@/lib/crm-api";
import { OpportunityKanban, opportunityCurrency } from "../components/OpportunityKanban";
import { UiH1, UiInput, UiSelect, UiText } from "@/components/product-ui";
import { OpportunityDialog } from "./opportunity-dialog";

type DealsPage = Awaited<ReturnType<typeof opportunitiesApi.list>>;
type Editor = { deal?: Opportunity; stage?: OpportunityStage; pipeline?: string };

export default function OpportunitiesPage() {
  const access = useContext(WorkspaceAccessContext);
  const writable = Boolean(access && access.workspace_writable !== false && access.role !== "AUDITOR");
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [pipeline, setPipeline] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [result, setResult] = useState<DealsPage>();
  const [error, setError] = useState("");
  const [editor, setEditor] = useState<Editor>();
  const [pipelineError, setPipelineError] = useState(false);
  const [moving, setMoving] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    pipelinesApi.list().then((rows) => { if (active) setPipelines(rows); }, () => { if (active) setPipelineError(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!writable) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("new") !== "1") return;
    setEditor({});
    url.searchParams.delete("new");
    window.history.replaceState(window.history.state, "", url);
  }, [writable]);

  useEffect(() => {
    let active = true;
    setResult(undefined);
    setError("");
    const timer = window.setTimeout(() => {
      opportunitiesApi.list({ pipeline, search, page: page + 1, page_size: pageSize, include_stage_totals: true }).then(
        (rows) => {
          if (!active) return;
          const lastPage = Math.max(0, Math.ceil(rows.count / pageSize) - 1);
          if (page > lastPage) setPage(lastPage);
          else setResult(rows);
        },
        () => { if (active) setError("Could not load opportunities."); },
      );
    }, search ? 250 : 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [pipeline, search, page, pageSize, refresh]);

  async function move(id: string, stage: OpportunityStage) {
    const previous = result?.results.find((deal) => deal.id === id);
    if (!previous || stage === previous.stage || moving) return;
    setMoving(id);
    setError("");
    setResult((current) => current && { ...current, results: current.results.map((deal) => deal.id === id ? { ...deal, stage } : deal) });
    try {
      const updated = await opportunitiesApi.changeStage(id, stage);
      setResult((current) => current && { ...current, results: current.results.map((deal) => deal.id === id ? updated : deal) });
      setRefresh((value) => value + 1);
    } catch {
      setResult((current) => current && { ...current, results: current.results.map((deal) => deal.id === id ? previous : deal) });
      setError("Could not move the deal. Its previous stage was restored.");
    } finally {
      setMoving(null);
    }
  }

  const stageTotals = result?.stage_totals ?? [];
  const pipelineValue = stageTotals.reduce((sum, stage) => sum + Number(stage.total_value), 0);
  const weightedValue = stageTotals.reduce((sum, stage) => sum + Number(stage.weighted_value), 0);
  const hasFilters = Boolean(search || pipeline);
  const createInStage = (stage: OpportunityStage) => setEditor({ stage, pipeline });

  return (
    <Box component="main" sx={{ width: "100%", minWidth: 0, px: { xs: 2, md: 3 }, py: 3 }}>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 2, mb: 3 }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
          <Avatar variant="rounded" sx={{ bgcolor: "var(--brand-selected, #f1f8f4)", color: "primary.main" }}><BriefcaseBusiness size={21} aria-hidden="true" /></Avatar>
          <Box>
            <UiH1>Opportunities</UiH1>
            <UiText color="text.secondary">Track deals, forecast revenue, and move opportunities through the pipeline.</UiText>
          </Box>
        </Stack>
        {writable && <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => createInStage("NEW")}>Add opportunity</Button>}
      </Box>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {pipelineError && <Alert severity="warning" sx={{ mb: 2 }}>Pipeline options could not be loaded.</Alert>}

      <Box component="section" aria-labelledby="opportunity-pipeline-title"
        sx={{ minWidth: 0, border: "1px solid", borderColor: "divider", borderRadius: 2, bgcolor: "background.paper" }}>
        <Box sx={{ p: 2, borderBottom: "1px solid", borderColor: "divider",
          "& label": { display: "block", mb: 0.5, fontSize: 13, fontWeight: 600 },
          "& .MuiFormControl-root": { width: "100%" },
        }}>
          <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 1 }}>
            <Box>
              <Box component="h2" id="opportunity-pipeline-title" sx={{ m: 0, fontSize: 16, fontWeight: 700 }}>Sales pipeline</Box>
              <UiText color="text.secondary" role="status">
                {result ? `${result.count} ${hasFilters ? "matching " : ""}opportunit${result.count === 1 ? "y" : "ies"}` : error ? "Opportunities could not be loaded." : "Loading opportunities…"}
              </UiText>
            </Box>
            {hasFilters && <Button size="small" onClick={() => { setSearch(""); setPipeline(""); setPage(0); }}>Clear filters</Button>}
          </Box>
          <Box sx={{ display: "grid", gap: 1.5, mt: 1.75, gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "minmax(0, 360px) minmax(0, 230px)" } }}>
            <Box>
              <label htmlFor="opportunity-search">Search opportunities</label>
              <UiInput id="opportunity-search" type="search" placeholder="Opportunity name" value={search}
                onChange={(event) => { setSearch(event.target.value); setPage(0); }} />
            </Box>
            <Box>
              <label htmlFor="opportunity-pipeline-filter">Pipeline</label>
              <UiSelect id="opportunity-pipeline-filter" value={pipeline}
                options={[{ value: "", label: "All pipelines" }, ...pipelines.map(({ id, name }) => ({ value: id, label: name }))]}
                onChange={(event) => { setPipeline(event.target.value); setPage(0); }} />
            </Box>
          </Box>
          {result && stageTotals.length > 0 && (
            <Box component="dl" sx={{ display: "flex", flexWrap: "wrap", gap: { xs: 2, sm: 4 }, mt: 2, mb: 0,
              "& dt": { fontSize: 12, color: "text.secondary" }, "& dd": { m: 0, fontSize: 17, fontWeight: 700 },
            }}>
              <div><dt>Pipeline value</dt><dd>{opportunityCurrency.format(pipelineValue)}</dd></div>
              <div><dt>Weighted value</dt><dd>{opportunityCurrency.format(weightedValue)}</dd></div>
            </Box>
          )}
        </Box>
        {result ? (
          <>
            {result.count === 0 && <UiText color="text.secondary" sx={{ px: 2, pt: 1.5 }}>{hasFilters ? "No opportunities match these filters." : "No opportunities yet."}</UiText>}
            <OpportunityKanban opportunities={result.results} totals={stageTotals}
              order={pipelines.find(({ id }) => id === pipeline)?.stages.map(({ name }) => name.toUpperCase()) ?? []}
              writable={writable} moving={moving} onMove={(id, stage) => void move(id, stage)} onCreate={createInStage}
              onEdit={(deal) => setEditor({ deal })} />
            {result.count > 0 && <TablePagination component="div" count={result.count} rowsPerPage={pageSize} page={page}
              onPageChange={(_, value) => setPage(value)} onRowsPerPageChange={(event) => { setPageSize(Number(event.target.value)); setPage(0); }}
              rowsPerPageOptions={[10, 25, 50]} sx={{ borderTop: "1px solid", borderColor: "divider",
                "& .MuiTablePagination-toolbar": { flexWrap: "wrap", justifyContent: "flex-end" }, "& .MuiTablePagination-spacer": { display: { xs: "none", sm: "block" } },
              }} />}
          </>
        ) : !error && <Box sx={{ p: 2 }}><Skeleton variant="rounded" height={260} aria-label="Loading opportunities" /></Box>}
      </Box>
      {editor && <OpportunityDialog deal={editor.deal} initialStage={editor.stage} initialPipeline={editor.pipeline}
        pipelines={pipelineError ? undefined : pipelines} onClose={() => setEditor(undefined)}
        onSaved={() => { setEditor(undefined); setRefresh((value) => value + 1); }} />}
    </Box>
  );
}
