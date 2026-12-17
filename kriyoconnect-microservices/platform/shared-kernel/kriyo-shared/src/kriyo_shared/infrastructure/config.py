"""
Configuration management for KriyoConnect microservices.

Uses Pydantic Settings for type-safe configuration with environment variable support.
"""

from __future__ import annotations

import os
from functools import lru_cache
from typing import Any

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


# =============================================================================
# Base Settings
# =============================================================================

class BaseSettings(BaseSettings):
    """Base settings with common configuration."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # Application
    service_name: str = "kriyo-service"
    service_version: str = "0.1.0"
    environment: str = "development"
    debug: bool = True
    log_level: str = "INFO"

    # Server
    host: str = "0.0.0.0"
    port: int = 8000
    workers: int = 1

    # OpenTelemetry
    otlp_endpoint: str | None = None
    otlp_insecure: bool = True


# =============================================================================
# Database Configuration
# =============================================================================

class DatabaseConfig(BaseSettings):
    """Database connection configuration."""

    model_config = SettingsConfigDict(env_prefix="DB_")

    host: str = "localhost"
    port: int = 5432
    username: str = "kriyo"
    password: str = "kriyo_dev_password"
    database: str = "kriyo"
    schema: str = "public"
    pool_size: int = 20
    max_overflow: int = 10
    pool_timeout: int = 30
    pool_recycle: int = 3600
    echo: bool = False
    application_name: str = "kriyo-service"

    @property
    def url(self) -> str:
        """Get SQLAlchemy async database URL."""
        return (
            f"postgresql+asyncpg://{self.username}:{self.password}"
            f"@{self.host}:{self.port}/{self.database}"
        )

    @property
    def sync_url(self) -> str:
        """Get synchronous database URL."""
        return (
            f"postgresql://{self.username}:{self.password}"
            f"@{self.host}:{self.port}/{self.database}"
        )


# =============================================================================
# Cache Configuration
# =============================================================================

class CacheConfig(BaseSettings):
    """Redis cache configuration."""

    model_config = SettingsConfigDict(env_prefix="REDIS_")

    host: str = "localhost"
    port: int = 6379
    password: str | None = None
    database: int = 0
    max_connections: int = 50
    socket_timeout: float = 5.0
    socket_connect_timeout: float = 5.0
    retry_on_timeout: bool = True
    key_prefix: str = "kriyo:"
    default_ttl: int = 3600  # 1 hour

    @property
    def url(self) -> str:
        """Get Redis URL."""
        auth = f":{self.password}@" if self.password else ""
        return f"redis://{auth}{self.host}:{self.port}/{self.database}"


# =============================================================================
# Messaging Configuration
# =============================================================================

class MessagingConfig(BaseSettings):
    """Kafka messaging configuration."""

    model_config = SettingsConfigDict(env_prefix="KAFKA_")

    bootstrap_servers: str = "localhost:9092"
    client_id: str = "kriyo-service"
    acks: str = "all"
    retries: int = 3
    retry_backoff_ms: int = 1000
    compression_type: str = "snappy"
    max_batch_size: int = 16384
    linger_ms: int = 5
    buffer_memory: int = 33554432
    consumer_group: str = "kriyo-service"


# =============================================================================
# Observability Configuration
# =============================================================================

class ObservabilityConfig(BaseSettings):
    """Observability configuration."""

    model_config = SettingsConfigDict(env_prefix="OBS_")

    service_name: str = "kriyo-service"
    service_version: str = "0.1.0"
    environment: str = "development"
    log_level: str = "INFO"
    otlp_endpoint: str | None = None
    otlp_insecure: bool = True
    trace_sample_rate: float = 1.0
    metrics_export_interval_ms: int = 60000


# =============================================================================
# Security Configuration
# =============================================================================

class SecurityConfig(BaseSettings):
    """Security configuration."""

    model_config = SettingsConfigDict(env_prefix="SEC_")

    # JWT
    jwt_private_key: str = Field(
        default="",
        description="RSA private key for JWT signing (PEM format)",
    )
    jwt_public_key: str = Field(
        default="",
        description="RSA public key for JWT verification (PEM format)",
    )
    jwt_algorithm: str = "RS256"
    jwt_issuer: str = "kriyoconnect"
    jwt_audience: str = "kriyoconnect-api"
    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 7

    # Encryption
    encryption_key: str | None = None

    # API Keys
    api_key_prefix: str = "kriyo_"

    # Rate Limiting
    rate_limit_requests: int = 1000
    rate_limit_window_seconds: int = 60

    # CORS
    cors_origins: list[str] = ["http://localhost:3000"]
    cors_allow_credentials: bool = True
    cors_allow_methods: list[str] = ["*"]
    cors_allow_headers: list[str] = ["*"]

    @field_validator("jwt_private_key", "jwt_public_key", mode="before")
    @classmethod
    def load_key_from_file(cls, v: str) -> str:
        """Load key from file if path is provided."""
        if v and os.path.exists(v):
            with open(v) as f:
                return f.read()
        return v


# =============================================================================
# HTTP Client Configuration
# =============================================================================

class HTTPClientConfig(BaseSettings):
    """HTTP client configuration."""

    model_config = SettingsConfigDict(env_prefix="HTTP_")

    timeout: float = 30.0
    connect_timeout: float = 10.0
    max_keepalive_connections: int = 20
    max_connections: int = 100
    retry_attempts: int = 3
    retry_backoff_factor: float = 0.5
    retry_status_codes: list[int] = [429, 500, 502, 503, 504]
    follow_redirects: bool = True
    verify_ssl: bool = True


# =============================================================================
# Feature Flags Configuration
# =============================================================================

class FeatureFlagsConfig(BaseSettings):
    """Feature flags configuration."""

    model_config = SettingsConfigDict(env_prefix="FEATURE_")

    # Platform features
    enable_mfa: bool = True
    enable_sso: bool = False
    enable_api_keys: bool = True
    enable_webhooks: bool = True
    enable_audit_logs: bool = True

    # Finance features
    enable_ai_extraction: bool = True
    enable_auto_matching: bool = True
    enable_bank_reconciliation: bool = True
    enable_tally_export: bool = True

    # Fleet features
    enable_live_tracking: bool = True
    enable_geofencing: bool = True
    enable_dispatch_optimization: bool = True
    enable_driver_app: bool = True

    # AI features
    enable_nemotron: bool = True
    enable_gemini: bool = True
    enable_openai: bool = True
    enable_anomaly_detection: bool = True

    # Compliance features
    enable_ewaybill: bool = True
    enable_einvoice: bool = True
    enable_gstr: bool = True
    enable_vahan: bool = True


# =============================================================================
# Integration Configurations
# =============================================================================

class IntegrationConfig(BaseSettings):
    """Third-party integration configuration."""

    model_config = SettingsConfigDict(env_prefix="INT_")

    # AI Providers
    nemotron_api_key: str | None = None
    gemini_api_key: str | None = None
    openai_api_key: str | None = None
    anthropic_api_key: str | None = None

    # Payment
    razorpay_key_id: str | None = None
    razorpay_key_secret: str | None = None
    razorpay_webhook_secret: str | None = None

    # Communications
    whatsapp_api_url: str | None = None
    whatsapp_verify_token: str | None = None
    whatsapp_app_secret: str | None = None
    email_smtp_host: str | None = None
    email_smtp_port: int = 587
    email_smtp_user: str | None = None
    email_smtp_password: str | None = None
    sms_provider_api_key: str | None = None

    # GPS/Tracking
    traccar_url: str | None = None
    maps_api_key: str | None = None

    # Compliance
    nic_gsp_api_key: str | None = None
    irp_api_key: str | None = None
    gstn_api_key: str | None = None
    vahan_api_key: str | None = None
    sarathi_api_key: str | None = None

    # Banking
    fastag_api_key: str | None = None
    fuel_card_api_key: str | None = None
    bank_api_endpoint: str | None = None
    upi_provider_endpoint: str | None = None

    # ERP
    tally_connection_string: str | None = None
    dynamics_endpoint: str | None = None
    erpnext_endpoint: str | None = None
    zoho_endpoint: str | None = None

    # Escrow
    escrow_provider: str | None = None


# =============================================================================
# Settings Registry
# =============================================================================

_settings_cache: dict[type, BaseSettings] = {}


def get_settings(settings_class: type[BaseSettings]) -> BaseSettings:
    """Get cached settings instance."""
    if settings_class not in _settings_cache:
        _settings_cache[settings_class] = settings_class()
    return _settings_cache[settings_class]


def clear_settings_cache() -> None:
    """Clear settings cache (useful for testing)."""
    _settings_cache.clear()


# =============================================================================
# Convenience Functions
# =============================================================================

@lru_cache
def get_database_config() -> DatabaseConfig:
    return get_settings(DatabaseConfig)


@lru_cache
def get_cache_config() -> CacheConfig:
    return get_settings(CacheConfig)


@lru_cache
def get_messaging_config() -> MessagingConfig:
    return get_settings(MessagingConfig)


@lru_cache
def get_observability_config() -> ObservabilityConfig:
    return get_settings(ObservabilityConfig)


@lru_cache
def get_security_config() -> SecurityConfig:
    return get_settings(SecurityConfig)


@lru_cache
def get_http_config() -> HTTPClientConfig:
    return get_settings(HTTPClientConfig)


@lru_cache
def get_feature_flags() -> FeatureFlagsConfig:
    return get_settings(FeatureFlagsConfig)


@lru_cache
def get_integration_config() -> IntegrationConfig:
    return get_settings(IntegrationConfig)