"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { useLanguage } from "@/components/language-provider";
import { IdentityAlert } from "@/features/auth/identity-frame";
import { clearIdentity, identityRequest } from "@/lib/api";
import { AuthWrapper, AuthCard, AuthBack } from "@/mantis";
import { Button, Typography, Box, InputAdornment } from "@mui/material";
import { Visibility, VisibilityOff } from "@mui/icons-material";

export default function ResetPasswordPage() {
  const { t } = useLanguage();
  const link =
    typeof window !== "undefined"
      ? {
          uid: new URLSearchParams(window.location.search).get("uid"),
          token: new URLSearchParams(window.location.search).get("token"),
        }
      : { uid: null, token: null };
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const inFlight = useRef(false);
  const valid = Boolean(link?.uid && link?.token);

  const handleClickShowPassword = () => setShowPassword(!showPassword);
  const handleMouseDownPassword = (
    event: React.MouseEvent<HTMLButtonElement>,
  ) => event.preventDefault();
  const handleClickShowConfirmation = () =>
    setShowConfirmation(!showConfirmation);
  const handleMouseDownConfirmation = (
    event: React.MouseEvent<HTMLButtonElement>,
  ) => event.preventDefault();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || !valid || !link) return;
    const form = new FormData(event.currentTarget);
    const password = form.get("password");
    if (password !== form.get("confirmation")) {
      setError("The passwords do not match.");
      (
        event.currentTarget.elements.namedItem(
          "confirmation",
        ) as HTMLInputElement | null
      )?.focus();
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await identityRequest("/auth/password-reset/confirm", {
        uid: link.uid,
        token: link.token,
        new_password: password,
      });
      if (response.status === 429) {
        setError("Too many recovery attempts. Wait before trying again.");
        return;
      }
      if (response.status === 400) {
        const body = await response.json().catch(() => null);
        setError(
          typeof body?.error === "string"
            ? body.error
            : "This reset link is invalid or has expired.",
        );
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

  return (
    <AuthWrapper>
      <AuthCard>
        <Typography
          variant="h4"
          component="h1"
          sx={{ mb: 1, textAlign: "center" }}
        >
          {t("Set a new password")}
        </Typography>
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ mb: 3, textAlign: "center" }}
        >
          {t("Use a unique passphrase with at least 12 characters.")}
        </Typography>

        {done ? (
          <Box sx={{ textAlign: "center" }}>
            <IdentityAlert success>
              {t(
                "Password reset successful. You can now sign in with your new password.",
              )}
            </IdentityAlert>
          </Box>
        ) : !link ? (
          <Box sx={{ textAlign: "center" }}>
            <IdentityAlert success>
              {t("Opening your reset link…")}
            </IdentityAlert>
          </Box>
        ) : !valid ? (
          <>
            <IdentityAlert>
              {t(
                "This reset link is incomplete. Request another link to continue.",
              )}
            </IdentityAlert>
            <AuthBack
              href="/forgot-password"
              label={t("Request a new reset link")}
            />
          </>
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
                {t("New password")}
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
                  type={showPassword ? "text" : "password"}
                  name="password"
                  autoComplete="new-password"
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
                <Button
                  type="button"
                  onClick={handleClickShowPassword}
                  onMouseDown={handleMouseDownPassword}
                  color="secondary"
                  variant="text"
                  size="small"
                  sx={{
                    position: "absolute",
                    right: 12,
                    top: "50%",
                    transform: "translateY(-50%)",
                  }}
                >
                  {showPassword ? (
                    <VisibilityOff fontSize="small" />
                  ) : (
                    <Visibility fontSize="small" />
                  )}
                </Button>
              </Box>
            </Box>
            <Box>
              <Typography
                variant="body2"
                component="label"
                sx={{ display: "block", mb: 1, textAlign: "left" }}
              >
                {t("Confirm new password")}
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
                  type={showConfirmation ? "text" : "password"}
                  name="confirmation"
                  autoComplete="new-password"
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
                <Button
                  type="button"
                  onClick={handleClickShowConfirmation}
                  onMouseDown={handleMouseDownConfirmation}
                  color="secondary"
                  variant="text"
                  size="small"
                  sx={{
                    position: "absolute",
                    right: 12,
                    top: "50%",
                    transform: "translateY(-50%)",
                  }}
                >
                  {showConfirmation ? (
                    <VisibilityOff fontSize="small" />
                  ) : (
                    <Visibility fontSize="small" />
                  )}
                </Button>
              </Box>
            </Box>
            <IdentityAlert>{error}</IdentityAlert>
            <Button fullWidth type="submit" variant="contained" disabled={busy}>
              {busy ? t("Updating password…") : t("Reset password")}
            </Button>
          </Box>
        )}

        <AuthBack
          label={done ? t("Go to sign in") : undefined}
          onClick={() => !done && window.history.back()}
        />
      </AuthCard>
    </AuthWrapper>
  );
}
