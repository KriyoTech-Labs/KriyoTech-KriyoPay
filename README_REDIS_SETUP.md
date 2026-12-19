# Redis and Celery Setup Guide for KriyoConnect Contract Lifecycle Management

## **Production Redis Broker Configuration**

The Celery configuration in `backend/config/celery.py` supports two modes:

### **1. Production Mode (Redis)**

```python
# Uncomment these lines for production Redis deployment
app.conf.broker_url = 'redis://localhost:6379/0'
app.conf.result_backend = 'redis://localhost:6379/1'
```

### **2. Development Mode (SQLite fallback - current)**

```python
# Development default (no external dependencies required)
app.conf.broker_url = 'db+sqlite:///celerydb.sqlite'
app.conf.result_backend = 'db+sqlite:///celeryresult.sqlite'
```

---

## **Step 1: Install Redis on Windows**

### **Option A: Using Windows Subsystem for Linux (WSL - Recommended)**

```bash
# 1. Enable WSL (PowerShell as Administrator)
wsl --install -d Ubuntu

# 2. Start Ubuntu and install Redis
sudo apt update
sudo apt install redis-server

# 3. Start Redis service
sudo service redis-server start

# 4. Verify Redis is running
redis-cli ping
# PONG
```

### **Option 2: Manual Windows Installation**

```bash
# 1. Download Redis for Windows from:
#    https://github.com/microsoftarchive/redis/releases

# 2. Extract the zip file

# 3. Start Redis server:
redis-server --daemonize yes

# 4. Verify Redis is running:
redis-cli ping
# PONG
```

### **Option 3: Using Chocolatey (if available)**

```bash
choco install redis-64
redis-server --daemonize yes
redis-cli ping
# PONG
```

### **Option 4: Docker (if Docker is running)**

```bash
docker run -d --name redis-container -p 6379:6379 redis:alpine
docker exec redis-container redis-cli ping
# PONG
```

---

## **Step 2: Create Database for SQLite Fallback (Development Only)**

If using the SQLite development mode (no Redis), the database files will be created automatically:

```bash
# From the backend directory
cd E:\Companies_Work\GearLogic_Automation\Projects\KriyoTech-CollectFlow\backend

# Create migration files (one-time)
.venv\Scripts\python.exe manage.py makemigrations

# Apply migrations (creates celerydb.sqlite and celeryresult.sqlite)
.venv\Scripts\python.exe manage.py migrate
```

---

## **Step 3: Start Celery Services**

### **3a. Start Celery Beat (Periodic Tasks)**

```bash
cd E:\Companies_Work\GearLogic_Automation\Projects\KriyoTech-CollectFlow\backend

# If using Redis:
.venv\Scripts\python.exe -m celery -A config beat --loglevel=info --scheduler redis

# If using SQLite (development):
.venv\Scripts\python.exe -m celery -A config beat --loglevel=info
```

**Note**: Beat handles periodic tasks like:

- `check-expiring-contracts` - Runs daily to find contracts expiring within 30 days
- `send-obligation-reminders` - Runs daily to send due date reminders

### **3b. Start Celery Worker**

```bash
# If using Redis:
.venv\Scripts\python.exe -m celery -A config worker \
    --loglevel=info \
    --queues=contracts \
    --concurrency=4 \
    --redis-host=localhost \
    --redis-port=6379

# If using SQLite (development):
.venv\Scripts\python.exe -m celery -A config worker \
    --loglevel=info \
    --queues=contracts \
    --concurrency=4
```

**Worker Options Explained:**

- `--loglevel=info` - Log level (debug, info, warning, error)
- `--queues=contracts` - Listen to the contracts task queue
- `--concurrency=4` - Number of concurrent worker processes
- `--prefetch-multiplier=1` - Fair task distribution (already configured)

---

## **Step 4: Test the Celery Setup**

### **4a. Test Redis Connection**

```bash
# From any directory with Python and Redis installed
redis-cli ping
# Should return: PONG
```

### **4b. Test Celery Import**

```bash
cd E:\Companies_Work\GearLogic_Automation\Projects\KriyoTech-CollectFlow\backend
.venv\Scripts\python.exe -c "
import os
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
import django
django.setup()
from config.celery import app
print('Celery app loaded successfully')
print(f'Broker: {app.conf.broker_url}')
print(f'Result Backend: {app.conf.result_backend}')
print(f'Task queues: {app.conf.task_queues}')
"
```

### **4c. Test Task Execution**

```bash
# From the backend directory
.venv\Scripts\python.exe -c "
import os
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
import django
django.setup()

from contracts.tasks import run_full_ai_analysis
# Note: This requires a contract with extracted text
# result = run_full_ai_analysis.delay('contract-uuid', 'MEDIUM')
# print(f'Task ID: {result.id}')
# print(f'Task status: {result.state}')
"
```

### **4c. Test Periodic Tasks**

```bash
# Check if beat is running and tasks are scheduled
.venv\Scripts\python.exe -c "
from config.celery import app
# Check the beat schedule
print('Beat schedule:')
for task, details in app.conf.beat_schedule.items():
    print(f'  {task}: {details}')
"
```

---

## **Step 5: Production Checklist**

### **Before Going Live:**

```bash
# 1. Install and start Redis server
#    redis-server --daemonize yes

# 2. Verify Redis is accessible
#    redis-cli ping
#    PONG

# 3. Update celery.py (already configured - just uncomment Redis lines)

# 3. Run database migrations
cd E:\Companies_Work\GearLogic_Automation\Projects\KriyoTech-CollectFlow\backend
.venv\Scripts\python.exe manage.py migrate

# 4. Create an admin user (if not already exist)
.venv\Scripts\python.exe manage.py createsuperuser

# 5. Start Celery Beat
.venv\Scripts\python.exe -m celery -A config beat --loglevel=info

# 6. Start Celery Worker(s)
.venv\Scripts\python.exe -m celery -A config worker \
    --loglevel=info \
    --queues=contracts \
    --concurrency=4

# 7. Test the full workflow:
#    a. Upload a contract via the frontend
#    b. Trigger text extraction
#    c. Run AI analysis via Celery
#    d. Verify database updates
#    e. Check frontend reflects the results
```

---

## **Step 5: Task Routing and Queue Management**

### **Task Queue Configuration**

```python
# In backend/config/celery.py

# Default queue
app.conf.task_default_queue = 'contracts'

# Task routing - send specific tasks to specific queues
app.conf.task_routes = {
    'contracts.tasks.run_full_ai_analysis': 'contracts',
    'contracts.tasks.extract_contract_text': 'contracts',
    'contracts.tasks.check_expiring_contracts': 'contracts',
    'contracts.tasks.send_obligation_reminders': 'contracts',
}

# Queue priority (higher number = higher priority)
app.conf.task_queue_priority = True

# Ensure worker prefetches fairly
app.conf.worker_prefetch_multiplier = 1

# Acknowledge tasks after completion (prevents task loss)
app.conf.task_acks_late = True
```

---

## **Step 6: Monitoring and Observability**

### **6a. Celery Flower (Monitoring Dashboard)**

```bash
# Install Flower
.venv\Scripts\pip install flower

# Start Flower dashboard
.venv\Scripts\python.exe -m celery -A config flower --loglevel=info

# Access at: http://localhost:5555
```

### **6b. View Task Status**

```bash
# Check task status via Django shell
cd E:\Companies_Work\GearLogic_Automation\Projects\KriyoTech-CollectFlow\backend
.venv\Scripts\python.exe -c "
import os
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
import django
django.setup()

from django.core import management
# Or use Redis CLI
redis-cli LRU # Check Redis keys for task tracking
"
```

### **6c. Common Metrics to Monitor**

- **Task success/failure rate**
- **Average task execution time**
- **Queue depth/length**
- **Worker concurrency** usage
- **Redis memory usage**
- **Beat task execution** history

---

## **Step 7: Troubleshooting**

### **Common Issues and Solutions**

| Issue                                             | Cause                          | Solution                                                        |
| ------------------------------------------------- | ------------------------------ | --------------------------------------------------------------- |
| `ConnectionRefusedError`                          | Redis server not running       | Start Redis: `redis-server --daemonize yes`                     |
| `OperationalError: no such table: django_session` | Missing migrations             | Run: `manage.py migrate`                                        |
| `ImportError: No module named contracts`          | Wrong working directory        | `cd` to backend directory first                                 |
| `Task timeout exceeded`                           | Task running > 5 minutes       | Increase `task_time_limit` in celery.py or optimize task        |
| `Result backend not configured`                   | Celery can't save task results | Ensure `result_backend` is set in celery.py                     |
| `Task not found`                                  | Autodiscovery failed           | Ensure `contracts` is in `INSTALLED_APPS` and `tasks.py` exists |

### **Redis Windows-Specific Tips**

- **Firewall**: Allow port 6379 through Windows Firewall
- **Startup**: Create a shortcut to `redis-server.exe` in startup folder for auto-start
- **Version**: Use the latest stable version (7.x recommended)
- **Configuration**: Create `redis.conf` for advanced settings (maxmemory, protected-mode, etc.)

### **Dual-Broker Strategy (Development & Production)**

```python
# In settings.py - optionally configure based on environment
import os

REDIS_URL = os.environ.get('REDIS_URL', 'db+sqlite:///celerydb.sqlite')

# This allows:
# export REDIS_URL=redis://localhost:6379/0  # Production
# (default) use SQLite for development
```

---

## **Production Deployment Checklist**

### **Infrastructure**

- [ ] Redis server installed and running
- [ ] Port 6379 accessible (firewall configured)
- [ ] Redis data persistence configured (RDB/AOF backups)
- [ ] Redis memory limits set appropriately for workload

### **Celery Workers**

- [ ] Workers running with `--concurrency` appropriate for CPU cores
- [ ] Workers configured with `--prefetch-multiplier=1` for fairness
- [ ] Workers using `--acks-late` for reliability
- [ ] Worker log levels set appropriately (info in prod, debug in dev)

### **Celery Beat**

- [ ] Beat scheduler running for periodic tasks
- [ ] Expiry check schedule: daily (86400 seconds)
- [ ] Reminder schedule: daily or hourly as needed
- [ ] Beat logs monitored for errors

### **Application**

- [ ] `INSTALLED_APPS` includes `contracts`
- [ ] Database migrations applied (`manage.py migrate`)
- [ ] Admin user created (`manage.py createsuperuser`)
- [ ] Environment variables set (REDIS_URL, etc.)
- [ ] HTTPS/SSL configured if Redis exposed publicly

### **Security**

- [ ] Redis `protected-mode` enabled (default)
- [ ] No public Redis exposure without authentication
- [ ] Firewall restricts Redis access to application servers only
- [ ] Credentials secured (if using Redis ACL)

---

## **Quick Start Commands Summary**

```bash
# 1. Start Redis (Windows)
redis-server --daemonize yes

# 2. Verify Redis
redis-cli ping
# PONG

# 3. Migrate database
cd E:\Companies_Work\GearLogic_Automation\Projects\KriyoTech-CollectFlow\backend
.venv\Scripts\python.exe manage.py migrate

# 4. Start Beat
.venv\Scripts\python.exe -m celery -A config beat --loglevel=info

# 5. Start Worker
.venv\Scripts\python.exe -m celery -A config worker \
    --loglevel=info \
    --queues=contracts

# 6. Test task
.venv\Scripts\python.exe -c "
import os, django
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
django.setup()
from contracts.tasks import run_full_ai_analysis
# result = run_full_ai_analysis.delay('contract-uuid', 'MEDIUM')
# print(f'Task ID: {result.id}')
"
```

---

## **Need Help?**

If you encounter issues during Redis/Celery setup:

1. **Check Redis logs**: `redis-server --loglevel debug`
2. **Check Celery logs**: Worker output in terminal
3. **Test connectivity**: `redis-cli ping`
4. **Verify Django settings**: `manage.py check`
5. **Review configuration**: `backend/config/celery.py` and `backend/config/settings.py`

The system is designed to work with both Redis (production) and SQLite (development) brokers, so you can start with the development configuration and upgrade to Redis when ready for production deployment.
