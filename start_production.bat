@echo off
title KriyoConnect Production Backend Startup
echo.
echo ==========================================
echo KriyoConnect Production Backend Startup
echo ==========================================
echo.

:: Set required environment variables
set DJANGO_SETTINGS_MODULE=config.settings.production
set FIELD_ENCRYPTION_KEY=g-s1tHShBL13sWgArFabceYSAA3VJnpqxS_b49ARDfM=

:: Add backend to path
set PYTHONPATH=E:\Companies_Work\GearLogic_Automation\Projects\KriyoTech-CollectFlow\backend;%PYTHONPATH%

:: Change to backend directory
cd E:\Companies_Work\GearLogic_Automation\Projects\KriyoTech-CollectFlow\backend

echo.
echo [1/3] Checking Django configuration...
call python manage.py check --settings=config.settings.production
if %errorlevel% neq 0 (
    echo.
    echo ❌ Django configuration check failed!
    echo Please fix the errors above before starting.
    echo.
    pause
    exit /b 1
)
echo.
echo ✅ Django configuration check passed!

echo.
echo [2/3] Applying database migrations...
call python manage.py migrate --noinput --settings=config.settings.production
if %errorlevel% neq 0 (
    echo.
    echo ⚠️ Migration had issues, but continuing...
)
echo.
echo ✅ Migrations applied (or completed with warnings)

echo.
echo [3/3] Collecting static files...
call python manage.py collectstatic --noinput --settings=config.settings.production
if %errorlevel% neq 0 (
    echo.
    echo ⚠️ Static file collection had issues, but continuing...
)
echo.
echo ✅ Static files collected (or completed with warnings)

echo.
echo ==========================================
echo Starting Django Development Server...
echo ==========================================
echo.
echo Server will be available at:
echo http://127.0.0.1:8000
echo.
echo Press Ctrl+C to stop the server.
echo.

python manage.py runserver 127.0.0.1:8000 --settings=config.settings.production

echo.
echo Server stopped.