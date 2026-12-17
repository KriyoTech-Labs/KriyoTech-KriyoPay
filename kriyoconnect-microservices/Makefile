# =============================================================================
# KriyoConnect - Main Makefile
# =============================================================================
# Provides common commands for development, testing, and deployment
# =============================================================================

.PHONY: help install dev test lint format build push deploy clean

# Default target
help:
	@echo "KriyoConnect Microservices - Available Commands"
	@echo ""
	@echo "Development:"
	@echo "  make install          - Install all dependencies"
	@echo "  make dev              - Start local development environment"
	@echo "  make dev-down         - Stop local development environment"
	@echo "  make dev-logs         - View development logs"
	@echo ""
	@echo "Testing:"
	@echo "  make test             - Run all tests"
	@echo "  make test-unit        - Run unit tests only"
	@echo "  make test-integration - Run integration tests only"
	@echo "  make test-contract    - Run contract tests only"
	@echo "  make test-e2e         - Run end-to-end tests only"
	@echo "  make test-coverage    - Generate coverage report"
	@echo ""
	@echo "Code Quality:"
	@echo "  make lint             - Run all linters"
	@echo "  make format           - Format all code"
	@echo "  make typecheck        - Run type checking"
	@echo ""
	@echo "Building:"
	@echo "  make build            - Build all Docker images"
	@echo "  make build-service SERVICE=identity-service - Build specific service"
	@echo ""
	@echo "Deployment:"
	@echo "  make deploy-staging   - Deploy to staging"
	@echo "  make deploy-prod      - Deploy to production"
	@echo "  make rollback ENV=staging - Rollback deployment"
	@echo ""
	@echo "Utilities:"
	@echo "  make clean            - Clean build artifacts"
	@echo "  make db-migrate       - Run database migrations"
	@echo "  make db-seed          - Seed database with test data"
	@echo "  make generate SERVICE=my-service DOMAIN=finance - Generate new service"

# =============================================================================
# Installation
# =============================================================================

install:
	@echo "Installing dependencies..."
	# Python dependencies
	pip install -e "platform/shared-kernel/kriyo-shared[dev]"
	pip install -e "platform/shared-kernel/kriyo-events[dev]"
	pip install -e "platform/shared-kernel/kriyo-clients[dev]"
	# Install service dependencies
	@for service in $$(ls services/); do \
		if [ -f "services/$$service/pyproject.toml" ]; then \
			echo "Installing $$service..."; \
			pip install -e "services/$$service[dev,test]"; \
		fi; \
	done
	# Frontend dependencies
	@for app in $$(ls frontend/); do \
		if [ -f "frontend/$$app/package.json" ]; then \
			echo "Installing $$app..."; \
			cd frontend/$$app && npm ci && cd ../..; \
		fi; \
	done
	# Install pre-commit hooks
	pre-commit install

# =============================================================================
# Development Environment
# =============================================================================

dev:
	@echo "Starting development environment..."
	docker compose -f infra/docker/docker-compose.yml up -d
	@echo "Waiting for services to be ready..."
	sleep 10
	@echo "Development environment ready!"
	@echo "  API Gateway: http://localhost:8000"
	@echo "  Web App: http://localhost:3000"
	@echo "  Admin Console: http://localhost:3002"
	@echo "  Grafana: http://localhost:3001 (admin/admin)"
	@echo "  Prometheus: http://localhost:9090"
	@echo "  Kafka UI: http://localhost:8080"
	@echo "  MinIO: http://localhost:9001 (minioadmin/minioadmin123)"

dev-down:
	@echo "Stopping development environment..."
	docker compose -f infra/docker/docker-compose.yml down -v

dev-logs:
	docker compose -f infra/docker/docker-compose.yml logs -f

dev-restart:
	docker compose -f infra/docker/docker-compose.yml restart

dev-ps:
	docker compose -f infra/docker/docker-compose.yml ps

# =============================================================================
# Testing
# =============================================================================

test: test-unit test-integration test-contract

test-unit:
	@echo "Running unit tests..."
	@for service in $$(ls services/); do \
		if [ -f "services/$$service/pyproject.toml" ]; then \
			echo "Testing $$service..."; \
			cd services/$$service && pytest tests/unit -v --tb=short && cd ../..; \
		fi; \
	done

test-integration:
	@echo "Running integration tests..."
	@for service in $$(ls services/); do \
		if [ -f "services/$$service/pyproject.toml" ]; then \
			echo "Integration testing $$service..."; \
			cd services/$$service && pytest tests/integration -v --tb=short && cd ../..; \
		fi; \
	done

test-contract:
	@echo "Running contract tests..."
	@for service in $$(ls services/); do \
		if [ -f "services/$$service/pyproject.toml" ]; then \
			echo "Contract testing $$service..."; \
			cd services/$$service && pytest tests/contract -v --tb=short && cd ../..; \
		fi; \
	done

test-e2e:
	@echo "Running E2E tests..."
	cd frontend/web-app && npm run test:e2e

test-coverage:
	@echo "Generating coverage report..."
	@for service in $$(ls services/); do \
		if [ -f "services/$$service/pyproject.toml" ]; then \
			cd services/$$service && pytest --cov=src --cov-report=html --cov-report=xml && cd ../..; \
		fi; \
	done
	cd frontend/web-app && npm run test:coverage

# =============================================================================
# Code Quality
# =============================================================================

lint:
	@echo "Running linters..."
	ruff check .
	@for app in $$(ls frontend/); do \
		if [ -f "frontend/$$app/package.json" ]; then \
			cd frontend/$$app && npm run lint && cd ../..; \
		fi; \
	done

format:
	@echo "Formatting code..."
	ruff format .
	@for app in $$(ls frontend/); do \
		if [ -f "frontend/$$app/package.json" ]; then \
			cd frontend/$$app && npm run format && cd ../..; \
		fi; \
	done

typecheck:
	@echo "Type checking..."
	@for service in $$(ls services/); do \
		if [ -f "services/$$service/pyproject.toml" ]; then \
			cd services/$$service && mypy src/ && cd ../..; \
		fi; \
	done
	@for app in $$(ls frontend/); do \
		if [ -f "frontend/$$app/package.json" ]; then \
			cd frontend/$$app && npm run typecheck && cd ../..; \
		fi; \
	done

# =============================================================================
# Building
# =============================================================================

build:
	@echo "Building all Docker images..."
	docker compose -f infra/docker/docker-compose.yml build

build-service:
	@if [ -z "$(SERVICE)" ]; then echo "Usage: make build-service SERVICE=identity-service"; exit 1; fi
	@echo "Building $(SERVICE)..."
	docker compose -f infra/docker/docker-compose.yml build $(SERVICE)

build-frontend:
	@echo "Building frontend images..."
	@for app in $$(ls frontend/); do \
		if [ -f "frontend/$$app/Dockerfile" ]; then \
			echo "Building $$app..."; \
			docker build -t kriyo/$$app:latest frontend/$$app; \
		fi; \
	done

# =============================================================================
# Database Operations
# =============================================================================

db-migrate:
	@echo "Running database migrations..."
	@for service in $$(ls services/); do \
		if [ -f "services/$$service/src/$$service/migrations/env.py" ]; then \
			echo "Migrating $$service..."; \
			cd services/$$service && alembic upgrade head && cd ../..; \
		fi; \
	done

db-migrate-create:
	@if [ -z "$(SERVICE)" ] || [ -z "$(MESSAGE)" ]; then \
		echo "Usage: make db-migrate-create SERVICE=identity-service MESSAGE=\"add user table\""; \
		exit 1; \
	fi
	cd services/$(SERVICE) && alembic revision --autogenerate -m "$(MESSAGE)" && cd ../..

db-downgrade:
	@if [ -z "$(SERVICE)" ]; then echo "Usage: make db-downgrade SERVICE=identity-service"; exit 1; fi
	cd services/$(SERVICE) && alembic downgrade -1 && cd ../..

db-seed:
	@echo "Seeding database..."
	@for service in $$(ls services/); do \
		if [ -f "services/$$service/scripts/seed.sh" ]; then \
			echo "Seeding $$service..."; \
			cd services/$$service && ./scripts/seed.sh && cd ../..; \
		fi; \
	done

db-reset:
	@echo "Resetting database..."
	docker compose -f infra/docker/docker-compose.yml down -v
	docker compose -f infra/docker/docker-compose.yml up -d postgres
	sleep 5
	$(MAKE) db-migrate
	$(MAKE) db-seed

# =============================================================================
# Service Generation
# =============================================================================

generate:
	@if [ -z "$(SERVICE)" ] || [ -z "$(DOMAIN)" ]; then \
		echo "Usage: make generate SERVICE=my-service DOMAIN=finance"; \
		exit 1; \
	fi
	@echo "Generating service $(SERVICE) in domain $(DOMAIN)..."
	python tools/generators/service-template/generate.py \
		--name $(SERVICE) \
		--domain $(DOMAIN) \
		--output services/$(SERVICE)

# =============================================================================
# Deployment
# =============================================================================

deploy-staging:
	@echo "Deploying to staging..."
	./scripts/deploy.sh staging

deploy-prod:
	@echo "Deploying to production..."
	./scripts/deploy.sh production

rollback:
	@if [ -z "$(ENV)" ]; then echo "Usage: make rollback ENV=staging"; exit 1; fi
	@echo "Rolling back $(ENV)..."
	./scripts/rollback.sh $(ENV)

# =============================================================================
# Cleanup
# =============================================================================

clean:
	@echo "Cleaning build artifacts..."
	find . -type d -name "__pycache__" -exec rm -rf {} + 2>/dev/null || true
	find . -type d -name ".pytest_cache" -exec rm -rf {} + 2>/dev/null || true
	find . -type d -name ".mypy_cache" -exec rm -rf {} + 2>/dev/null || true
	find . -type d -name ".ruff_cache" -exec rm -rf {} + 2>/dev/null || true
	find . -type d -name "htmlcov" -exec rm -rf {} + 2>/dev/null || true
	find . -type f -name "*.pyc" -delete 2>/dev/null || true
	find . -type f -name ".coverage" -delete 2>/dev/null || true
	@for app in $$(ls frontend/); do \
		if [ -d "frontend/$$app/.next" ]; then \
			rm -rf frontend/$$app/.next; \
		fi; \
		if [ -d "frontend/$$app/node_modules/.cache" ]; then \
			rm -rf frontend/$$app/node_modules/.cache; \
		fi; \
	done
	docker system prune -f

clean-all: clean
	docker compose -f infra/docker/docker-compose.yml down -v --rmi all
	rm -rf .venv
	@for app in $$(ls frontend/); do \
		if [ -d "frontend/$$app/node_modules" ]; then \
			rm -rf frontend/$$app/node_modules; \
		fi; \
	done

# =============================================================================
# Utility Targets
# =============================================================================

logs:
	@if [ -z "$(SERVICE)" ]; then \
		docker compose -f infra/docker/docker-compose.yml logs -f; \
	else \
		docker compose -f infra/docker/docker-compose.yml logs -f $(SERVICE); \
	fi

shell:
	@if [ -z "$(SERVICE)" ]; then echo "Usage: make shell SERVICE=identity-service"; exit 1; fi
	docker compose -f infra/docker/docker-compose.yml exec $(SERVICE) bash

db-shell:
	docker compose -f infra/docker/docker-compose.yml exec postgres psql -U kriyo -d kriyo

redis-cli:
	docker compose -f infra/docker/docker-compose.yml exec redis redis-cli

kafka-topics:
	docker compose -f infra/docker/docker-compose.yml exec kafka kafka-topics --bootstrap-server localhost:9092 --list

# =============================================================================
# Documentation
# =============================================================================

docs:
	@echo "Building documentation..."
	cd docs && make html

docs-serve:
	@echo "Serving documentation..."
	cd docs/_build/html && python -m http.server 8080