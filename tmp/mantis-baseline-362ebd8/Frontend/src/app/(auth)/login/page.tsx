"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { IdentityAlert, IdentityFrame, IdentitySubmit, PasswordField } from "@/features/auth/identity-frame";
import { adminLanding, safeReturnPath, workspaceLanding } from "@/features/auth/identity";
import { passkeyCeremony, securityRequest, supportsPasskeys, WorkspaceVerification, type Challenge, type VerifiedWorkspace } from "@/features/auth/workspace-verification";
import { applyIdentity, clearIdentity, identityRequest, refreshAccessToken } from "@/lib/api";
import { authStorage, authSessionStorage } from "@/lib/partner";
import { getWorkspaceProfile, listWorkspaces, passwordSignIn, type SignInResponse, type Workspace } from "@/features/auth/services/authService";

const googleReturnKey = "kriyo_google_return";

async function enterWorkspace(workspace: string, access: string, next: string) {
  const profile = await getWorkspaceProfile(access, workspace);
  let defaultBranch = "";
  if (profile.branch_scope_enabled) {
    try {
      const response = await identityRequest("/branches", undefined, access, workspace);
      if (response.ok) {
        const { branches } = await response.json();
        if (Array.isArray(branches)) {
          const authorized = branches.filter(row => row?.active === true && typeof row.id === "string");
          defaultBranch = (authorized.find(row => row.is_default) || (authorized.length === 1 ? authorized[0] : undefined))?.id || "";
        }
      }
    } catch { /* Django still applies the user's assigned branch scope. */ }
  }
  applyIdentity(access, workspace, defaultBranch);
  authStorage.setItem("kriyo_last_workspace", workspace);
  window.location.replace(workspaceLanding(profile, next));
}

export default function LoginPage() {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [expired, setExpired] = useState(false);
  const [google, setGoogle] = useState(false);
  const [googleOpen, setGoogleOpen] = useState(false);
  const [choices, setChoices] = useState<Workspace[]>([]);
  const [challenge, setChallenge] = useState<Challenge>();
  const [passkeys, setPasskeys] = useState(false);
  const [remember, setRemember] = useState(false);
  const pending = useRef("");
  const active = useRef(false);
  const booted = useRef(false);
  const next = useRef("");

  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    setPasskeys(supportsPasskeys());
    const url = new URL(window.location.href);
    next.current = safeReturnPath(url.searchParams.get("next"));
    setExpired(url.searchParams.get("reason") === "session_expired");

    const sso = url.searchParams.get("sso");
    if (sso) {
      next.current ||= safeReturnPath(authSessionStorage.getItem(googleReturnKey));
      authSessionStorage.removeItem(googleReturnKey);
      url.searchParams.delete("sso");
    }
    if (sso === "complete") {
      const workspace = url.searchParams.get("workspace") || "";
      url.searchParams.delete("workspace");
      window.history.replaceState(null, "", url);
      active.current = true;
      setBusy(true);
      applyIdentity("", workspace);
      void refreshAccessToken().then(access => {
        if (!access || !workspace) throw new Error();
        return enterWorkspace(workspace, access, next.current);
      }).catch(() => {
        clearIdentity();
        setError("Google sign-in could not be completed. Try again or use your password.");
      }).finally(() => { active.current = false; setBusy(false); });
    } else if (sso === "mfa") {
      if (next.current) url.searchParams.set("next", next.current);
      window.history.replaceState(null, "", url);
      active.current = true;
      setBusy(true);
      void securityRequest<Challenge>("/auth/mfa/google", {}).then(value => {
        clearIdentity();
        setChallenge(value);
      }).catch(() => setError("Google verification expired. Start sign-in again."))
        .finally(() => { active.current = false; setBusy(false); });
    } else if (sso === "failed") {
      if (next.current) url.searchParams.set("next", next.current);
      window.history.replaceState(null, "", url);
      setError("Google sign-in could not be completed. Try again or use your password.");
    }

    void identityRequest("/auth/oauth/google/start?providers=1").then(async response => {
      if (response.ok) setGoogle((await response.json()).google_origin === window.location.origin);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (choices.length || googleOpen || challenge) document.getElementById("identity-heading")?.focus();
  }, [choices.length, googleOpen, challenge]);

  async function openWorkspace(access: string) {
    const workspaces = await listWorkspaces(access);
    if (!workspaces) throw new Error("KriyoConnect could not load your workspace access. Try again.");
    if (!workspaces.length) throw new Error("This account has no active workspace. Ask your administrator for an invitation.");
    if (workspaces.length === 1) {
      await enterWorkspace(workspaces[0].workspace_key, access, next.current);
      return;
    }
    pending.current = access;
    const last = authStorage.getItem("kriyo_last_workspace");
    setChoices(workspaces.sort((a, b) => Number(b.workspace_key === last) - Number(a.workspace_key === last)));
  }

  async function verified(result: VerifiedWorkspace) {
    if (!result.browser_session || !result.access) throw new Error("The sign-in service could not establish a browser session.");
    if (challenge?.workspace) await enterWorkspace(challenge.workspace, result.access, next.current);
    else await openWorkspace(result.access);
    setChallenge(undefined);
  }

  async function signInWithPasskey() {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setError("");
    try { await verified(await passkeyCeremony("/auth/mfa", "passkey", { remember })); }
    catch { setError("Passkey sign-in could not be completed. Try again or use your password."); }
    finally { active.current = false; setBusy(false); }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const remember = form.has("remember");
    try {
      const response = await passwordSignIn({ email: String(form.get("email") || ""), password: String(form.get("password") || ""), remember });
      if (response.status === 429) { setError("Too many sign-in attempts. Wait before trying again."); return; }
      if (response.status === 400 || response.status === 401) { setError("Email or password is incorrect."); return; }
      if (!response.ok) { setError("The sign-in service is unavailable. Try again shortly."); return; }
      const data: SignInResponse = await response.json();
      if (data.workspace_mfa_required && data.pending) {
        clearIdentity();
        setChallenge({ pending: data.pending, workspace_mfa_setup: !!data.workspace_mfa_setup,
          authenticator: !!data.authenticator, passkey: !!data.passkey });
        return;
      }
      if (data.account_type === "ADMIN" && (data.mfa_required || data.mfa_setup_required) && typeof data.mfa_pending_token === "string") {
        clearIdentity();
        authSessionStorage.setItem("kriyopay_admin_mfa", JSON.stringify({
          mode: data.mfa_setup_required ? "setup" : "verify", pendingToken: data.mfa_pending_token,
          role: data.role, remember, next: adminLanding(next.current),
        }));
        window.location.replace("/admin-mfa");
        return;
      }
      if (!data.browser_session || typeof data.access !== "string" || !data.access) {
        setError("The sign-in service could not establish a browser session. Try again shortly.");
        return;
      }
      if (data.account_type === "ADMIN") {
        applyIdentity(data.access);
        window.location.replace(adminLanding(next.current));
        return;
      }
      await openWorkspace(data.access);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not reach the sign-in service. Try again.");
    } finally {
      active.current = false;
      setBusy(false);
    }
  }

  async function choose(workspace: Workspace) {
    if (!pending.current || active.current) return;
    active.current = true;
    setBusy(true);
    setError("");
    try {
      await enterWorkspace(workspace.workspace_key, pending.current, next.current);
    } catch {
      setError("This workspace is unavailable for your account. Choose another workspace or contact your administrator.");
    } finally {
      active.current = false;
      setBusy(false);
    }
  }

  async function signInWithGoogle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setError("");
    try {
      const workspace = String(new FormData(event.currentTarget).get("workspace") || "").trim();
      const response = await identityRequest("/auth/oauth/google/start", { workspace });
      if (response.status === 429) { setError("Too many sign-in attempts. Wait before trying again."); return; }
      if (!response.ok) throw new Error();
      const target = new URL((await response.json()).authorization_url);
      if (target.origin !== "https://accounts.google.com") throw new Error();
      authSessionStorage.setItem(googleReturnKey, next.current);
      window.location.assign(target.href);
    } catch {
      setError("Google sign-in is unavailable. Try again or use your password.");
    } finally {
      active.current = false;
      setBusy(false);
    }
  }

  const selecting = choices.length > 0;
  return <IdentityFrame showcase
    title={t(challenge ? challenge.workspace_mfa_setup ? "Set up two-factor access" : "Verify your sign-in" : selecting ? "Choose a workspace" : googleOpen ? "Sign in with Google" : "Sign in to KriyoConnect")}
    description={t(challenge ? challenge.workspace_mfa_setup ? "Choose a verification method to access your workspace." : "Complete your account verification." : selecting ? "Select the company you want to work with." : googleOpen ? "Enter the workspace ID supplied by your administrator." : "Access your enterprise workspace.")}>
    {!challenge && !selecting && !googleOpen && expired && <div className="mb-4"><IdentityAlert success>{t("Your session expired. Sign in to continue where you left off.")}</IdentityAlert></div>}
    {challenge ? <WorkspaceVerification challenge={challenge} passkeys={passkeys} onVerified={verified}
      onBack={() => { setChallenge(undefined); setError(""); }} /> : selecting ? <>
      <IdentityAlert>{error}</IdentityAlert>
      <div className="identity-choices">
        {choices.map(workspace => <button type="button" className="identity-choice" key={workspace.workspace_key} disabled={busy} onClick={() => void choose(workspace)}>
          <span aria-hidden className="identity-choice-icon">{workspace.tenant.split(/\s+/).slice(0, 2).map(word => word[0]?.toUpperCase()).join("")}</span>
          <span><strong>{workspace.tenant}</strong><small>{t(workspace.role.toLowerCase().replaceAll("_", " ").replace(/\b\w/g, letter => letter.toUpperCase()))}</small></span>
          <ArrowRight size={16} aria-hidden />
        </button>)}
      </div>
      <button type="button" className="identity-back" disabled={busy} onClick={() => {
        pending.current = "";
        setChoices([]);
        setError("");
        void identityRequest("/auth/logout", {}).catch(() => {});
      }}>{t("Back to sign in")}</button>
    </> : googleOpen ? <>
      <form className="identity-form" onSubmit={signInWithGoogle} aria-busy={busy}>
        <div className="identity-field"><label htmlFor="google-workspace">{t("Workspace ID")}</label>
          <input id="google-workspace" name="workspace" autoCapitalize="none" spellCheck={false} pattern="[A-Za-z0-9_-]{1,100}" required disabled={busy} /></div>
        <IdentityAlert>{error}</IdentityAlert>
        <IdentitySubmit label={t("Continue with Google")} working={t("Opening Google…")} busy={busy} />
      </form>
      <button type="button" className="identity-back" disabled={busy} onClick={() => { setGoogleOpen(false); setError(""); }}>{t("Use your password")}</button>
    </> : <>
      <form className="identity-form" onSubmit={submit} aria-busy={busy}>
        <div className="identity-field"><label htmlFor="identity-email">{t("Work email")}</label>
          <input id="identity-email" name="email" type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={254} required disabled={busy} /></div>
        <PasswordField name="password" label={t("Password")} current disabled={busy} />
        <div className="identity-form-options">
          <label><input type="checkbox" name="remember" disabled={busy} checked={remember} onChange={event => setRemember(event.target.checked)} />{t("Remember me")}</label>
          <Link href="/forgot-password">{t("Forgot password?")}</Link>
        </div>
        <IdentityAlert>{error}</IdentityAlert>
        <IdentitySubmit label={t("Sign in to your workspace")} working={t("Signing in…")} busy={busy} />
        {passkeys && <button type="button" className="identity-secondary" disabled={busy} onClick={() => void signInWithPasskey()}>{t("Sign in with a passkey")}</button>}
        {google && <button type="button" className="identity-secondary" disabled={busy} onClick={() => { setError(""); setGoogleOpen(true); }}>{t("Sign in with Google")}</button>}
      </form>
      <p className="identity-help">{t("New to KriyoConnect? Contact your organization administrator.")}</p>
    </>}
  </IdentityFrame>;
}
