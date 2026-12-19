"use client";

import {
  Button,
  ButtonBase,
  Checkbox,
  FormControlLabel,
  Typography,
  Link as MuiLink,
  Box,
} from "@mui/material";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { IdentityAlert } from "@/features/auth/identity-frame";
import {
  adminLanding,
  safeReturnPath,
  workspaceLanding,
} from "@/features/auth/identity";
import {
  passkeyCeremony,
  securityRequest,
  supportsPasskeys,
  WorkspaceVerification,
  type Challenge,
  type VerifiedWorkspace,
} from "@/features/auth/workspace-verification";
import {
  applyIdentity,
  clearIdentity,
  identityRequest,
  refreshAccessToken,
} from "@/lib/api";
import { authStorage, authSessionStorage } from "@/lib/partner";
import {
  getWorkspaceProfile,
  listWorkspaces,
  passwordSignIn,
  type SignInResponse,
  type Workspace,
} from "@/features/auth/services/authService";
import { AuthWrapper, AuthLogin } from "@/mantis";
import { ProductName } from "@/components/partner-brand";

const googleReturnKey = "kriyo_google_return";

async function enterWorkspace(workspace: string, access: string, next: string) {
  const profile = await getWorkspaceProfile(access, workspace);
  let defaultBranch = "";
  if (profile.branch_scope_enabled) {
    try {
      const response = await identityRequest(
        "/branches",
        undefined,
        access,
        workspace,
      );
      if (response.ok) {
        const { branches } = await response.json();
        if (Array.isArray(branches)) {
          const authorized = branches.filter(
            (row) => row?.active === true && typeof row.id === "string",
          );
          defaultBranch =
            (
              authorized.find((row) => row.is_default) ||
              (authorized.length === 1 ? authorized[0] : undefined)
            )?.id || "";
        }
      }
    } catch {
      /* Django still applies the user's assigned branch scope. */
    }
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
      next.current ||= safeReturnPath(
        authSessionStorage.getItem(googleReturnKey),
      );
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
      void refreshAccessToken()
        .then((access) => {
          if (!access || !workspace) throw new Error();
          return enterWorkspace(workspace, access, next.current);
        })
        .catch(() => {
          clearIdentity();
          setError(
            "Google sign-in could not be completed. Try again or use your password.",
          );
        })
        .finally(() => {
          active.current = false;
          setBusy(false);
        });
    } else if (sso === "mfa") {
      if (next.current) url.searchParams.set("next", next.current);
      window.history.replaceState(null, "", url);
      active.current = true;
      setBusy(true);
      void securityRequest<Challenge>("/auth/mfa/google", {})
        .then((value) => {
          clearIdentity();
          setChallenge(value);
        })
        .catch(() =>
          setError("Google verification expired. Start sign-in again."),
        )
        .finally(() => {
          active.current = false;
          setBusy(false);
        });
    } else if (sso === "failed") {
      if (next.current) url.searchParams.set("next", next.current);
      window.history.replaceState(null, "", url);
      setError(
        "Google sign-in could not be completed. Try again or use your password.",
      );
    }

    void identityRequest("/auth/oauth/google/start?providers=1")
      .then(async (response) => {
        if (response.ok)
          setGoogle(
            (await response.json()).google_origin === window.location.origin,
          );
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (choices.length || googleOpen || challenge)
      document.getElementById("identity-heading")?.focus();
  }, [choices.length, googleOpen, challenge]);

  async function openWorkspace(access: string) {
    const workspaces = await listWorkspaces(access);
    if (!workspaces)
      throw new Error(
        "KriyoConnect could not load your workspace access. Try again.",
      );
    if (!workspaces.length)
      throw new Error(
        "This account has no active workspace. Ask your administrator for an invitation.",
      );
    if (workspaces.length === 1) {
      await enterWorkspace(workspaces[0].workspace_key, access, next.current);
      return;
    }
    pending.current = access;
    const last = authStorage.getItem("kriyo_last_workspace");
    setChoices(
      workspaces.sort(
        (a, b) =>
          Number(b.workspace_key === last) - Number(a.workspace_key === last),
      ),
    );
  }

  async function verified(result: VerifiedWorkspace) {
    if (!result.browser_session || !result.access)
      throw new Error(
        "The sign-in service could not establish a browser session.",
      );
    if (challenge?.workspace)
      await enterWorkspace(challenge.workspace, result.access, next.current);
    else await openWorkspace(result.access);
    setChallenge(undefined);
  }

  async function signInWithPasskey() {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setError("");
    try {
      await verified(
        await passkeyCeremony("/auth/mfa", "passkey", { remember }),
      );
    } catch {
      setError(
        "Passkey sign-in could not be completed. Try again or use your password.",
      );
    } finally {
      active.current = false;
      setBusy(false);
    }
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
      const response = await passwordSignIn({
        email: String(form.get("email") || ""),
        password: String(form.get("password") || ""),
        remember,
      });
      if (response.status === 429) {
        setError("Too many sign-in attempts. Wait before trying again.");
        return;
      }
      if (response.status === 400 || response.status === 401) {
        setError("Email or password is incorrect.");
        return;
      }
      if (!response.ok) {
        setError("The sign-in service is unavailable. Try again shortly.");
        return;
      }
      const data: SignInResponse = await response.json();
      if (data.workspace_mfa_required && data.pending) {
        clearIdentity();
        setChallenge({
          pending: data.pending,
          workspace_mfa_setup: !!data.workspace_mfa_setup,
          authenticator: !!data.authenticator,
          passkey: !!data.passkey,
        });
        return;
      }
      if (
        data.account_type === "ADMIN" &&
        (data.mfa_required || data.mfa_setup_required) &&
        typeof data.mfa_pending_token === "string"
      ) {
        clearIdentity();
        authSessionStorage.setItem(
          "kriyopay_admin_mfa",
          JSON.stringify({
            mode: data.mfa_setup_required ? "setup" : "verify",
            pendingToken: data.mfa_pending_token,
            role: data.role,
            remember,
            next: adminLanding(next.current),
          }),
        );
        window.location.replace("/admin-mfa");
        return;
      }
      if (
        !data.browser_session ||
        typeof data.access !== "string" ||
        !data.access
      ) {
        setError(
          "The sign-in service could not establish a browser session. Try again shortly.",
        );
        return;
      }
      if (data.account_type === "ADMIN") {
        applyIdentity(data.access);
        window.location.replace(adminLanding(next.current));
        return;
      }
      await openWorkspace(data.access);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not reach the sign-in service. Try again.",
      );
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
      await enterWorkspace(
        workspace.workspace_key,
        pending.current,
        next.current,
      );
    } catch {
      setError(
        "This workspace is unavailable for your account. Choose another workspace or contact your administrator.",
      );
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
      const workspace = String(
        new FormData(event.currentTarget).get("workspace") || "",
      ).trim();
      const response = await identityRequest("/auth/oauth/google/start", {
        workspace,
      });
      if (response.status === 429) {
        setError("Too many sign-in attempts. Wait before trying again.");
        return;
      }
      if (!response.ok) throw new Error();
      const target = new URL((await response.json()).authorization_url);
      if (target.origin !== "https://accounts.google.com") throw new Error();
      authSessionStorage.setItem(googleReturnKey, next.current);
      window.location.assign(target.href);
    } catch {
      setError(
        "Google sign-in is unavailable. Try again or use your password.",
      );
    } finally {
      active.current = false;
      setBusy(false);
    }
  }

  const selecting = choices.length > 0;

  return (
    <AuthWrapper
      brand={
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, py: 0.5 }}>
          <Link
            href="/login"
            aria-label="KriyoTech Labs sign in"
            style={{
              display: "grid",
              justifyItems: "end",
              flexShrink: 0,
              borderRadius: 8,
            }}
          >
            <Image
              src="/kriyotech-logistics-wordmark.png"
              alt="KriyoTech Labs"
              width={300}
              height={80}
              priority
              style={{
                display: "block",
                width: "clamp(132px, 36vw, 174px)",
                height: "auto",
              }}
            />
            <Typography
              component="span"
              variant="overline"
              sx={{
                mt: -0.4,
                color: "primary.main",
                fontSize: 9,
                fontWeight: 700,
                lineHeight: 1,
                letterSpacing: ".22em",
              }}
            >
              LABS
            </Typography>
          </Link>
          <Box sx={{ borderLeft: 1, borderColor: "divider", pl: 1.5 }}>
            <Typography
              component="div"
              variant="subtitle1"
              sx={{ fontWeight: 750, lineHeight: 1.2, whiteSpace: "nowrap" }}
            >
              <ProductName />
            </Typography>
            <Typography
              component="div"
              variant="body2"
              color="text.secondary"
              sx={{ mt: 0.35, whiteSpace: "nowrap" }}
            >
              Enterprise ERP
            </Typography>
          </Box>
        </Box>
      }
    >
      <Box sx={{ textAlign: "center", mb: 3 }}>
        <Typography
          variant="h4"
          component="h1"
          id="identity-heading"
          sx={{ mb: 1 }}
        >
          {t(
            challenge
              ? challenge.workspace_mfa_setup
                ? "Set up two-factor access"
                : "Verify your sign-in"
              : selecting
                ? "Choose a workspace"
                : googleOpen
                  ? "Sign in with Google"
                  : "Sign in to KriyoConnect",
          )}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t(
            challenge
              ? challenge.workspace_mfa_setup
                ? "Choose a verification method to access your workspace."
                : "Complete your account verification."
              : selecting
                ? "Select the company you want to work with."
                : googleOpen
                  ? "Enter the workspace ID supplied by your administrator."
                  : "Access your enterprise workspace.",
          )}
        </Typography>
      </Box>

      {!challenge && !selecting && !googleOpen && expired && (
        <Box sx={{ mb: 4 }}>
          <IdentityAlert success>
            {t("Your session expired. Sign in to continue where you left off.")}
          </IdentityAlert>
        </Box>
      )}

      {challenge ? (
        <WorkspaceVerification
          challenge={challenge}
          passkeys={passkeys}
          onVerified={verified}
          onBack={() => {
            setChallenge(undefined);
            setError("");
          }}
        />
      ) : selecting ? (
        <>
          <IdentityAlert>{error}</IdentityAlert>
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2, mb: 3 }}>
            {choices.map((workspace) => (
              <ButtonBase
                type="button"
                key={workspace.workspace_key}
                disabled={busy}
                onClick={() => void choose(workspace)}
                sx={{
                  display: "grid",
                  gridTemplateColumns: "auto 1fr auto",
                  alignItems: "center",
                  gap: 2,
                  p: 2,
                  border: "1px solid",
                  borderColor: "divider",
                  borderRadius: 2,
                  "&:hover": { bgcolor: "action.hover" },
                  "&:focus-visible": {
                    outline: "2px solid",
                    outlineColor: "primary.main",
                    outlineOffset: 2,
                  },
                }}
              >
                <Box
                  aria-hidden
                  sx={{
                    width: 40,
                    height: 40,
                    borderRadius: 1.5,
                    bgcolor: "primary.light",
                    color: "primary.main",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontWeight: 700,
                    fontSize: "1rem",
                  }}
                >
                  {workspace.tenant
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((word) => word[0]?.toUpperCase())
                    .join("")}
                </Box>
                <Box sx={{ textAlign: "left" }}>
                  <strong>{workspace.tenant}</strong>
                  <Box
                    component="small"
                    sx={{ display: "block", color: "text.secondary" }}
                  >
                    {t(
                      workspace.role
                        .toLowerCase()
                        .replaceAll("_", " ")
                        .replace(/\b\w/g, (letter) => letter.toUpperCase()),
                    )}
                  </Box>
                </Box>
                <ArrowRight size={20} aria-hidden />
              </ButtonBase>
            ))}
          </Box>
          <Button
            fullWidth
            disabled={busy}
            onClick={() => {
              pending.current = "";
              setChoices([]);
              setError("");
              void identityRequest("/auth/logout", {}).catch(() => {});
            }}
            variant="outlined"
          >
            {t("Back to sign in")}
          </Button>
        </>
      ) : googleOpen ? (
        <>
          <Box
            component="form"
            onSubmit={signInWithGoogle}
            aria-busy={busy}
            sx={{ display: "flex", flexDirection: "column", gap: 2, mb: 3 }}
          >
            <Box>
              <Typography
                variant="body2"
                component="label"
                sx={{ display: "block", mb: 1, textAlign: "left" }}
              >
                {t("Workspace ID")}
              </Typography>
              <Box
                sx={{
                  width: "100%",
                  padding: "10px 14px",
                  border: "1px solid",
                  borderColor: "divider",
                  borderRadius: 1,
                  fontSize: "0.875rem",
                  "&:focus-within": {
                    outline: "2px solid",
                    outlineColor: "primary.main",
                    outlineOffset: 2,
                  },
                }}
              >
                <input
                  type="text"
                  id="google-workspace"
                  name="workspace"
                  autoCapitalize="none"
                  spellCheck={false}
                  pattern="[A-Za-z0-9_-]{1,100}"
                  required
                  disabled={busy}
                  style={{
                    width: "100%",
                    border: "none",
                    outline: "none",
                    background: "transparent",
                    fontSize: "0.875rem",
                    color: "inherit",
                  }}
                />
              </Box>
            </Box>
            <IdentityAlert>{error}</IdentityAlert>
            <Button fullWidth type="submit" variant="contained" disabled={busy}>
              {busy ? t("Opening Google…") : t("Continue with Google")}
            </Button>
          </Box>
          <Button
            fullWidth
            variant="outlined"
            disabled={busy}
            onClick={() => {
              setGoogleOpen(false);
              setError("");
            }}
          >
            {t("Use your password")}
          </Button>
        </>
      ) : (
        <>
          <Box
            component="form"
            onSubmit={submit}
            aria-busy={busy}
            sx={{ display: "flex", flexDirection: "column", gap: 2, mb: 3 }}
          >
            <Box>
              <Typography
                variant="body2"
                component="label"
                sx={{ display: "block", mb: 1, textAlign: "left" }}
              >
                {t("Work email")}
              </Typography>
              <Box
                sx={{
                  width: "100%",
                  padding: "10px 14px",
                  border: "1px solid",
                  borderColor: "divider",
                  borderRadius: 1,
                  fontSize: "0.875rem",
                  "&:focus-within": {
                    outline: "2px solid",
                    outlineColor: "primary.main",
                    outlineOffset: 2,
                  },
                }}
              >
                <input
                  type="email"
                  id="identity-email"
                  name="email"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={254}
                  required
                  disabled={busy}
                  style={{
                    width: "100%",
                    border: "none",
                    outline: "none",
                    background: "transparent",
                    fontSize: "0.875rem",
                    color: "inherit",
                  }}
                />
              </Box>
            </Box>
            <Box>
              <Typography
                variant="body2"
                component="label"
                sx={{ display: "block", mb: 1, textAlign: "left" }}
              >
                {t("Password")}
              </Typography>
              <Box
                sx={{
                  width: "100%",
                  padding: "10px 14px",
                  border: "1px solid",
                  borderColor: "divider",
                  borderRadius: 1,
                  fontSize: "0.875rem",
                  "&:focus-within": {
                    outline: "2px solid",
                    outlineColor: "primary.main",
                    outlineOffset: 2,
                  },
                }}
              >
                <input
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  disabled={busy}
                  required
                  style={{
                    width: "100%",
                    border: "none",
                    outline: "none",
                    background: "transparent",
                    fontSize: "0.875rem",
                    color: "inherit",
                  }}
                />
              </Box>
            </Box>
            <Box
              sx={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 1,
              }}
            >
              <FormControlLabel
                label={t("Remember me")}
                control={
                  <Checkbox
                    size="small"
                    name="remember"
                    disabled={busy}
                    checked={remember}
                    onChange={(event) => setRemember(event.target.checked)}
                  />
                }
              />
              <MuiLink
                component={Link}
                href="/forgot-password"
                sx={{
                  color: "text.primary",
                  textDecoration: "none",
                  "&:hover": { textDecoration: "underline" },
                }}
              >
                {t("Forgot password?")}
              </MuiLink>
            </Box>
            <IdentityAlert>{error}</IdentityAlert>
            <Button fullWidth type="submit" variant="contained" disabled={busy}>
              {busy ? t("Signing in…") : t("Sign in to your workspace")}
            </Button>
            {passkeys && (
              <Button
                fullWidth
                variant="outlined"
                disabled={busy}
                onClick={() => void signInWithPasskey()}
              >
                {t("Sign in with a passkey")}
              </Button>
            )}
            {google && (
              <Button
                fullWidth
                variant="outlined"
                disabled={busy}
                onClick={() => {
                  setError("");
                  setGoogleOpen(true);
                }}
              >
                {t("Sign in with Google")}
              </Button>
            )}
          </Box>
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ textAlign: "center" }}
          >
            {t("New to KriyoConnect? Contact your organization administrator.")}
          </Typography>
        </>
      )}
    </AuthWrapper>
  );
}
