"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Building2,
  ChevronRight,
  CreditCard,
  HeartPulse,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Package,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  ShieldCheck,
  UsersRound,
  UserCheck,
} from "lucide-react";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  CssBaseline,
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Paper,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { useLanguage } from "@/components/language-provider";
import { LanguagePicker } from "@/components/language-picker";
import { ProductName } from "@/components/partner-brand";
import {
  AdminIdentityContext,
  type AdminIdentity,
} from "@/components/admin/admin-context";
import { SystemHealthAlertBell } from "@/components/admin/system-health-alert-bell";
import { authStorage } from "@/lib/partner";
import { iconProducts } from "@/lib/icon-products";
import { accessToken, apiFetch, refreshToken, signOut } from "@/lib/api";
import { DashboardAppBar, MiniDrawer } from "@/mantis/layout/dashboard";
import { NavItem } from "@/mantis/layout/nav-item";
import { MainCard } from "@/mantis/components/main-card";
import "./admin.css";

const navigation = [
  {
    label: "Overview",
    href: "/admin-console",
    icon: LayoutDashboard,
    group: "Workspace",
    description: "Platform performance and priorities",
  },
  {
    label: "Companies",
    href: "/admin-console/companies",
    icon: Building2,
    group: "Workspace",
    description: "Onboarding, access and company accounts",
  },
  {
    label: "White Label",
    href: "/admin-console/white-label",
    icon: Palette,
    group: "Workspace",
    description: "Branding, domains and partner configuration",
  },
  {
    label: "Plans & features",
    href: "/admin-console/plans",
    icon: Package,
    group: "Workspace",
    description: "Kriyo Products, pricing, limits, and access",
    keywords: iconProducts.map((product) => product.name),
  },
  {
    label: "KriyoHR Dashboard",
    href: "/admin-console/kriyohr-dashboard",
    icon: UserCheck,
    group: "Workspace",
    description: "HRMS clients, subscriptions and collected revenue",
  },
  {
    label: "Subscriptions",
    href: "/admin-console/subscriptions",
    icon: UsersRound,
    group: "Billing & revenue",
    description: "Subscription records and lifecycle",
  },
  {
    label: "Payments",
    href: "/admin-console/payments",
    icon: CreditCard,
    group: "Billing & revenue",
    description: "Payments, refunds and provider events",
  },
  {
    label: "Settlement sources",
    href: "/admin-console/settlements",
    icon: Activity,
    group: "Billing & revenue",
    description: "Reviewed platform settlement evidence",
  },
  {
    label: "Usage",
    href: "/admin-console/usage",
    icon: Activity,
    group: "Operations",
    description: "Company usage and limits",
  },
  {
    label: "System Health",
    href: "/admin-console/system-health",
    icon: HeartPulse,
    group: "Operations",
    description: "API, sign-in, payment webhooks and background jobs",
  },
  {
    label: "Features Health",
    href: "/admin-console/features-health",
    icon: ListChecks,
    group: "Operations",
    description: "All features and their health status",
  },
  {
    label: "Audit log",
    href: "/admin-console/audit-logs",
    icon: ShieldCheck,
    group: "Governance",
    description: "Recorded administrative activity",
  },
  {
    label: "Security",
    href: "/admin-console/security",
    icon: Settings,
    group: "Governance",
    description: "Staff access, passwords and service health",
  },
];
const roleNavigation: Record<string, string[]> = {
  SUPER_ADMIN: navigation.map((item) => item.label),
  ADMIN: [
    "Overview",
    "Companies",
    "Plans & features",
    "KriyoHR Dashboard",
    "Subscriptions",
    "Usage",
    "Payments",
    "Audit log",
  ],
  SUPPORT: ["Overview", "Companies", "Subscriptions", "Usage"],
  BILLING_ADMIN: [
    "Overview",
    "White Label",
    "Plans & features",
    "KriyoHR Dashboard",
    "Subscriptions",
    "Usage",
    "Payments",
    "Settlement sources",
    "Audit log",
  ],
  READ_ONLY: ["Overview", "Companies", "Subscriptions", "Usage", "Audit log"],
};
const groups = ["Workspace", "Billing & revenue", "Operations", "Governance"];

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { t } = useLanguage();
  const pathname = usePathname();
  const [staff, setStaff] = useState<AdminIdentity | null>(null);
  const [error, setError] = useState("");
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    try {
      setCollapsed(authStorage.getItem("kriyopay:admin:collapsed") === "true");
    } catch {
      /* storage may be unavailable */
    }
  }, []);
  useEffect(() => {
    let active = true;
    setError("");
    if (!accessToken() && !refreshToken()) {
      window.location.assign(
        "/login?next=" +
          encodeURIComponent(window.location.pathname + window.location.search),
      );
      return () => {
        active = false;
      };
    }
    apiFetch("/admin/auth/me")
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        if (!response.ok)
          throw new Error(
            body.detail ||
              body.error ||
              (response.status === 403
                ? "Your account does not have internal administrator access."
                : "The admin service is unavailable. Please retry."),
          );
        if (active) setStaff(body);
      })
      .catch((reason) => {
        if (active)
          setError(
            reason instanceof Error
              ? reason.message
              : "The admin service is unavailable. Please retry.",
          );
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  useEffect(() => {
    setMobileOpen(false);
    setSearchOpen(false);
    setQuery("");
  }, [pathname]);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((value) => !value);
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  const allowed = useMemo(
    () =>
      navigation.filter((item) =>
        roleNavigation[staff?.role || ""]?.includes(item.label),
      ),
    [staff?.role],
  );
  const current =
    navigation.find((item) => item.href === pathname) ||
    navigation.find(
      (item) =>
        item.href !== "/admin-console" && pathname?.startsWith(item.href),
    );
  const searchResults = allowed.filter((item) =>
    [
      item.label,
      item.description,
      t(item.label),
      t(item.description),
      ...(item.keywords ?? []),
    ].some((value) => value.toLowerCase().includes(query.trim().toLowerCase())),
  );
  const toggleCollapsed = useCallback(
    () =>
      setCollapsed((value) => {
        const next = !value;
        try {
          authStorage.setItem("kriyopay:admin:collapsed", String(next));
        } catch {
          /* storage may be unavailable */
        }
        return next;
      }),
    [],
  );
  const logout = () => {
    void signOut(true);
  };

  const sidebar = (compact = false) => (
    <Box
      className="admin-sidebar"
      sx={{
        height: "100dvh",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      <Box
        component={Link}
        href="/admin-console"
        aria-label={t("KriyoConnect admin home")}
        sx={{
          minHeight: 68,
          px: compact ? 1 : 2.25,
          display: "flex",
          alignItems: "center",
          justifyContent: compact ? "center" : "flex-start",
          gap: 1.5,
          color: "text.primary",
          textDecoration: "none",
        }}
      >
        <Avatar
          variant="rounded"
          sx={{
            bgcolor: "primary.main",
            color: "primary.contrastText",
            width: 38,
            height: 38,
          }}
        >
          <ShieldCheck size={20} />
        </Avatar>
        {!compact && (
          <Box sx={{ minWidth: 0 }}>
            <Typography
              component="span"
              sx={{ display: "block", fontWeight: 700 }}
              noWrap
            >
              <ProductName />
            </Typography>
            <Typography
              component="span"
              variant="overline"
              color="text.secondary"
              sx={{ display: "block", lineHeight: 1.2 }}
            >
              {t("Administration")}
            </Typography>
          </Box>
        )}
      </Box>
      <Divider />
      {!compact && (
        <Paper
          variant="outlined"
          sx={{
            m: 1.5,
            p: 1.25,
            display: "flex",
            gap: 1.25,
            alignItems: "center",
            bgcolor: "background.default",
          }}
        >
          <Avatar
            variant="rounded"
            sx={{
              width: 30,
              height: 30,
              bgcolor: "action.selected",
              color: "primary.main",
            }}
          >
            <Building2 size={16} />
          </Avatar>
          <Box>
            <Typography
              component="span"
              variant="body2"
              sx={{ display: "block", fontWeight: 600 }}
            >
              {t("Administration workspace")}
            </Typography>
            <Typography
              component="span"
              variant="caption"
              color="text.secondary"
            >
              {t("Company access and operations")}
            </Typography>
          </Box>
        </Paper>
      )}
      <Box
        component="nav"
        aria-label={t("Admin navigation")}
        sx={{ flex: 1, overflowY: "auto", px: 1, py: 1 }}
      >
        {groups.map((group) => {
          const items = allowed.filter((item) => item.group === group);
          if (!items.length) return null;
          return (
            <Box key={group} sx={{ mb: 1.25 }}>
              {!compact && (
                <Typography
                  component="span"
                  variant="overline"
                  color="text.secondary"
                  sx={{ display: "block", px: 1.25, pb: 0.5 }}
                >
                  {t(group)}
                </Typography>
              )}
              <List disablePadding>
                {items.map((item) => {
                  const active =
                    item.href === pathname ||
                    (item.href !== "/admin-console" &&
                      Boolean(pathname?.startsWith(item.href)));
                  const link = (
                    <NavItem
                      component={Link}
                      href={item.href}
                      key={item.href}
                      selected={active}
                      aria-current={active ? "page" : undefined}
                      aria-label={compact ? t(item.label) : undefined}
                      onClick={() => setMobileOpen(false)}
                      sx={{
                        minHeight: 42,
                        mb: 0.25,
                        px: compact ? 0 : 1.25,
                        justifyContent: compact ? "center" : "flex-start",
                        borderRadius: 1.5,
                      }}
                    >
                      <ListItemIcon
                        sx={{ minWidth: compact ? 0 : 36, color: "inherit" }}
                      >
                        <item.icon size={18} />
                      </ListItemIcon>
                      {!compact && (
                        <>
                          <ListItemText
                            primary={
                              <Typography
                                component="span"
                                variant="body2"
                                sx={{ fontWeight: active ? 600 : 500 }}
                              >
                                {t(item.label)}
                              </Typography>
                            }
                          />
                          {active && <ChevronRight size={15} />}
                        </>
                      )}
                    </NavItem>
                  );
                  return compact ? (
                    <Tooltip
                      key={item.href}
                      title={t(item.label)}
                      placement="right"
                    >
                      {link}
                    </Tooltip>
                  ) : (
                    link
                  );
                })}
              </List>
            </Box>
          );
        })}
        {!staff && !error && (
          <Stack spacing={1} sx={{ p: 1 }}>
            {Array.from({ length: 5 }, (_, i) => (
              <Paper
                key={i}
                variant="outlined"
                sx={{ height: 36, opacity: 0.45 }}
              />
            ))}
          </Stack>
        )}
      </Box>
      {!compact && (
        <Alert
          severity="success"
          icon={<ShieldCheck size={18} />}
          sx={{ mx: 1.5, mb: 1.5, py: 0.25 }}
        >
          <Typography
            component="span"
            variant="caption"
            sx={{ display: "block", fontWeight: 600 }}
          >
            {t("Controlled access")}
          </Typography>
          <Typography
            component="span"
            variant="caption"
            sx={{ display: "block" }}
          >
            {t("Actions and access follow your staff role.")}
          </Typography>
        </Alert>
      )}
      <Divider />
      <Button
        onClick={logout}
        startIcon={!compact && <LogOut size={17} />}
        aria-label={t("Sign out")}
        sx={{
          m: 1,
          minWidth: 0,
          justifyContent: compact ? "center" : "flex-start",
          color: "text.secondary",
        }}
      >
        {compact ? <LogOut size={18} /> : t("Sign out")}
      </Button>
    </Box>
  );

  if (error)
    return (
      <Box
        className="admin-portal"
        sx={{ minHeight: "100vh", display: "grid", placeItems: "center", p: 2 }}
      >
        <MainCard sx={{ maxWidth: 520, width: "100%" }}>
          <Alert
            severity="error"
            action={
              <Button
                color="inherit"
                onClick={() => {
                  setStaff(null);
                  setAttempt((value) => value + 1);
                }}
              >
                {t("Retry")}
              </Button>
            }
          >
            {error}
          </Alert>
        </MainCard>
      </Box>
    );
  if (!staff)
    return (
      <Box
        className="admin-portal"
        sx={{ minHeight: "100vh", display: "grid", placeItems: "center", p: 2 }}
      >
        <Stack spacing={1} sx={{ width: "min(480px, 90vw)" }}>
          {[64, 36, 220].map((height) => (
            <Paper
              key={height}
              variant="outlined"
              sx={{ height, opacity: 0.5 }}
            />
          ))}
        </Stack>
      </Box>
    );

  return (
    <AdminIdentityContext.Provider value={staff}>
      <CssBaseline />
      <Box
        className="admin-portal"
        sx={{
          minHeight: "100vh",
          bgcolor: "background.default",
          color: "text.primary",
        }}
      >
        <MiniDrawer
          variant="permanent"
          expanded={!collapsed}
          railWidth={collapsed ? "76px" : "244px"}
          sx={{
            display: { xs: "none", lg: "block" },
            width: collapsed ? 76 : 244,
            flexShrink: 0,
            "& .MuiDrawer-paper": { width: collapsed ? 76 : 244 },
          }}
        >
          {sidebar(collapsed)}
        </MiniDrawer>
        <Drawer
          open={mobileOpen}
          onClose={() => setMobileOpen(false)}
          sx={{
            display: { xs: "block", lg: "none" },
            "& .MuiDrawer-paper": { width: "min(280px, 88vw)" },
          }}
        >
          {sidebar(false)}
        </Drawer>
        <Box
          sx={{
            minWidth: 0,
            ml: { xs: 0, lg: collapsed ? "76px" : "244px" },
            transition: (theme) =>
              theme.transitions.create("margin", {
                duration: theme.transitions.duration.shorter,
              }),
          }}
        >
          <DashboardAppBar
            position="sticky"
            elevation={0}
            sx={{
              zIndex: (theme) => theme.zIndex.drawer - 1,
              minHeight: 64,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 1,
              px: { xs: 1.5, md: 3 },
            }}
          >
            <Stack
              sx={{
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
                gap: 1,
                minWidth: 0,
              }}
            >
              <IconButton
                aria-label={
                  collapsed ? t("Expand sidebar") : t("Collapse sidebar")
                }
                onClick={toggleCollapsed}
                sx={{ display: { xs: "none", lg: "inline-flex" } }}
              >
                {collapsed ? (
                  <PanelLeftOpen size={19} />
                ) : (
                  <PanelLeftClose size={19} />
                )}
              </IconButton>
              <IconButton
                aria-label={t("Open navigation")}
                onClick={() => setMobileOpen(true)}
                sx={{ display: { xs: "inline-flex", lg: "none" } }}
              >
                <Menu size={20} />
              </IconButton>
              <Divider orientation="vertical" flexItem sx={{ mx: 0.5 }} />
              <Typography
                component="span"
                variant="body2"
                color="text.secondary"
                noWrap
                sx={{ display: { xs: "none", sm: "block" } }}
              >
                {t("Administration")}
              </Typography>
              <ChevronRight size={15} />
              <Typography
                component="span"
                variant="body2"
                sx={{ fontWeight: 600 }}
                noWrap
              >
                {t(current?.label || "Company details")}
              </Typography>
            </Stack>
            <Stack
              sx={{
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
                gap: { xs: 0.5, sm: 1 },
              }}
            >
              <LanguagePicker />
              {staff.role === "SUPER_ADMIN" && <SystemHealthAlertBell />}
              <Button
                variant="outlined"
                color="inherit"
                startIcon={<Search size={16} />}
                onClick={() => setSearchOpen(true)}
                sx={{
                  display: { xs: "none", md: "inline-flex" },
                  color: "text.secondary",
                  textTransform: "none",
                  minWidth: 180,
                  justifyContent: "flex-start",
                }}
              >
                {t("Find a page...")}
                <Box component="kbd" sx={{ ml: "auto", pl: 1, fontSize: 10 }}>
                  ⌘K
                </Box>
              </Button>
              <IconButton
                aria-label={t("Search admin pages")}
                onClick={() => setSearchOpen(true)}
                sx={{ display: { xs: "inline-flex", md: "none" } }}
              >
                <Search size={19} />
              </IconButton>
              <Chip
                size="small"
                variant="outlined"
                color="success"
                icon={<ShieldCheck size={14} />}
                label={t("Staff access")}
                sx={{ display: { xs: "none", sm: "inline-flex" } }}
              />
              <Divider orientation="vertical" flexItem sx={{ mx: 0.5 }} />
              <Tooltip title={staff.email}>
                <Avatar
                  sx={{
                    width: 32,
                    height: 32,
                    bgcolor: "primary.main",
                    fontSize: 12,
                    fontWeight: 700,
                  }}
                >
                  {staff.email?.slice(0, 2).toUpperCase() || "KP"}
                </Avatar>
              </Tooltip>
            </Stack>
          </DashboardAppBar>
          <Box
            component="main"
            className="admin-content"
            sx={{
              width: "100%",
              minWidth: 0,
              px: { xs: 2, md: 3.5 },
              py: { xs: 2.5, md: 3.5 },
            }}
          >
            {children}
          </Box>
          <Stack
            component="footer"
            sx={{
              display: "flex",
              flexDirection: "row",
              justifyContent: "space-between",
              borderTop: 1,
              borderColor: "divider",
              px: { xs: 2, md: 3.5 },
              py: 1.5,
              color: "text.secondary",
            }}
          >
            <Typography component="span" variant="caption">
              <ProductName />
              {t(" · Administration")}
            </Typography>
            <Typography component="span" variant="caption">
              {t("Access controlled · Actions recorded")}
            </Typography>
          </Stack>
        </Box>
        <Dialog
          open={searchOpen}
          onClose={() => setSearchOpen(false)}
          fullWidth
          maxWidth="sm"
          aria-labelledby="admin-page-search-title"
        >
          <DialogTitle id="admin-page-search-title">
            {t("Find a page")}
          </DialogTitle>
          <DialogContent>
            <TextField
              autoFocus
              fullWidth
              placeholder={t("Search admin pages...")}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") setSearchOpen(false);
              }}
            />
            <List sx={{ mt: 1 }}>
              {searchResults.map((item) => (
                <ListItemButton
                  key={item.href}
                  component={Link}
                  href={item.href}
                  onClick={() => setSearchOpen(false)}
                  sx={{ borderRadius: 1.5, mb: 0.25 }}
                >
                  <ListItemText
                    primary={
                      <Typography component="span" variant="body2">
                        {t(item.label)}
                      </Typography>
                    }
                    secondary={
                      <Typography
                        component="span"
                        variant="caption"
                        color="text.secondary"
                      >
                        {t(item.description)}
                      </Typography>
                    }
                  />
                  <ChevronRight size={16} />
                </ListItemButton>
              ))}
              {searchResults.length === 0 && (
                <Typography
                  component="p"
                  color="text.secondary"
                  variant="body2"
                  sx={{ px: 2, py: 3 }}
                >
                  {t("No pages found.")}
                </Typography>
              )}
            </List>
          </DialogContent>
        </Dialog>
      </Box>
    </AdminIdentityContext.Provider>
  );
}
