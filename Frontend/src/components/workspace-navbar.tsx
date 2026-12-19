"use client";

import { useEffect, useId, useState } from "react";
import NextLink from "next/link";
import { DashboardAppBar } from "@/mantis/layout/dashboard";
import {
  Avatar,
  Box,
  ButtonBase,
  Divider,
  ListItemIcon,
  Menu as MuiMenu,
  MenuList,
  MenuItem,
  Popover,
  Toolbar,
  Tooltip,
  useMediaQuery,
} from "@mui/material";
import {
  Ellipsis,
  ExternalLink,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings2,
  X,
} from "lucide-react";
import { ApprovalCenter } from "@/components/approval-center";
import { BranchSwitcher } from "@/components/branch-switcher";
import { ChatbotLauncher } from "@/components/chatbot-launcher";
import { useTheme } from "@/components/WhiteLabelThemeProvider";
import { LanguagePicker } from "@/components/language-picker";
import { useLanguage } from "@/components/language-provider";
import { NavbarButton, navbarControl } from "@/components/navbar-button";
import { NotificationBell } from "@/components/notification-bell";
import { ProductBreadcrumbs } from "@/components/product-breadcrumbs";
import {
  canUseChatbot,
  canShowNavigation,
  chatbotPath,
  type NavigationAccess,
} from "@/lib/navigation-access";
import type {
  NavigationEntry,
  WorkspaceNavigation,
} from "@/lib/workspace-navigation";

export type WorkspaceProfile = NavigationAccess & {
  id: string;
  email: string;
  name: string;
  tenant: string;
  workspace_key: string;
};

export function WorkspaceNavbar({
  profile,
  pathname,
  scope,
  branch,
  breadcrumbs,
  desktop,
  collapsed,
  drawerOpen,
  actions,
  onToggleSidebar,
  onToggleDrawer,
  onSearch,
  onBranchLabel,
  onLogout,
}: {
  profile: WorkspaceProfile | null;
  pathname: string;
  scope: string;
  branch: string;
  breadcrumbs: { navigation: WorkspaceNavigation; active?: NavigationEntry };
  desktop: boolean;
  collapsed: boolean;
  drawerOpen: boolean;
  actions: NavigationEntry[];
  onToggleSidebar: () => void;
  onToggleDrawer: () => void;
  onSearch: () => void;
  onBranchLabel: (label: string) => void;
  onLogout: () => void;
}) {
  const { t } = useLanguage();
  const { theme } = useTheme();
  const compact = useMediaQuery((theme) => theme.breakpoints.down("md"));
  const [quickAnchor, setQuickAnchor] = useState<HTMLElement | null>(null);
  const [overflowAnchor, setOverflowAnchor] = useState<HTMLElement | null>(
    null,
  );
  const [profileAnchor, setProfileAnchor] = useState<HTMLElement | null>(null);
  const profileMenuId = useId();

  function closeMenus() {
    setQuickAnchor(null);
    setOverflowAnchor(null);
    setProfileAnchor(null);
  }

  useEffect(closeMenus, [pathname, compact]);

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
    theme.supportEmail &&
    /^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(theme.supportEmail)
      ? theme.supportEmail
      : "";
  const orderedActions = [...actions].sort(
    (a, b) =>
      Number(b.category === breadcrumbs.active?.category) -
      Number(a.category === breadcrumbs.active?.category),
  );
  const actionGroups = [
    ...new Set(orderedActions.map((action) => action.category)),
  ];

  function secondaryActions() {
    return (
      <>
        {profile && (
          <BranchSwitcher
            key={scope}
            onLabelChange={onBranchLabel}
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
            key={scope}
            available={canUseChatbot(profile)}
            showLabel={compact}
          />
        )}
        {showApprovals && (
          <ApprovalCenter
            key={`${scope}:${branch}`}
            onNavigate={closeMenus}
            showLabel={compact}
          />
        )}
      </>
    );
  }

  return (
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
            label={t(collapsed ? "Expand sidebar" : "Collapse sidebar")}
            onClick={onToggleSidebar}
          >
            {collapsed ? (
              <PanelLeftOpen size={19} aria-hidden />
            ) : (
              <PanelLeftClose size={19} aria-hidden />
            )}
          </NavbarButton>
        ) : (
          <ButtonBase
            type="button"
            aria-label={t(
              drawerOpen ? "Close navigation menu" : "Open navigation menu",
            )}
            aria-expanded={drawerOpen}
            aria-controls={drawerOpen ? "mobile-workspace-menu" : undefined}
            onClick={onToggleDrawer}
            sx={navbarControl}
          >
            {drawerOpen ? (
              <X size={20} aria-hidden />
            ) : (
              <Menu size={20} aria-hidden />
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
              onClick={onSearch}
              sx={{
                ...navbarControl,
                px: { xs: 0, xl: 1.25 },
                gap: 1,
                justifyContent: { xs: "center", xl: "flex-start" },
                width: { xl: "clamp(190px, 19vw, 350px)" },
                bgcolor: { xl: "var(--brand-subtle)" },
                border: "1px solid",
                borderColor: { xs: "transparent", xl: "var(--brand-border)" },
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
            sx: { width: 250, maxWidth: "calc(100vw - 24px)", p: 0.75, mt: 1 },
          },
        }}
      >
        {actionGroups.map((category) => (
          <Box key={category} component="section" aria-label={t(category)}>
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
            <Box component="strong" sx={{ display: "block", fontSize: 14 }}>
              {userName}
            </Box>
            {profile.email && (
              <Box sx={{ color: "var(--brand-muted)" }}>{profile.email}</Box>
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
            <MenuItem onClick={onLogout}>
              <ListItemIcon>
                <LogOut size={16} />
              </ListItemIcon>
              {t("Sign out")}
            </MenuItem>
          </MenuList>
        </MuiMenu>
      )}
    </DashboardAppBar>
  );
}
