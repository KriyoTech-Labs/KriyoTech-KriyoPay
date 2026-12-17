"""
HTTP client infrastructure for KriyoConnect.

Provides resilient HTTP client with retry, circuit breaker,
and service-to-service communication helpers.
"""

from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import Any

import httpx
from httpx import AsyncClient, Request, Response
from tenacity import (
    AsyncRetrying,
    retry_if_exception_type,
    retry_if_result,
    stop_after_attempt,
    wait_exponential_jitter,
)

from kriyo_shared.infrastructure.config import HTTPClientConfig
from kriyo_shared.infrastructure.security import CircuitBreaker, CircuitBreakerConfig

logger = logging.getLogger(__name__)


# =============================================================================
# Circuit Breaker
# =============================================================================

class CircuitBreaker:
    """Circuit breaker for external service calls."""

    def __init__(self, config: CircuitBreakerConfig):
        self._config = config
        self._failure_count = 0
        self._success_count = 0
        self._last_failure_time: float = 0
        self._state = "closed"  # closed, open, half-open
        self._lock = asyncio.Lock()

    @property
    def state(self) -> str:
        return self._state

    async def call(self, func, *args, **kwargs):
        """Execute function with circuit breaker protection."""
        async with self._lock:
            if self._state == "open":
                if time.time() - self._last_failure_time > self._config.recovery_timeout:
                    self._state = "half-open"
                else:
                    raise CircuitBreakerOpenError("Circuit breaker is open")

        try:
            result = await func(*args, **kwargs)
            async with self._lock:
                self._on_success()
            return result
        except Exception as e:
            async with self._lock:
                self._on_failure()
            raise

    def _on_success(self):
        self._failure_count = 0
        self._success_count += 1
        if self._state == "half-open" and self._success_count >= self._config.success_threshold:
            self._state = "closed"
            self._success_count = 0

    def _on_failure(self):
        self._failure_count += 1
        self._success_count = 0
        self._last_failure_time = time.time()
        if self._failure_count >= self._config.failure_threshold:
            self._state = "open"


class CircuitBreakerOpenError(Exception):
    """Raised when circuit breaker is open."""
    pass


@dataclass
class CircuitBreakerConfig:
    failure_threshold: int = 5
    success_threshold: int = 2
    recovery_timeout: float = 30.0


# =============================================================================
# HTTP Client
# =============================================================================

_http_client: AsyncClient | None = None


def get_http_client(config: HTTPClientConfig | None = None) -> AsyncClient:
    """Get or create shared HTTP client."""
    global _http_client
    if _http_client is None:
        if config is None:
            config = HTTPClientConfig()
        _http_client = AsyncClient(
            timeout=httpx.Timeout(
                connect=config.connect_timeout,
                read=config.timeout,
                write=config.timeout,
                pool=config.timeout,
            ),
            limits=httpx.Limits(
                max_keepalive_connections=config.max_keepalive_connections,
                max_connections=config.max_connections,
            ),
            follow_redirects=config.follow_redirects,
            verify=config.verify_ssl,
        )
    return _http_client


async def close_http_client() -> None:
    """Close HTTP client."""
    global _http_client
    if _http_client:
        await _http_client.aclose()
        _http_client = None


# =============================================================================
# Retry Policy
# =============================================================================

def create_retry_policy(config: HTTPClientConfig) -> AsyncRetrying:
    """Create retry policy from config."""
    return AsyncRetrying(
        stop=stop_after_attempt(config.retry_attempts),
        wait=wait_exponential_jitter(
            initial=config.retry_backoff_factor,
            max=config.retry_backoff_factor * 10,
        ),
        retry=(
            retry_if_exception_type(httpx.RequestError)
            | retry_if_result(lambda response: response.status_code in config.retry_status_codes)
        ),
        reraise=True,
    )


# =============================================================================
# Service Client Base
# =============================================================================

class ServiceClient:
    """
    Base class for service-to-service HTTP clients.

    Provides:
    - Automatic retry with exponential backoff
    - Circuit breaker protection
    - Request/response logging
    - Authentication header injection
    - Error handling with domain exceptions
    """

    def __init__(
        self,
        base_url: str,
        service_name: str,
        config: HTTPClientConfig | None = None,
        circuit_breaker_config: CircuitBreakerConfig | None = None,
        default_headers: dict[str, str] | None = None,
    ):
        self.base_url = base_url.rstrip("/")
        self.service_name = service_name
        self.config = config or HTTPClientConfig()
        self.circuit_breaker = CircuitBreaker(circuit_breaker_config or CircuitBreakerConfig())
        self.default_headers = default_headers or {}
        self._client = get_http_client(self.config)
        self._retry_policy = create_retry_policy(self.config)

    def _build_url(self, path: str) -> str:
        """Build full URL from path."""
        path = path.lstrip("/")
        return f"{self.base_url}/{path}"

    def _get_headers(
        self,
        tenant_id: str | None = None,
        branch_id: str | None = None,
        auth_token: str | None = None,
        extra_headers: dict[str, str] | None = None,
    ) -> dict[str, str]:
        """Build request headers."""
        headers = {
            "Content-Type": "application/json",
            "Accept": "application/json",
            "User-Agent": f"kriyo-{self.service_name}/1.0",
            **self.default_headers,
        }
        if tenant_id:
            headers["X-Workspace"] = tenant_id
        if branch_id:
            headers["X-Branch"] = branch_id
        if auth_token:
            headers["Authorization"] = f"Bearer {auth_token}"
        if extra_headers:
            headers.update(extra_headers)
        return headers

    async def _request(
        self,
        method: str,
        path: str,
        *,
        tenant_id: str | None = None,
        branch_id: str | None = None,
        auth_token: str | None = None,
        params: dict[str, Any] | None = None,
        json: dict[str, Any] | None = None,
        data: Any = None,
        headers: dict[str, str] | None = None,
        timeout: float | None = None,
    ) -> Response:
        """Make HTTP request with retry and circuit breaker."""
        url = self._build_url(path)
        request_headers = self._get_headers(tenant_id, branch_id, auth_token, headers)

        async def _do_request():
            return await self._client.request(
                method,
                url,
                params=params,
                json=json,
                data=data,
                headers=request_headers,
                timeout=timeout or self.config.timeout,
            )

        try:
            response = await self.circuit_breaker.call(
                lambda: self._retry_policy(_do_request)
            )

            # Log response
            logger.debug(
                f"{method} {url} - {response.status_code}",
                extra={
                    "service": self.service_name,
                    "method": method,
                    "url": url,
                    "status_code": response.status_code,
                },
            )

            # Raise for HTTP errors
            response.raise_for_status()
            return response

        except httpx.HTTPStatusError as e:
            logger.error(
                f"{method} {url} - HTTP {e.response.status_code}",
                extra={
                    "service": self.service_name,
                    "method": method,
                    "url": url,
                    "status_code": e.response.status_code,
                    "response_body": e.response.text,
                },
            )
            raise

        except httpx.RequestError as e:
            logger.error(
                f"{method} {url} - Request failed: {e}",
                extra={
                    "service": self.service_name,
                    "method": method,
                    "url": url,
                    "error": str(e),
                },
            )
            raise

    # Convenience methods
    async def get(self, path: str, **kwargs) -> Response:
        return await self._request("GET", path, **kwargs)

    async def post(self, path: str, **kwargs) -> Response:
        return await self._request("POST", path, **kwargs)

    async def put(self, path: str, **kwargs) -> Response:
        return await self._request("PUT", path, **kwargs)

    async def patch(self, path: str, **kwargs) -> Response:
        return await self._request("PATCH", path, **kwargs)

    async def delete(self, path: str, **kwargs) -> Response:
        return await self._request("DELETE", path, **kwargs)

    async def get_json(self, path: str, **kwargs) -> dict[str, Any]:
        response = await self.get(path, **kwargs)
        return response.json()

    async def post_json(self, path: str, **kwargs) -> dict[str, Any]:
        response = await self.post(path, **kwargs)
        return response.json()


# =============================================================================
# Specific Service Clients
# =============================================================================

class IdentityServiceClient(ServiceClient):
    """Client for Identity Service."""

    def __init__(self, base_url: str, config: HTTPClientConfig | None = None):
        super().__init__(base_url, "identity", config)

    async def verify_token(self, token: str) -> dict[str, Any]:
        """Verify JWT token."""
        return await self.post_json("/api/v1/auth/verify", json={"token": token})

    async def get_user(self, user_id: str, tenant_id: str) -> dict[str, Any]:
        """Get user by ID."""
        return await self.get_json(f"/api/v1/users/{user_id}", tenant_id=tenant_id)

    async def get_roles(self, tenant_id: str) -> list[dict[str, Any]]:
        """Get roles for tenant."""
        return await self.get_json("/api/v1/roles", tenant_id=tenant_id)

    async def check_permission(
        self,
        tenant_id: str,
        user_id: str,
        permission: str,
    ) -> bool:
        """Check if user has permission."""
        response = await self.post_json(
            "/api/v1/auth/check-permission",
            tenant_id=tenant_id,
            json={"user_id": user_id, "permission": permission},
        )
        return response.get("allowed", False)


class TenantServiceClient(ServiceClient):
    """Client for Tenant Service."""

    def __init__(self, base_url: str, config: HTTPClientConfig | None = None):
        super().__init__(base_url, "tenant", config)

    async def get_tenant(self, tenant_id: str) -> dict[str, Any]:
        """Get tenant by ID."""
        return await self.get_json(f"/api/v1/tenants/{tenant_id}")

    async def get_workspace(self, workspace_key: str) -> dict[str, Any]:
        """Get tenant by workspace key."""
        return await self.get_json(f"/api/v1/tenants/workspace/{workspace_key}")

    async def get_branches(self, tenant_id: str) -> list[dict[str, Any]]:
        """Get branches for tenant."""
        return await self.get_json(f"/api/v1/tenants/{tenant_id}/branches", tenant_id=tenant_id)

    async def get_branch(self, tenant_id: str, branch_id: str) -> dict[str, Any]:
        """Get branch by ID."""
        return await self.get_json(
            f"/api/v1/tenants/{tenant_id}/branches/{branch_id}",
            tenant_id=tenant_id,
        )

    async def check_feature(self, tenant_id: str, feature_key: str) -> bool:
        """Check if feature is enabled for tenant."""
        response = await self.get_json(
            f"/api/v1/tenants/{tenant_id}/features/{feature_key}",
            tenant_id=tenant_id,
        )
        return response.get("enabled", False)

    async def get_entitlements(self, tenant_id: str) -> dict[str, Any]:
        """Get tenant entitlements."""
        return await self.get_json(
            f"/api/v1/tenants/{tenant_id}/entitlements",
            tenant_id=tenant_id,
        )


class FinanceServiceClient(ServiceClient):
    """Client for Finance Services (AP, Payments, Ledger)."""

    def __init__(self, base_url: str, config: HTTPClientConfig | None = None):
        super().__init__(base_url, "finance", config)

    # AP Automation
    async def create_invoice(self, tenant_id: str, invoice_data: dict[str, Any]) -> dict[str, Any]:
        return await self.post_json(
            "/api/v1/ap/invoices",
            tenant_id=tenant_id,
            json=invoice_data,
        )

    async def get_invoice(self, tenant_id: str, invoice_id: str) -> dict[str, Any]:
        return await self.get_json(
            f"/api/v1/ap/invoices/{invoice_id}",
            tenant_id=tenant_id,
        )

    async def run_matching(self, tenant_id: str, invoice_id: str) -> dict[str, Any]:
        return await self.post_json(
            f"/api/v1/ap/invoices/{invoice_id}/match",
            tenant_id=tenant_id,
        )

    # Payments
    async def create_payout(self, tenant_id: str, payout_data: dict[str, Any]) -> dict[str, Any]:
        return await self.post_json(
            "/api/v1/payments/payouts",
            tenant_id=tenant_id,
            json=payout_data,
        )

    # Ledger
    async def create_journal_entry(
        self,
        tenant_id: str,
        entry_data: dict[str, Any],
    ) -> dict[str, Any]:
        return await self.post_json(
            "/api/v1/ledger/journal-entries",
            tenant_id=tenant_id,
            json=entry_data,
        )

    async def export_tally(
        self,
        tenant_id: str,
        export_config: dict[str, Any],
    ) -> dict[str, Any]:
        return await self.post_json(
            "/api/v1/ledger/exports/tally",
            tenant_id=tenant_id,
            json=export_config,
        )


class FleetServiceClient(ServiceClient):
    """Client for Fleet Services."""

    def __init__(self, base_url: str, config: HTTPClientConfig | None = None):
        super().__init__(base_url, "fleet", config)

    async def create_vehicle(self, tenant_id: str, vehicle_data: dict[str, Any]) -> dict[str, Any]:
        return await self.post_json(
            "/api/v1/fleet/vehicles",
            tenant_id=tenant_id,
            json=vehicle_data,
        )

    async def create_trip(self, tenant_id: str, trip_data: dict[str, Any]) -> dict[str, Any]:
        return await self.post_json(
            "/api/v1/fleet/trips",
            tenant_id=tenant_id,
            json=trip_data,
        )

    async def get_vehicle_location(
        self,
        tenant_id: str,
        vehicle_id: str,
    ) -> dict[str, Any]:
        return await self.get_json(
            f"/api/v1/fleet/vehicles/{vehicle_id}/location",
            tenant_id=tenant_id,
        )

    async def create_dispatch_plan(
        self,
        tenant_id: str,
        plan_data: dict[str, Any],
    ) -> dict[str, Any]:
        return await self.post_json(
            "/api/v1/fleet/dispatch/plans",
            tenant_id=tenant_id,
            json=plan_data,
        )


class AIMLServiceClient(ServiceClient):
    """Client for AI/ML Service."""

    def __init__(self, base_url: str, config: HTTPClientConfig | None = None):
        super().__init__(base_url, "ai-ml", config)

    async def extract_document(
        self,
        tenant_id: str,
        document_id: str,
        options: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        return await self.post_json(
            "/api/v1/ai/extraction",
            tenant_id=tenant_id,
            json={"document_id": document_id, "options": options or {}},
        )

    async def detect_anomalies(
        self,
        tenant_id: str,
        entity_type: str,
        entity_ids: list[str],
    ) -> dict[str, Any]:
        return await self.post_json(
            "/api/v1/ai/anomaly/detect",
            tenant_id=tenant_id,
            json={"entity_type": entity_type, "entity_ids": entity_ids},
        )

    async def copilot_query(
        self,
        tenant_id: str,
        query: str,
        context: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        return await self.post_json(
            "/api/v1/ai/copilot/query",
            tenant_id=tenant_id,
            json={"query": query, "context": context or {}},
        )


class ComplianceServiceClient(ServiceClient):
    """Client for Compliance Service."""

    def __init__(self, base_url: str, config: HTTPClientConfig | None = None):
        super().__init__(base_url, "compliance", config)

    async def generate_ewaybill(
        self,
        tenant_id: str,
        ewaybill_data: dict[str, Any],
    ) -> dict[str, Any]:
        return await self.post_json(
            "/api/v1/compliance/ewaybills",
            tenant_id=tenant_id,
            json=ewaybill_data,
        )

    async def generate_einvoice(
        self,
        tenant_id: str,
        einvoice_data: dict[str, Any],
    ) -> dict[str, Any]:
        return await self.post_json(
            "/api/v1/compliance/einvoices",
            tenant_id=tenant_id,
            json=einvoice_data,
        )

    async def validate_gstin(self, tenant_id: str, gstin: str) -> dict[str, Any]:
        return await self.get_json(
            f"/api/v1/compliance/gstin/{gstin}",
            tenant_id=tenant_id,
        )


# =============================================================================
# Client Factory
# =============================================================================

class ServiceClientFactory:
    """Factory for creating service clients with shared configuration."""

    def __init__(self, config: HTTPClientConfig | None = None):
        self.config = config or HTTPClientConfig()
        self._clients: dict[str, ServiceClient] = {}

    def get_identity_client(self, base_url: str) -> IdentityServiceClient:
        key = f"identity:{base_url}"
        if key not in self._clients:
            self._clients[key] = IdentityServiceClient(base_url, self.config)
        return self._clients[key]

    def get_tenant_client(self, base_url: str) -> TenantServiceClient:
        key = f"tenant:{base_url}"
        if key not in self._clients:
            self._clients[key] = TenantServiceClient(base_url, self.config)
        return self._clients[key]

    def get_finance_client(self, base_url: str) -> FinanceServiceClient:
        key = f"finance:{base_url}"
        if key not in self._clients:
            self._clients[key] = FinanceServiceClient(base_url, self.config)
        return self._clients[key]

    def get_fleet_client(self, base_url: str) -> FleetServiceClient:
        key = f"fleet:{base_url}"
        if key not in self._clients:
            self._clients[key] = FleetServiceClient(base_url, self.config)
        return self._clients[key]

    def get_ai_client(self, base_url: str) -> AIMLServiceClient:
        key = f"ai:{base_url}"
        if key not in self._clients:
            self._clients[key] = AIMLServiceClient(base_url, self.config)
        return self._clients[key]

    def get_compliance_client(self, base_url: str) -> ComplianceServiceClient:
        key = f"compliance:{base_url}"
        if key not in self._clients:
            self._clients[key] = ComplianceServiceClient(base_url, self.config)
        return self._clients[key]

    async def close_all(self) -> None:
        """Close all clients."""
        for client in self._clients.values():
            await client.aclose()
        self._clients.clear()


# Global factory instance
_factory: ServiceClientFactory | None = None


def get_service_factory() -> ServiceClientFactory:
    """Get global service client factory."""
    global _factory
    if _factory is None:
        _factory = ServiceClientFactory()
    return _factory