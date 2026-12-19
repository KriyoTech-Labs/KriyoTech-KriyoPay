"use client";
import { useLanguage, translateLabel } from "@/components/language-provider";
import { authStorage } from "@/lib/partner";
import Image from "next/image";
import dynamic from "next/dynamic";
import {
  WorkspaceNavbar,
  type WorkspaceProfile,
} from "@/components/workspace-navbar";
import useMediaQuery from "@mui/material/useMediaQuery";
import {
  WorkspaceSidebar,
  sidebarControl,
  sidebarSurface,
} from "@/components/workspace-sidebar";
import { WorkspaceLoading } from "@/components/workspace-loading";
import {
  matchNavigation,
  quickCreateEntries,
  workspaceNavigation,
  type NavigationSummary,
} from "@/lib/workspace-navigation";
import { useNavigationPreferences } from "@/hooks/use-navigation-preferences";
import { productName } from "@/lib/product-brand";
import { publicIdentityPath } from "@/features/auth/identity";

import { WorkspaceAccessContext } from "@/components/workspace-access-context";
import { UiBox } from "@/components/product-ui";
import { AppLink as Link } from "@/components/product-ui";
import { MiniDrawer } from "@/mantis/layout/dashboard";
import Drawer from "@mui/material/Drawer";
import Avatar from "@mui/material/Avatar";
import ButtonBase from "@mui/material/ButtonBase";
import MenuListPopover from "@mui/material/Menu";
import MenuList from "@mui/material/MenuList";
import MenuItem from "@mui/material/MenuItem";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import { BreadcrumbRecordContext } from "@/components/product-breadcrumbs";
import { usePathname, useRouter } from "next/navigation";
import {
  Fragment,
  useCallback,
  useEffect,
  useState,
  useId,
  useMemo,
} from "react";
import { ChevronDown, ShieldCheck, X } from "lucide-react";
import {
  accessToken,
  activeBranchId,
  apiFetch,
  signOut,
  workspaceKey,
} from "@/lib/api";
import { canOpenWorkspacePage } from "@/lib/navigation-access";

const CommandPalette = dynamic(
  () => import("@/components/workspace-command-palette"),
);

type WorkspaceChoice = {
  tenant: string;
  workspace_key: string;
  role: string;
};

export function WorkspaceShell({ children }: { children: React.ReactNode }) {
  const { t } = useLanguage();
  const pathname = usePathname() || "/";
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
  }, [pathname]);
  useEffect(() => {
    if (desktop) setMenuOpen(false);
    setWorkspaceAnchor(null);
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
  const sidebarCollapsed = preferences.collapsed;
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
  const closeNavigation = useCallback(() => setMenuOpen(false), []);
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

  return (
    <WorkspaceAccessContext.Provider value={profile}>
      <BreadcrumbRecordContext.Provider value={setBreadcrumbRecord}>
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
                <Link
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
                        src="/kriyotech-monogram-ivory.jpg"
                        alt="KriyoTech"
                        width={40}
                        height={40}
                        className="block"
                      />
                    </UiBox>
                  ) : (
                    wordmark
                  )}
                </Link>
              </UiBox>
              {desktop && workspaceCard(sidebarCollapsed)}
            </UiBox>
            {desktop && (
              <WorkspaceSidebar
                key={sidebarCollapsed ? "rail" : "expanded"}
                {...sidebarProps}
                collapsed={sidebarCollapsed}
              />
            )}
          </MiniDrawer>
          <WorkspaceNavbar
            profile={profile}
            pathname={pathname}
            scope={scope}
            branch={financeBranch}
            breadcrumbs={breadcrumbs}
            desktop={desktop}
            collapsed={sidebarCollapsed}
            drawerOpen={menuOpen}
            actions={actions}
            onToggleSidebar={toggleCollapsed}
            onToggleDrawer={() => setMenuOpen((open) => !open)}
            onSearch={openSearch}
            onBranchLabel={setBranchLabel}
            onLogout={logout}
          />
          <Drawer
            open={menuOpen && !desktop}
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
            <UiBox
              id="mobile-workspace-menu"
              aria-label={t("Mobile workspace menu")}
              sx={{
                display: "flex",
                flexDirection: "column",
                flex: 1,
                minHeight: 0,
              }}
            >
              <UiBox className="mb-3 flex shrink-0 items-center justify-between gap-3">
                <Link
                  href={home}
                  aria-label={t("KriyoConnect overview")}
                  onClick={closeNavigation}
                  className="block min-w-0 rounded-md"
                >
                  {wordmark}
                </Link>
                <IconButton
                  type="button"
                  aria-label={t("Close navigation menu")}
                  onClick={() => setMenuOpen(false)}
                  sx={{
                    ...sidebarControl,
                    width: 40,
                    height: 40,
                    border: "1px solid var(--rail-line)",
                  }}
                >
                  <X size={19} />
                </IconButton>
              </UiBox>
              <UiBox className="mb-3 shrink-0">
                {!desktop && workspaceCard(false)}
              </UiBox>
              <WorkspaceSidebar
                {...sidebarProps}
                mobile
                collapsed={false}
                onNavigate={closeNavigation}
              />
            </UiBox>
          </Drawer>
          <MenuListPopover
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
          </MenuListPopover>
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
                "/supplier-statements",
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
}
