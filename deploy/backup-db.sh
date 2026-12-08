#!/usr/bin/env bash
set -Eeuo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
[[ -f .env.production ]] || { echo "Missing .env.production" >&2; exit 1; }
set -a
source .env.production
set +a

backup_dir="${BACKUP_DIR:-./backups}"
mkdir -p "$backup_dir"
chmod 700 "$backup_dir"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
file="$backup_dir/${POSTGRES_DB:-kriyopay}-${stamp}.sql.gz"
docker compose --env-file .env.production -f docker-compose.production.yml exec -T db \
  pg_dump -U "${POSTGRES_USER:-kriyopay}" -d "${POSTGRES_DB:-kriyopay}" --no-owner \
  | gzip -9 > "$file"
chmod 600 "$file"
echo "Database backup written to $file"
