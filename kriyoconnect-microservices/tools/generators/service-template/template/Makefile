# =============================================================================
# ${service_name} - Makefile
# =============================================================================

.PHONY: help install test test-unit test-integration test-contract test-e2e test-coverage lint format typecheck build run migrate migrate-create seed clean

help:
	@echo "${service_name} - Available Commands"
	@echo ""
	@echo "Development:"
	@echo "  make install          - Install dependencies"
	@echo "  make run              - Run service locally"
	@echo "  make run-worker       - Run Celery worker locally"
	@echo ""
	@echo "Testing:"
	@echo "  make test             - Run all tests"
	@echo "  make test-unit        - Run unit tests"
	@echo "  make test-integration - Run integration tests"
	@echo "  make test-contract    - Run contract tests"
	@echo "  make test-coverage    - Generate coverage report"
	@echo ""
	@echo "Code Quality:"
	@echo "  make lint             - Run linters"
	@echo "  make format           - Format code"
	@echo "  make typecheck        - Run type checking"
	@echo ""
	@echo "Database:"
	@echo "  make migrate          - Run migrations"
	@echo "  make migrate-create   - Create new migration"
	@echo "  make seed             - Seed database"
	@echo ""
	@echo "Building:"
	@echo "  make build            - Build Docker image"
	@echo ""
	@echo "Utilities:"
	@echo "  make clean            - Clean artifacts"

install:
	pip install -e ".[dev,test]"

run:
	uvicorn ${service_name_snake}.main:app --host 0.0.0.0 --port ${service_port} --reload

run-worker:
	celery -A ${service_name_snake}.tasks.celery_app worker --loglevel=info --concurrency=4

test: test-unit test-integration

test-unit:
	pytest tests/unit -v --tb=short

test-integration:
	pytest tests/integration -v --tb=short

test-contract:
	pytest tests/contract -v --tb=short

test-coverage:
	pytest --cov=src/${service_name_snake} --cov-report=html --cov-report=xml

lint:
	ruff check .
	ruff format --check .

format:
	ruff format .
	ruff check --fix .

typecheck:
	mypy src/

build:
	docker build -t ${service_name}:latest .

build-dev:
	docker build -t ${service_name}:dev --target development .

build-prod:
	docker build -t ${service_name}:prod --target production .

migrate:
	alembic upgrade head

migrate-create:
	@read -p "Migration message: " msg; \
	alembic revision --autogenerate -m "$$msg"

migrate-downgrade:
	alembic downgrade -1

seed:
	./scripts/seed.sh

clean:
	find . -type d -name "__pycache__" -exec rm -rf {} + 2>/dev/null || true
	find . -type d -name ".pytest_cache" -exec rm -rf {} + 2>/dev/null || true
	find . -type d -name ".mypy_cache" -exec rm -rf {} + 2>/dev/null || true
	find . -type d -name ".ruff_cache" -exec rm -rf {} + 2>/dev/null || true
	find . -type d -name "htmlcov" -exec rm -rf {} + 2>/dev/null || true
	find . -type f -name "*.pyc" -delete 2>/dev/null || true
	find . -type f -name ".coverage" -delete 2>/dev/null || true