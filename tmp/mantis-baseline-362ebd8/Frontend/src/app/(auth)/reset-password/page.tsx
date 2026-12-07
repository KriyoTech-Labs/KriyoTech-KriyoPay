"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { useLanguage } from "@/components/language-provider";
import { IdentityAlert, IdentityBack, IdentityFrame, IdentitySubmit, PasswordField, useSecretLink } from "@/features/auth/identity-frame";
import { clearIdentity, identityRequest } from "@/lib/api";

export default function ResetPasswordPage() {
  const { t } = useLanguage();
  const link = useSecretLink(["uid", "token"]);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const valid = Boolean(link?.uid && link?.token);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || !valid || !link) return;
    const form = new FormData(event.currentTarget);
    const password = form.get("password");
    if (password !== form.get("confirmation")) {
      setError("The passwords do not match.");
      (event.currentTarget.elements.namedItem("confirmation") as HTMLInputElement | null)?.focus();
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await identityRequest("/auth/password-reset/confirm", { uid: link.uid, token: link.token, new_password: password });
      if (response.status === 429) { setError("Too many recovery attempts. Wait before trying again."); return; }
      if (response.status === 400) {
        const body = await response.json().catch(() => null);
        setError(typeof body?.error === "string" ? body.error : "This reset link is invalid or has expired.");
        return;
      }
      if (!response.ok) throw new Error();
      clearIdentity();
      setDone(true);
    } catch {
      setError("Could not reset your password. Try again.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return <IdentityFrame title={t("Set a new password")} description={t("Use a unique passphrase with at least 12 characters.")}>
    {done ? <IdentityAlert success>{t("Password reset successful. You can now sign in with your new password.")}</IdentityAlert>
      : !link ? <IdentityAlert success>{t("Opening your reset link…")}</IdentityAlert>
      : !valid ? <><IdentityAlert>{t("This reset link is incomplete. Request another link to continue.")}</IdentityAlert>
        <Link className="identity-back" href="/forgot-password">{t("Request a new reset link")}</Link></>
      : <form className="identity-form" onSubmit={submit} aria-busy={busy}>
        <PasswordField name="password" label={t("New password")} disabled={busy} />
        <PasswordField name="confirmation" label={t("Confirm new password")} disabled={busy} />
        <IdentityAlert>{error}</IdentityAlert>
        <IdentitySubmit label={t("Reset password")} working={t("Updating password…")} busy={busy} />
      </form>}
    <IdentityBack label={done ? t("Go to sign in") : undefined} />
  </IdentityFrame>;
}
