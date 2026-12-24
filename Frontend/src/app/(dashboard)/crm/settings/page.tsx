"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Box, Button, Chip, Stack, Typography } from "@mui/material";
import { ArrowRight, Bot, FileText, GitBranch, Settings2, Target } from "lucide-react";
import { UiAlert, UiBox, UiH1, UiSkeleton, UiText } from "@/components/product-ui";
import { settingsApi } from "@/lib/crm-api";
import { MainCard } from "@/mantis";

type SettingsData = Awaited<ReturnType<typeof settingsApi.get>>;

function SectionHeading({ icon: Icon, title, description, action }: {
  icon: typeof GitBranch;
  title: string;
  description: string;
  action?: { label: string; href: string };
}) {
  return <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1.5, mb: 2, flexWrap: "wrap" }}>
    <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
      <Box sx={{ width: 36, height: 36, borderRadius: 1.25, display: "grid", placeItems: "center", bgcolor: "primary.light", color: "primary.dark" }}><Icon size={18} /></Box>
      <Box>
        <Typography variant="subtitle1" fontWeight={700}>{title}</Typography>
        <Typography variant="caption" color="text.secondary">{description}</Typography>
      </Box>
    </Box>
    {action && <Button component={Link} href={action.href} size="small" endIcon={<ArrowRight size={15} />}>{action.label}</Button>}
  </Box>;
}

export default function CrmSettingsPage() {
  const [settings, setSettings] = useState<SettingsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadSettings = () => {
    setLoading(true);
    setError("");
    settingsApi.get()
      .then(setSettings)
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Could not load sales settings."))
      .finally(() => setLoading(false));
  };

  useEffect(() => { loadSettings(); }, []);

  if (loading) return <UiBox className="crm-home min-h-screen w-full px-4 py-5 md:px-6 md:py-7">
    <UiSkeleton variant="rectangular" height={84} sx={{ borderRadius: 2, mb: 2 }} />
    <UiSkeleton variant="rectangular" height={240} sx={{ borderRadius: 2, mb: 2 }} />
    <UiSkeleton variant="rectangular" height={240} sx={{ borderRadius: 2 }} />
  </UiBox>;

  return <UiBox className="crm-home min-h-screen w-full min-w-0 px-4 py-5 md:px-6 md:py-7">
    <UiBox className="mx-auto w-full min-w-0 max-w-[1400px]">
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, mb: 2.5 }}>
        <Box sx={{ width: 42, height: 42, display: "grid", placeItems: "center", borderRadius: 1.5, bgcolor: "primary.light", color: "primary.dark" }}><Settings2 size={21} /></Box>
        <Box>
          <Typography variant="overline" sx={{ color: "primary.main", fontWeight: 750, letterSpacing: ".12em" }}>KRIYO CONNECT · CRM</Typography>
          <UiH1 sx={{ mt: .1, fontSize: { xs: "1.75rem", md: "2rem" }, fontWeight: 750, letterSpacing: "-.035em" }}>Sales Settings</UiH1>
          <UiText color="text.secondary" sx={{ mt: .35 }}>Review your sales pipeline, lead sources, templates, and AI agent setup.</UiText>
        </Box>
      </Box>

      {error && <UiAlert className="rose" sx={{ mb: 2 }} action={<Button color="inherit" size="small" onClick={loadSettings}>Retry</Button>}>{error}</UiAlert>}

      {settings && <>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ mb: 2 }}>
          {[
            { label: "Sales pipelines", value: settings.pipelines.length, icon: GitBranch },
            { label: "Lead sources", value: settings.lead_sources.length, icon: Target },
            { label: "Email templates", value: settings.email_templates.length, icon: FileText },
            { label: "AI sales agent", value: settings.agent_config.enabled ? "Enabled" : "Paused", icon: Bot },
          ].map(({ label, value, icon: Icon }) => <MainCard key={label} sx={{ flex: 1, borderRadius: 2 }} contentSX={{ p: 1.75, "&:last-child": { pb: 1.75 } }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
              <Box sx={{ display: "grid", placeItems: "center", width: 34, height: 34, borderRadius: 1, bgcolor: "grey.100", color: "text.secondary" }}><Icon size={17} /></Box>
              <Box><Typography variant="caption" color="text.secondary">{label}</Typography><Typography variant="subtitle1" fontWeight={700}>{value}</Typography></Box>
            </Box>
          </MainCard>)}
        </Stack>

        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 1.1fr) minmax(320px, .9fr)" }, gap: 2 }}>
          <Stack spacing={2}>
            <MainCard sx={{ borderRadius: 2 }} contentSX={{ p: 2.25 }}>
              <SectionHeading icon={GitBranch} title="Sales pipelines" description="Stages and win probabilities" action={{ label: "Open opportunities", href: "/crm/opportunities" }} />
              {settings.pipelines.length ? <Stack spacing={1.25}>{settings.pipelines.map((pipeline) => <Box key={pipeline.id} sx={{ p: 1.5, border: "1px solid", borderColor: "divider", borderRadius: 1.5 }}>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: pipeline.stages?.length ? 1.25 : 0 }}>
                  <Typography variant="body2" fontWeight={700}>{pipeline.name}</Typography>
                  {pipeline.is_default && <Chip label="Default" size="small" color="success" variant="outlined" />}
                </Box>
                {!!pipeline.stages?.length && <Box sx={{ display: "flex", alignItems: "stretch", gap: .75, overflowX: "auto", pb: .25 }}>
                  {pipeline.stages.map((stage) => <Box key={stage.id} sx={{ flex: "1 0 95px", p: 1, borderRadius: 1, bgcolor: "grey.50", borderTop: `3px solid ${stage.color || "#16734a"}` }}>
                    <Typography variant="caption" fontWeight={650} noWrap>{stage.name}</Typography>
                    <Typography variant="caption" display="block" color="text.secondary">{stage.probability}% probability</Typography>
                  </Box>)}
                </Box>}
              </Box>)}</Stack> : <UiText color="text.secondary">No pipelines configured yet.</UiText>}
            </MainCard>

            <MainCard sx={{ borderRadius: 2 }} contentSX={{ p: 2.25 }}>
              <SectionHeading icon={Target} title="Lead sources" description="Where new prospects come from" action={{ label: "Manage leads", href: "/crm/leads" }} />
              {settings.lead_sources.length ? <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>{settings.lead_sources.map((source) => <Chip key={source.id} label={source.category ? `${source.name} · ${source.category}` : source.name} variant="outlined" />)}</Box> : <UiText color="text.secondary">No lead sources configured yet.</UiText>}
            </MainCard>
          </Stack>

          <Stack spacing={2}>
            <MainCard sx={{ borderRadius: 2 }} contentSX={{ p: 2.25 }}>
              <SectionHeading icon={Bot} title="AI sales agent" description="Automation and outreach limits" action={{ label: "Open AI agent", href: "/crm/ai-agent" }} />
              <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1 }}>
                {[
                  ["Lead discovery", settings.agent_config.discovery_enabled],
                  ["Company research", settings.agent_config.research_enabled],
                  ["Lead qualification", settings.agent_config.qualification_enabled],
                  ["Outreach generation", settings.agent_config.outreach_enabled],
                  ["Auto-approve outreach", settings.agent_config.auto_approve_outreach],
                ].map(([label, enabled]) => <Box key={String(label)} sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1, p: 1.1, borderRadius: 1.25, bgcolor: "grey.50" }}>
                  <Typography variant="body2">{label}</Typography>
                  <Chip label={enabled ? "On" : "Off"} size="small" color={enabled ? "success" : "default"} />
                </Box>)}
              </Box>
              <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, mt: 1.5 }}>
                <UiText variant="caption" color="text.secondary">Daily discovery: <strong>{settings.agent_config.max_daily_discovery}</strong></UiText>
                <UiText variant="caption" color="text.secondary">Daily outreach: <strong>{settings.agent_config.max_daily_outreach}</strong></UiText>
                <UiText variant="caption" color="text.secondary">Score threshold: <strong>{settings.agent_config.min_score_threshold}</strong></UiText>
              </Box>
            </MainCard>

            <MainCard sx={{ borderRadius: 2 }} contentSX={{ p: 2.25 }}>
              <SectionHeading icon={FileText} title="Email templates" description="Reusable sales messaging" action={{ label: "Open campaigns", href: "/crm/campaigns" }} />
              {settings.email_templates.length ? <Stack spacing={.75}>{settings.email_templates.slice(0, 6).map((template) => <Box key={template.id} sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1.5, p: 1.1, borderRadius: 1.25, bgcolor: "grey.50" }}>
                <Box sx={{ minWidth: 0 }}><Typography variant="body2" fontWeight={650} noWrap>{template.name}</Typography><Typography variant="caption" color="text.secondary" noWrap>{template.subject}</Typography></Box>
                <Chip label={template.category || template.tone || "General"} size="small" variant="outlined" />
              </Box>)}</Stack> : <UiText color="text.secondary">No email templates configured yet.</UiText>}
            </MainCard>
          </Stack>
        </Box>
      </>}
    </UiBox>
  </UiBox>;
}
