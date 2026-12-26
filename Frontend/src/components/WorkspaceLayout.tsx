"use client";

import {
  useEffect,
  useId,
  useState,
  useCallback,
  useMemo,
  type MouseEvent,
  type ReactNode,
} from "react";
import Image from "next/image";
import NextLink from "next/link";
import dynamic from "next/dynamic";
import { useMediaQuery } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { DashboardAppBar, MiniDrawer } from "@/mantis/layout/dashboard";
import { NavItem } from "@/mantis/layout/nav-item";
import {
  AppBar,
  Toolbar,
  Drawer,
  Avatar,
  ButtonBase,
  IconButton,
  Tooltip,
  Menu as MuiMenu,
  MenuList,
  MenuItem,
  Box,
  Chip,
  Collapse,
  Popover,
  Divider,
  ListItemIcon,
  Typography,
  Select,
  InputLabel,
} from "@mui/material";
import {
  Ellipsis,
  ExternalLink,
  LogOut,
  Menu as MenuIcon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings2,
  X,
  ChevronDown,
  ChevronRight,
  Star,
  Clock3,
} from "lucide-react";
import { ApprovalCenter } from "@/components/approval-center";
import { BranchSwitcher } from "@/components/branch-switcher";
import { ChatbotLauncher } from "@/components/chatbot-launcher";
import { useTheme as useWhiteLabelTheme } from "@/components/WhiteLabelThemeProvider";
import { LanguagePicker } from "@/components/language-picker";
import { useLanguage } from "@/components/language-provider";
import { NotificationBell } from "@/components/notification-bell";
import { ProductBreadcrumbs } from "@/components/product-breadcrumbs";
import { NavbarButton, navbarControl } from "@/components/navbar-button";
import {
  canUseChatbot,
  canShowNavigation,
  chatbotPath,
  type NavigationAccess,
} from "@/lib/navigation-access";
import type {
  NavigationEntry,
  NavigationItem,
  NavigationSummary,
  WorkspaceNavigation,
} from "@/lib/workspace-navigation";
import {
  workspaceNavigation,
  matchNavigation,
  quickCreateEntries,
  canonicalNavigationPath,
} from "@/lib/workspace-navigation";
import { useNavigationPreferences } from "@/hooks/use-navigation-preferences";
import { productName } from "@/lib/product-brand";
import { publicIdentityPath } from "@/features/auth/identity";
import { WorkspaceAccessContext } from "@/components/workspace-access-context";
import { BreadcrumbRecordContext } from "@/components/product-breadcrumbs";
import { usePathname, useRouter } from "next/navigation";
import { Fragment, useRef } from "react";
import { ShieldCheck } from "lucide-react";
import {
  accessToken,
  activeBranchId,
  apiFetch,
  signOut,
  workspaceKey,
} from "@/lib/api";
import { canOpenWorkspacePage } from "@/lib/navigation-access";
import { authStorage } from "@/lib/partner";
import { translateLabel } from "@/components/language-provider";
import { WorkspaceLoading } from "@/components/workspace-loading";
import { UiBox, AppLink } from "@/components/product-ui";
import AuthBackground from "@/mantis/layout/auth-background";

const CommandPalette = dynamic(
  () => import("@/components/workspace-command-palette"),
);

type WorkspaceChoice = {
  tenant: string;
  workspace_key: string;
  role: string;
};

export type WorkspaceProfile = NavigationAccess & {
  id: string;
  email: string;
  name: string;
  tenant: string;
  workspace_key: string;
};

const sidebarSurface = {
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

const sidebarControl = {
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

function pageLink(
  item: NavigationItem,
  rail = false,
  nested = false,
  autoFocus = false,
  showCurrent = true,
  props: {
    active?: NavigationEntry;
    pathname: string;
    t: (s: string) => string;
    router: ReturnType<typeof useRouter>;
    summary: NavigationSummary | null;
    collapsed: boolean;
    mobile: boolean;
    navigate: () => void;
  },
) {
  const { active, pathname, t, router, summary, collapsed, mobile, navigate } =
    props;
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

export function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const { t } = useLanguage();
  const pathname = usePathname() || "/";
  const isCrm = pathname === "/crm" || pathname.startsWith("/crm/");
  const [profile, setProfile] = useState<WorkspaceProfile | null>(null);
  const [accessError, setAccessError] = useState("");
  const [workspaces, setWorkspaces] = useState<WorkspaceChoice[]>([]);
  const [summary, setSummary] = useState<NavigationSummary | null>(null);
  const [savedWorkspaceKey, setSavedWorkspaceKey] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [workspaceAnchor, setWorkspaceAnchor] = useState<HTMLElement | null>(
    null,
  );
  const [branchLabel, setBranchLabel] = useState("");
  const workspaceMenuId = useId();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [breadcrumbRecord, setBreadcrumbRecord] = useState<{
    path: string;
    name: string;
  } | null>(null);
  const router = useRouter();
  const desktop = useMediaQuery((theme) => theme.breakpoints.up("lg"));
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [financeBranch, setFinanceBranch] = useState(activeBranchId);
  const [quickAnchor, setQuickAnchor] = useState<HTMLElement | null>(null);
  const [overflowAnchor, setOverflowAnchor] = useState<HTMLElement | null>(
    null,
  );
  const [profileAnchor, setProfileAnchor] = useState<HTMLElement | null>(null);
  const profileMenuId = useId();
  const { theme: whiteLabelTheme } = useWhiteLabelTheme();
  const compact = useMediaQuery((whiteLabelTheme) =>
    whiteLabelTheme.breakpoints.down("md"),
  );
  const [workspaceSidebarCollapsed, setWorkspaceSidebarCollapsed] = useState(false);
  const [crmSidebarCollapsed, setCrmSidebarCollapsed] = useState(true);
  const sidebarCollapsed = isCrm ? crmSidebarCollapsed : workspaceSidebarCollapsed;
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    const refresh = () => setFinanceBranch(activeBranchId());
    window.addEventListener("kriyopay:branch-change", refresh);
    return () => window.removeEventListener("kriyopay:branch-change", refresh);
  }, []);

  const hidden =
    publicIdentityPath(pathname) ||
    pathname === "/integrations/gmail/callback" ||
    pathname.startsWith("/admin-console");

  useEffect(() => {
    setSavedWorkspaceKey(workspaceKey());
    if (hidden || !accessToken()) return;
    apiFetch("/auth/workspaces")
      .then(async (workspacesResponse) => {
        if (workspacesResponse.ok)
          setWorkspaces(await workspacesResponse.json());
      })
      .catch(() => {});
  }, [hidden]);

  useEffect(() => {
    if (hidden || !accessToken()) {
      setProfile(null);
      return;
    }
    let active = true;
    let loaded = false;
    let loading = false;
    let lastSummary = 0;
    const refreshAccess = async () => {
      if (loading) return;
      loading = true;
      try {
        const response = await apiFetch("/auth/me");
        const next = response.ok
          ? ((await response.json()) as WorkspaceProfile)
          : null;
        if (!active) return;
        setProfile(next);
        loaded = true;
        setAccessError(
          response.ok
            ? ""
            : "Your workspace access is unavailable. Contact your company administrator.",
        );
        if (
          activeBranchId() ||
          !canOpenWorkspacePage("/invoices", next) ||
          next?.branch_scope_enabled
        ) {
          setSummary(null);
          lastSummary = 0;
        } else if (Date.now() - lastSummary > 60000) {
          lastSummary = Date.now();
          const counts = await apiFetch("/dashboard/summary?compact=1");
          if (counts.ok) {
            const data = (await counts.json()) as NavigationSummary;
            if (active && !activeBranchId()) setSummary(data);
          }
        }
      } catch {
        if (active && !loaded)
          setAccessError(
            "Could not confirm workspace access. Check your connection and try again.",
          );
      } finally {
        loading = false;
      }
    };
    void refreshAccess();
    const whenVisible = () => {
      if (!document.hidden) void refreshAccess();
    };
    window.addEventListener("focus", refreshAccess);
    window.addEventListener("kriyopay:access-check", refreshAccess);
    window.addEventListener("kriyopay:branch-change", refreshAccess);
    document.addEventListener("visibilitychange", whenVisible);
    const timer = window.setInterval(() => {
      if (!document.hidden) void refreshAccess();
    }, 30000);
    return () => {
      active = false;
      window.removeEventListener("focus", refreshAccess);
      window.removeEventListener("kriyopay:access-check", refreshAccess);
      window.removeEventListener("kriyopay:branch-change", refreshAccess);
      document.removeEventListener("visibilitychange", whenVisible);
      window.clearInterval(timer);
    };
  }, [hidden]);

  useEffect(() => {
    setMenuOpen(false);
    setPaletteOpen(false);
    setWorkspaceAnchor(null);
    setQuickAnchor(null);
    setOverflowAnchor(null);
    setProfileAnchor(null);
  }, [pathname]);
  useEffect(() => {
    if (desktop) {
      setMenuOpen(false);
      setWorkspaceAnchor(null);
      setQuickAnchor(null);
      setOverflowAnchor(null);
      setProfileAnchor(null);
    }
  }, [desktop]);

  useEffect(() => {
    if (hidden || !profile) return;
    const onKey = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !event.repeat &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hidden, profile]);

  useEffect(() => {
    const syncWorkspace = (event: StorageEvent) => {
      if (
        !hidden &&
        event.key === "kriyopay_workspace" &&
        (event.newValue || "") !== savedWorkspaceKey
      ) {
        if (!accessToken()) window.location.replace("/login");
        else window.location.reload();
      }
    };
    window.addEventListener("storage", syncWorkspace);
    return () => window.removeEventListener("storage", syncWorkspace);
  }, [hidden, savedWorkspaceKey]);

  function logout() {
    void signOut();
  }

  function switchWorkspace(key: string) {
    const next = workspaces.find(
      (workspace) => workspace.workspace_key === key,
    );
    if (!next || key === (profile?.workspace_key || workspaceKey())) return;
    authStorage.removeItem("kriyopay_branch");
    authStorage.setItem("kriyopay_workspace", key);
    window.location.replace(next.role === "DRIVER" ? "/fleet/driver" : "/");
  }

  function toggleSidebar() {
    const setCollapsed = isCrm ? setCrmSidebarCollapsed : setWorkspaceSidebarCollapsed;
    setCollapsed((collapsed) => !collapsed);
  }

  function toggleDrawer() {
    setDrawerOpen((open) => !open);
  }

  function closeMenus() {
    setQuickAnchor(null);
    setOverflowAnchor(null);
    setProfileAnchor(null);
  }

  useEffect(() => {
    closeMenus();
  }, [pathname, compact]);

  const navigation = useMemo(() => workspaceNavigation(profile), [profile]);
  const pageAllowed = Boolean(
    profile && canOpenWorkspacePage(pathname, profile),
  );
  const active = pageAllowed
    ? matchNavigation(pathname, navigation)
    : undefined;
  const scope = profile
    ? JSON.stringify([profile.id, profile.workspace_key])
    : "";
  const recordName =
    breadcrumbRecord?.path === pathname && pageAllowed
      ? breadcrumbRecord.name
      : undefined;
  const breadcrumbs = useMemo(
    () => ({ navigation, active, recordName }),
    [navigation, active, recordName],
  );

  useEffect(() => {
    setRecentSearches([]);
  }, [scope, financeBranch]);
  const {
    preferences,
    toggleCollapsed,
    setGroup,
    toggleFavorite,
    moveFavorite,
  } = useNavigationPreferences(scope, active?.item.href);
  const favoriteEntries = useMemo(
    () =>
      preferences.favorites.flatMap(
        (path) => navigation.byPath.get(path) ?? [],
      ),
    [preferences.favorites, navigation],
  );
  const recentEntries = useMemo(
    () =>
      preferences.recent.flatMap((path) => navigation.byPath.get(path) ?? []),
    [preferences.recent, navigation],
  );
  const openSearch = useCallback(() => setPaletteOpen(true), []);
  const closeNavigation = useCallback(() => setDrawerOpen(false), []);
  const actions = useMemo(
    () => quickCreateEntries(navigation, profile),
    [navigation, profile],
  );
  const sidebarProps = {
    navigation,
    active,
    pathname,
    favorites: favoriteEntries,
    recent: recentEntries,
    groups: preferences.groups,
    summary: financeBranch ? null : summary,
    onGroupChange: setGroup,
    onSearch: openSearch,
  };

  const userName =
    profile?.name || profile?.email?.split("@")[0] || t("Workspace member");
  const initials =
    userName
      .split(/[\s@._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word[0].toUpperCase())
      .join("") || "KC";
  const role = profile?.role
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
  const showApprovals = breadcrumbs.navigation.byPath.has("/approvals");
  const showIntelligence =
    pathname !== chatbotPath && canShowNavigation(chatbotPath, profile);
  const support =
    whiteLabelTheme.supportEmail &&
    /^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(whiteLabelTheme.supportEmail)
      ? whiteLabelTheme.supportEmail
      : "";
  const orderedActions = [...actions].sort(
    (a, b) =>
      Number(b.category === breadcrumbs.active?.category) -
      Number(a.category === breadcrumbs.active?.category),
  );
  const actionGroups = [
    ...new Set(orderedActions.map((action) => action.category)),
  ];

  // Hooks for sidebar helper functions (must be before early return)
  const idRef = useRef(useId());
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

  if (hidden) return <>{children}</>;

  const workspaceName = profile?.tenant || "Your workspace";
  const selectedWorkspaceKey = profile?.workspace_key || savedWorkspaceKey;
  const workspaceInitials = workspaceName
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join("");
  const home = profile?.role === "DRIVER" ? "/fleet/driver" : "/";

  const workspaceAvatar = (
    <Avatar
      aria-hidden
      sx={{
        width: 34,
        height: 34,
        flexShrink: 0,
        borderRadius: 1.5,
        bgcolor: "var(--brand-cream)",
        color: "var(--brand-text)",
        fontFamily: "var(--font-industrial)",
        fontSize: ".875rem",
        fontWeight: 700,
      }}
    >
      {workspaceInitials}
    </Avatar>
  );

  function workspaceCard(collapsed: boolean) {
    const canSwitch = workspaces.length > 1;
    const style = {
      display: "flex",
      alignItems: "center",
      justifyContent: collapsed ? "center" : "flex-start",
      width: "100%",
      minHeight: 44,
      gap: 0.875,
      p: 0.5,
      minWidth: 0,
      borderRadius: 1.5,
      textAlign: "left",
      bgcolor: collapsed ? undefined : "var(--brand-surface)",
      border: "1px solid var(--rail-line)",
    } as const;
    const content = (
      <>
        {workspaceAvatar}
        {!collapsed && (
          <UiBox component="span" sx={{ flex: 1, minWidth: 0 }}>
            <UiBox
              component="strong"
              className="block truncate"
              sx={{ fontSize: ".8125rem" }}
            >
              {workspaceName}
            </UiBox>
            <UiBox
              component="span"
              className="block truncate"
              sx={{ color: "var(--rail-muted)", fontSize: ".6875rem" }}
            >
              {branchLabel || t("Current workspace")}
            </UiBox>
          </UiBox>
        )}
        {!collapsed && canSwitch && <ChevronDown size={15} aria-hidden />}
      </>
    );
    return canSwitch ? (
      <Tooltip title={workspaceName} placement={collapsed ? "right" : "top"}>
        <ButtonBase
          id={`${workspaceMenuId}-button`}
          sx={{ ...style, "&:hover": { bgcolor: "var(--rail-hover)" } }}
          aria-label={t("Switch workspace")}
          aria-haspopup="menu"
          aria-expanded={Boolean(workspaceAnchor)}
          aria-controls={workspaceAnchor ? workspaceMenuId : undefined}
          onClick={(event) => setWorkspaceAnchor(event.currentTarget)}
        >
          {content}
        </ButtonBase>
      </Tooltip>
    ) : (
      <UiBox title={workspaceName} sx={style}>
        {content}
      </UiBox>
    );
  }

  const wordmark = (
    <UiBox sx={{ display: "flex", alignItems: "center", minWidth: 0, gap: 1 }}>
      <Image
        src="/kriyotech-monogram-ivory.jpg"
        alt=""
        width={36}
        height={36}
        className="shrink-0 rounded-md"
        priority
      />
      <UiBox sx={{ minWidth: 0 }}>
        <UiBox
          component="strong"
          sx={{
            display: "block",
            fontFamily: "var(--font-display)",
            fontSize: "1.0625rem",
            lineHeight: 1.15,
          }}
        >
          {productName}
        </UiBox>
        <UiBox
          sx={{
            color: "var(--rail-muted)",
            fontSize: ".6875rem",
            lineHeight: 1.35,
          }}
        >
          ERP
        </UiBox>
      </UiBox>
    </UiBox>
  );
  const sidebarWidth = sidebarCollapsed
    ? "var(--sidebar-collapsed-width)"
    : "var(--sidebar-width)";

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
      (activeGroup
        ? (override ?? true)
        : preferences.groups[item.href] === true);
    const childId = `${idRef.current}-${item.href.replace(/\W/g, "-")}`;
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
          {pageLink(item, sidebarCollapsed, false, false, true, {
            active,
            pathname,
            t,
            router,
            summary: financeBranch ? null : summary,
            collapsed: sidebarCollapsed,
            mobile: false,
            navigate,
          })}
          {children && (
            <Tooltip
              title={t("{value1} {value2} sub-features", {
                value1: t(open && !sidebarCollapsed ? "Close" : "Open"),
                value2: t(item.label),
              })}
            >
              <IconButton
                aria-label={t("{value1} {value2} sub-features", {
                  value1: t(open && !sidebarCollapsed ? "Close" : "Open"),
                  value2: t(item.label),
                })}
                aria-haspopup={sidebarCollapsed ? "dialog" : undefined}
                aria-expanded={
                  sidebarCollapsed
                    ? visiblePopup?.anchor.id === childId
                    : Boolean(open)
                }
                aria-controls={
                  sidebarCollapsed
                    ? visiblePopup?.anchor.id === childId
                      ? `${idRef.current}-panel`
                      : undefined
                    : childId
                }
                id={sidebarCollapsed ? childId : undefined}
                onClick={(event) => {
                  if (sidebarCollapsed) openPopup(event, item.label, children);
                  else {
                    if (activeGroup)
                      setActiveOverride({
                        pathname,
                        href: item.href,
                        open: !open,
                      });
                    setGroup(item.href, !open);
                  }
                }}
                sx={{
                  ...sidebarControl,
                  width: sidebarCollapsed ? 24 : 32,
                  height: 36,
                }}
              >
                {sidebarCollapsed ? (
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
        {!sidebarCollapsed && children && (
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
                <Box key={child.href}>
                  {pageLink(child, false, true, false, true, {
                    active,
                    pathname,
                    t,
                    router,
                    summary: financeBranch ? null : summary,
                    collapsed: sidebarCollapsed,
                    mobile: false,
                    navigate,
                  })}
                </Box>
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
      <Tooltip title={sidebarCollapsed ? t(label) : ""} placement="right">
        <ButtonBase
          onClick={onClick}
          aria-label={t(label)}
          aria-haspopup="dialog"
          sx={{
            ...sidebarControl,
            minHeight: 36,
            width: "100%",
            justifyContent: sidebarCollapsed ? "center" : "flex-start",
            gap: 1,
            px: 0.875,
            color: "var(--rail-text)",
            fontSize: ".8125rem",
            fontWeight: 600,
          }}
        >
          {icon}
          {!sidebarCollapsed && (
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
    <WorkspaceAccessContext.Provider value={profile}>
      <BreadcrumbRecordContext.Provider value={setBreadcrumbRecord}>
        <AuthBackground />
        <UiBox
          sx={{
            "--workspace-navbar-height": { xs: "56px", md: "64px" },
            pl: { lg: sidebarWidth },
          }}
          className="workspace-shell min-h-screen transition-[padding] duration-200 motion-reduce:transition-none"
        >
          <a className="workspace-skip-link" href="#workspace-content">
            {t("Skip to workspace content")}
          </a>

          {/* Permanent sidebar for desktop */}
          <MiniDrawer
            variant="permanent"
            expanded={!sidebarCollapsed}
            railWidth={sidebarWidth}
            sx={{
              display: { xs: "none", lg: "block" },
              "& .MuiDrawer-paper": {
                ...sidebarSurface,
                pt: 1.5,
                pb: 0.5,
                px: sidebarCollapsed ? 0.75 : 1.5,
              },
            }}
          >
            <UiBox sx={{ flexShrink: 0, mb: 1.5 }}>
              <UiBox
                sx={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: sidebarCollapsed ? "center" : "space-between",
                  gap: 1,
                  minHeight: 48,
                  mb: 1.5,
                  pl: sidebarCollapsed ? 0 : 0.5,
                }}
              >
                <AppLink
                  href={home}
                  aria-label={t("KriyoConnect overview")}
                  className="block min-w-0 rounded-md"
                >
                  {sidebarCollapsed ? (
                    <UiBox
                      sx={{
                        width: 40,
                        height: 40,
                        borderRadius: 1.5,
                        overflow: "hidden",
                      }}
                    >
                      <Image
                        src="/kriyo-tech-monogram-ivory.jpg"
                        alt="KriyoTech"
                        width={40}
                        height={40}
                        className="block"
                      />
                    </UiBox>
                  ) : (
                    wordmark
                  )}
                </AppLink>
              </UiBox>
              {desktop && workspaceCard(sidebarCollapsed)}
            </UiBox>
            {desktop && (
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
                {(favoriteEntries.length > 0 || recentEntries.length > 0) && (
                  <Box
                    component="section"
                    aria-label={t("Quick access")}
                    sx={{ pb: 0.5, borderBottom: "1px solid var(--rail-line)" }}
                  >
                    {!sidebarCollapsed && (
                      <Box component="h2" sx={sectionTitle}>
                        {t("Quick access")}
                      </Box>
                    )}
                    {favoriteEntries.length > 0 &&
                      shortcut(
                        "Favorites",
                        <Star size={16} aria-hidden />,
                        (event) =>
                          openPopup(
                            event,
                            "Favorites",
                            favoriteEntries.map((entry) => entry.item),
                          ),
                        <ChevronRight size={14} aria-hidden />,
                      )}
                    {recentEntries.length > 0 &&
                      shortcut(
                        "Recent pages",
                        <Clock3 size={16} aria-hidden />,
                        (event) =>
                          openPopup(
                            event,
                            "Recent pages",
                            recentEntries.map((entry) => entry.item),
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
                      sidebarCollapsed && index > 0
                        ? {
                            mt: 0.75,
                            pt: 0.75,
                            borderTop: "1px solid var(--rail-line)",
                          }
                        : undefined
                    }
                  >
                    {!sidebarCollapsed && (
                      <Box component="h2" sx={sectionTitle}>
                        {t(group.title)}
                      </Box>
                    )}
                    {group.items.map(moduleRow)}
                  </Box>
                ))}
              </Box>
            )}
          </MiniDrawer>

          {/* Mobile drawer */}
          <Drawer
            open={drawerOpen && !desktop}
            onClose={closeNavigation}
            anchor="left"
            transitionDuration={reducedMotion ? 0 : 180}
            sx={{ display: { lg: "none" } }}
            slotProps={{
              paper: {
                role: "dialog",
                "aria-label": t("Mobile workspace menu"),
                "aria-modal": true,
                sx: {
                  ...sidebarSurface,
                  width: "min(88vw, 320px)",
                  p: 1.5,
                  overflow: "hidden",
                },
              },
            }}
          >
            <Box
              id="mobile-workspace-menu"
              aria-label={t("Mobile workspace menu")}
              sx={{
                display: "flex",
                flexDirection: "column",
                flex: 1,
                minHeight: 0,
              }}
            >
              <Box className="mb-3 flex shrink-0 items-center justify-between gap-3">
                <AppLink
                  href={home}
                  aria-label={t("KriyoConnect overview")}
                  onClick={closeNavigation}
                  className="block min-w-0 rounded-md"
                >
                  {wordmark}
                </AppLink>
                <IconButton
                  type="button"
                  aria-label={t("Close navigation menu")}
                  onClick={closeNavigation}
                  sx={{
                    ...sidebarControl,
                    width: 40,
                    height: 40,
                    border: "1px solid var(--rail-line)",
                  }}
                >
                  <X size={19} />
                </IconButton>
              </Box>
              <Box className="mb-3 shrink-0">
                {!desktop && workspaceCard(false)}
              </Box>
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
                {(favoriteEntries.length > 0 || recentEntries.length > 0) && (
                  <Box
                    component="section"
                    aria-label={t("Quick access")}
                    sx={{ pb: 0.5, borderBottom: "1px solid var(--rail-line)" }}
                  >
                    {!sidebarCollapsed && (
                      <Box component="h2" sx={sectionTitle}>
                        {t("Quick access")}
                      </Box>
                    )}
                    {favoriteEntries.length > 0 &&
                      shortcut(
                        "Favorites",
                        <Star size={16} aria-hidden />,
                        (event) =>
                          openPopup(
                            event,
                            "Favorites",
                            favoriteEntries.map((entry) => entry.item),
                          ),
                        <ChevronRight size={14} aria-hidden />,
                      )}
                    {recentEntries.length > 0 &&
                      shortcut(
                        "Recent pages",
                        <Clock3 size={16} aria-hidden />,
                        (event) =>
                          openPopup(
                            event,
                            "Recent pages",
                            recentEntries.map((entry) => entry.item),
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
                      sidebarCollapsed && index > 0
                        ? {
                            mt: 0.75,
                            pt: 0.75,
                            borderTop: "1px solid var(--rail-line)",
                          }
                        : undefined
                    }
                  >
                    {!sidebarCollapsed && (
                      <Box component="h2" sx={sectionTitle}>
                        {t(group.title)}
                      </Box>
                    )}
                    {group.items.map(moduleRow)}
                  </Box>
                ))}
              </Box>
            </Box>
          </Drawer>

          {/* Top App Bar */}
          <DashboardAppBar position="sticky" elevation={0}>
            <Toolbar
              disableGutters
              sx={{
                height: "calc(var(--workspace-navbar-height) - 1px)",
                minHeight: "0 !important",
                px: { xs: 0.75, sm: 1.5, lg: 2 },
                gap: { xs: 0.25, md: 0.75, xl: 1.25 },
              }}
            >
              {desktop ? (
                <NavbarButton
                  label={t(
                    sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar",
                  )}
                  onClick={toggleSidebar}
                >
                  {sidebarCollapsed ? (
                    <PanelLeftOpen size={19} aria-hidden />
                  ) : (
                    <PanelLeftClose size={19} aria-hidden />
                  )}
                </NavbarButton>
              ) : (
                <ButtonBase
                  type="button"
                  aria-label={t(
                    drawerOpen
                      ? "Close navigation menu"
                      : "Open navigation menu",
                  )}
                  aria-expanded={drawerOpen}
                  aria-controls={
                    drawerOpen ? "mobile-workspace-menu" : undefined
                  }
                  onClick={toggleDrawer}
                  sx={navbarControl}
                >
                  {drawerOpen ? (
                    <X size={20} aria-hidden />
                  ) : (
                    <MenuIcon size={20} aria-hidden />
                  )}
                </ButtonBase>
              )}
              <ProductBreadcrumbs compact workspace={breadcrumbs} />
              {profile && (
                <Tooltip title={t("Find a page")}>
                  <ButtonBase
                    aria-label={t("Find a page")}
                    aria-haspopup="dialog"
                    aria-keyshortcuts="Control+k Meta+k"
                    onClick={openSearch}
                    sx={{
                      ...navbarControl,
                      px: { xs: 0, xl: 1.25 },
                      gap: 1,
                      justifyContent: { xs: "center", xl: "flex-start" },
                      width: { xl: "clamp(190px, 19vw, 350px)" },
                      bgcolor: { xl: "var(--brand-subtle)" },
                      border: "1px solid",
                      borderColor: {
                        xs: "transparent",
                        xl: "var(--brand-border)",
                      },
                    }}
                  >
                    <Search size={19} aria-hidden />
                    <Box
                      component="span"
                      sx={{
                        display: { xs: "none", xl: "block" },
                        flex: 1,
                        textAlign: "left",
                        fontSize: 13,
                      }}
                    >
                      {t("Search workspace")}
                    </Box>
                    <Box
                      component="kbd"
                      aria-hidden
                      sx={{
                        display: { xs: "none", xl: "block" },
                        color: "var(--brand-muted)",
                        fontSize: 11,
                      }}
                    >
                      Ctrl/⌘ K
                    </Box>
                  </ButtonBase>
                </Tooltip>
              )}
              {!compact && (
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 0.25,
                    minWidth: 0,
                  }}
                >
                  {secondaryActions()}
                </Box>
              )}
              <NotificationBell
                key={scope}
                access={profile?.branch_scope_enabled ? null : profile}
              />
              {compact && (
                <NavbarButton
                  label={t("Workspace actions")}
                  expanded={Boolean(overflowAnchor)}
                  onClick={(event) => setOverflowAnchor(event.currentTarget)}
                >
                  <Ellipsis size={20} aria-hidden />
                </NavbarButton>
              )}
              {profile && (
                <Tooltip title={userName}>
                  <ButtonBase
                    id={`${profileMenuId}-button`}
                    aria-label={t("Open profile menu for {value1}", {
                      value1: userName,
                    })}
                    aria-haspopup="menu"
                    aria-expanded={Boolean(profileAnchor)}
                    aria-controls={profileAnchor ? profileMenuId : undefined}
                    onClick={(event) => setProfileAnchor(event.currentTarget)}
                    sx={navbarControl}
                  >
                    <Avatar
                      aria-hidden
                      sx={{
                        width: 32,
                        height: 32,
                        borderRadius: 1.5,
                        bgcolor: "var(--brand-green)",
                        color: "#fff",
                        fontSize: 12,
                        fontWeight: 750,
                      }}
                    >
                      {initials}
                    </Avatar>
                  </ButtonBase>
                </Tooltip>
              )}
            </Toolbar>
            {compact && (
              <Popover
                keepMounted
                open={Boolean(overflowAnchor)}
                anchorEl={overflowAnchor}
                onClose={() => setOverflowAnchor(null)}
                anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
                transformOrigin={{ vertical: "top", horizontal: "right" }}
                slotProps={{
                  paper: {
                    role: "dialog",
                    "aria-label": t("Workspace actions"),
                    sx: {
                      display: "grid",
                      justifyItems: "start",
                      gap: 0.5,
                      p: 1.25,
                      minWidth: 205,
                      mt: 1,
                      maxWidth: "calc(100vw - 24px)",
                    },
                  },
                }}
              >
                {secondaryActions()}
              </Popover>
            )}
            <Popover
              open={Boolean(quickAnchor) && Boolean(actions.length)}
              anchorEl={quickAnchor}
              onClose={() => setQuickAnchor(null)}
              anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
              transformOrigin={{ vertical: "top", horizontal: "right" }}
              slotProps={{
                paper: {
                  role: "dialog",
                  "aria-label": t("Quick create"),
                  sx: {
                    width: 250,
                    maxWidth: "calc(100vw - 24px)",
                    p: 0.75,
                    mt: 1,
                  },
                },
              }}
            >
              {actionGroups.map((category) => (
                <Box
                  key={category}
                  component="section"
                  aria-label={t(category)}
                >
                  <Box
                    component="h2"
                    sx={{
                      color: "var(--brand-muted)",
                      fontSize: 11,
                      fontWeight: 700,
                      px: 1,
                      pt: 0.75,
                      pb: 0.25,
                    }}
                  >
                    {t(category)}
                  </Box>
                  {orderedActions
                    .filter((action) => action.category === category)
                    .map(({ item }, index) => (
                      <ButtonBase
                        key={item.href}
                        component={NextLink}
                        autoFocus={category === actionGroups[0] && index === 0}
                        href={item.href}
                        onClick={closeMenus}
                        sx={{
                          ...navbarControl,
                          justifyContent: "flex-start",
                          width: "100%",
                          minHeight: 40,
                          px: 1,
                          gap: 1,
                          fontSize: 13,
                        }}
                      >
                        <item.icon size={17} aria-hidden />
                        {t(item.label)}
                      </ButtonBase>
                    ))}
                </Box>
              ))}
            </Popover>
            {profile && (
              <MuiMenu
                anchorEl={profileAnchor}
                open={Boolean(profileAnchor)}
                onClose={() => setProfileAnchor(null)}
                anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
                transformOrigin={{ vertical: "top", horizontal: "right" }}
                slotProps={{
                  list: {
                    id: profileMenuId,
                    "aria-labelledby": `${profileMenuId}-button`,
                  },
                  paper: {
                    sx: { width: 250, maxWidth: "calc(100vw - 24px)", mt: 1 },
                  },
                }}
              >
                <Box
                  sx={{
                    mx: 1,
                    px: 1.25,
                    py: 1,
                    borderRadius: 1,
                    bgcolor: "var(--brand-subtle)",
                    overflowWrap: "anywhere",
                    fontSize: 12,
                  }}
                >
                  <Box
                    component="strong"
                    sx={{ display: "block", fontSize: 14 }}
                  >
                    {userName}
                  </Box>
                  {profile.email && (
                    <Box sx={{ color: "var(--brand-muted)" }}>
                      {profile.email}
                    </Box>
                  )}
                  <Box sx={{ mt: 0.5 }}>
                    {role && t(role)} · {profile.tenant}
                  </Box>
                </Box>
                <Divider sx={{ my: 0.5 }} />
                <MenuList>
                  <MenuItem
                    component={NextLink}
                    href="/account-security"
                    onClick={closeMenus}
                  >
                    <ListItemIcon>
                      <Settings2 size={16} />
                    </ListItemIcon>
                    {t("Account security")}
                  </MenuItem>
                  {breadcrumbs.navigation.byPath.has("/settings") && (
                    <MenuItem
                      component={NextLink}
                      href="/settings"
                      onClick={closeMenus}
                    >
                      <ListItemIcon>
                        <Settings2 size={16} />
                      </ListItemIcon>
                      {t("Settings")}
                    </MenuItem>
                  )}
                  {breadcrumbs.navigation.byPath.has("/notifications") && (
                    <MenuItem
                      component={NextLink}
                      href="/notifications#notification-preferences"
                      onClick={closeMenus}
                    >
                      <ListItemIcon>
                        <Settings2 size={16} />
                      </ListItemIcon>
                      {t("Notification preferences")}
                    </MenuItem>
                  )}
                  {support && (
                    <MenuItem
                      component="a"
                      href={`mailto:${support}`}
                      onClick={closeMenus}
                    >
                      <ListItemIcon>
                        <ExternalLink size={16} />
                      </ListItemIcon>
                      {t("Contact support")}
                    </MenuItem>
                  )}
                  <MenuItem onClick={logout}>
                    <ListItemIcon>
                      <LogOut size={16} />
                    </ListItemIcon>
                    {t("Sign out")}
                  </MenuItem>
                </MenuList>
              </MuiMenu>
            )}
          </DashboardAppBar>

          {/* Workspace switcher popover */}
          <MuiMenu
            anchorEl={workspaceAnchor}
            open={Boolean(workspaceAnchor)}
            onClose={() => setWorkspaceAnchor(null)}
            slotProps={{
              list: {
                id: workspaceMenuId,
                "aria-labelledby": `${workspaceMenuId}-button`,
              },
              paper: { sx: { minWidth: 200, maxWidth: 300 } },
            }}
          >
            <MenuList>
              {workspaces.map((workspace) => (
                <MenuItem
                  key={workspace.workspace_key}
                  selected={workspace.workspace_key === selectedWorkspaceKey}
                  onClick={() => {
                    setWorkspaceAnchor(null);
                    switchWorkspace(workspace.workspace_key);
                  }}
                >
                  {workspace.tenant}
                </MenuItem>
              ))}
            </MenuList>
          </MuiMenu>

          {/* Command palette */}
          {paletteOpen && profile && (
            <CommandPalette
              navigation={navigation}
              favorites={favoriteEntries}
              recent={recentEntries}
              actions={actions}
              branch={financeBranch}
              category={active?.category}
              recentSearches={recentSearches}
              workspaces={workspaces.filter(
                (choice) => choice.workspace_key !== profile.workspace_key,
              )}
              onSwitchWorkspace={switchWorkspace}
              onRemember={(query) =>
                setRecentSearches((previous) =>
                  [query, ...previous.filter((term) => term !== query)].slice(
                    0,
                    5,
                  ),
                )
              }
              onClose={() => setPaletteOpen(false)}
              onPin={toggleFavorite}
              onMove={(href, direction) =>
                moveFavorite(href, direction, new Set(navigation.byPath.keys()))
              }
              onSelect={(href) => {
                setPaletteOpen(false);
                closeNavigation();
                router.push(href);
              }}
            />
          )}

          <div id="workspace-content" tabIndex={-1}>
            {accessError || (profile && !pageAllowed) ? (
              <UiBox
                role="status"
                sx={{
                  m: 3,
                  p: 4,
                  border: "1px solid",
                  borderColor: "divider",
                  borderRadius: 3,
                  bgcolor: "background.paper",
                }}
              >
                <ShieldCheck size={28} />
                <h1
                  className="mt-4 text-xl font-semibold"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  {t("Access unavailable")}
                </h1>
                <p
                  className="mt-2 text-sm text-slate-500"
                  style={{ fontFamily: "var(--font-sans)" }}
                >
                  {translateLabel(accessError, t) ||
                    t(
                      "Your company's feature access or your role has changed. This page is no longer available to your account. Contact your company administrator if you need access.",
                    )}
                </p>
                <p
                  className="mt-2 text-xs text-slate-500"
                  style={{ fontFamily: "var(--font-sans)" }}
                >
                  {t(
                    "Access refreshes automatically. If it is enabled again, this page will reopen.",
                  )}
                </p>
                {!profile && (
                  <button
                    type="button"
                    onClick={logout}
                    className="mt-4 rounded-md border border-line px-3 py-2 text-sm font-semibold text-forest"
                  >
                    {t("Return to sign in")}
                  </button>
                )}
              </UiBox>
            ) : !profile ? (
              <WorkspaceLoading
                message={t("Opening your workspace…")}
                fullPage={false}
              />
            ) : [
                "/payments",
                "/bank-reconciliation",
                "/banking",
                "/reports",
                "/settlements",
                "/purchase-orders",
                "/grns",
                "/fleet/dispatch",
                "/fleet/trips",
                "/fleet/live-tracking",
                "/fleet/ready-to-bill",
                "/fleet/customer-invoices",
                "/fleet/dispatch-planner",
                "/fleet",
                "/fleet/orders",
                "/fleet/lrs",
                "/fleet/documents",
                "/fleet/maintenance",
                "/fleet/maintenance/work-orders",
              ].includes(pathname) ? (
              <Fragment key={financeBranch}>{children}</Fragment>
            ) : (
              children
            )}
          </div>
        </UiBox>
      </BreadcrumbRecordContext.Provider>
    </WorkspaceAccessContext.Provider>
  );

  function secondaryActions() {
    return (
      <>
        {profile && (
          <BranchSwitcher
            key={`branch-switcher:${scope}`}
            onLabelChange={setBranchLabel}
            showLabel={compact}
          />
        )}
        <LanguagePicker compact={!compact} />
        {actions.length > 0 && (
          <NavbarButton
            label={t("Quick create")}
            showLabel={compact}
            expanded={Boolean(quickAnchor)}
            onClick={(event) => setQuickAnchor(event.currentTarget)}
          >
            <Plus size={19} aria-hidden />
          </NavbarButton>
        )}
        {showIntelligence && (
          <ChatbotLauncher
            key={`chatbot:${scope}`}
            available={canUseChatbot(profile)}
            showLabel={compact}
          />
        )}
        {showApprovals && (
          <ApprovalCenter
            key={`${scope}:${financeBranch}`}
            onNavigate={closeMenus}
            showLabel={compact}
          />
        )}
      </>
    );
  }
}
