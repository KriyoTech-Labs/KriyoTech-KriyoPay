"""
${service_class} Service - Unit Tests for Health Endpoints
"""

import pytest
from httpx import AsyncClient


class TestHealthEndpoints:
    """Test health check endpoints."""

    @pytest.mark.asyncio
    async def test_liveness_check(self, client):
        """Test liveness endpoint."""
        response = await client.get("/health/live")
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "healthy"
        assert data["service"] == "${service_name}"

    @pytest.mark.asyncio
    async def test_readiness_check(self, client):
        """Test readiness endpoint."""
        response = await client.get("/health/ready")
        assert response.status_code == 200
        data = response.json()
        assert "ready" in data
        assert "checks" in data

    @pytest.mark.asyncio
    async def test_startup_check(self, client):
        """Test startup endpoint."""
        response = await client.get("/health/startup")
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "started"
        assert data["service"] == "${service_name}"