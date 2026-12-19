"use client";

import { useRef, useState, type FormEvent } from "react";
import { useLanguage } from "@/components/language-provider";
import {
  IdentityAlert,
  IdentityBack,
  IdentityFrame,
  IdentitySubmit,
  PasswordField,
  useSecretLink,
  IdentityInput,
} from "@/features/auth/identity-frame";
import { identityRequest } from "@/lib/api";
import { apiError } from "@/lib/finance";

export default function AcceptInvitePage() {
  const { t } = useLanguage();
  const link = useSecretLink(["token"]);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!link?.token || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const form = new FormData(event.currentTarget);
      const response = await identityRequest("/auth/accept-invitation", {
        token: link.token,
        name: form.get("name"),
        password: form.get("password"),
      });
      if (response.status === 429) {
        setError("Too many invitation attempts. Wait before trying again.");
        return;
      }
      if (response.status >= 400 && response.status < 500) {
        setError(
          apiError(
            await response.json().catch(() => null),
            "This invitation is invalid or has expired.",
          ),
        );
        return;
      }
      if (!response.ok) throw new Error();
      setDone(true);
    } catch {
      setError(
        "Could not accept this invitation. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  return (
    <IdentityFrame
      title={t("Accept your workspace invitation")}
      description={t(
        "Enter your name and choose a password for a new account. Existing accounts keep their current password.",
      )}
    >
      {done ? (
        <IdentityAlert success>
          {t("Invitation accepted. Sign in to continue.")}
        </IdentityAlert>
      ) : !link ? (
        <IdentityAlert success>{t("Opening your invitation…")}</IdentityAlert>
      ) : !link.token ? (
        <IdentityAlert>
          {t(
            "This invitation link is missing its token. Ask your administrator for a new invitation.",
          )}
        </IdentityAlert>
      ) : (
        <form className="identity-form" onSubmit={submit} aria-busy={busy}>
          <IdentityInput
            label={t("Your name")}
            id="invite-name"
            name="name"
            autoComplete="name"
            maxLength={150}
            required
            disabled={busy}
          />
          <PasswordField
            name="password"
            label={t("Password")}
            hint={t("Use at least 12 characters.")}
            disabled={busy}
          />
          <IdentityAlert>{error}</IdentityAlert>
          <IdentitySubmit
            label={t("Accept invitation")}
            working={t("Accepting invitation…")}
            busy={busy}
          />
        </form>
      )}
      <IdentityBack label={done ? t("Go to sign in") : undefined} />
    </IdentityFrame>
  );
}
