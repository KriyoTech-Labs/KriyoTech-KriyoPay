"use client";

import { useId, useState, type MouseEvent, type ReactNode } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, Search, Star, Clock3 } from "lucide-react";
import {
  Box,
  ButtonBase,
  Chip,
  Collapse,
  IconButton,
  Popover,
  Tooltip,
} from "@mui/material";
import { NavItem } from "@/mantis/layout/nav-item";
import { AppLink } from "@/components/product-ui";
import { useLanguage } from "@/components/language-provider";
import {
  canonicalNavigationPath,
  type NavigationEntry,
  type NavigationItem,
  type NavigationSummary,
  type WorkspaceNavigation,
} from "@/lib/workspace-navigation";

export const sidebarSurface = {
  "--rail-base": "var(--brand-surface)",
  "--rail-text": "var(--brand-text)",
  "--rail-muted": "var(--brand-muted)",
  "--rail-line": "var(--brand-border)",
  "--rail-hover": "var(--brand-subtle)",
  "--rail-active": "var(--brand-selected)",
  bgcolor: "var(--rail-base)",
  color: "var(--rail-text)",
  "& :focus-visible, & .Mui-focusVisible": {
    outline: "2px solid var(--brand-green)",
    outlineOffset: -2,
  },
  "@media (prefers-reduced-motion: reduce)": {
    "& *, & *::before, & *::after": {
      transitionDuration: "0ms !important",
      animationDuration: "0ms !important",
    },
  },
};

export const sidebarControl = {
  color: "var(--rail-muted)",
  borderRadius: 1.5,
  "&:hover": { color: "var(--rail-text)", bgcolor: "var(--rail-hover)" },
};

const sectionTitle = {
  color: "var(--rail-muted)",
  px: 1,
  mb: 0.375,
  mt: 1.75,
  fontFamily: "var(--font-industrial)",
  fontSize: ".6875rem",
  fontWeight: 700,
  lineHeight: "20px",
  textTransform: "uppercase",
  letterSpacing: ".075em",
};

type Props = {
  navigation: WorkspaceNavigation;
  active?: NavigationEntry;
  pathname: string;
  collapsed: boolean;
  mobile?: boolean;
  favorites: NavigationEntry[];
  recent: NavigationEntry[];
  groups: Record<string, boolean>;
  summary: NavigationSummary | null;
  onGroupChange: (path: string, open: boolean) => void;
  onSearch: () => void;
  onNavigate?: () => void;
};

export function WorkspaceSidebar({
  navigation,
  active,
  pathname,
  collapsed,
  mobile = false,
  favorites,
  recent,
  groups,
  summary,
  onGroupChange,
  onSearch,
  onNavigate,
}: Props) {
  const { t } = useLanguage();
  const router = useRouter();
  const id = useId();
  const [popup, setPopup] = useState<{
    anchor: HTMLElement;
    label: string;
    items: NavigationItem[];
    path: string;
  } | null>(null);
  const [activeOverride, setActiveOverride] = useState<{
    pathname: string;
    href: string;
    open: boolean;
  }>();
  const openPopup = (
    event: MouseEvent<HTMLElement>,
    label: string,
    items: NavigationItem[],
  ) => {
    setPopup({ anchor: event.currentTarget, label, items, path: pathname });
  };
  const visiblePopup = popup?.path === pathname ? popup : null;
  function navigate() {
    setPopup(null);
    onNavigate?.();
  }

  function pageLink(
    item: NavigationItem,
    rail = false,
    nested = false,
    autoFocus = false,
    showCurrent = true,
  ) {
    const selected = showCurrent && active?.item.href === item.href;
    const parent = showCurrent && active?.parent?.href === item.href;
    const Icon = item.icon;
    const iconSize = nested ? 16 : 18;
    const count = item.count && summary?.[item.count];
    return (
      <Tooltip title={rail ? t(item.label) : ""} placement="right">
        <NavItem
          component={AppLink}
          href={item.href}
          prefetch={false}
          selected={selected}
          aria-label={rail || count ? t(item.label) : undefined}
          aria-description={
            typeof count === "number" && count > 0 ? String(count) : undefined
          }
          aria-current={
            selected
              ? canonicalNavigationPath(pathname) === item.href
                ? "page"
                : "location"
              : rail && parent
                ? "location"
                : undefined
          }
          autoFocus={autoFocus}
          onClick={navigate}
          onMouseEnter={() => router.prefetch(item.href)}
          onFocus={() => router.prefetch(item.href)}
          sx={{
            flex: 1,
            position: "relative",
            minWidth: 0,
            minHeight: mobile ? 44 : 36,
            px: rail ? 0.5 : 1,
            py: 0.5,
            gap: 1,
            borderRadius: 1.25,
            justifyContent: rail ? "center" : "flex-start",
            color: selected
              ? "var(--brand-green)"
              : nested && !parent
                ? "var(--rail-muted)"
                : "var(--rail-text)",
            bgcolor: parent ? "action.hover" : undefined,
          }}
        >
          {item.iconSrc ? (
            <Image
              src={item.iconSrc}
              alt=""
              width={iconSize}
              height={iconSize}
              style={{ flexShrink: 0 }}
            />
          ) : (
            <Icon
              size={iconSize}
              strokeWidth={selected ? 2.1 : 1.75}
              aria-hidden
              style={{ flexShrink: 0 }}
            />
          )}
          {!rail && (
            <Box
              component="span"
              sx={{
                flex: 1,
                fontSize: ".8125rem",
                lineHeight: 1.3,
                fontWeight: selected || parent ? 700 : 550,
                overflowWrap: "anywhere",
              }}
            >
              {t(item.label)}
            </Box>
          )}
          {!rail && typeof count === "number" && count > 0 && (
            <Chip
              size="small"
              label={count > 99 ? "99+" : count}
              aria-label={String(count)}
              sx={{
                height: 19,
                fontSize: ".6875rem",
                fontWeight: 700,
                color: item.alert ? "error.dark" : "var(--rail-text)",
                bgcolor: item.alert ? "#F7E6DF" : "var(--rail-active)",
                "& .MuiChip-label": { px: 0.75 },
              }}
            />
          )}
        </NavItem>
      </Tooltip>
    );
  }

  function moduleRow(item: NavigationItem) {
    const children = item.children;
    const activeGroup =
      active?.parent?.href === item.href || active?.item.href === item.href;
    const override =
      activeOverride?.pathname === pathname && activeOverride.href === item.href
        ? activeOverride.open
        : undefined;
    const open =
      children &&
      (activeGroup ? (override ?? true) : groups[item.href] === true);
    const childId = `${id}-${item.href.replace(/\W/g, "-")}`;
    return (
      <Box key={item.href}>
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            mb: 0.25,
            position: "relative",
          }}
        >
          {pageLink(item, collapsed)}
          {children && (
            <Tooltip
              title={t("{value1} {value2} sub-features", {
                value1: t(open && !collapsed ? "Close" : "Open"),
                value2: t(item.label),
              })}
            >
              <IconButton
                aria-label={t("{value1} {value2} sub-features", {
                  value1: t(open && !collapsed ? "Close" : "Open"),
                  value2: t(item.label),
                })}
                aria-haspopup={collapsed ? "dialog" : undefined}
                aria-expanded={
                  collapsed
                    ? visiblePopup?.anchor.id === childId
                    : Boolean(open)
                }
                aria-controls={
                  collapsed
                    ? visiblePopup?.anchor.id === childId
                      ? `${id}-panel`
                      : undefined
                    : childId
                }
                id={collapsed ? childId : undefined}
                onClick={(event) => {
                  if (collapsed) openPopup(event, item.label, children);
                  else {
                    if (activeGroup)
                      setActiveOverride({
                        pathname,
                        href: item.href,
                        open: !open,
                      });
                    onGroupChange(item.href, !open);
                  }
                }}
                sx={{
                  ...sidebarControl,
                  width: collapsed ? 24 : 32,
                  height: mobile ? 44 : 36,
                }}
              >
                {collapsed ? (
                  <ChevronRight size={13} />
                ) : (
                  <ChevronDown
                    size={15}
                    style={{
                      transform: open ? undefined : "rotate(-90deg)",
                      transition: "transform 150ms",
                    }}
                  />
                )}
              </IconButton>
            </Tooltip>
          )}
        </Box>
        {!collapsed && children && (
          <Collapse id={childId} in={Boolean(open)} timeout={150} unmountOnExit>
            <Box
              sx={{
                ml: 1.5,
                pl: 0.75,
                mb: 0.5,
                borderLeft: "1px solid var(--rail-line)",
              }}
            >
              {children.map((child) => (
                <Box key={child.href}>{pageLink(child, false, true)}</Box>
              ))}
            </Box>
          </Collapse>
        )}
      </Box>
    );
  }

  function shortcut(
    label: string,
    icon: ReactNode,
    onClick: (event: MouseEvent<HTMLButtonElement>) => void,
    hint?: ReactNode,
  ) {
    return (
      <Tooltip title={collapsed ? t(label) : ""} placement="right">
        <ButtonBase
          onClick={onClick}
          aria-label={t(label)}
          aria-haspopup="dialog"
          sx={{
            ...sidebarControl,
            minHeight: mobile ? 44 : 36,
            width: "100%",
            justifyContent: collapsed ? "center" : "flex-start",
            gap: 1,
            px: 0.875,
            color: "var(--rail-text)",
            fontSize: ".8125rem",
            fontWeight: 600,
          }}
        >
          {icon}
          {!collapsed && (
            <>
              <Box component="span" sx={{ flex: 1, textAlign: "left" }}>
                {t(label)}
              </Box>
              {hint}
            </>
          )}
        </ButtonBase>
      </Tooltip>
    );
  }

  return (
    <>
      {mobile && (
        <Box sx={{ flexShrink: 0, pb: 0.75 }}>
          <Box
            sx={{
              border: "1px solid var(--rail-line)",
              bgcolor: "var(--brand-surface)",
              borderRadius: 1.5,
            }}
          >
            {shortcut(
              "Find a page",
              <Search size={17} aria-hidden />,
              onSearch,
              !mobile && (
                <Box
                  component="kbd"
                  sx={{ color: "var(--rail-muted)", fontSize: ".6875rem" }}
                >
                  Ctrl/⌘ K
                </Box>
              ),
            )}
          </Box>
        </Box>
      )}
      <Box
        component="nav"
        aria-label={t("Workspace navigation")}
        sx={{
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
          overflowX: "hidden",
          pb: 1,
          scrollbarWidth: "thin",
        }}
      >
        {(favorites.length > 0 || recent.length > 0) && (
          <Box
            component="section"
            aria-label={t("Quick access")}
            sx={{ pb: 0.5, borderBottom: "1px solid var(--rail-line)" }}
          >
            {!collapsed && (
              <Box component="h2" sx={sectionTitle}>
                {t("Quick access")}
              </Box>
            )}
            {favorites.length > 0 &&
              shortcut(
                "Favorites",
                <Star size={16} aria-hidden />,
                (event) =>
                  openPopup(
                    event,
                    "Favorites",
                    favorites.map((entry) => entry.item),
                  ),
                <ChevronRight size={14} aria-hidden />,
              )}
            {recent.length > 0 &&
              shortcut(
                "Recent pages",
                <Clock3 size={16} aria-hidden />,
                (event) =>
                  openPopup(
                    event,
                    "Recent pages",
                    recent.map((entry) => entry.item),
                  ),
                <ChevronRight size={14} aria-hidden />,
              )}
          </Box>
        )}
        {navigation.groups.map((group, index) => (
          <Box
            component="section"
            key={group.title}
            aria-label={t(group.title)}
            sx={
              collapsed && index > 0
                ? {
                    mt: 0.75,
                    pt: 0.75,
                    borderTop: "1px solid var(--rail-line)",
                  }
                : undefined
            }
          >
            {!collapsed && (
              <Box component="h2" sx={sectionTitle}>
                {t(group.title)}
              </Box>
            )}
            {group.items.map(moduleRow)}
          </Box>
        ))}
      </Box>
      <Popover
        open={Boolean(visiblePopup)}
        anchorEl={visiblePopup?.anchor}
        onClose={() => setPopup(null)}
        anchorOrigin={{
          vertical: "top",
          horizontal: collapsed ? "right" : "left",
        }}
        transformOrigin={{
          vertical: collapsed ? "top" : "bottom",
          horizontal: "left",
        }}
        transitionDuration={0}
        slotProps={{
          paper: {
            id: `${id}-panel`,
            role: "dialog",
            "aria-label": visiblePopup ? t(visiblePopup.label) : undefined,
            sx: {
              ...sidebarSurface,
              p: 0.75,
              ml: collapsed ? 0.75 : 0,
              minWidth: 210,
              maxWidth: "calc(100vw - 32px)",
              maxHeight: "min(420px, calc(100dvh - 32px))",
              border: "1px solid var(--rail-line)",
              borderRadius: 2,
            },
          },
        }}
      >
        {visiblePopup && (
          <>
            <Box component="h2" sx={{ ...sectionTitle, mt: 0.25 }}>
              {t(visiblePopup.label)}
            </Box>
            {visiblePopup.items
              .filter((item) => navigation.byPath.has(item.href))
              .map((item, index) => (
                <Box key={item.href}>
                  {pageLink(item, false, false, index === 0, false)}
                </Box>
              ))}
          </>
        )}
      </Popover>
    </>
  );
}
