"use client";

import { useEffect, useState } from "react";
import NextLink from "next/link";
import { Badge, Box, List, ListItem, Popover } from "@mui/material";
import { ClipboardCheck } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";
import { NavbarButton } from "@/components/navbar-button";

type Approval = {
  id: string;
  invoice_number: string;
  supplier_name: string;
  requested_by: string;
  deadline: string | null;
  requested_at: string | null;
};

type Preview = { count: number; results: Approval[] };

export function ApprovalCenter({
  onNavigate,
  showLabel,
}: {
  onNavigate: () => void;
  showLabel?: boolean;
}) {
  const { t, locale } = useLanguage();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [preview, setPreview] = useState<Preview>();
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    let request: AbortController | undefined;
    async function load() {
      request?.abort();
      const controller = new AbortController();
      request = controller;
      try {
        const response = await apiFetch("/approvals/pending?preview=1", {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        const body: Preview = await response.json();
        if (!Array.isArray(body.results) || typeof body.count !== "number")
          throw new Error();
        if (!active || controller.signal.aborted) return;
        setPreview(body);
        setFailed(false);
      } catch {
        if (!active || controller.signal.aborted) return;
        setPreview(undefined);
        setFailed(true);
      }
    }
    const update = () => {
      if (!document.hidden) void load();
    };
    const changed = () => {
      setPreview(undefined);
      void load();
    };
    void load();
    const timer = window.setInterval(update, 60000);
    window.addEventListener("kriyopay:branch-change", changed);
    window.addEventListener("kriyo:approvals-changed", update);
    window.addEventListener("focus", update);
    return () => {
      active = false;
      request?.abort();
      clearInterval(timer);
      window.removeEventListener("kriyopay:branch-change", changed);
      window.removeEventListener("kriyo:approvals-changed", update);
      window.removeEventListener("focus", update);
    };
  }, [refresh]);

  function navigate() {
    setAnchor(null);
    onNavigate();
  }

  const formatDate = (value: string) =>
    new Date(value).toLocaleString(locale, {
      dateStyle: "medium",
      timeStyle: "short",
    });

  return (
    <>
      <NavbarButton
        label={t("Approval center")}
        showLabel={showLabel}
        description={
          preview
            ? t("{value1} pending approvals", { value1: preview.count })
            : undefined
        }
        onClick={(event) => {
          setAnchor(event.currentTarget);
          setRefresh((value) => value + 1);
        }}
        expanded={Boolean(anchor)}
      >
        <Badge badgeContent={preview?.count} max={99} color="primary">
          <ClipboardCheck size={19} aria-hidden />
        </Badge>
      </NavbarButton>
      <Popover
        open={Boolean(anchor)}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{
          paper: {
            role: "dialog",
            "aria-label": t("Approval center"),
            sx: {
              width: 360,
              maxWidth: "calc(100vw - 24px)",
              maxHeight: "70dvh",
              p: 2,
              mt: 1,
            },
          },
        }}
      >
        <Box
          component="h2"
          sx={{
            color: "var(--brand-text)",
            fontSize: 15,
            fontWeight: 750,
            mb: 1,
          }}
        >
          {t("Pending invoice approvals")}
        </Box>
        {!preview && (
          <Box role="status" sx={{ fontSize: 13, py: 1 }}>
            {t(failed ? "Could not load approvals." : "Loading approvals…")}
          </Box>
        )}
        {failed && (
          <NavbarButton
            label={t("Retry")}
            showLabel
            onClick={() => setRefresh((value) => value + 1)}
          />
        )}
        {preview && !preview.results.length && (
          <Box sx={{ fontSize: 13, py: 1, color: "var(--brand-muted)" }}>
            {t("No invoices are waiting for your approval.")}
          </Box>
        )}
        <List disablePadding>
          {preview?.results.map((item) => (
            <ListItem
              key={item.id}
              disableGutters
              divider
              sx={{ display: "block", py: 1, fontSize: 13 }}
            >
              <NextLink
                href={`/approvals?invoice=${encodeURIComponent(item.id)}`}
                onClick={navigate}
                className="font-semibold text-forest"
              >
                {item.invoice_number || t("Review invoice")}
              </NextLink>
              {item.supplier_name && (
                <Box
                  component="span"
                  sx={{ color: "var(--brand-muted)", ml: 1 }}
                >
                  {item.supplier_name}
                </Box>
              )}
              <Box
                sx={{
                  color: "var(--brand-muted)",
                  fontSize: 12,
                  mt: 0.25,
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 1,
                }}
              >
                {item.requested_by && <span>{item.requested_by}</span>}
                {item.requested_at && (
                  <span>
                    {t("Submitted {value1}", {
                      value1: formatDate(item.requested_at),
                    })}
                  </span>
                )}
                {item.deadline && (
                  <span>
                    {t("Due {value1}", { value1: formatDate(item.deadline) })}
                  </span>
                )}
              </Box>
            </ListItem>
          ))}
        </List>
        <NextLink
          href="/approvals"
          onClick={navigate}
          className="mt-3 inline-block text-sm font-semibold text-forest"
        >
          {t("View all approvals")}
        </NextLink>
      </Popover>
    </>
  );
}
