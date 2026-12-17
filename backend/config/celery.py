import os

from celery import Celery

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')

# Celery configuration
app = Celery('contracts')

# Broker and Result Backend Configuration
# ====================================
# Choose one configuration based on your environment:

# --- Production Configuration (Redis) ---
# Requires Redis server running (see installation instructions below)
app.conf.broker_url = 'redis://localhost:6379/0'
app.conf.result_backend = 'redis://localhost:6379/1'

# --- Development Configuration (SQLite fallback) ---
# Use this if Redis is not available (default for development)
# app.conf.broker_url = 'db+sqlite:///celerydb.sqlite'
# app.conf.result_backend = 'db+sqlite:///celeryresult.sqlite'

# Task configuration

# Task configuration
app.conf.task_default_queue = 'contracts'
app.conf.task_default_exchange = 'contracts'
app.conf.task_default_routing_key = 'contracts'
app.conf.task_time_limit = 300  # 5 minutes hard limit
app.conf.task_soft_time_limit = 240  # 4 minutes soft limit
app.conf.task_acks_late = True
app.conf.worker_prefetch_multiplier = 1

# Accept content types
app.conf.accept_content = ['json']
app.conf.task_serializer = 'json'
app.conf.result_serializer = 'json'

# Autodiscover tasks from all installed Django apps
app.autodiscover_tasks()
