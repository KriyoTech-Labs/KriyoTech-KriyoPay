"use client";

import { useRef, useState, type FormEvent } from "react";
import { useLanguage } from "@/components/language-provider";
import { IdentityAlert } from "@/features/auth/identity-frame";
import { identityRequest } from "@/lib/api";
import { AuthWrapper, AuthCard, AuthBack } from "@/mantis";
import { Button, Typography, Box, Link } from "@mui/material";

export default function ForgotPasswordPage() {
  const { t } = useLanguage();
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const email = String(
        new FormData(event.currentTarget).get("email") || "",
      ).trim();
      const response = await identityRequest("/auth/password-reset/request", {
        email,
      });
      if (response.status === 429) {
        setError("Too many recovery requests. Wait before trying again.");
        return;
      }
      if (!response.ok) throw new Error();
      setSent(true);
    } catch {
      setError(
        "Password recovery is temporarily unavailable. Please try again.",
      );
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <AuthWrapper>
      <AuthCard>
        <Typography
          variant="h4"
          component="h1"
          sx={{ mb: 1, textAlign: "center" }}
        >
          {t("Forgot your password?")}
        </Typography>
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ mb: 3, textAlign: "center" }}
        >
          {t("Enter the work email you use to sign in to KriyoConnect.")}
        </Typography>

        {sent ? (
          <Box sx={{ textAlign: "center" }}>
            <IdentityAlert success>
              {t(
                "If an account exists for this email address, password reset instructions will be sent.",
              )}
            </IdentityAlert>
          </Box>
        ) : (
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
                  id="recovery-email"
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
            <IdentityAlert>{error}</IdentityAlert>
            <Button fullWidth type="submit" variant="contained" disabled={busy}>
              {busy ? t("Sending…") : t("Send reset link")}
            </Button>
          </Box>
        )}

        <AuthBack />
      </AuthCard>
    </AuthWrapper>
  );
}
