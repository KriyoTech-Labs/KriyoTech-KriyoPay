"use client";

import { useEffect, useMemo, useState } from "react";
import NextLink from "next/link";
import {
  Alert,
  Badge,
  Box,
  Button,
  IconButton,
  List,
  ListItem,
  Popover,
  Stack,
} from "@mui/material";
import { Bell, Check } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { navbarControl } from "@/components/navbar-button";
import { ProviderMessage } from "@/components/provider-message";
import { apiFetch } from "@/lib/api";
import {
  canOpenWorkspacePage,
  canShowNavigation,
  type NavigationAccess,
} from "@/lib/navigation-access";

type Notification = {
  id: string;
  read_at: string | null;
  created_at: string;
  payload: {
    title?: string;
    body?: string;
    link?: string;
    priority?: string;
    category?: string;
  };
};

function priority(row: Notification) {
  return row.payload.priority === "critical"
    ? 2
    : row.payload.priority === "high"
      ? 1
      : 0;
}

export function NotificationBell({
  access,
}: {
  access: NavigationAccess | null;
}) {
  const { t, locale } = useLanguage();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [rows, setRows] = useState<Notification[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [limit, setLimit] = useState(30);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const enabled = canOpenWorkspacePage("/notifications", access);
  const writable =
    access?.role !== "AUDITOR" && access?.workspace_writable !== false;

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let pending: AbortController | undefined;
    async function refresh() {
      pending?.abort();
      const request = new AbortController();
      pending = request;
      try {
        const response = await apiFetch(
          `/notifications?preview=1&limit=${limit}`,
          { signal: request.signal },
        );
        if (!response.ok) throw new Error();
        const data = await response.json();
        const next = Array.isArray(data) ? data : data.results;
        if (!Array.isArray(next)) throw new Error();
        if (!active || request.signal.aborted) return;
        setRows(
          next.filter((row) => row?.payload && typeof row.payload === "object"),
        );
        setHasMore(data.has_more === true);
        setError("");
      } catch {
        if (active && !request.signal.aborted)
          setError(
            "Notifications could not load. Retry to see current alerts.",
          );
      } finally {
        if (active && !request.signal.aborted) setLoading(false);
      }
    }
    const update = () => {
      if (!document.hidden) void refresh();
    };
    void refresh();
    const timer = window.setInterval(update, 60000);
    window.addEventListener("focus", update);
    return () => {
      active = false;
      pending?.abort();
      clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, [enabled, limit, refreshVersion]);

  const visible = useMemo(
    () =>
      enabled
        ? rows
            .filter((row) => {
              const href = row.payload.link || "/notifications";
              return (
                typeof href === "string" &&
                href.startsWith("/") &&
                !href.startsWith("//") &&
                !href.includes("\\") &&
                canShowNavigation(href, access)
              );
            })
            .sort(
              (a, b) =>
                priority(b) - priority(a) ||
                b.created_at.localeCompare(a.created_at),
            )
        : [],
    [enabled, rows, access],
  );
  const unread = visible.filter((row) => !row.read_at);

  if (!enabled) return null;

  async function read(id?: string) {
    setBusy(true);
    const ids = id ? [id] : unread.map((row) => row.id);
    try {
      const response = await apiFetch(
        id ? `/notifications/${id}/read` : "/notifications/read",
        {
          method: "PATCH",
          ...(id ? {} : { body: JSON.stringify({ ids }) }),
        },
      );
      if (!response.ok) throw new Error();
      const { read_at } = await response.json();
      setRows((current) =>
        current.map((row) =>
          ids.includes(row.id) ? { ...row, read_at } : row,
        ),
      );
      setRefreshVersion((value) => value + 1);
    } catch {
      setError("Could not mark notifications as read. Please retry.");
    } finally {
      setBusy(false);
    }
  }

  function timestamp(value: string) {
    const minutes = Math.max(
      0,
      Math.floor((Date.now() - Date.parse(value)) / 60000),
    );
    if (minutes >= 1440)
      return new Date(value).toLocaleDateString(locale, {
        dateStyle: "medium",
      });
    const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
    return minutes >= 60
      ? relative.format(-Math.floor(minutes / 60), "hour")
      : relative.format(-minutes, "minute");
  }

  return (
    <>
      <IconButton
        type="button"
        title={t("Notifications")}
        aria-label={t("Notifications")}
        aria-description={t("{value1} unread in recent notifications", {
          value1: unread.length,
        })}
        aria-haspopup="dialog"
        aria-expanded={Boolean(anchor)}
        onClick={(event) => {
          setAnchor(event.currentTarget);
          setRefreshVersion((value) => value + 1);
        }}
        sx={navbarControl}
      >
        <Badge badgeContent={unread.length} color="error" max={99}>
          <Bell size={19} aria-hidden />
        </Badge>
      </IconButton>
      <Popover
        open={Boolean(anchor)}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{
          paper: {
            role: "dialog",
            "aria-label": t("Notifications"),
            sx: {
              width: 375,
              maxWidth: "calc(100vw - 24px)",
              maxHeight: "72dvh",
              p: 1.5,
              mt: 1,
            },
          },
        }}
      >
        <Stack
          direction="row"
          sx={{ alignItems: "center", justifyContent: "space-between", gap: 1 }}
        >
          <Box component="h2" sx={{ fontSize: 15, fontWeight: 750 }}>
            {t("Notifications")}
          </Box>
          {writable && unread.length > 0 && (
            <Button size="small" disabled={busy} onClick={() => void read()}>
              {t("Mark displayed as read")}
            </Button>
          )}
        </Stack>
        {error && (
          <Alert
            severity="error"
            action={
              <Button onClick={() => setRefreshVersion((value) => value + 1)}>
                {t("Retry")}
              </Button>
            }
          >
            <ProviderMessage message={error} />
          </Alert>
        )}
        {loading && (
          <Box role="status" sx={{ py: 1 }}>
            {t("Loading notifications")}
          </Box>
        )}
        {!loading && !error && !visible.length && (
          <Box sx={{ py: 1.25, color: "var(--brand-muted)", fontSize: 13 }}>
            {t("No notifications yet")}
          </Box>
        )}
        <List disablePadding>
          {visible.map((row) => (
            <ListItem
              key={row.id}
              disableGutters
              divider
              sx={{ gap: 1, py: 1, alignItems: "flex-start", fontSize: 13 }}
            >
              <Box sx={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
                <NextLink
                  href={row.payload.link || "/notifications"}
                  onClick={() => setAnchor(null)}
                  className={
                    row.read_at ? "text-forest" : "font-semibold text-forest"
                  }
                >
                  {row.payload.title || t("Workspace update")}
                </NextLink>
                {row.payload.body && (
                  <Box sx={{ color: "var(--brand-muted)", mt: 0.25 }}>
                    {row.payload.body}
                  </Box>
                )}
                <Box
                  sx={{
                    display: "flex",
                    gap: 0.75,
                    flexWrap: "wrap",
                    mt: 0.25,
                    color: "var(--brand-muted)",
                    fontSize: 11,
                  }}
                >
                  {priority(row) > 0 && (
                    <strong>
                      {t(priority(row) === 2 ? "Critical" : "High priority")}
                    </strong>
                  )}
                  {row.payload.category && <span>{row.payload.category}</span>}
                  <time dateTime={row.created_at}>
                    {timestamp(row.created_at)}
                  </time>
                </Box>
              </Box>
              {!row.read_at && writable && (
                <IconButton
                  size="small"
                  disabled={busy}
                  aria-label={t("Mark {value1} as read", {
                    value1: row.payload.title || "notification",
                  })}
                  onClick={() => void read(row.id)}
                  sx={{ minWidth: 32, minHeight: 32 }}
                >
                  <Check size={16} aria-hidden />
                </IconButton>
              )}
            </ListItem>
          ))}
        </List>
        <Stack
          direction="row"
          sx={{
            flexWrap: "wrap",
            justifyContent: "space-between",
            gap: 0.5,
            mt: 0.75,
          }}
        >
          {hasMore && limit < 200 && (
            <Button
              size="small"
              onClick={() => setLimit((current) => Math.min(current + 30, 200))}
            >
              {t("Show more")}
            </Button>
          )}
          <Button
            size="small"
            component={NextLink}
            href="/notifications"
            onClick={() => setAnchor(null)}
          >
            {t("View all notifications")}
          </Button>
        </Stack>
      </Popover>
    </>
  );
}
