# Production Restart Guide - KriyoConnect HR Module Fix
================================================================

## Issue
HR Module backend showing 500 Internal Server Error in production.

## Root Cause
The `.env.production` file was missing `FIELD_ENCRYPTION_KEY`, causing Django to fail to start entirely.

## Fix Applied
✅ Updated `.env.production` with:
- `FIELD_ENCRYPTION_KEY=g-s1tHShBL13sWgArFabceYSAA3VJnpqxS_b49ARDfM=`
- `WEBHOOK_FERNET_KEY=g-s1tHShBL13sWgArFabceYSAA3VJnpqxS_b49ARDfM=`
- All other required production configuration variables

## Verification
✅ Django production check passes:
```
System check identified no issues (0 silenced).
```

✅ HR module views can be imported successfully

## How to Restart Production Backend

### Option 1: Using Docker (Recommended)
If you're using Docker Compose for production:

```bash
# From the project root directory
cd E:\Companies_Work\GearLogic_Automation\Projects\KriyoTech-CollectFlow

# Stop and remove existing containers
docker-compose -f docker-compose.production.yml down

# Pull latest code (if applicable) and rebuild
# docker-compose build

# Start services with the new .env.production
docker-compose -f docker-compose.production.yml up -d

# Wait for services to start
docker-compose -f docker-compose.production.yml logs -f backend

# Verify the backend is running
docker-compose -f docker-compose.production.yml exec backend python manage.py check --settings=config.settings.production
```

### Option 2: Direct Deployment (Non-Docker)
If you're running Django directly (gunicorn/uWSGI):

```bash
# 1. Copy the updated .env.production to the server
# Ensure it's at: /path/to/your/project/.env.production

# 2. Restart the Django service
# Using systemctl
sudo systemctl restart kriyopay

# Or using supervisor
sudo supervisor restart kriyopay

# Or using gunicorn directly
# Kill existing process
pkill -f "gunicorn.*manage.py" 2>/dev/null || true

# Start gunicorn with the new environment
cd /path/to/backend
gunicorn config.wsgi:application \
  --name kriyopay \
  --bind 0.0.0.0:8000 \
  --workers 4 \
  --timeout 120 \
  --env DJANGO_SETTINGS_MODULE=config.settings.production \
  --env FIELD_ENCRYPTION_KEY=g-s1tHShBL13sWgArFabceYSAA3VJnpqxS_b49ARDfM=
```

### Option 3: Using the Provided Batch File
We created a startup batch file that verifies the configuration before starting:

```bash
# Run the batch file
start_production.bat
```

This will:
1. ✅ Check Django configuration
2. ✅ Apply database migrations  
3. ✅ Collect static files
4. ✅ Start the development server on port 8000

## Verify HR Module is Working

After restarting, test these HR module endpoints:

```bash
# HR Employees
curl -H "Authorization: Bearer <token>" \
  http://your-domain.com/api/v1/hr/employees/

# HR Dashboard  
curl -H "Authorization: Bearer <token>" \
  http://your-domain.com/api/v1/hr/dashboard/

# HR Attendance
curl -H "Authorization: Bearer <token>" \
  http://your-domain.com/api/v1/hr/attendance/

# HR Leave Requests
curl -H "Authorization: Bearer <token>" \
  http://your-domain.com/api/v1/hr/leave/requests/

# HR Payroll
curl -H "Authorization: Bearer <token>" \
  http://your-domain.com/api/v1/hr/payroll/runs/
```

All should return 200 OK instead of 500 Internal Server Error.

## If Issues Persist

1. **Check Docker logs**:
   ```bash
   docker-compose -f docker-compose.production.yml logs backend
   ```

2. **Check if containers are running**:
   ```bash
   docker-compose -f docker-compose.production.yml ps
   ```

3. **Verify .env.production is in the right location**:
   - Should be at: `E:\Companies_Work\GearLogic_Automation\Projects\KriyoTech-CollectFlow\.env.production`
   - Or at the project root alongside `manage.py`

4. **Check the database connection**:
   ```bash
   # From the backend directory
   python manage.py shell --settings=config.settings.production
   >>> from django.db import connection
   >>> connection.connect()
   ```

5. **Review Django logs**:
   ```bash
   # Docker
   docker-compose -f docker-compose.production.yml logs --tail=50 backend
   
   # Direct
   tail -50 /var/log/django/error.log
   ```

## Credits
- FERNET key generated via: `python manage.py rotate_secrets --secret-type fernet`
- Original issue: Missing FIELD_ENCRYPTION_KEY in .env.production
- Fix: Complete .env.production with all required production variables