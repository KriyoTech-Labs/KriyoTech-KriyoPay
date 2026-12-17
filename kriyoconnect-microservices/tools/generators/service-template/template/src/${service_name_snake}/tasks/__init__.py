"""
${service_class} Service - Celery Tasks
"""

# Celery app instance
from celery import Celery
from ${service_name_snake}.config import get_settings

settings = get_settings()

celery_app = Celery(
    "${service_name}",
    broker=settings.redis_url.replace("/0", "/1"),
    backend=settings.redis_url.replace("/0", "/2"),
    include=[
        "${service_name_snake}.tasks.example_tasks",
    ],
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_track_started=True,
    task_time_limit=30 * 60,
    task_soft_time_limit=25 * 60,
    worker_prefetch_multiplier=4,
    worker_max_tasks_per_child=1000,
)

# TODO: Define your Celery tasks here
# Example:
# @celery_app.task
# def example_task(data: dict) -> dict:
#     return {"status": "completed", "data": data}