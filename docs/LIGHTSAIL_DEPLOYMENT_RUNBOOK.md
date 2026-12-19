# Deploy CollectFlow to AWS Lightsail

Use GitHub Actions for Test and release builds, GitHub Container Registry (GHCR) for images, and Docker Compose on Lightsail for Pre-Prod and Prod. A repository maintainer approves releases in GitHub. An operator deploys the approved release over restricted SSH. Use the examples below to build the deployment files in a reviewed PR before provisioning AWS. This runbook is the deployment guide and the examples require configuration and a rehearsal.

## 1. Pick the environment layout and check credits

| Environment | Git branch | Runtime                                                  | Data and access                                          |
| ----------- | ---------- | -------------------------------------------------------- | -------------------------------------------------------- |
| Test        | `testing`  | Disposable PostgreSQL and Redis on GitHub-hosted runners | Synthetic fixtures and stubbed payment integrations      |
| Pre-Prod    | `preprod`  | `preprod.example.com` on demand                          | Testers only, synthetic fixtures, Razorpay Test Mode     |
| Prod        | `prod`     | `app.example.com` 24/7                                   | Synthetic demo until approved for live data and payments |

For the demo, run two separate Compose projects on one 8 GB Ubuntu Lightsail instance in Mumbai (`ap-south-1`). Start Pre-Prod for release checks and stop its containers afterward. Before live payments or customer data, deploy Pre-Prod on a separate host. A temporary host for release windows gives you separate compute without a second full-month bundle. The Prod instance is a single point of failure. Measure restore time and acceptable data loss before making uptime commitments.

| Setup                                                                      | Monthly budget | 12 months | Headroom on $1,000 |
| -------------------------------------------------------------------------- | -------------: | --------: | -----------------: |
| 8 GB Prod VM at $44 with shared Pre-Prod and $6–$11 for backups/monitoring |        $50–$55 | $600–$660 |          $340–$400 |
| 8 GB Prod VM plus 4 GB dedicated Pre-Prod VM at $24 and the same allowance |        $74–$79 | $888–$948 |           $52–$112 |

1. In **AWS Console → Billing and Cost Management → Credits**, verify the balance, expiration date, and service eligibility for Lightsail and any AWS backup or monitoring services. A full $1,000 over 12 months averages $83.33/month. The table assumes low traffic and excludes tax, domain fees, third-party charges, and GitHub overages. [AWS credits](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/useconsolidatedbilling-credits.html) · [Lightsail pricing](https://aws.amazon.com/lightsail/pricing/)
2. In **Budgets**, create an $80 monthly cost budget. Exclude credits from calculated spend and set actual spend notifications at $60 and $80. Use an email address the operator monitors. Alerts can arrive after spend has accrued. [AWS Budgets](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html)
3. Review GitHub Actions and GHCR usage under the repository owner's billing plan. Set short retention for routine build artifacts and retain manifests and images for the currently deployed release, the previous healthy release, and active release candidates. [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)
4. Review actual spend weekly in month one and monthly thereafter. Check snapshots, storage, logs, unattached IPs, and temporary instances. Lightsail bills a stopped VM until it is deleted. [Lightsail billing rules](https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-frequently-asked-questions-faq-billing-and-account-management.html)

## 2. Prepare the deployment PR

1. Add `compose.lightsail.yml` at the repository root using the example in step 5. The existing [development Compose file](../docker-compose.yml) and [deployment script](../deploy.sh) have a different lifecycle. The Lightsail Compose file publishes only loopback app ports, pulls image digests, and stores state in environment-specific directories and volumes.
2. Add a `.dockerignore` in each build context, `backend/` and `Frontend/`. Exclude local `.env*` files, credentials and key directories, local databases, private uploads, logs, Celery state, and build caches such as `node_modules` and `.next`. The current Dockerfiles copy their build contexts. Verify a clean checkout builds and inspect the built images for unexpected files.
3. Build the frontend with the repository's locked build dependencies available during the build stage. If you use a multi-stage Dockerfile, copy only what the runtime needs to its final stage. Use the same-origin browser path `/api/v1`, which is already the fallback in [the frontend API client](../Frontend/src/lib/api.ts). Check server-side requests separately and set an environment-specific internal origin at runtime if needed. Smoke-test from both public hostnames. [Next.js environment variables](https://nextjs.org/docs/app/guides/environment-variables)
4. Set `STATIC_ROOT = BASE_DIR / "staticfiles"` in the deployed Django settings before using `collectstatic`. Use `STATIC_URL = "/static/"` for the host Nginx location below. Verify Django admin assets and any enabled upload flows. The backend API and worker must share the private financial evidence mount at `/app/private_media`, the default sibling directory to `MEDIA_ROOT`. Keep private files behind authorized application endpoints. [Financial evidence storage](../backend/settlements/storage.py)
5. Use the existing `/api/v1/health/live` and `/api/v1/health/ready` endpoints. Override the backend Dockerfile's current health check in the Compose file. If realtime fleet features are enabled, test an ASGI entry point such as `uvicorn config.asgi:application --host 0.0.0.0 --port 8000` and test WebSocket routing during Pre-Prod acceptance.
6. Review the existing [ECS workflow](../.github/workflows/cd.yml) before merging the PR. It currently attempts staging deployments when `main` receives a push. If nothing relies on that path, disable or retarget it before seeding the Lightsail release branches. Check for other live AWS deployment workflows before changing their triggers.

### Seed branches from the approved baseline

Run locally after the baseline PR merges. First inspect the remote results. If a branch exists, review its history and use the existing branch if appropriate.

```bash
git fetch origin
git ls-remote --heads origin testing preprod prod
# Once confirmed that these are new branches:
git branch testing origin/main
git branch preprod origin/main
git branch prod origin/main
git push origin testing preprod prod
```

Configure reviewed PRs, required CI checks, and blocked force pushes for all three branches. Point feature PRs to `testing`. Apply deployment environment rules where the GitHub plan supports them. Record the approving review and the operator deployment in the promotion PR. [GitHub deployment environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)

## 3. Configure Test and immutable release builds

Extend [CI](../.github/workflows/ci.yml) instead of setting up a Jenkins server.

1. Add `testing`, `preprod`, and `prod` to PR checks. Run backend lint and tests, migrate a disposable PostgreSQL 18 database, run `python manage.py makemigrations --check --dry-run`, and keep the Redis CI service available. Run frontend lint, type checking, tests, and both Docker builds. Run PR builds with read-only permissions and without live integration secrets. Fix any failing baseline checks before making them required.
2. On a successful push to `testing`, run the image-publish job after all required checks. Give that job `contents: read` and `packages: write`. Reuse the workflow's GHCR login with `GITHUB_TOKEN`. Build `linux/amd64` for the Ubuntu Lightsail image in this guide and tag both packages with the commit SHA for lookup. Deploy using the digest outputs, which stay fixed even if a tag changes.
3. Give the frontend and backend build steps IDs such as `frontend` and `backend`. Pass their digest outputs into the manifest step through `env`. Pass the actual lowercase GHCR paths used by the build steps as `FRONTEND_REPO` and `BACKEND_REPO`.

```bash
# GitHub Actions shell step after the two image pushes
set -euo pipefail
printf 'COMMIT_SHA=%s\nSOURCE_TREE=%s\nBACKEND_IMAGE=%s@%s\nFRONTEND_IMAGE=%s@%s\n' \
  "$GITHUB_SHA" "$(git rev-parse HEAD^{tree})" \
  "$BACKEND_REPO" "$BACKEND_DIGEST" "$FRONTEND_REPO" "$FRONTEND_DIGEST" > release.env
```

Use `${{ steps.backend.outputs.digest }}` and `${{ steps.frontend.outputs.digest }}` for the digest variables. Upload `release.env` as a workflow artifact and keep a copy with the approved promotion record. Each record should identify the CI run, source commit and tree, both digests, and the approved Compose and proxy configuration. Before a deployment, compare the target merge's source tree with `SOURCE_TREE`. If they differ, test and publish a fresh candidate. Review references in the manifest against the intended GHCR repositories and a full `sha256:` digest before passing it to Compose.

## 4. Provision the Lightsail host

1. In **Lightsail → Instances → Create instance**, choose **Asia Pacific (Mumbai)**, **Linux/Unix → OS Only → Ubuntu LTS**, and the public IPv4 **8 GB** bundle. Name it `collectflow-prod-mumbai`.
2. In **Networking**, attach a static IPv4 address. Allow TCP 80 and 443. Restrict TCP 22 to the operator's trusted IP or approved remote access path, and review IPv6 rules independently if enabled. Add DNS A records for `app.example.com` and `preprod.example.com`. Substitute your actual hostnames throughout. Add AAAA records only when IPv6 connectivity and firewall rules are ready. [Lightsail static IP setup](https://docs.aws.amazon.com/lightsail/latest/userguide/lightsail-create-static-ip.html)
3. Connect as the Ubuntu operator. Install Docker Engine and the Compose plugin from Docker's official Ubuntu APT repository. Use `sudo` for Docker in the examples and limit this access to trusted operators. [Install Docker on Ubuntu](https://docs.docker.com/engine/install/ubuntu/)

```bash
sudo apt update
sudo apt install -y nginx certbot acl
sudo systemctl enable --now docker nginx
sudo docker version
sudo docker compose version
sudo nginx -t
sudo install -d -m 0750 /opt/collectflow /opt/collectflow/preprod /opt/collectflow/prod
```

4. Use a registry account with read access to both private GHCR packages. With a PAT classic scoped to `read:packages`, sign in on the host under the same identity that runs Docker. Treat the cached registry credentials as secrets. [GHCR authentication](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry)

```bash
read -rsp 'GHCR read token: ' GHCR_TOKEN
printf '\n'
printf '%s' "$GHCR_TOKEN" | sudo docker login ghcr.io -u YOUR_GITHUB_USER --password-stdin
unset GHCR_TOKEN
```

5. Install the reviewed Compose configuration at `/opt/collectflow/compose.lightsail.yml`, owned by root. Store `runtime.env` and release manifests in the environment subdirectories. Use `sudoedit` for runtime secrets and mode `0600`. Run the deployment commands from a root shell on the host. Keep the approved deployment files and release records recoverable from outside the VM.

## 5. Configure Compose and runtime variables

Example `compose.lightsail.yml`. Review and pin tested dependency image versions before live use. The memory values are initial ceilings for rehearsal. Verify memory, disk, and CPU under normal and concurrent load.

```yaml
x-logging: &logging
  driver: json-file
  options:
    max-size: "10m"
    max-file: "3"

x-django: &django
  image: ${BACKEND_IMAGE:?Set the approved backend image digest}
  env_file: ["${ENV_DIR:?Set the absolute environment directory}/runtime.env"]
  restart: unless-stopped
  logging: *logging
  volumes:
    - ${ENV_DIR}/media:/app/media
    - ${ENV_DIR}/private_media:/app/private_media
    - ${ENV_DIR}/staticfiles:/app/staticfiles
  depends_on:
    postgres:
      condition: service_healthy
    redis:
      condition: service_healthy

services:
  postgres:
    image: postgres:18-alpine
    restart: unless-stopped
    logging: *logging
    mem_limit: ${POSTGRES_MEMORY:-768m}
    environment:
      POSTGRES_DB: ${POSTGRES_DB:?Set POSTGRES_DB}
      POSTGRES_USER: ${POSTGRES_USER:?Set POSTGRES_USER}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?Set POSTGRES_PASSWORD}
    volumes: [postgres_data:/var/lib/postgresql]
    healthcheck:
      test: ["CMD-SHELL", 'pg_isready -U "$$POSTGRES_USER" -d "$$POSTGRES_DB"']
      interval: 10s
      timeout: 5s
      retries: 6

  redis:
    image: redis:7-alpine
    restart: unless-stopped
    logging: *logging
    mem_limit: ${REDIS_MEMORY:-384m}
    command:
      [
        "redis-server",
        "--appendonly",
        "yes",
        "--maxmemory",
        "${REDIS_MAXMEMORY:-192mb}",
        "--maxmemory-policy",
        "noeviction",
      ]
    volumes: [redis_data:/data]
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 5s
      retries: 6

  backend:
    <<: *django
    mem_limit: ${API_MEMORY:-768m}
    ports: ["127.0.0.1:${API_PORT:?Set API_PORT}:8000"]
    command:
      [
        "gunicorn",
        "config.wsgi:application",
        "--bind",
        "0.0.0.0:8000",
        "--workers",
        "2",
        "--timeout",
        "120",
      ]
    healthcheck:
      test:
        [
          "CMD-SHELL",
          'curl -fsS -H "Host: $$APP_HOSTNAME" -H "X-Forwarded-Proto: https" http://127.0.0.1:8000/api/v1/health/ready >/dev/null',
        ]
      interval: 15s
      timeout: 5s
      retries: 6
      start_period: 30s

  celery-worker:
    <<: *django
    mem_limit: ${WORKER_MEMORY:-768m}
    command:
      [
        "celery",
        "-A",
        "config",
        "worker",
        "-P",
        "solo",
        "-l",
        "info",
        "-Q",
        "celery,default,extraction,webhook,email,reconciliation,fleet",
      ]
    healthcheck:
      disable: true

  celery-beat:
    <<: *django
    mem_limit: ${BEAT_MEMORY:-256m}
    command:
      [
        "celery",
        "-A",
        "config",
        "beat",
        "-l",
        "info",
        "--scheduler",
        "django_celery_beat.schedulers:DatabaseScheduler",
      ]
    healthcheck:
      disable: true

  frontend:
    image: ${FRONTEND_IMAGE:?Set the approved frontend image digest}
    restart: unless-stopped
    logging: *logging
    mem_limit: ${FRONTEND_MEMORY:-512m}
    ports: ["127.0.0.1:${WEB_PORT:?Set WEB_PORT}:3000"]

volumes:
  postgres_data:
  redis_data:
```

Example **Pre-Prod** `runtime.env`. Start with this template. The repository's root `.env.example` currently contains merge-conflict markers. Use a different secret for every placeholder and environment. Generate a hex value with `openssl rand -hex 32`. Generate a URL-safe Fernet key with the project's Python environment using `python -c 'from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())'`. Store the field encryption and webhook encryption keys in the recovery credential store. Keep them stable across releases so encrypted data remains readable.

```dotenv
ENV_DIR=/opt/collectflow/preprod
APP_HOSTNAME=preprod.example.com
WEB_PORT=3101
API_PORT=8101
DJANGO_SETTINGS_MODULE=config.settings
DJANGO_ENV=staging
DJANGO_DEBUG=0
DJANGO_SECRET_KEY=REPLACE
DJANGO_ALLOWED_HOSTS=preprod.example.com
CORS_ALLOWED_ORIGINS=https://preprod.example.com
FIELD_ENCRYPTION_KEY=REPLACE_FERNET_KEY
WEBHOOK_FERNET_KEY=REPLACE_DIFFERENT_FERNET_KEY
POSTGRES_DB=collectflow
POSTGRES_USER=collectflow
POSTGRES_PASSWORD=REPLACE
POSTGRES_HOST=postgres
POSTGRES_PORT=5432
DJANGO_TEST_SQLITE=0
REDIS_URL=redis://redis:6379/0
FLEET_CACHE_URL=redis://redis:6379/2
STORAGE_BACKEND=local
EXTRACTION_PROVIDER=manual
RAZORPAY_KEY_ID=REPLACE_TEST_KEY_ID
RAZORPAY_KEY_SECRET=REPLACE_TEST_KEY_SECRET
RAZORPAY_WEBHOOK_SECRET=REPLACE_TEST_WEBHOOK_SECRET
POSTGRES_MEMORY=512m
REDIS_MEMORY=256m
REDIS_MAXMEMORY=128mb
API_MEMORY=640m
WORKER_MEMORY=640m
BEAT_MEMORY=192m
FRONTEND_MEMORY=384m
```

For Prod, set `ENV_DIR=/opt/collectflow/prod`, `APP_HOSTNAME=app.example.com`, `WEB_PORT=3100`, `API_PORT=8100`, and `DJANGO_ENV=production`. Update host and origin settings, use independent secrets, and omit the smaller Pre-Prod memory overrides to use Compose defaults. Leave payment keys and the live webhook disabled for the initial demo. Enable outbound integrations deliberately after confirming their destinations. Set trusted CSRF origins in Django if a feature uses cross-origin submissions and verify login and form submission over HTTPS. Test that sessions and cookies remain separate by hostname.

Before starting any stack, set ownership for the bind mounts using the UID and GID of the approved backend image's runtime user. Run this as root after authenticating to GHCR. Repeat with the Prod path when preparing Prod.

```bash
root=/opt/collectflow/preprod
backend_image='ghcr.io/OWNER/REPO/backend@sha256:REPLACE_WITH_APPROVED_DIGEST'
docker pull "$backend_image"
app_uid=$(docker run --rm --entrypoint id "$backend_image" -u)
app_gid=$(docker run --rm --entrypoint id "$backend_image" -g)
install -d -m 0700 -o "$app_uid" -g "$app_gid" "$root/media" "$root/private_media"
install -d -m 0755 -o "$app_uid" -g "$app_gid" "$root/staticfiles"
setfacl -m u:www-data:--x /opt/collectflow "$root"
```

The ACL allows Nginx to traverse the parent directories to read static assets. The private upload directories stay accessible only to the app runtime user and authorized operators. Keep the bind-mount owner consistent across releases. Never run `docker compose down -v` against an environment you intend to keep.

For an existing PostgreSQL database, test a dump and restore before replacing its volume or changing the mount. PostgreSQL 18 stores its versioned data directory under `/var/lib/postgresql`. Confirm persistence by replacing the container in Pre-Prod and re-reading a test record. [PostgreSQL Docker image storage](https://github.com/docker-library/docs/blob/master/postgres/content.md)

## 6. Configure DNS, TLS, and Nginx routing

1. Make sure the DNS A records resolve to the Lightsail static address. Create `/var/www/acme`. Start with an HTTP server block for both hostnames serving `location ^~ /.well-known/acme-challenge/ { root /var/www/acme; }` and returning a temporary 404 elsewhere. Run `sudo nginx -t` and reload Nginx.
2. On the shared host, obtain a separate certificate per hostname so Pre-Prod can move independently. Run these commands only for names currently pointing to that host.

```bash
sudo certbot certonly --webroot -w /var/www/acme -d app.example.com
sudo certbot certonly --webroot -w /var/www/acme -d preprod.example.com
```

3. Put these headers in `/etc/nginx/snippets/collectflow-proxy.conf`. Use loopback targets and have Nginx overwrite the proxy headers.

```nginx
proxy_http_version 1.1;
proxy_set_header Host $host;
proxy_set_header X-Real-IP $remote_addr;
proxy_set_header X-Forwarded-For $remote_addr;
proxy_set_header X-Forwarded-Proto $scheme;
```

4. Use the following Pre-Prod HTTPS block and replace the documentation IP with the testers' approved public egress IP or VPN egress range. IP allowlisting leaves the HTTP Authorization header available for CollectFlow API tokens. The exact Razorpay callback path has a separate access rule and still validates the provider signature in Django. If realtime is enabled, configure Nginx upgrade headers for the app's WebSocket route and verify it over `wss://`.

```nginx
server {
    listen 443 ssl;
    server_name preprod.example.com;
    ssl_certificate /etc/letsencrypt/live/preprod.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/preprod.example.com/privkey.pem;
    client_max_body_size 20m;

    allow 192.0.2.10/32;
    deny all;

    location = /api/v1/billing/razorpay/webhook {
        allow all;
        include snippets/collectflow-proxy.conf;
        proxy_pass http://127.0.0.1:8101;
    }
    location = /api/v1/health/ {
        return 404;
    }
    location /api/ {
        include snippets/collectflow-proxy.conf;
        proxy_read_timeout 120s;
        proxy_pass http://127.0.0.1:8101;
    }
    location /admin/ {
        include snippets/collectflow-proxy.conf;
        proxy_pass http://127.0.0.1:8101;
    }
    location /static/ {
        alias /opt/collectflow/preprod/staticfiles/;
    }
    location / {
        include snippets/collectflow-proxy.conf;
        proxy_pass http://127.0.0.1:3101;
    }
}
```

5. Create the Prod block with its own certificate, ports `8100` and `3100`, and the Prod static directory. Keep demo access restricted if the demo is private. Return 404 on the exact Prod payment callback route until live activation, then proxy it to Django. Apply access restrictions to diagnostics and operator-only admin URLs. Use authorized routes or signed access for uploads that require authorization. Allow the HTTP ACME path and redirect other HTTP traffic to HTTPS using a `location /` block. Disable the default Nginx site on this dedicated host.
6. Verify syntax, reload, and test renewal. Configure a Certbot deploy hook to run `nginx -t && systemctl reload nginx` after successful renewal. Verify the timer with `systemctl list-timers`.

```bash
sudo nginx -t
sudo systemctl reload nginx
sudo certbot renew --dry-run
```

## 7. Back up and rehearse restoration

1. Create a private S3 bucket in Mumbai with Block Public Access, encryption at rest, and a lifecycle rule sized to your budget. Begin with 14 daily backups and retain pre-release backups long enough for the rollback window. Apply separate permissions to the backup writer and recovery operator. Scope credentials to the backup bucket and environment prefix. Keep the credential profile readable only by the backup operator, outside the Compose files. [Amazon S3 pricing](https://aws.amazon.com/s3/pricing/)
2. Schedule a nightly backup as a root-owned systemd timer or cron job. Install the AWS CLI and configure the scoped backup profile. Coordinate backups with deployments. For a coherent database-and-file backup, pause writes from Django, Celery, and scheduled jobs for the capture or use a tested consistent snapshot procedure. A matched restore matters for financial evidence stored as both database records and files.
3. Run the example from the locked deployment context in step 9 once PostgreSQL is healthy. Run on the intended environment and keep local backup staging files root-only. Replace the bucket name. Run a pre-release backup whenever there is state to preserve.

```bash
umask 077
backup_dir=$(mktemp -d)
stamp=$(date -u +%Y%m%dT%H%M%SZ)
"${compose[@]}" exec -T postgres sh -c \
  'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom' \
  > "$backup_dir/postgres.dump"
tar -C "$root" -czf "$backup_dir/uploads.tar.gz" media private_media
(cd "$backup_dir" && sha256sum postgres.dump uploads.tar.gz > SHA256SUMS)
aws s3 cp "$backup_dir/" "s3://YOUR_BACKUP_BUCKET/$target/$stamp/" --recursive --only-show-errors
```

Confirm all three objects arrived and record their S3 prefix. Configure the scheduled job to alert on failure or a stale successful backup. Remove local staging files after verification to keep disk usage bounded. Keep encryption keys and other recovery credentials separately protected. For planned recovery, record the image digests, Compose project name, and release configuration. Redis queue state lives on a local volume. Document how you will reconcile pending work and replay eligible webhook events after a restore.

4. Restore on an isolated host or Compose project using a fresh database, the matching image digests, and the recovery keys. Download all three objects, verify checksums with `sha256sum -c SHA256SUMS`, and keep workers and integrations disabled while you restore. Feed the dump to PostgreSQL in the recovery project.

```bash
# Run only with the Compose context for a fresh recovery database
"${compose[@]}" exec -T postgres sh -c \
  'pg_restore --exit-on-error --no-owner -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < postgres.dump
tar -tzf uploads.tar.gz
# After confirming the archive has only the expected directories:
tar -C "$root" -xzf uploads.tar.gz
```

Recheck permissions, verify login and tenant separation, and retrieve an authorized sample file. Compare record counts or known transactions. Measure time to restore and age of the recovered data. Report both before live operation.

## 8. Configure and verify sandbox payments

1. In the Razorpay Dashboard switch to **Test Mode**, generate the test API key pair, and put it in Pre-Prod's `runtime.env`. Create a separate random webhook secret and set `RAZORPAY_WEBHOOK_SECRET` to that value. [Razorpay Test Mode](https://razorpay.com/blog/instant-payment-gateway-activation-india/)
2. After Pre-Prod starts, register `https://preprod.example.com/api/v1/billing/razorpay/webhook` in the Test Mode webhook settings. The route in [the repo](../backend/invoices/urls.py) has no trailing slash. Subscribe to the events relevant to the flow, including `payment.captured`, `payment.failed`, and `order.paid`. Test refund events only if refund workflows are being released. [Razorpay webhook testing](https://hdfcbank-collectnow-docs.razorpay.com/webhooks/validate-test/)
3. Create a synthetic tenant and test invoice using the app's onboarding or admin flow. Exercise a successful payment and a failed payment. Confirm that the webhook is delivered, Celery processes it, and the expected invoice and payment records reflect it. Where a provider retry is available, verify that delivery of the same event again produces no duplicate payment or ledger entry.
4. Keep the Pre-Prod callback online until asynchronous checks finish. Disable the test webhook before long shutdowns if continued test deliveries would cause retries or alerts. Keep live webhook and payment credentials exclusively on the live Prod host after the go-live gates pass.

## 9. Deploy an approved candidate

Open a promotion PR from `testing` to `preprod`. After merge, verify the release manifest against the GitHub Actions run and install it as `/opt/collectflow/preprod/release.env`. Use root ownership and mode `0600`. Copy over any reviewed deployment config changes and keep a copy of the previous known-good configuration. For Prod, repeat the approval and promote the same manifest from `preprod` to `prod`.

Run the following commands in Bash from a root shell on the correct host. Keep one release session open from backup through smoke test so the release lock remains held.

```bash
set -euo pipefail
target=preprod                        # Change to prod only for an approved Prod release
case "$target" in preprod|prod) ;; *) exit 2 ;; esac
root="/opt/collectflow/$target"
exec 9>/run/lock/collectflow-release.lock
flock -n 9 || { echo 'A release or coordinated backup is running.' >&2; exit 1; }
compose=(docker compose --project-name "collectflow-$target"
  --env-file "$root/runtime.env" --env-file "$root/release.env"
  -f /opt/collectflow/compose.lightsail.yml)

"${compose[@]}" config --quiet
"${compose[@]}" pull
"${compose[@]}" up -d --wait --wait-timeout 120 postgres redis
# If the environment already has state, coordinate writes and take the verified backup here.
"${compose[@]}" run --rm --no-deps backend python manage.py check --deploy
"${compose[@]}" run --rm --no-deps backend python manage.py migrate --plan
"${compose[@]}" run --rm --no-deps backend python manage.py migrate --noinput
"${compose[@]}" run --rm --no-deps backend python manage.py collectstatic --noinput
"${compose[@]}" up -d --wait --wait-timeout 180 backend frontend celery-worker celery-beat
"${compose[@]}" ps
```

For the first deployment, set up application operator accounts and test fixtures via the approved bootstrap path. For later releases, drain workers and plan maintenance before changes that are incompatible with the running code. If upgrading PostgreSQL or Redis images, treat that as a separate infrastructure change with a backup and rehearsal before any data service is recreated. With application-only changes, establish that the pinned data images and settings are unchanged. If migrations fail, stop the release and investigate before running them again.

### Verify the release from outside the host

- Open the correct hostname over HTTPS. For Pre-Prod readiness, run `curl -fsS https://preprod.example.com/api/v1/health/ready` from an approved tester address. Verify that Django reports PostgreSQL and Redis healthy. Check the deployed frontend and admin static assets in a browser.
- Confirm login, tenant isolation, invoice creation, an authorized upload/download, and one background job from enqueue to completion. Review API and worker logs and verify only one Beat instance is active. Run the sandbox payment checks in Pre-Prod. Run realtime fleet smoke tests if the release enables them.
- On the shared host, check `docker stats --no-stream`, `free -h`, and `df -h` with both stacks running. Check Lightsail CPU utilization and burst capacity, response time, and queue backlog. If running Pre-Prod affects Prod, move Pre-Prod to a separate host.
- Record the deployed manifest, reviewer and operator, deployment time, migration result, and smoke-test results. Keep the previous healthy manifest for rollback. Stop the shared Pre-Prod stack with `"${compose[@]}" stop` while the context points to `preprod`. For a temporary VM, preserve approved artifacts and any needed synthetic fixtures, then delete the VM and release unused IPs. Check that DNS and webhook targets reflect the shutdown.

## 10. Roll back, operate, and go live

**Application failure:** Keep the failed release logs. If the current database schema is compatible with the previous application, restore the previous manifest and matching deployment configuration, pull it, refresh static assets from that backend image, and recreate the app services. Verify readiness and business smoke tests. Keep the database and upload volumes in place.

**Schema or data failure:** Pause writes and workers. Restore the last verified database and matching uploads into an isolated recovery project. Validate data and the application before switching traffic. Record any transactions made since the backup and reconcile payment events and pending jobs. Avoid a blind migration downgrade.

**Routine operations:** Monitor HTTP errors and availability, disk space, memory, CPU burst capacity, Celery backlog, backup freshness, and TLS renewal. Patch Ubuntu and dependency images on a planned cadence. Keep log retention bounded. Check gross spend, credit expiry, snapshots, unused IPs, and temporary hosts. Once a month, restore a backup to prove recovery still works.

**Before live payments:** Move Pre-Prod to its own host, repeat releases there, and verify the corrected DNS, TLS, and sandbox callback. Approve recovery targets based on the restore rehearsal, confirm backup alerts reach the operator, and verify payment reconciliation and webhook idempotency. Then configure the live Razorpay keys and separate live webhook secret on Prod, enable its exact webhook route, and validate the first authorized transaction end to end.

When sustained traffic needs multiple replicas or independent worker scaling, move stateful storage off the app host and evaluate ECS. Keep the CI-built images and the same release promotion process. [Existing ECS architecture notes](adr/0011-aws-deployment-architecture.md)
