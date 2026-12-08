# KriyoConnect AWS Lightsail Deployment Runbook

This document records the production setup and the repeatable steps for deploying future frontend and backend changes.

## Production setup at a glance

- **Host:** Ubuntu 24.04 on Amazon Lightsail, Mumbai (`ap-south-1`).
- **Application directory:** `/opt/kriyoconnect`.
- **Repository:** `KriyoTech-Labs/KriyoTech-KriyoPay`, branch `main`.
- **Public hostname:** `https://kriyoconnect.kriyotechlabs.com`.
- **Static IPv4 shown in Lightsail:** `3.6.13.167` (DNS should point to the instance's currently attached static IP).
- **TLS:** Caddy obtains and renews the certificate automatically. Public inbound ports are 80 and 443; SSH (22) should be restricted to the operator's current IP.
- **Runtime:** Docker Compose runs Caddy, Next.js frontend, Django backend, PostgreSQL, Redis, Celery worker, and Celery beat.
- **Persistent data:** named volumes hold PostgreSQL, Redis, uploaded media, static files, and Caddy state. Do not use `docker compose down -v` during normal operations.

Compose file: `docker-compose.production.yml`. Deployment script: `deploy/deploy.sh`.

## Initial server setup already completed

1. Created the Lightsail Ubuntu instance and attached a static IP.
2. Added Cloudflare DNS for `kriyoconnect.kriyotechlabs.com` to the static IP.
3. Opened HTTP/HTTPS and kept SSH restricted; application/database ports are internal to Docker.
4. Cloned the GitHub repository to `/opt/kriyoconnect`.
5. Created `/opt/kriyoconnect/.env.production` from `.env.production.example` and restricted it with `chmod 600`.
6. Configured production secrets, the public domain, and Zoho SMTP. The Zoho app-specific password belongs only in `.env.production`; never commit or paste it into Git/chat.
7. Started the services with Docker Compose. Caddy handles HTTPS.

The production `.env.production` file is server-only, ignored by Git, and must remain present across updates. At minimum, confirm these settings are correct there:

```dotenv
DOMAIN=kriyoconnect.kriyotechlabs.com
FRONTEND_BASE_URL=https://kriyoconnect.kriyotechlabs.com
ACME_EMAIL=info@kriyotechlabs.com
EMAIL_HOST=smtp.zoho.in
EMAIL_PORT=587
EMAIL_USE_TLS=1
EMAIL_HOST_USER=info@kriyotechlabs.com
DEFAULT_FROM_EMAIL=info@kriyotechlabs.com
```

`EMAIL_HOST_PASSWORD` must contain the current Zoho app-specific password. Do not print it when checking the file. `FRONTEND_BASE_URL` is important: invitation and password links are built from it. If it is missing, Django defaults to `http://localhost:3000`.

## Normal Git-to-Lightsail deployment

### 1. Commit and push from Windows PowerShell

From the local repository root, add only the files for the intended change, commit, and push to `main`:

```powershell
git status --short
git add <changed-file-or-files>
git commit -m "Describe the change"
git push origin main
```

Do not add `.env.production`, credentials, SSH keys, customer uploads, or local database files to Git.

### 2. Pull and deploy on Lightsail

SSH to the instance and run:

```bash
cd /opt/kriyoconnect
git status --short
git pull --ff-only origin main
```

If the server reports local tracked-file changes, stop and inspect them before pulling; do not discard them blindly. For a routine complete deployment, run the project script:

```bash
chmod +x deploy/deploy.sh deploy/backup-db.sh
./deploy/deploy.sh
```

The script builds images, starts the database and Redis, runs migrations and `collectstatic`, then starts/updates the Compose stack. For database migrations, make a backup first using the backup instructions below.

### Deploy only the changed service (when appropriate)

All commands below run from `/opt/kriyoconnect` and use the production environment and Compose file.

**Frontend-only change** (no API/schema change):

```bash
docker compose --env-file .env.production -f docker-compose.production.yml up -d --build frontend
```

**Django API/backend code change** with no database migration:

```bash
docker compose --env-file .env.production -f docker-compose.production.yml up -d --build backend
```

**Celery task, shared backend dependency, or scheduled-job change:** rebuild all backend consumers so they use the same code and Python packages:

```bash
docker compose --env-file .env.production -f docker-compose.production.yml up -d --build backend worker beat
```

**Database model/migration change:** back up the database and use the full deployment script. It runs migrations and static collection before replacing application containers:

```bash
./deploy/backup-db.sh
./deploy/deploy.sh
```

If a backend change affects both the API and frontend, rebuild both with one Compose command:

```bash
docker compose --env-file .env.production -f docker-compose.production.yml up -d --build backend frontend
```

Use `./deploy/deploy.sh` whenever unsure which services are affected.

## Verify a deployment

Check container state:

```bash
docker compose --env-file .env.production -f docker-compose.production.yml ps
```

Check the app health endpoint:

```bash
curl -fsS https://kriyoconnect.kriyotechlabs.com/api/v1/health/live
```

Inspect service logs (replace service names as needed):

```bash
docker compose --env-file .env.production -f docker-compose.production.yml logs --since=10m --tail=150 backend
docker compose --env-file .env.production -f docker-compose.production.yml logs --since=10m --tail=150 frontend
docker compose --env-file .env.production -f docker-compose.production.yml logs --since=10m --tail=150 worker
docker compose --env-file .env.production -f docker-compose.production.yml logs --since=10m --tail=100 beat
```

Redis should reply `PONG`:

```bash
docker compose --env-file .env.production -f docker-compose.production.yml exec redis redis-cli ping
```

The worker should start without `VersionMismatch` and show the Redis broker connection. Redis is already the Celery broker; it is not a separate paid service in this stack. The Python Redis client must be `redis-py >= 6.1` for the configured Celery Redis transport. That constraint is in `backend/requirements.txt`; if it changes, rebuild `backend`, `worker`, and `beat`.

## Invitations and email

- SMTP delivery was confirmed with Zoho Mail using `smtp.zoho.in`, port 587, TLS.
- An invitation link must use `https://kriyoconnect.kriyotechlabs.com`, never `localhost`.
- If an invitation needs to be resent, reissue it from the Admin UI when available. A reissued link invalidates the previous invitation link and expires after seven days.
- If a delivery says `PENDING`, inspect Redis/worker logs. If a worker is unavailable, the invitation job cannot be handled in the background.
- Never publish invitation URLs or their tokens. If a link/token has been exposed, reissue the invitation to invalidate it.

## Backups and data safety

Create a PostgreSQL backup before schema-changing deployments:

```bash
cd /opt/kriyoconnect
./deploy/backup-db.sh
```

Backups are written under `backups/` on the instance. Copy them to a separate private location and periodically verify restores. The script backs up PostgreSQL only. Since uploads use the `media_files` volume, back up that volume separately. A Docker volume on the same instance is not an off-instance backup.

Avoid destructive cleanup commands. In particular, `docker compose down -v` deletes persistent volumes, including database and uploaded-file data.

## Browser session note for testing

Tabs in the same browser profile share the app's local storage and session cookie. Signing in as Super Admin in one tab can replace the Demo account's session in another. Test the two accounts in separate browser profiles or separate browsers (for example, normal Chrome and an Incognito window).

## Deployment fixes recorded (2026-12-08)

These production fixes were committed to the repository on the date shown:

1. Added the production Docker/Compose deployment files and deployment scripts.
2. Changed the frontend build image to Debian/glibc for native Node packages and prepared `.provider-models` with the correct permissions.
3. Changed the PostgreSQL 18 persistent volume mount to `/var/lib/postgresql`.
4. Added the missing `secrets` import required for company onboarding.
5. Added the missing `Tenant` import used when an owner accepts an invitation.
6. Raised the Python Redis client minimum to 6.1 because the Celery Redis transport rejects redis-py 5.3.1.

The invitation acceptance fix and Redis client update require a backend image rebuild; the Redis update also requires rebuilding the Celery worker and beat images.
