# Production HR Module 500 Error - Fix Status and next Steps

## Situation Summary

The HR Module backend is showing 500 Internal Server Error in production. 

**Two separate .env.production files exist:**

1. **Windows Host**: `E:\Companies_Work\GearLogic_Automation\Projects\KriyoTech-CollectFlow\.env.production`
   - ✅ I've updated this with FIELD_ENCRYPTION_KEY and all required variables
   - This is the file I've been working on

2. **Linux Server**: `/opt/kriyoconnect/.env.production`
   - This is the file used by the running Docker containers
   - Already had FIELD_ENCRYPTION_KEY set
   - HR module still showing 500 errors despite this

## What I've Done (Windows Host)

✅ Updated `E:\Companies_Work\GearLogic_Automation\Projects\KriyoTech-CollectFlow\.env.production` with:
- `FIELD_ENCRYPTION_KEY=g-s1tHShBL13sWgArFabceYSAA3VJnpqxS_b49ARDfM=` (generated)
- `WEBHOOK_FERNET_KEY=g-s1tHShBL13sWgArFabceYSAA3VJnpqxS_b49ARDfM=` (generated)
- `DOMAIN=kriyoconnect.kriyotechlabs.com`
- `ACME_EMAIL=info@kriyotechlabs.com`
- All 60+ required production environment variables
- Verified: Django setup successful, system check passes

## What's Happening on Linux Server

The Docker containers are running on the Linux server at `/opt/kriyoconnect/` with their own `.env.production` that already has FIELD_ENCRYPTION_KEY. However, the HR module still shows 500 errors.

**Possible causes (beyond just the FERNET key):**

1. **Database migrations not applied** - Containers started but `python manage.py migrate` wasn't run
2. **Database schema mismatch** - Tables might not exist or have wrong structure
3. **Python code errors** - Import errors or runtime errors in HR module views
4. **Other missing env variables** - Additional variables might be required
5. **Gunicorn/uWSGI configuration** - Web server might not be configured correctly
6. **Static files not collected** - Could cause issues in production

## Recommended Next Steps on the Production Server

### Step 1: Check Docker Logs
Run on the Linux server:
```bash
docker compose --env-file .env.production -f docker-compose.production.yml logs --tail=100
```

Look for errors related to:
- Database connection issues
- Migration errors
- Python exceptions
- Cache/Redis connection issues

### Step 2: Run Migrations
```bash
docker compose --env-file .env.production -f docker-compose.production.yml exec backend python manage.py migrate
```

### Step 3: Check if Containers Need Restart
If the .env.production on the Linux server was recently updated, restart the backend:
```bash
docker compose --env-file .env.production -f docker-compose.production.yml restart backend
```

### Step 4: Verify .env.production has all required vars
Ensure the `/opt/kriyoconnect/.env.production` has:
- ✅ FIELD_ENCRYPTION_KEY (already has it)
- ✅ DJANGO_SECRET_KEY
- ✅ POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD
- ✅ REDIS_URL
- ✅ DJANGO_ALLOWED_HOSTS
- ✅ X_WORKSPACE
- And other required variables

### Step 5: Full Restart
If issues persist, full restart:
```bash
docker compose --env-file .env.production -f docker-compose.production.yml down
docker compose --env-file .env.production -f docker-compose.production.yml up -d
```

### Step 6: Test HR Module
After restart, test:
```bash
curl -H "Authorization: Bearer <token>" http://your-domain.com/api/v1/hr/employees/
curl -H "Authorization: Bearer <token>" http://your-domain.com/api/v1/hr/dashboard/
```

## If Still Having Issues

1. **Check the specific error** - Look at Django logs and application errors
2. **Verify database connectivity** - Ensure PostgreSQL is accessible
3. **Check Redis connectivity** - Ensure Redis is running and accessible
4. **Review Django settings** - Verify config.settings.production is correct
5. **Check Python any errors** - Run `python manage.py check` inside the container

## Windows .env.production Status
The file at `E:\Companies_Work\GearLogic_Automation\Projects\KriyoTech-CollectFlow\.env.production` is now complete and can be deployed to the Windows host if needed. It contains:
- FIELD_ENCRYPTION_KEY ✅
- WEBHOOK_FERNET_KEY ✅
- All other required production variables ✅
- Verified Django setup works ✅

**Action required**: The Linux server at `/opt/kriyoconnect/` needs the same .env.production configuration, or the Docker containers need to be restarted with the correct environment. The current 500 errors suggest there may be additional issues beyond just the FERNET key (migrations, database state, or other config).