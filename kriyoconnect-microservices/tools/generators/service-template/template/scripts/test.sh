#!/bin/bash
# =============================================================================
# ${service_class} Service - Test Script
# =============================================================================

set -e

echo "🧪 Running tests for ${service_class} Service..."

# Run unit tests
echo "📋 Running unit tests..."
pytest tests/unit -v --tb=short

# Run integration tests
echo "🔗 Running integration tests..."
pytest tests/integration -v --tb=short

# Run contract tests
echo "📜 Running contract tests..."
pytest tests/contract -v --tb=short

echo "✅ All tests passed!"