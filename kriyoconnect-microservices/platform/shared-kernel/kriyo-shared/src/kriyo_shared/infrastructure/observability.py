"""
Observability infrastructure for KriyoConnect.

Provides OpenTelemetry setup for distributed tracing, metrics, and logging.
"""

from __future__ import annotations

import logging
import os
from contextlib import contextmanager
from typing import Any

from opentelemetry import metrics, trace
from opentelemetry.exporter.otlp.proto.grpc.metric_exporter import OTLPMetricExporter
from opentelemetry.exporter.otlp.proto.grpc.trace_exporter import OTLPSpanExporter
from opentelemetry.instrumentation.aiokafka import AIOKafkaInstrumentor
from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
from opentelemetry.instrumentation.redis import RedisInstrumentor
from opentelemetry.instrumentation.sqlalchemy import SQLAlchemyInstrumentor
from opentelemetry.propagate import set_global_textmap
from opentelemetry.propagators.b3 import B3MultiFormat
from opentelemetry.sdk.metrics import MeterProvider
from opentelemetry.sdk.metrics.export import PeriodicExportingMetricReader
from opentelemetry.sdk.resources import SERVICE_NAME, SERVICE_VERSION, Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor
from opentelemetry.semconv.resource import ResourceAttributes

from kriyo_shared.infrastructure.config import ObservabilityConfig


# =============================================================================
# Global Providers
# =============================================================================

_tracer_provider: TracerProvider | None = None
_meter_provider: MeterProvider | None = None


def init_observability(config: ObservabilityConfig) -> None:
    """Initialize OpenTelemetry tracing and metrics."""
    global _tracer_provider, _meter_provider

    # Create resource
    resource = Resource.create({
        SERVICE_NAME: config.service_name,
        SERVICE_VERSION: config.service_version,
        ResourceAttributes.DEPLOYMENT_ENVIRONMENT: config.environment,
        ResourceAttributes.CLOUD_PROVIDER: "aws" if config.environment != "local" else "local",
    })

    # Initialize Tracing
    _tracer_provider = TracerProvider(resource=resource)
    trace.set_tracer_provider(_tracer_provider)

    # Add OTLP exporter for traces
    if config.otlp_endpoint:
        span_exporter = OTLPSpanExporter(
            endpoint=f"{config.otlp_endpoint}/v1/traces",
            insecure=config.otlp_insecure,
        )
        _tracer_provider.add_span_processor(BatchSpanProcessor(span_exporter))

    # Initialize Metrics
    _meter_provider = MeterProvider(resource=resource)
    metrics.set_meter_provider(_meter_provider)

    # Add OTLP exporter for metrics
    if config.otlp_endpoint:
        metric_exporter = OTLPMetricExporter(
            endpoint=f"{config.otlp_endpoint}/v1/metrics",
            insecure=config.otlp_insecure,
        )
        reader = PeriodicExportingMetricExporter(metric_exporter, export_interval_millis=60000)
        _meter_provider.add_metric_reader(reader)

    # Set global propagator (B3 for compatibility with existing systems)
    set_global_textmap(B3MultiFormat())

    # Auto-instrument libraries
    SQLAlchemyInstrumentor().instrument(enable_commenter=True)
    RedisInstrumentor().instrument()
    AIOKafkaInstrumentor().instrument()
    FastAPIInstrumentor().instrument()

    # Configure logging
    _configure_logging(config)

    logging.getLogger(__name__).info(
        f"Observability initialized for {config.service_name} v{config.service_version}"
    )


def _configure_logging(config: ObservabilityConfig) -> None:
    """Configure structured logging with trace correlation."""
    import structlog

    structlog.configure(
        processors=[
            structlog.stdlib.filter_by_level,
            structlog.stdlib.add_logger_name,
            structlog.stdlib.add_log_level,
            structlog.stdlib.PositionalArgumentsFormatter(),
            structlog.processors.TimeStamper(fmt="iso"),
            structlog.processors.StackInfoRenderer(),
            structlog.processors.format_exc_info,
            structlog.processors.UnicodeDecoder(),
            structlog.processors.JSONRenderer(),
        ],
        context_class=dict,
        logger_factory=structlog.stdlib.LoggerFactory(),
        wrapper_class=structlog.stdlib.BoundLogger,
        cache_logger_on_first_use=True,
    )

    # Set log level
    logging.basicConfig(
        format="%(message)s",
        level=getattr(logging, config.log_level.upper()),
    )


def get_tracer(name: str) -> trace.Tracer:
    """Get a tracer instance."""
    return trace.get_tracer(name)


def get_meter(name: str) -> metrics.Meter:
    """Get a meter instance."""
    return metrics.get_meter(name)


# =============================================================================
# Convenience Decorators & Context Managers
# =============================================================================

def traced(operation_name: str | None = None, attributes: dict[str, Any] | None = None):
    """Decorator to trace a function."""
    def decorator(func):
        tracer = get_tracer(func.__module__)

        async def async_wrapper(*args, **kwargs):
            name = operation_name or f"{func.__module__}.{func.__name__}"
            with tracer.start_as_current_span(name, attributes=attributes) as span:
                return await func(*args, **kwargs)

        def sync_wrapper(*args, **kwargs):
            name = operation_name or f"{func.__module__}.{func.__name__}"
            with tracer.start_as_current_span(name, attributes=attributes) as span:
                return func(*args, **kwargs)

        import asyncio
        if asyncio.iscoroutinefunction(func):
            return async_wrapper
        return sync_wrapper

    return decorator


@contextmanager
def trace_context(operation_name: str, attributes: dict[str, Any] | None = None):
    """Context manager for manual tracing."""
    tracer = get_tracer("manual")
    with tracer.start_as_current_span(operation_name, attributes=attributes) as span:
        yield span


def add_span_attributes(attributes: dict[str, Any]) -> None:
    """Add attributes to current span."""
    span = trace.get_current_span()
    if span and span.is_recording():
        for key, value in attributes.items():
            span.set_attribute(key, value)


def record_exception(exception: Exception) -> None:
    """Record exception in current span."""
    span = trace.get_current_span()
    if span and span.is_recording():
        span.record_exception(exception)
        span.set_status(trace.Status(trace.StatusCode.ERROR, str(exception)))


# =============================================================================
# Metrics Helpers
# =============================================================================

def create_counter(
    name: str,
    description: str = "",
    unit: str = "1",
) -> metrics.Counter:
    """Create a counter metric."""
    return get_meter("default").create_counter(name, description=description, unit=unit)


def create_histogram(
    name: str,
    description: str = "",
    unit: str = "ms",
) -> metrics.Histogram:
    """Create a histogram metric."""
    return get_meter("default").create_histogram(name, description=description, unit=unit)


def create_gauge(
    name: str,
    description: str = "",
    unit: str = "1",
) -> metrics.ObservableGauge:
    """Create a gauge metric."""
    return get_meter("default").create_observable_gauge(name, description=description, unit=unit)


# =============================================================================
# Standard Metrics
# =============================================================================

# HTTP metrics
http_requests_total = create_counter(
    "http_requests_total",
    "Total HTTP requests",
)
http_request_duration = create_histogram(
    "http_request_duration_seconds",
    "HTTP request duration in seconds",
    unit="s",
)
http_request_size = create_histogram(
    "http_request_size_bytes",
    "HTTP request size in bytes",
    unit="bytes",
)
http_response_size = create_histogram(
    "http_response_size_bytes",
    "HTTP response size in bytes",
    unit="bytes",
)

# Database metrics
db_query_duration = create_histogram(
    "db_query_duration_seconds",
    "Database query duration in seconds",
    unit="s",
)
db_pool_size = create_gauge(
    "db_pool_size",
    "Database connection pool size",
)
db_pool_checked_out = create_gauge(
    "db_pool_checked_out",
    "Database connections checked out",
)

# Cache metrics
cache_hits = create_counter(
    "cache_hits_total",
    "Cache hits",
)
cache_misses = create_counter(
    "cache_misses_total",
    "Cache misses",
)
cache_latency = create_histogram(
    "cache_latency_seconds",
    "Cache operation latency",
    unit="s",
)

# Messaging metrics
messages_published = create_counter(
    "messages_published_total",
    "Messages published to Kafka",
)
messages_consumed = create_counter(
    "messages_consumed_total",
    "Messages consumed from Kafka",
)
message_latency = create_histogram(
    "message_latency_seconds",
    "Message processing latency",
    unit="s",
)

# Business metrics
invoices_processed = create_counter(
    "invoices_processed_total",
    "Invoices processed",
)
trips_completed = create_counter(
    "trips_completed_total",
    "Trips completed",
)
errors_total = create_counter(
    "errors_total",
    "Total errors",
)


# =============================================================================
# Health Check
# =============================================================================

async def check_observability_health() -> dict[str, Any]:
    """Check observability components health."""
    return {
        "tracing": "enabled" if _tracer_provider else "disabled",
        "metrics": "enabled" if _meter_provider else "disabled",
        "logging": "structured",
    }