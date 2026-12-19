import {
  canShowNavigation,
  type NavigationAccess,
} from "@/lib/navigation-access";
import {
  matchNavigation,
  workspaceNavigation,
} from "@/lib/workspace-navigation";

const authPages = new Set([
  "/login",
  "/admin-login",
  "/admin-mfa",
  "/signup",
  "/onboarding",
  "/forgot-password",
  "/reset-password",
  "/invite/accept",
]);
export function publicIdentityPath(path: string) {
  return authPages.has(path) || path.startsWith("/portal/");
}

export function safeReturnPath(input: string | null) {
  if (
    !input ||
    !input.startsWith("/") ||
    input.startsWith("//") ||
    /[\\\u0000-\u001f\u007f]/.test(input)
  )
    return "";
  try {
    const target = new URL(input, window.location.origin);
    if (
      target.origin !== window.location.origin ||
      /%(2f|5c)/i.test(target.pathname)
    )
      return "";
    return target.pathname + target.search;
  } catch {
    return "";
  }
}

export function workspaceLanding(access: NavigationAccess, requested: string) {
  const catalog = workspaceNavigation(access);
  const path = requested.split("?")[0];
  if (path === "/account-security") return requested;
  if (
    path &&
    !publicIdentityPath(path) &&
    canShowNavigation(path, access) &&
    matchNavigation(path, catalog)
  )
    return requested;
  const defaults: Record<string, string> = {
    DRIVER: "/fleet/driver",
    FINANCE: "/invoices",
    FLEET: "/fleet/dispatch",
    STORE: "/warehouse",
    APPROVER: "/approvals",
  };
  const home = defaults[access.role];
  return home && catalog.byPath.has(home) ? home : "/";
}

export function adminLanding(requested: string) {
  const path = requested.split("?")[0];
  return path === "/admin-console" || path.startsWith("/admin-console/")
    ? requested
    : "/admin-console";
}
