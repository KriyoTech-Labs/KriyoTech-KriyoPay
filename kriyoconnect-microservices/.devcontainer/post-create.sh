#!/bin/bash
# =============================================================================
# KriyoConnect - Dev Container Post-Create Script
# =============================================================================

set -e

echo "🚀 Setting up KriyoConnect development environment..."

# Install shared kernel packages in development mode
echo "📦 Installing shared kernel packages..."
pip install -e platform/shared-kernel/kriyo-shared[dev]
pip install -e platform/shared-kernel/kriyo-events[dev]
pip install -e platform/shared-kernel/kriyo-clients[dev]

# Install service dependencies
echo "📦 Installing service dependencies..."
for service in services/*/; do
    if [ -f "$service/pyproject.toml" ]; then
        service_name=$(basename "$service")
        echo "  Installing $service_name..."
        pip install -e "$service[dev,test]"
    fi
done

# Install frontend dependencies
echo "📦 Installing frontend dependencies..."
for app in frontend/*/; do
    if [ -f "$app/package.json" ]; then
        app_name=$(basename "$app")
        echo "  Installing $app_name..."
        cd "$app" && pnpm install && cd - > /dev/null
    fi
done

# Set up pre-commit hooks
echo "🔧 Setting up pre-commit hooks..."
pre-commit install
pre-commit install --hook-type commit-msg

# Create .env file if it doesn't exist
if [ ! -f .env ]; then
    echo "📝 Creating .env file..."
    cat > .env << 'EOF'
# KriyoConnect Development Environment
POSTGRES_USER=kriyo
POSTGRES_PASSWORD=kriyo_dev_password
MINIO_ROOT_USER=minioadmin
MINIO_ROOT_PASSWORD=minioadmin123
GRAFANA_PASSWORD=admin
JWT_SECRET_KEY=dev-secret-key-change-in-production
NEMOTRON_API_KEY=
GEMINI_API_KEY=
OPENAI_API_KEY=
ANTHROPIC_API_KEY=
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
TRACCAR_URL=
MAPS_API_KEY=
WHATSAPP_API_URL=
WHATSAPP_VERIFY_TOKEN=
WHATSAPP_APP_SECRET=
EMAIL_SMTP_HOST=
EMAIL_SMTP_PORT=587
EMAIL_SMTP_USER=
EMAIL_SMTP_PASSWORD=
SMS_PROVIDER_API_KEY=
NIC_GSP_API_KEY=
IRP_API_KEY=
GSTN_API_KEY=
VAHAN_API_KEY=
SARATHI_API_KEY=
FASTAG_API_KEY=
FUEL_CARD_API_KEY=
BANK_API_ENDPOINT=
UPI_PROVIDER_ENDPOINT=
TALLY_CONNECTION_STRING=
DYNAMICS_ENDPOINT=
ERP_NEXT_ENDPOINT=
ZOHO_ENDPOINT=
ESCROW_PROVIDER=
VECTOR_DB_URL=
EOF
fi

# Start infrastructure services
echo "🐳 Starting infrastructure services..."
docker compose -f infra/docker/docker-compose.yml up -d postgres redis kafka minio

# Wait for services to be ready
echo "⏳ Waiting for services to be ready..."
sleep 10

# Run database migrations
echo "🗄️ Running database migrations..."
for service in services/*/; do
    if [ -f "$service/src/*/migrations/env.py" ]; then
        service_name=$(basename "$service")
        echo "  Migrating $service_name..."
        cd "$service" && alembic upgrade head && cd - > /dev/null
    fi
done

# Seed database with test data
echo "🌱 Seeding database..."
for service in services/*/; do
    if [ -f "$service/scripts/seed.sh" ]; then
        service_name=$(basename "$service")
        echo "  Seeding $service_name..."
        cd "$service" && ./scripts/seed.sh && cd - > /dev/null
    fi
done

echo ""
echo "✅ Development environment is ready!"
echo ""
echo "📋 Available services:"
echo "  - API Gateway:      http://localhost:8000"
echo "  - Web App:          http://localhost:3000"
echo "  - Admin Console:    http://localhost:3002"
echo "  - Grafana:          http://localhost:3001 (admin/admin)"
echo "  - Prometheus:       http://localhost:9090"
echo "  - Jaeger:           http://localhost:16686"
echo "  - MinIO Console:    http://localhost:9001 (minioadmin/minioadmin123)"
echo "  - Kafka UI:         http://localhost:8080"
echo ""
echo "🔧 Useful commands:"
echo "  make dev-logs       # View all logs"
echo "  make test           # Run all tests"
echo "  make lint           # Run linters"
echo "  make format         # Format code"
echo "  make shell SERVICE=identity-service  # Access service shell"
echo ""