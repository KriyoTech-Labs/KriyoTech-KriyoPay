# KriyoConnect ERP identity gateway

## Architecture assessment

The browser and mobile app share Django REST Framework authentication. Django Simple JWT issues and rotates credentials, and its blacklist tracks revocation. Django membership and branch checks determine access to workspace data. The platform admin console has a separate staff identity and TOTP challenge.

The browser previously persisted JWTs in local storage. The previous web Google callback returned credentials in a URL fragment. Password recovery could leave an existing session usable, and self-serve onboarding accepted a workspace key as authority for setup changes. The implementation uses the existing user, membership, token blacklist, and OAuth state models.

## Sign-in and recovery

1. Password sign-in sends the email, password, and Remember Me choice to Django. Once Django verifies the identity, the browser looks up its active workspace memberships. A single membership opens directly, and multiple memberships present a chooser with the last-used workspace first.
2. The client verifies the chosen workspace through its authenticated profile and uses the authorized navigation catalog for the return URL or role-based landing page. Django enforces membership and branch scope on API calls. The platform console uses its own staff permissions and destination.
3. Platform staff complete their configured TOTP challenge before an authenticated browser session is issued. First-time setup shows a QR code and manual key. The server limits attempts and rejects reuse of a previously accepted code step.
4. Google sign-in is offered when a deployed browser callback is configured. The browser flow verifies one-time state and PKCE, then verifies Google's signed identity token, audience, issuer, expiry, nonce, and verified email. Only existing workspace members may use it. Platform staff use the password and TOTP flow. The Google login redirect carries the result and workspace context. [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect)
5. Password recovery returns the same confirmation for recoverable and unknown identities. A successful reset consumes the link and revokes outstanding refresh credentials. New recovery and invitation emails carry the secret in the URL fragment. Legacy query links are accepted and scrubbed by the page. Invitations validate the existing signed invitation and membership before setting up access.
6. Self-serve creation starts a signed, one-hour onboarding session scoped to the new workspace. Plan, branch, and completion operations require that session or an authenticated Owner of the same self-serve workspace. The completion step invalidates the setup session.

## Browser session

The browser receives a short-lived access token in memory and an HttpOnly, SameSite=Lax refresh cookie scoped to `/api/v1/auth/`. HTTPS deployments set the cookie's Secure flag. Cookie-backed writes check the request origin and require the browser intent header. Authentication and onboarding responses use no-store and no-referrer headers.

Access tokens last up to ten minutes. The initial refresh credential serves as the server-side session identifier. Every rotation replaces the cookie credential and blacklists the preceding one. Logout revokes the shared session identifier, clears the cookie, and signals other tabs. Without Remember Me the session expires after two hours without renewal and after at most twelve hours. Remember Me persists the cookie up to the configured JWT refresh lifetime, which defaults to fourteen days. Platform MFA assurance may expire sooner.

Native clients continue using the existing JSON JWT contract. Newly issued credentials are bound to the current Django password hash so a password change invalidates them. Access tokens issued before this rollout can remain usable through their original expiry.

## Implementation files and API

| Area                     | Files and entry points                                                                                                                                                                                   |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared authentication UI | `Frontend/src/features/auth/identity-frame.tsx`, `identity.css`, `identity.ts`, and `identity-gate.tsx`                                                                                                  |
| Public identity pages    | `Frontend/src/app/(auth)/` login, forgot password, reset password, invitation and onboarding pages, and `Frontend/src/app/(admin)/admin-mfa/page.tsx`                                                    |
| Frontend API and shell   | `Frontend/src/lib/api.ts`, `src/lib/api/client.ts`, `src/features/auth/services/authService.ts`, `src/app/layout.tsx`, `src/components/workspace-shell.tsx`, and the admin console layout                |
| Session and password     | `backend/accounts/auth.py`, `browser_sessions.py`, `password_reset.py`, `backend/partners/authentication.py`, `/api/v1/auth/{login,refresh,logout}`, and `/api/v1/auth/password-reset/{request,confirm}` |
| Staff and Google         | `backend/admin_console/{auth,mfa,totp}.py`, `backend/phase3/{views,google_gmail}.py`, existing admin MFA endpoints, and `/api/v1/auth/oauth/google/{start,callback/}`                                    |
| Invitation and signup    | `backend/invoices/views.py`, `backend/partners/services.py`, `backend/admin_console/tasks.py`, `backend/config/onboarding.py`, and the existing invitation and onboarding endpoints                      |
| Gateway and deployment   | `backend/config/settings/base.py`, `backend/config/urls/{root,legacy}.py`, `backend/requirements.txt`, `Frontend/next.config.mjs`, and `nginx/nginx.conf`                                                |

## Deployment

- Deploy the web frontend and Django changes together. Serve `/api/v1` through the same public HTTPS origin as the frontend and set `NEXT_PUBLIC_API_URL=/api/v1`. The production gateway must preserve the forwarded HTTPS scheme. Next.js rewrites are available for local development and preview.
- Set `FRONTEND_BASE_URL` to the public origin for auth email links and browser Google login. For Google, set `GOOGLE_SIGNIN_CLIENT_FILE` to the deployed OAuth client configuration and set `GOOGLE_SIGNIN_REDIRECT_URI` to the public origin followed by `/api/v1/auth/oauth/google/callback/`, including the trailing slash. Register that same URI in the Google OAuth client. Publish the Nginx configuration with the release to omit invitation, recovery, and Google callback query strings from the gateway access log.
- Rebuild the backend image with Simple JWT 5.5 or later within the configured 5.x range. Identity changes reuse the existing Django token blacklist and OAuth state tables and add no schema migration.

## Responsive behavior and verification

The sign-in layout shows the product overview and form side by side on wide screens, and prioritizes the form on small screens. The product chart is labeled as an illustration. The auth screens use native inputs, visible labels, password-manager annotations, keyboard focus states, and announced errors and status text. The MFA form accepts pasted codes and includes a manual setup path.

The user requested implementation only. Automated tests, lint, type checks, production builds, viewport checks, accessibility validation, and performance measurements were skipped. Live Google sign-in and email delivery are unverified.

## Current scope and future work

Google is the supported workspace identity provider where configured. Platform staff use the existing, separate MFA policy. Additional enterprise OIDC or SAML providers and a user-facing session/device inventory are future work. The sign-in screen links to configured support. Privacy and terms links depend on publishing actual legal pages. The self-serve wizard keeps progress in the current page and has no browser resume screen after a reload.

When verification resumes, prioritize the full password, TOTP, invite, recovery, and Google flows, cross-tab refresh and logout, tenant and branch isolation, keyboard and screen-reader behavior, and the 320 px mobile viewport. Capture initial sign-in rendering and sign-in-to-workspace timings on a production build.

## Workspace MFA, passkeys, and recovery codes

Users open **Account security** from their profile menu. They can enroll an authenticator app, add or remove named passkeys, and replace recovery codes. Workspace owners can require MFA for all members of their selected workspace after authenticating with an authenticator or passkey. Existing password-only sessions are denied at JWT authentication and refresh once policy applies. Factors are tied to the account, so an active membership in any MFA-required workspace triggers verification at account sign-in. Previously enrolled accounts continue using their factors if the owner disables the workspace requirement.

The first enrollment produces ten one-time recovery codes. Replacement invalidates the entire previous set. Codes are shown once, stored as keyed digests, and consumed atomically. Factor changes require recent verification when the account already has a factor. Removing a factor invalidates other sessions and requires keeping at least one authenticator or passkey. Password reset retains registered factors.

Browser passkeys use discoverable WebAuthn credentials with user verification required. Registration and sign-in validate the challenge, configured origin, relying-party ID, and credential ownership through the WebAuthn library. Use the configured HTTPS frontend origin and a browser with the WebAuthn JSON APIs. Google sign-in on the web continues through workspace verification when required. Native mobile password sign-in supports authenticator setup, authenticator codes, and recovery codes. Native mobile passkeys are unavailable, and Google mobile handoff requires password sign-in for accounts subject to workspace MFA. [Duo Labs WebAuthn registration](https://duo-labs.github.io/py_webauthn/registration.html) · [Duo Labs WebAuthn authentication](https://duo-labs.github.io/py_webauthn/authentication.html)

The backend dependency and schema changes are in `backend/requirements.txt` and `backend/accounts/migrations/0005_workspace_identity.py`. Enrollments, policy, and challenge records require that migration before the new backend serves requests. MFA is optional for existing workspaces until an owner enables their policy. The updated mobile app is needed for accounts that use MFA. No tests, builds, migrations, or deployment were run for this implementation.
