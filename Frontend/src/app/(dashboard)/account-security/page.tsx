"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@mui/material";
import { useLanguage } from "@/components/language-provider";
import { IdentityAlert } from "@/features/auth/identity-frame";
import {
  passkeyCeremony,
  RecoveryCodes,
  securityRequest,
  supportsPasskeys,
  TotpEnrollment,
  VerificationCode,
  type TotpSetup,
  type VerifiedWorkspace,
} from "@/features/auth/workspace-verification";
import {
  accessToken,
  activeBranchId,
  applyIdentity,
  workspaceKey,
} from "@/lib/api";

type Security = {
  authenticator: boolean;
  passkeys: {
    id: number;
    label: string;
    created_at: string;
    last_used_at: string | null;
  }[];
  recovery_remaining: number;
  required: boolean;
  can_manage_policy: boolean;
  recent: boolean;
};
const endpoint = "/auth/security";
const panel = "grid gap-4 rounded-lg border bg-white p-5";

export default function AccountSecurityPage() {
  const { t } = useLanguage();
  const [security, setSecurity] = useState<Security>();
  const [setup, setSetup] = useState<TotpSetup>();
  const [codes, setCodes] = useState<string[]>();
  const [password, setPassword] = useState("");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [passkeys, setPasskeys] = useState(false);

  const reload = () =>
    securityRequest<Security>(
      endpoint,
      undefined,
      accessToken(),
      workspaceKey(),
    );
  useEffect(() => {
    setPasskeys(supportsPasskeys());
    void reload()
      .then(setSecurity)
      .catch((error) => setError(error.message));
  }, []);

  const enrolled = !!(security?.authenticator || security?.passkeys.length);
  const disabled = busy || (enrolled && !security?.recent);
  const request = <T,>(operation: string, data: object) =>
    securityRequest<T>(
      `${endpoint}/${operation}`,
      data,
      accessToken(),
      workspaceKey(),
    );

  async function perform(action: () => Promise<void>, success = "") {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await action();
      if (success) setMessage(success);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not update account security.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function accept(result: VerifiedWorkspace) {
    if (!result.access || !result.browser_session)
      throw new Error("Could not restore your browser session.");
    applyIdentity(result.access, workspaceKey(), activeBranchId());
    setSetup(undefined);
    setPassword("");
    if (result.recovery_codes) setCodes(result.recovery_codes);
    setSecurity(await reload());
  }

  function verifyTotp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = new FormData(event.currentTarget).get("code");
    void perform(async () => {
      if (setup)
        await accept(
          await request<VerifiedWorkspace>("totp/finish", {
            pending: setup.pending,
            code,
          }),
        );
    }, "Authenticator enabled.");
  }

  return (
    <div className="mx-auto grid max-w-3xl gap-5 p-4 md:p-8">
      <header>
        <h1 className="text-2xl font-semibold">{t("Account security")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("Manage how you verify your identity across your workspaces.")}
        </p>
      </header>
      <IdentityAlert>{error}</IdentityAlert>
      <IdentityAlert success>{message}</IdentityAlert>
      {codes ? (
        <div className={panel}>
          <RecoveryCodes codes={codes} onDone={() => setCodes(undefined)} />
        </div>
      ) : security ? (
        <>
          {enrolled && !security.recent && (
            <p className="text-sm">
              <Link
                className="font-semibold underline"
                href="/login?next=%2Faccount-security"
              >
                {t("Sign in again to change your security settings.")}
              </Link>
            </p>
          )}
          {!enrolled && (
            <div className={panel}>
              <label htmlFor="security-password" className="font-semibold">
                {t("Enter your current password to enroll a sign-in method.")}
              </label>
              <input
                id="security-password"
                type="password"
                autoComplete="current-password"
                maxLength={1024}
                className="max-w-sm rounded-md border px-3 py-2"
                value={password}
                disabled={busy}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
          )}
          <section className={panel}>
            <h2 className="text-lg font-semibold">{t("Authenticator app")}</h2>
            {security.authenticator ? (
              <>
                <p className="text-sm">
                  {t("Your authenticator app is enabled.")}
                </p>
                {security.passkeys.length > 0 && (
                  <Button
                    sx={{ width: "fit-content" }}
                    variant="outlined"
                    disabled={disabled}
                    onClick={() =>
                      void perform(async () => {
                        if (window.confirm(t("Remove your authenticator app?")))
                          await accept(
                            await request<VerifiedWorkspace>("totp/remove", {}),
                          );
                      })
                    }
                  >
                    {t("Remove authenticator")}
                  </Button>
                )}
              </>
            ) : setup ? (
              <form className="grid max-w-sm gap-4" onSubmit={verifyTotp}>
                <TotpEnrollment setup={setup} />
                <VerificationCode disabled={busy} />
                <div className="flex gap-2">
                  <Button disabled={busy}>{t("Enable authenticator")}</Button>
                  <Button
                    type="button"
                    variant="outlined"
                    disabled={busy}
                    onClick={() => setSetup(undefined)}
                  >
                    {t("Cancel")}
                  </Button>
                </div>
              </form>
            ) : (
              <Button
                className="w-fit"
                disabled={disabled || (!enrolled && !password)}
                onClick={() =>
                  void perform(async () => {
                    setSetup(
                      await request<TotpSetup>("totp/start", { password }),
                    );
                  })
                }
              >
                {t("Set up an authenticator app")}
              </Button>
            )}
          </section>
          <section className={panel}>
            <h2 className="text-lg font-semibold">{t("Passkeys")}</h2>
            {security.passkeys.length > 0 && (
              <ul className="divide-y">
                {security.passkeys.map((key) => (
                  <li
                    key={key.id}
                    className="flex items-center justify-between gap-3 py-2"
                  >
                    <span>
                      {key.label}{" "}
                      <small className="text-muted-foreground">
                        {new Date(key.created_at).toLocaleDateString()}
                      </small>
                    </span>
                    {(security.authenticator ||
                      security.passkeys.length > 1) && (
                      <Button
                        variant="outlined"
                        disabled={disabled}
                        aria-label={`${t("Remove passkey")} ${key.label}`}
                        onClick={() =>
                          void perform(async () => {
                            if (window.confirm(t("Remove this passkey?")))
                              await accept(
                                await request<VerifiedWorkspace>(
                                  "passkey/remove",
                                  { id: key.id },
                                ),
                              );
                          })
                        }
                      >
                        {t("Remove")}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {passkeys ? (
              <div className="flex flex-wrap items-end gap-2">
                <label className="grid gap-1 text-sm">
                  {t("Passkey name")}
                  <input
                    value={label}
                    maxLength={80}
                    disabled={disabled}
                    className="rounded-md border px-3 py-2"
                    onChange={(event) => setLabel(event.target.value)}
                  />
                </label>
                <Button
                  disabled={disabled || (!enrolled && !password)}
                  onClick={() =>
                    void perform(async () => {
                      await accept(
                        await passkeyCeremony(
                          endpoint,
                          "register",
                          { password, label },
                          { access: accessToken(), workspace: workspaceKey() },
                        ),
                      );
                    }, "Passkey added.")
                  }
                >
                  {t("Add a passkey")}
                </Button>
              </div>
            ) : (
              <p className="text-sm">
                {t(
                  "Passkey enrollment requires a supported browser on a secure connection.",
                )}
              </p>
            )}
          </section>
          {enrolled && (
            <section className={panel}>
              <h2 className="text-lg font-semibold">{t("Recovery codes")}</h2>
              <p className="text-sm">
                {t("Unused codes")} · {security.recovery_remaining}
              </p>
              <Button
                sx={{ width: "fit-content" }}
                variant="outlined"
                disabled={disabled}
                onClick={() =>
                  void perform(async () => {
                    if (
                      !window.confirm(
                        t(
                          "Replace your recovery codes? Every previous code will stop working.",
                        ),
                      )
                    )
                      return;
                    setCodes(
                      (
                        await request<{ recovery_codes: string[] }>(
                          "recovery",
                          {},
                        )
                      ).recovery_codes,
                    );
                    setSecurity(await reload());
                  })
                }
              >
                {t("Generate new recovery codes")}
              </Button>
            </section>
          )}
          {security.can_manage_policy && (
            <section className={panel}>
              <h2 className="text-lg font-semibold">
                {t("Workspace MFA policy")}
              </h2>
              <p className="text-sm">
                {t(
                  security.required
                    ? "MFA is required for everyone in this workspace."
                    : "MFA is optional for this workspace.",
                )}
              </p>
              {!enrolled && (
                <p className="text-sm">
                  {t("Enroll a sign-in method before changing this policy.")}
                </p>
              )}
              <Button
                sx={{ width: "fit-content" }}
                variant="outlined"
                disabled={disabled || !enrolled}
                onClick={() =>
                  void perform(async () => {
                    const required = !security.required;
                    if (
                      !window.confirm(
                        t(
                          required
                            ? "Require MFA for everyone in this workspace?"
                            : "Make workspace MFA optional?",
                        ),
                      )
                    )
                      return;
                    await request("policy", { required });
                    setSecurity(await reload());
                  })
                }
              >
                {t(security.required ? "Make MFA optional" : "Require MFA")}
              </Button>
            </section>
          )}
        </>
      ) : (
        !error && <p role="status">{t("Loading account security…")}</p>
      )}
    </div>
  );
}
