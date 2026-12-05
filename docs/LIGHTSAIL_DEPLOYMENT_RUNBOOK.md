# Lightsail deployment runbook

## Branches and environments

Use one 8 GB Lightsail instance in Mumbai during the pre-pilot phase, with a planning budget of $45–$50 per month before tax. Run Prod continuously as the demo site and start PreProd only for release checks. Use synthetic data in both until the first pilot is approved. Testing runs on GitHub Actions runners and uses no Lightsail capacity. [Lightsail pricing](https://aws.amazon.com/lightsail/pricing/)

| Git branch | Where it runs | Promotion gate |
| --- | --- | --- |
| `testing` | GitHub Actions with disposable PostgreSQL and Redis | Review plus backend tests, frontend tests and build, migration checks, and smoke tests |
| `preprod` | On-demand Compose project on the Lightsail host | Deploy a candidate with sandbox credentials, then complete acceptance and recovery checks |
| `prod` | Always-on Compose project on the same host | Reviewed promotion PR and an explicit operator deployment of the tested release |

```mermaid
flowchart LR
    Feature["Feature branch"] -->|PR| Testing["testing<br/>GitHub Actions"]
    Testing -->|Promotion PR| PreProd["preprod<br/>On-demand Compose"]
    PreProd -->|Approved promotion PR| Prod["prod<br/>Always-on Compose"]
```

## 1. Prepare the deployment files

The [existing Compose file](../docker-compose.yml), [deployment script](../deploy.sh), and [ECS workflow](../.github/workflows/cd.yml) require changes for this layout. Implement the following before connecting the repository to the server.

1. Create a dedicated `compose.lightsail.yml` that pulls published images by digest. Remove source bind mounts, fixed container names, and public app and data ports. Give PostgreSQL, Redis, static output, and uploads their own volumes within each Compose project. PostgreSQL 18's upstream image expects the persistent mount at `/var/lib/postgresql`. If moving an existing instance, identify the volume that actually holds the data and prove a backup and restore before changing its mount. [PostgreSQL image data directory](https://github.com/docker-library/docs/blob/master/postgres/README.md#pgdata)
2. Use separate environment files for PreProd and Prod. Align `DJANGO_ENV`, `DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS`, database `POSTGRES_*` settings, allowed origins and Redis URLs with Django. Use one Celery worker and one scheduler per running project. Configure durable Redis queue storage and a no-eviction policy for queued work. Keep PreProd outbound integrations disabled or in sandbox mode.
3. Mount a private persistent volume for financial evidence in the API and any worker that needs it. Route downloads through authorized application endpoints. Run static collection as a release step and give Nginx access only to the static assets it serves. [Financial evidence storage](../backend/settlements/storage.py)
4. Build and test both application images in GitHub Actions. Configure the browser API base as same-origin `/api/v1` so one frontend digest can move across hostnames. Check server-side Next.js fetches separately and supply an internal API origin at runtime where they need one. Keep credentials out of the build context and image layers. [Next.js environment variables](https://nextjs.org/docs/app/guides/environment-variables#bundling-environment-variables-for-the-browser)
5. Add real Django liveness and readiness probes. Test them through Nginx and make sure internal probes work with Django's host validation and HTTPS redirect settings. Keep verbose diagnostics operator-only. Start Django with ASGI if realtime fleet features are in scope. [Django health endpoints](../backend/config/urls.py)

## 2. Create the branches and configure GitHub

1. Finish and review the deployment files on `main`. Inventory any live ECS workflows before disabling or retargeting them. Keep `main` as the existing default during setup and document that `testing` is the new PR base for day-to-day development once the release branches are active.
2. Seed all three branches from the same reviewed `origin/main` commit. Run these commands once, after preparing the baseline and confirming the names are free on the remote.

   ```bash
   git fetch origin
   git branch testing origin/main
   git branch preprod origin/main
   git branch prod origin/main
   git push origin testing preprod prod
   ```

3. Protect each branch with required PRs and checks, and block force pushes. Configure GitHub Actions to run the tests on PRs targeting all three branches. Restrict privileged deploy jobs to `preprod` and `prod` where the repository plan supports environment rules. Protect `prod` with a required reviewer where available. Keep production deployment manual through restricted SSH if that approval control is unavailable. [GitHub deployment environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
4. On a successful `testing` build, publish the frontend and backend to GitHub Container Registry. Record the source commit and both image digests in a retained release manifest. Promote the same manifest through PreProd and Prod. Check that each target merge contains the same source tree as the candidate, even when the merge commit itself has a different SHA. If the tree differs, build and test a new candidate.

## 3. Provision the Lightsail host

1. Create the Ubuntu LTS 8 GB instance in Mumbai. Attach one static IPv4 address. Point the production and PreProd DNS names at that address. Enable HTTPS on both with certificate renewal and an Nginx reload check. Publish only HTTP and HTTPS for the proxy. Restrict SSH to the operator's IP or approved access path. [Lightsail static IP setup](https://docs.aws.amazon.com/lightsail/latest/userguide/lightsail-create-static-ip.html)
2. Install Docker Engine, the Compose plugin, and Nginx. Create a dedicated deployment user and restrict access to Docker, registry credentials, and the environment files. Give the server read-only access to the private image packages. Store live integration credentials only for Prod.
3. Configure host Nginx as the single public proxy. Use `app.<domain>` for Prod and `preprod.<domain>` for PreProd. Route web and `/api/` traffic to distinct loopback-bound upstream ports for each environment. Limit access to PreProd to approved testers. Route any sandbox provider callback explicitly and keep authenticated diagnostics private.
4. Use Compose project names `kriyopay-prod` and `kriyopay-preprod`, with distinct networks, volumes, database credentials, Redis instances, and upload directories. Set CPU and memory limits for PreProd, monitor host resources during a concurrent rehearsal, and stop PreProd if it affects Prod. Rehearse on a separate temporary host if concurrent operation fails that check. Stop PreProd after testing while preserving its named volumes. [Docker Compose project names](https://docs.docker.com/compose/how-tos/project-name/)
5. Create a private backup bucket. Schedule nightly database dumps and matching upload backups. Include the encryption keys in a separately protected recovery process. Have a retention policy, a failed-backup alert, and a $50 gross AWS budget alert. Use only synthetic data before the pilot, and check backup storage against the 5 GB bucket allowance.

## 4. Release to PreProd and Prod

1. Open a feature PR into `testing`. CI runs lint, backend tests against PostgreSQL and Redis, frontend tests and build, and checks for missing Django migrations. Merge after review and take the release manifest from the successful post-merge build.
2. Open a PR from `testing` to `preprod`. After merge, deploy that manifest to `kriyopay-preprod`. Use the host release script to acquire a lock, validate the manifest and Compose configuration, pull the digests, and confirm the database and Redis are healthy.
3. Take a verified pre-release backup if the environment holds data to preserve. Run Django migrations in a one-off container using the new backend image, wait for exit code zero, and collect static assets. Then update the API, worker, scheduler and frontend. Use backward-compatible migrations for rolling updates. Plan maintenance for schema changes that require stopping the running app.
4. Verify the frontend and `/api/v1/health/ready` over HTTPS. Test login, tenant boundaries, upload and authorized download, and one background job. Verify that one scheduler is active. Add a sandbox payment or driver realtime smoke test if the release enables those flows. Check that data survives container replacement.
5. Open a PR from `preprod` to `prod` for the approved candidate. After review, explicitly deploy the same digests. Repeat backup, migration, rollout, and verification for Prod. Record both the live and previous healthy manifests. Stop PreProd after the release and check the AWS run rate.

### Host commands for the release script

Use the following sequence after the dedicated Compose file, environment files, image manifest, and health probes are in place. It assumes service names `postgres`, `redis`, `backend`, `celery-worker`, `celery-beat`, and `frontend`. The validated manifest supplies the image digest references in `release.env`. Run the sequence under the host deployment lock after any required pre-release backup.

```bash
set -euo pipefail
target=preprod
root="/opt/kriyopay/$target"
compose=(docker compose --project-name "kriyopay-$target"
  --env-file "$root/runtime.env" --env-file "$root/release.env"
  -f /opt/kriyopay/compose.lightsail.yml)

"${compose[@]}" config --quiet
"${compose[@]}" pull
"${compose[@]}" up -d --wait postgres redis
"${compose[@]}" run --rm --no-deps backend python manage.py migrate --noinput
"${compose[@]}" run --rm --no-deps backend python manage.py collectstatic --noinput
"${compose[@]}" up -d --wait backend celery-worker celery-beat frontend
"${compose[@]}" ps
curl --fail --silent --show-error https://preprod.example.com/api/v1/health/ready
```

Replace the example hostname and use the matching target for Prod. Run the PreProd HTTPS check from an approved address. The release script should record success only after smoke tests pass.

## 5. Roll back and prepare for the first pilot

For a failed application rollout, deploy the last healthy manifest if its application code is compatible with the current database schema. A failed migration stops the release and triggers investigation. If recovery requires a database restore, pause writes, restore the verified database and matching files into an isolated recovery environment, and validate the result before switching traffic.

Before receiving customer data, rehearse recovery on a fresh host and measure downtime and data loss. Agree those limits with the pilot customer. If the customer requires isolation from testing or higher availability, move PreProd off the live host and review managed PostgreSQL as the first production upgrade. [AWS ECS upgrade architecture](adr/0011-aws-deployment-architecture.md)
