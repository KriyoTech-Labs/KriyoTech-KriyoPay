"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Building2,
  CornerDownLeft,
  Search,
  Star,
  X,
} from "lucide-react";
import {
  Box,
  ButtonBase,
  Dialog,
  IconButton,
  InputAdornment,
  TextField,
  Tooltip,
} from "@mui/material";
import { useLanguage } from "@/components/language-provider";
import {
  searchNavigation,
  type NavigationEntry,
  type WorkspaceNavigation,
} from "@/lib/workspace-navigation";
import { apiFetch } from "@/lib/api";

type SearchRecord = {
  kind: keyof typeof destinations;
  id: string;
  label: string;
  detail: string;
};
const destinations = {
  customer: {
    entry: "/fleet/customers",
    param: "customer",
    category: "Customers",
    context: "Sales & Customer Management",
  },
  invoice: {
    entry: "/invoices",
    param: "invoice",
    category: "Invoices",
    context: "Finance & Accounting",
  },
  order: {
    entry: "/fleet/orders",
    param: "order",
    category: "Transport Orders",
    context: "Supply Chain & Operations",
  },
  "crm-lead": { entry: "/crm/leads", param: "", category: "Leads", context: "Sales & Customer Management" },
  "crm-contact": { entry: "/crm/contacts", param: "", category: "Contacts", context: "Sales & Customer Management" },
  "crm-company": { entry: "/crm/companies", param: "", category: "Companies", context: "Sales & Customer Management" },
  "crm-opportunity": { entry: "/crm/opportunities", param: "", category: "Opportunities", context: "Sales & Customer Management" },
  "crm-task": { entry: "/crm/tasks", param: "search", category: "CRM tasks", context: "Sales & Customer Management" },
  "crm-activity": { entry: "/crm/activities", param: "search", category: "CRM activities", context: "Sales & Customer Management" },
};
type SearchEntry = NavigationEntry & {
  description?: string;
  workspaceKey?: string;
  record?: true;
};

function highlightMatch(label: string, query: string) {
  const index = query.trim()
    ? label.toLocaleLowerCase().indexOf(query.trim().toLocaleLowerCase())
    : -1;
  if (index < 0) return label;
  const end = index + query.trim().length;
  return (
    <>
      {label.slice(0, index)}
      <Box
        component="mark"
        sx={{
          bgcolor: "var(--brand-subtle)",
          color: "var(--brand-green)",
          fontWeight: 800,
        }}
      >
        {label.slice(index, end)}
      </Box>
      {label.slice(end)}
    </>
  );
}

export default function WorkspaceCommandPalette({
  navigation,
  favorites,
  recent,
  actions,
  branch,
  workspaces,
  recentSearches,
  category,
  onClose,
  onSelect,
  onPin,
  onMove,
  onSwitchWorkspace,
  onRemember,
}: {
  navigation: WorkspaceNavigation;
  favorites: NavigationEntry[];
  recent: NavigationEntry[];
  actions: NavigationEntry[];
  branch: string;
  category?: string;
  workspaces: { workspace_key: string; tenant: string }[];
  recentSearches: string[];
  onClose: () => void;
  onSelect: (href: string) => void;
  onPin: (href: string) => void;
  onMove: (href: string, direction: -1 | 1) => void;
  onSwitchWorkspace: (key: string) => void;
  onRemember: (term: string) => void;
}) {
  const { t } = useLanguage();
  const id = useId();
  const searchInput = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const [lookup, setLookup] = useState<{
    key: string;
    records: SearchRecord[];
    failed?: boolean;
  }>();
  const term = query.trim();
  const lookupKey = JSON.stringify([branch, term]);
  const searchRecords =
    term.length >= 2 &&
    Object.values(destinations).some((destination) =>
      navigation.byPath.has(destination.entry),
    );
  const currentLookup = lookup?.key === lookupKey ? lookup : undefined;
  const searching = Boolean(query.trim());
  const pins = useMemo(
    () => new Set(favorites.map((entry) => entry.item.href)),
    [favorites],
  );
  useEffect(() => {
    if (!searchRecords) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await apiFetch(
          `/search/workspace?${new URLSearchParams({ q: term })}`,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error();
        const { results } = await response.json();
        if (!Array.isArray(results)) throw new Error();
        if (!controller.signal.aborted)
          setLookup({ key: lookupKey, records: results });
      } catch {
        if (!controller.signal.aborted)
          setLookup({ key: lookupKey, records: [], failed: true });
      }
    }, 275);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchRecords, lookupKey, term]);

  const sections = useMemo((): { label: string; entries: SearchEntry[] }[] => {
    const actionPaths = new Set(actions.map((entry) => entry.item.href));
    const pages = navigation.entries.filter(
      (entry) => !actionPaths.has(entry.item.href),
    );
    const workspaceEntries = workspaces.map((workspace) => ({
      item: {
        href: `workspace:${workspace.workspace_key}`,
        label: workspace.tenant,
        icon: Building2,
        keywords: "switch workspace organization company",
      },
      category: "Switch workspace",
      workspaceKey: workspace.workspace_key,
    }));
    const workspaceKeys = new Map(
      workspaceEntries.map((entry) => [entry.item.href, entry.workspaceKey]),
    );
    const recordSections = Object.entries(destinations)
      .sort(
        ([, a], [, b]) =>
          Number(b.context === category) - Number(a.context === category),
      )
      .map(([kind, destination]) => ({
        label: destination.category,
        entries: (currentLookup?.records ?? []).flatMap((record) => {
          const base = navigation.byPath.get(destination.entry);
          if (
            !base ||
            record.kind !== kind ||
            typeof record.id !== "string" ||
            typeof record.label !== "string"
          )
            return [];
          const href = destination.param
            ? `${destination.entry}?${destination.param}=${encodeURIComponent(destination.param === "search" ? record.label : record.id)}`
            : `${destination.entry}/${encodeURIComponent(record.id)}`;
          return [
            {
              item: { href, label: record.label, icon: base.item.icon },
              category: destination.category,
              description: record.detail,
              record: true as const,
            },
          ];
        }),
      }));
    if (searching)
      return [
        { label: "Quick create", entries: searchNavigation(query, actions, t) },
        {
          label: "Matching pages",
          entries: searchNavigation(query, pages, t).slice(0, 30),
        },
        ...recordSections,
        {
          label: "Switch workspace",
          entries: searchNavigation(query, workspaceEntries, t).map(
            (entry) => ({
              ...entry,
              workspaceKey: workspaceKeys.get(entry.item.href),
            }),
          ),
        },
      ];
    const otherRecent = recent.filter((entry) => !pins.has(entry.item.href));
    return [
      { label: "Favorites", entries: favorites },
      { label: "Recent pages", entries: otherRecent },
      {
        label: "Quick create",
        entries: actions.filter(
          (entry) =>
            !pins.has(entry.item.href) &&
            !otherRecent.some((recent) => recent.item.href === entry.item.href),
        ),
      },
      { label: "Switch workspace", entries: workspaceEntries },
      {
        label: "Browse pages",
        entries: pages
          .filter(
            (entry) =>
              !pins.has(entry.item.href) && !otherRecent.includes(entry),
          )
          .slice(0, 24),
      },
    ];
  }, [
    searching,
    query,
    navigation,
    t,
    recent,
    favorites,
    pins,
    actions,
    workspaces,
    currentLookup,
    category,
  ]);
  const results = sections.flatMap((section) => section.entries);
  const selectedIndex = Math.min(highlight, results.length - 1);
  const selected = results[selectedIndex];
  const selectedId = selected
    ? `${id}-${selected.item.href.replace(/\W/g, "-")}`
    : undefined;

  function select(entry: SearchEntry) {
    if (entry.workspaceKey) {
      onSwitchWorkspace(entry.workspaceKey);
      return;
    }
    if (term) onRemember(term);
    onSelect(entry.item.href);
  }

  useEffect(() => {
    if (selectedId)
      document.getElementById(selectedId)?.scrollIntoView({ block: "nearest" });
  }, [selectedId]);

  return (
    <Dialog
      open
      fullWidth
      maxWidth="sm"
      onClose={onClose}
      transitionDuration={0}
      slotProps={{
        transition: { onEntered: () => searchInput.current?.focus() },
        paper: {
          "aria-label": t("Navigation search"),
          sx: {
            m: { xs: 1.5, sm: 3 },
            width: "calc(100% - 24px)",
            borderRadius: 2.5,
            maxHeight: "min(630px, calc(100dvh - 34px))",
          },
        },
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          p: 1.5,
          gap: 0.75,
          borderBottom: "1px solid var(--brand-border)",
        }}
      >
        <TextField
          autoFocus
          inputRef={searchInput}
          fullWidth
          size="small"
          value={query}
          placeholder={t("Search pages and records")}
          sx={{
            "& input::placeholder": { color: "var(--brand-muted)", opacity: 1 },
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            setHighlight(0);
          }}
          onKeyDown={(event) => {
            if (!results.length || event.nativeEvent.isComposing) return;
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              const direction = event.key === "ArrowDown" ? 1 : -1;
              setHighlight(
                (selectedIndex + direction + results.length) % results.length,
              );
            }
            if (event.key === "Enter" && selected) {
              event.preventDefault();
              select(selected);
            }
          }}
          slotProps={{
            htmlInput: {
              maxLength: 100,
              "aria-label": t("Find a page"),
              "aria-describedby": `${id}-hint`,
              "aria-controls": `${id}-results`,
            },
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <Search size={18} aria-hidden />
                </InputAdornment>
              ),
              endAdornment: query && (
                <InputAdornment position="end">
                  <IconButton
                    size="small"
                    aria-label={t("Clear search")}
                    onClick={() => {
                      setQuery("");
                      setHighlight(0);
                      searchInput.current?.focus();
                    }}
                  >
                    <X size={14} />
                  </IconButton>
                </InputAdornment>
              ),
            },
          }}
        />
        <IconButton onClick={onClose} aria-label={t("Close navigation search")}>
          <X size={19} />
        </IconButton>
      </Box>
      <Box
        id={`${id}-results`}
        sx={{
          overflowY: "auto",
          minHeight: 0,
          px: 1.25,
          py: 0.75,
          overscrollBehavior: "contain",
        }}
      >
        {!searching && recentSearches.length > 0 && (
          <Box
            component="section"
            aria-label={t("Recent searches")}
            sx={{
              px: 1,
              py: 0.75,
              display: "flex",
              gap: 0.75,
              flexWrap: "wrap",
            }}
          >
            {recentSearches.map((term) => (
              <ButtonBase
                key={term}
                onClick={() => {
                  setQuery(term);
                  setHighlight(0);
                  searchInput.current?.focus();
                }}
                sx={{
                  overflowWrap: "anywhere",
                  bgcolor: "var(--brand-subtle)",
                  px: 1,
                  py: 0.5,
                  borderRadius: 1,
                  fontSize: 12,
                }}
              >
                {term}
              </ButtonBase>
            ))}
          </Box>
        )}
        <Box className="sr-only" role="status">
          {results.length
            ? `${results.length} ${t("Search results")}`
            : t("No matching pages")}
          {selected && `. ${t(selected.item.label)}`}
        </Box>
        {searchRecords && !currentLookup && (
          <Box
            role="status"
            sx={{ p: 1, color: "var(--brand-muted)", fontSize: 13 }}
          >
            {t("Searching workspace records…")}
          </Box>
        )}
        {currentLookup?.failed && (
          <Box
            role="status"
            sx={{ p: 1, color: "var(--brand-muted)", fontSize: 13 }}
          >
            {t("Workspace records could not be searched.")}
          </Box>
        )}
        {!results.length && (!searchRecords || currentLookup) && (
          <Box sx={{ p: 2, color: "var(--brand-muted)", fontSize: ".875rem" }}>
            {t(searching ? "No matching pages" : "No pages available")}
          </Box>
        )}
        {sections
          .filter((section) => section.entries.length)
          .map((section) => (
            <Box
              component="section"
              key={section.label}
              aria-label={t(section.label)}
              sx={{ mb: 0.75 }}
            >
              <Box
                component="h2"
                sx={{
                  px: 1,
                  py: 0.75,
                  fontSize: ".6875rem",
                  fontWeight: 700,
                  textTransform: "uppercase",
                  color: "var(--brand-muted)",
                  letterSpacing: ".06em",
                }}
              >
                {t(section.label)}
              </Box>
              {section.entries.map((entry, index) => {
                const { item, parent, category } = entry;
                const Icon = item.icon;
                const pinned = pins.has(item.href);
                return (
                  <Box
                    id={`${id}-${item.href.replace(/\W/g, "-")}`}
                    key={item.href}
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      gap: 0.125,
                      mb: 0.25,
                      borderRadius: 1,
                      bgcolor:
                        selected === entry
                          ? "color-mix(in srgb, var(--brand-green) 10%, var(--brand-surface))"
                          : undefined,
                      "& :focus-visible, & .Mui-focusVisible": {
                        outline: "2px solid var(--brand-green)",
                        outlineOffset: -2,
                      },
                    }}
                  >
                    <ButtonBase
                      onClick={() => select(entry)}
                      sx={{
                        flex: 1,
                        minWidth: 0,
                        justifyContent: "flex-start",
                        textAlign: "left",
                        px: 1,
                        py: 0.5,
                        gap: 1,
                        minHeight: 44,
                        borderRadius: 1,
                      }}
                    >
                      <Icon size={17} aria-hidden style={{ flexShrink: 0 }} />
                      <Box component="span" sx={{ minWidth: 0 }}>
                        <Box
                          component="strong"
                          sx={{
                            display: "block",
                            fontSize: ".875rem",
                            lineHeight: 1.3,
                            overflowWrap: "anywhere",
                          }}
                        >
                          {highlightMatch(
                            entry.record || entry.workspaceKey
                              ? item.label
                              : t(item.label),
                            query,
                          )}
                        </Box>
                        <Box
                          component="span"
                          sx={{
                            display: "block",
                            fontSize: ".6875rem",
                            color: "var(--brand-muted)",
                            overflowWrap: "anywhere",
                          }}
                        >
                          {t(category)}
                          {parent && ` · ${t(parent.label)}`}
                          {entry.description && ` · ${entry.description}`}
                        </Box>
                      </Box>
                    </ButtonBase>
                    {section.label === "Favorites" && (
                      <>
                        <IconButton
                          size="small"
                          aria-label={`${t("Move up")} · ${t(item.label)}`}
                          disabled={index === 0}
                          onClick={() => onMove(item.href, -1)}
                        >
                          <ArrowUp size={16} />
                        </IconButton>
                        <IconButton
                          size="small"
                          aria-label={`${t("Move down")} · ${t(item.label)}`}
                          disabled={index === favorites.length - 1}
                          onClick={() => onMove(item.href, 1)}
                        >
                          <ArrowDown size={16} />
                        </IconButton>
                      </>
                    )}
                    {navigation.byPath.has(item.href) && (
                      <Tooltip
                        title={t(pinned ? "Remove favorite" : "Add favorite")}
                      >
                        <IconButton
                          size="small"
                          aria-label={`${t("Favorite")} · ${t(item.label)}`}
                          aria-pressed={pinned}
                          onClick={() => onPin(item.href)}
                          sx={{
                            mr: 0.25,
                            width: 34,
                            height: 36,
                            color: pinned
                              ? "var(--brand-green)"
                              : "var(--brand-muted)",
                          }}
                        >
                          <Star
                            size={17}
                            fill={pinned ? "currentColor" : "none"}
                          />
                        </IconButton>
                      </Tooltip>
                    )}
                  </Box>
                );
              })}
            </Box>
          ))}
      </Box>
      <Box
        id={`${id}-hint`}
        sx={{
          display: "flex",
          gap: 1.5,
          flexWrap: "wrap",
          px: 1.75,
          py: 1.25,
          color: "var(--brand-muted)",
          fontSize: ".75rem",
          borderTop: "1px solid var(--brand-border)",
        }}
      >
        <Box component="span">↑ ↓ {t("Select")}</Box>
        <Box
          component="span"
          sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}
        >
          <CornerDownLeft size={13} aria-hidden />
          {t("Open")}
        </Box>
        <Box component="span">Esc {t("Close")}</Box>
      </Box>
    </Dialog>
  );
}
