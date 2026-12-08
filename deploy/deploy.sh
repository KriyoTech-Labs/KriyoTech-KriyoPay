#!/usr/bin/env bash
set -Eeuo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
COMPOSE=(docker compose --env-file .env.production -f docker-compose.production.yml)

if [[ ! -f .env.production ]]; then
  echo "Missing .env.production. Copy .env.production.example and fill in production values." >&2
  exit 1
fi

echo "Building production images..."
"${COMPOSE[@]}" build
echo "Starting database and Redis..."
"${COMPOSE[@]}" up -d db redis
echo "Applying migrations and collecting static files..."
"${COMPOSE[@]}" --profile tools run --rm migrate
echo "Starting application services..."
"${COMPOSE[@]}" up -d --remove-orphans
"${COMPOSE[@]}" ps
echo "Deployment started. Check logs with: ${COMPOSE[*]} logs -f --tail=100"
