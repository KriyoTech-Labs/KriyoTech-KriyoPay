# Docker deployment

This deployment runs the KriyoConnect frontend, Django API, PostgreSQL, Redis, Celery worker, Celery beat, and Caddy HTTPS proxy with Docker Compose. PostgreSQL and Redis are only reachable on the private Compose network. Uploaded files and database data persist in named Docker volumes.

## Before the first deployment

Requirements: Docker Engine with the Docker Compose v2 plugin, a Linux server, a domain pointing at that server, and inbound TCP ports 80 and 443. Restrict SSH (port 22) to your own IP. Do not open 3000, 8000, 5432, or 6379 publicly.

1. Copy the repository to the server. Do not copy local `.env`, `Google_Keys/`, local databases, or customer uploads.
2. From the repository root, create the server environment file:

   ```sh
   cp .env.production.example .env.production
   chmod 600 .env.production
   ```

3. Set `DOMAIN`, `ACME_EMAIL`, and all required Django/DB keys in `.env.production`. Generate secrets on the server; keep the values safe and backed up. For Django's Fernet keys, use the backend command shown in the startup error or generate with Python's `cryptography.fernet.Fernet.generate_key()`.
4. Leave `STORAGE_BACKEND=local` for the initial Compose deployment. Files are kept in a Docker volume. Before using S3, create a private bucket and restricted IAM credentials, then set all storage variables together.
5. Confirm DNS resolves the domain to the server and that ports 80/443 reach it.

## Deploy and update

From the repository root:

```sh
chmod +x deploy/deploy.sh deploy/backup-db.sh
./deploy/deploy.sh
```

The script builds the images, starts PostgreSQL and Redis, runs migrations and `collectstatic` once, then starts the application stack. Caddy obtains and renews TLS certificates automatically. Check service state and logs with:

```sh
docker compose --env-file .env.production -f docker-compose.production.yml ps
docker compose --env-file .env.production -f docker-compose.production.yml logs -f --tail=100
```

To update, pull/copy the new application revision and run `./deploy/deploy.sh` again. Take a database backup before schema updates.

## First admin and backups

After the app is healthy, create the internal admin catalog and first Super Admin. Run Django management commands inside the backend container:

```sh
docker compose --env-file .env.production -f docker-compose.production.yml exec backend python manage.py seed_admin_catalog
docker compose --env-file .env.production -f docker-compose.production.yml exec backend python manage.py bootstrap_super_admin admin@your-company.example
```

The bootstrap command prints a one-time password. Save it in a password manager and rotate it after first login.

Create a compressed database backup with:

```sh
./deploy/backup-db.sh
```

The script writes a mode-600 backup under `backups/`. Copy backups off the server to private S3 or another separate storage location and periodically verify a restore. The command backs up PostgreSQL only; when `STORAGE_BACKEND=local`, also back up the `media_files` Docker volume. Docker volumes on one server do not protect against server or disk loss.

## Stop and remove

Stop services while preserving data:

```sh
docker compose --env-file .env.production -f docker-compose.production.yml down
```

`down -v` removes the database, Redis, uploads, and Caddy data volumes. Use it only when you intentionally want to permanently delete that data.
