"""
${service_class} Service Configuration

${service_description}
"""

from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field


class Settings(BaseSettings):
    """Service configuration."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # Application
    service_name: str = "${service_name}"
    service_domain: str = "${service_domain}"
    service_version: str = "0.1.0"
    environment: str = "development"
    debug: bool = True
    log_level: str = "INFO"

    # Server
    host: str = "0.0.0.0"
    port: int = ${service_port}
    workers: int = 1

    # Database
    database_url: str = Field(..., description="PostgreSQL connection URL")

    # Redis
    redis_url: str = Field(..., description="Redis connection URL")

    # Kafka
    kafka_bootstrap_servers: str = Field(..., description="Kafka bootstrap servers")

    # Security
    jwt_secret_key: str = Field(..., description="JWT secret key")
    jwt_algorithm: str = "RS256"
    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 7

    # CORS
    cors_origins: list[str] = ["http://localhost:3000"]
    cors_allow_credentials: bool = True
    cors_allow_methods: list[str] = ["*"]
    cors_allow_headers: list[str] = ["*"]

    # Rate Limiting
    rate_limit_requests: int = 1000
    rate_limit_window_seconds: int = 60

    # Observability
    otlp_endpoint: str = "http://tempo:4317"
    otlp_insecure: bool = True

    # Feature Flags
    feature_flags: dict[str, bool] = Field(default_factory=dict)


def get_settings() -> Settings:
    """Get cached settings instance."""
    return Settings()