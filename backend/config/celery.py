import os

from celery import Celery

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')

app = Celery('kriyoconnect')
app.config_from_object('django.conf:settings', namespace='CELERY')

# Task configuration

# Task configuration
app.conf.task_default_queue = 'default'
app.conf.task_default_exchange = 'default'
app.conf.task_default_routing_key = 'default'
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
