import {
  apiFetch,
  applyIdentity,
  identityRequest,
  refreshAccessToken,
  signOut,
} from "@/lib/api";
import type { NavigationAccess } from "@/lib/navigation-access";

export type Workspace = { tenant: string; workspace_key: string; role: string };
export type SignInResponse = {
  account_type?: string;
  access?: string;
  browser_session?: boolean;
  role?: string;
  mfa_required?: boolean;
  mfa_setup_required?: boolean;
  mfa_pending_token?: string;
  workspace_mfa_required?: boolean;
  workspace_mfa_setup?: boolean;
  pending?: string;
  authenticator?: boolean;
  passkey?: boolean;
};

type Credentials = { email: string; password: string; remember?: boolean };
type WorkspaceProfile = NavigationAccess & {
  id: string;
  email: string;
  name: string;
  workspace_key: string;
};

export function passwordSignIn(credentials: Credentials) {
  return identityRequest("/auth/login", {
    ...credentials,
    email: credentials.email.trim(),
  });
}

export async function listWorkspaces(access: string) {
  const response = await identityRequest("/auth/workspaces", undefined, access);
  const body: unknown = response.ok ? await response.json() : null;
  if (!Array.isArray(body)) return null;
  return body.filter(
    (item): item is Workspace =>
      typeof item?.workspace_key === "string" &&
      typeof item.tenant === "string" &&
      typeof item.role === "string",
  );
}

export async function getWorkspaceProfile(access: string, workspace: string) {
  const response = await identityRequest(
    "/auth/me",
    undefined,
    access,
    workspace,
  );
  if (!response.ok) throw new Error("Your workspace is unavailable.");
  const profile = (await response.json()) as WorkspaceProfile;
  if (profile.workspace_key !== workspace || typeof profile.role !== "string")
    throw new Error("Your workspace is unavailable.");
  return profile;
}

// Compatibility for the existing workspace auth hook.
export const authService = {
  async login(credentials: Credentials): Promise<WorkspaceProfile> {
    const response = await passwordSignIn(credentials);
    if (!response.ok) throw new Error("Sign-in failed. Try again.");
    const data: SignInResponse = await response.json();
    if (
      data.account_type !== "WORKSPACE" ||
      data.browser_session !== true ||
      !data.access
    )
      throw new Error("Use the sign-in page to complete verification.");
    const workspaces = await listWorkspaces(data.access);
    if (workspaces?.length !== 1)
      throw new Error("Use the sign-in page to choose a workspace.");
    const profile = await getWorkspaceProfile(
      data.access,
      workspaces[0].workspace_key,
    );
    applyIdentity(data.access, profile.workspace_key);
    return profile;
  },
  logout: signOut,
  async getCurrentUser(): Promise<WorkspaceProfile | null> {
    const response = await apiFetch("/auth/me");
    return response.ok ? response.json() : null;
  },
  async refreshToken(): Promise<string> {
    const access = await refreshAccessToken();
    if (!access) throw new Error("Sign in to continue.");
    return access;
  },
};
