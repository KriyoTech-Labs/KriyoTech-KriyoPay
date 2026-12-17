#!/bin/bash
# =============================================================================
# ${service_class} Service - Migration Script
# =============================================================================

set -e

echo "🗄️ Running database migrations for ${service_class} Service..."

# Run migrations
alembic upgrade head

echo "✅ Migrations completed!"