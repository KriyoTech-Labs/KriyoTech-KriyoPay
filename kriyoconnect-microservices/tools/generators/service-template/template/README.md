# ${service_class} Service

${service_description}

## Overview

This service is part of the **KriyoConnect** platform, handling **${service_domain}** domain operations.

## Architecture

```
${service_class} Service
├── API Layer (FastAPI)
│   ├── REST Endpoints
│   ├── WebSocket (if applicable)
│   └── Health Checks
├── Business Logic
│   ├── Commands (Write operations)
│   ├── Queries (Read operations)
│   └── Event Handlers
├── Data Layer
│   ├── SQLAlchemy Models
│   ├── Repositories
│   └── Migrations (Alembic)
├── Integrations
│   ├── External APIs
│   ├── Message Queue (Kafka)
│   └── Cache (Redis)
└── Observability
    ├── Metrics (Prometheus)
    ├── Tracing (OpenTelemetry)
    └── Logging (Structured)
```

## Quick Start

### Prerequisites

- Python 3.12+
- PostgreSQL 16+
- Redis 7+
- Kafka 3.5+

### Installation

```bash
# Install dependencies
make install

# Run database migrations
make migrate

# Seed database (optional)
make seed

# Run service
make run

# Run worker (in separate terminal)
make run-worker
```

### Development with Docker

```bash
# Build development image
make build-dev

# Run with docker-compose
docker compose -f ../../infra/docker/docker-compose.yml up -d ${service_name}
```

## API Documentation

Once running, access API documentation at:

- **Swagger UI**: http://localhost:${service_port}/docs
- **ReDoc**: http://localhost:${service_port}/redoc
- **OpenAPI JSON**: http://localhost:${service_port}/openapi.json

## Configuration

Environment variables:

| Variable                  | Description                  | Default           |
| ------------------------- | ---------------------------- | ----------------- |
| `DATABASE_URL`            | PostgreSQL connection string | Required          |
| `REDIS_URL`               | Redis connection string      | Required          |
| `KAFKA_BOOTSTRAP_SERVERS` | Kafka brokers                | Required          |
| `JWT_SECRET_KEY`          | JWT signing key              | Required          |
| `LOG_LEVEL`               | Logging level                | INFO              |
| `OTLP_ENDPOINT`           | OpenTelemetry endpoint       | http://tempo:4317 |

See `.env.example` for all available options.

## Project Structure

```
${service_name}/
├── pyproject.toml           # Project configuration
├── Dockerfile               # Multi-stage Dockerfile
├── Dockerfile.migrate       # Migration image
├── Dockerfile.worker        # Worker image
├── Makefile                 # Common commands
├── alembic.ini              # Alembic configuration
├── src/
│   └── ${service_name_snake}/
│       ├── __init__.py
│       ├── main.py          # FastAPI application
│       ├── config.py        # Configuration
│       ├── database.py      # Database setup
│       ├── models/          # SQLAlchemy models
│       ├── schemas/         # Pydantic schemas
│       ├── api/             # FastAPI routes
│       ├── services/        # Business logic
│       ├── repositories/    # Data access
│       ├── events/          # Event handlers/publishers
│       ├── tasks/           # Celery tasks
│       ├── integrations/    # External integrations
│       └── migrations/      # Database migrations
├── tests/
│   ├── unit/                # Unit tests
│   ├── integration/         # Integration tests
│   ├── contract/            # Contract tests (Pact)
│   └── fixtures/            # Test fixtures
├── scripts/
│   ├── dev.sh               # Development script
│   ├── test.sh              # Test script
│   ├── lint.sh              # Lint script
│   ├── migrate.sh           # Migration script
│   └── seed.sh              # Seed script
└── helm/
    └── ${service_name}/     # Helm chart
```

## Testing

```bash
# Run all tests
make test

# Run specific test types
make test-unit
make test-integration
make test-contract

# Generate coverage report
make test-coverage
```

## Code Quality

```bash
# Run linters
make lint

# Format code
make format

# Type checking
make typecheck
```

## Database Migrations

```bash
# Create new migration
make migrate-create

# Run migrations
make migrate

# Rollback last migration
make migrate-downgrade
```

## Deployment

### Kubernetes (Helm)

```bash
# Install/upgrade
helm upgrade --install ${service_name} ./helm/${service_name} \
  --namespace kriyo-${service_domain} \
  --create-namespace \
  -f ./helm/${service_name}/values-${ENV}.yaml

# Rollback
helm rollback ${service_name} -n kriyo-${service_domain}
```

### Docker Compose

```bash
# Build and run
docker compose -f ../../infra/docker/docker-compose.yml up -d ${service_name}
```

## Monitoring

- **Health Check**: `GET /health/live` and `GET /health/ready`
- **Metrics**: `GET /metrics` (Prometheus format)
- **Tracing**: OpenTelemetry to Tempo
- **Logs**: Structured JSON to Loki

## Contributing

1. Follow the [KriyoConnect Contribution Guidelines](../../CONTRIBUTING.md)
2. Run `make lint` and `make test` before committing
3. Use conventional commits
4. Update documentation for API changes

## License

${service_license} - ${service_author}
