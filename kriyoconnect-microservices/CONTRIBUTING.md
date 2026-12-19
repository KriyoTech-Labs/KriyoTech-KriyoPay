# Contributing to KriyoConnect

Thank you for your interest in contributing to KriyoConnect! This document provides guidelines for contributing to the project.

## Table of Contents

- [Code of Conduct](#code-of-conduct)
- [Getting Started](#getting-started)
- [Development Workflow](#development-workflow)
- [Code Style](#code-style)
- [Testing](#testing)
- [Commit Messages](#commit-messages)
- [Pull Requests](#pull-requests)
- [Architecture Guidelines](#architecture-guidelines)

## Code of Conduct

This project adheres to the [Contributor Covenant Code of Conduct](CODE_OF_CONDUCT.md). By participating, you are expected to uphold this code.

## Getting Started

### Prerequisites

- Python 3.12+
- Node.js 20+
- Docker & Docker Compose
- PostgreSQL 16+
- Redis 7+
- Kafka 3.5+

### Setting Up Development Environment

```bash
# Clone the repository
git clone https://github.com/kriyotech/kriyoconnect.git
cd kriyoconnect

# Install dependencies
make install

# Start infrastructure
make dev

# Run migrations
make db-migrate

# Seed database
make db-seed
```

## Development Workflow

### 1. Create a Feature Branch

```bash
git checkout -b feature/your-feature-name
```

### 2. Make Changes

Follow the [Code Style](#code-style) guidelines.

### 3. Run Tests

```bash
# Run all tests
make test

# Or run specific test types
make test-unit
make test-integration
make test-contract
```

### 4. Run Linters

```bash
make lint
make format
make typecheck
```

### 5. Commit Changes

Follow the [Commit Messages](#commit-messages) guidelines.

### 6. Push and Create PR

```bash
git push origin feature/your-feature-name
```

Then create a Pull Request on GitHub.

## Code Style

### Python

- Use **Ruff** for linting and formatting
- Follow **PEP 8** with 100-character line length
- Use **type hints** for all functions
- Use **Google-style docstrings**

```bash
# Format code
ruff format .

# Check linting
ruff check .

# Type check
mypy src/
```

### TypeScript/React

- Use **Prettier** for formatting
- Use **ESLint** for linting
- Follow **Airbnb Style Guide**

```bash
# Format
npm run format

# Lint
npm run lint

# Type check
npm run typecheck
```

### Database Migrations

- Use **Alembic** for migrations
- Always create migrations with descriptive messages
- Test migrations locally before committing

```bash
# Create migration
alembic revision --autogenerate -m "Add user table"

# Run migrations
alembic upgrade head

# Rollback
alembic downgrade -1
```

## Testing

### Test Types

1. **Unit Tests** - Test individual functions/classes in isolation
2. **Integration Tests** - Test interactions between components
3. **Contract Tests** - Test API contracts with Pact
4. **E2E Tests** - Test complete user flows

### Running Tests

```bash
# All tests
make test

# Specific types
make test-unit
make test-integration
make test-contract
make test-e2e

# Coverage
make test-coverage
```

### Test Guidelines

- Write tests for all new functionality
- Aim for >80% code coverage
- Use descriptive test names
- Mock external dependencies
- Use fixtures for test data

## Commit Messages

We follow [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>[optional scope]: <description>

[optional body]

[optional footer(s)]
```

### Types

- `feat`: New feature
- `fix`: Bug fix
- `docs`: Documentation changes
- `style`: Formatting changes
- `refactor`: Code restructuring
- `perf`: Performance improvements
- `test`: Adding tests
- `chore`: Maintenance tasks
- `ci`: CI/CD changes

### Examples

```
feat(auth): add MFA support for admin users

fix(payments): handle timeout in Razorpay webhook

docs(api): update invoice API documentation

refactor(invoices): extract matching logic to separate service
```

## Pull Requests

### PR Requirements

1. **Clear title** following conventional commits
2. **Description** explaining the changes
3. **Linked issues** using "Fixes #123" or "Relates to #123"
4. **Tests passing** - all CI checks must pass
5. **Code review** - at least one approval required
6. **Documentation updated** if API changes

### PR Template

```markdown
## Description

Brief description of changes

## Type of Change

- [ ] Bug fix
- [ ] New feature
- [ ] Breaking change
- [ ] Documentation update

## Testing

- [ ] Unit tests pass
- [ ] Integration tests pass
- [ ] Contract tests pass
- [ ] Manual testing completed

## Checklist

- [ ] Code follows style guidelines
- [ ] Self-review completed
- [ ] Documentation updated
- [ ] Tests added/updated
- [ ] No breaking changes (or documented)
```

## Architecture Guidelines

### Service Design

1. **Single Responsibility** - Each service owns a single business domain
2. **Database per Service** - No shared databases between services
3. **Async Communication** - Use events for cross-service communication
4. **API Versioning** - Version APIs in URL path (`/api/v1/`)

### Event-Driven Architecture

- Define events in `kriyo-events` package
- Use past tense for event names (`InvoiceCreatedEvent`)
- Include all necessary data in events
- Use correlation IDs for tracing

### Database Design

- Use UUIDs for primary keys
- Include `tenant_id` and `branch_id` on all tables
- Use soft deletes where appropriate
- Add indexes for query patterns

### Security

- Never commit secrets
- Use parameterized queries
- Validate all inputs
- Implement proper authorization checks
- Use HTTPS everywhere

### Observability

- Add structured logging with correlation IDs
- Export Prometheus metrics
- Add distributed tracing
- Set up alerting for critical paths

## Questions?

If you have questions about contributing, please open an issue or contact the platform team at platform@kriyotech.com.
