#!/bin/bash
# =============================================================================
# ${service_class} Service - Lint Script
# =============================================================================

set -e

echo "🔍 Running linters for ${service_class} Service..."

# Check formatting
echo "📝 Checking code formatting..."
ruff format --check .

# Run linter
echo "🔍 Running linter..."
ruff check .

# Type checking
echo "🔎 Running type checker..."
mypy src/

echo "✅ All linting checks passed!"