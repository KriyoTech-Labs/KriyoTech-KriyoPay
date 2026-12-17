#!/bin/bash
# =============================================================================
# ${service_class} Service - Development Script
# =============================================================================

set -e

echo "🚀 Starting ${service_class} Service in development mode..."

# Check if .env exists
if [ ! -f .env ]; then
    echo "❌ .env file not found. Please copy .env.example to .env and configure."
    exit 1
fi

# Run database migrations
echo "🗄️ Running database migrations..."
alembic upgrade head

# Start service with hot reload
echo "🌐 Starting service on port ${service_port}..."
uvicorn ${service_name_snake}.main:app --host 0.0.0.0 --port ${service_port} --reload