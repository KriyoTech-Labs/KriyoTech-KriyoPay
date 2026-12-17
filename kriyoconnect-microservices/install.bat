@echo off
REM =============================================================================
REM KriyoConnect Microservices - Windows Installation (Batch)
REM =============================================================================
REM Run with: install.bat
REM =============================================================================

echo ================================================================================
echo   KriyoConnect Microservices - Windows Installation
echo ================================================================================
echo.

REM Check if running as administrator (optional but recommended)
net session >nul 2>&1
if %errorLevel% == 0 (
    echo Running with Administrator privileges
) else (
    echo Warning: Not running as Administrator. Some operations may fail.
)

REM Check prerequisites
echo Checking prerequisites...

where docker >nul 2>&1
if %errorLevel% neq 0 (
    echo ERROR: Docker not found. Please install Docker Desktop.
    exit /b 1
) else (
    echo Docker found
)

where docker compose >nul 2>&1
if %errorLevel% neq 0 (
    echo ERROR: Docker Compose not found. Please install Docker Desktop.
    exit /b 1
) else (
    echo Docker Compose found
)

where python >nul 2>&1
if %errorLevel% neq 0 (
    echo ERROR: Python not found. Please install Python 3.12+.
    exit /b 1
) else (
    echo Python found
)

where pip >nul 2>&1
if %errorLevel% neq 0 (
    echo ERROR: pip not found. Please install pip.
    exit /b 1
) else (
    echo pip found
)

where node >nul 2>&1
if %errorLevel% neq 0 (
    echo ERROR: Node.js not found. Please install Node.js 20+.
    exit /b 1
) else (
    echo Node.js found
)

where npm >nul 2>&1
if %errorLevel% neq 0 (
    echo ERROR: npm not found. Please install npm.
    exit /b 1
) else (
    echo npm found
)

where git >nul 2>&1
if %errorLevel% neq 0 (
    echo ERROR: Git not found. Please install Git.
    exit /b 1
) else (
    echo Git found
)

echo.

REM Create .env file
if not exist .env (
    copy .env.example .env
    echo Created .env from .env.example
    echo WARNING: Please edit .env with your actual credentials!
) else (
    echo .env already exists
)

echo.

REM Install shared kernel packages
echo Installing shared kernel packages...
pip install -e platform/shared-kernel/kriyo-shared[dev]
pip install -e platform/shared-kernel/kriyo-events[dev]
pip install -e platform/shared-kernel/kriyo-clients[dev]

echo.

REM Install service dependencies
echo Installing service dependencies...
for /d %%d in (services\*) do (
    if exist "%%d\pyproject.toml" (
        echo Installing %%~nxd...
        pip install -e "%%d[dev,test]"
    )
)

echo.

REM Install frontend dependencies
echo Installing frontend dependencies...
for /d %%d in (frontend\*) do (
    if exist "%%d\package.json" (
        echo Installing %%~nxd...
        cd %%d
        npm ci --prefer-offline --no-audit --progress=false
        cd ..\..
    )
)

echo.

REM Setup pre-commit hooks
echo Setting up pre-commit hooks...
pre-commit install
pre-commit install --hook-type commit-msg

echo.

REM Start infrastructure
echo Starting infrastructure services...
docker compose -f infra/docker/docker-compose.yml up -d postgres redis kafka zookeeper minio

echo Waiting for services to be healthy...
timeout /t 30 /nobreak >nul

echo.

REM Run migrations
echo Running database migrations...
for /d %%d in (services\*) do (
    if exist "%%d\alembic.ini" (
        echo Migrating %%~nxd...
        cd %%d
        alembic upgrade head
        cd ..\..
    )
)

echo.

REM Start platform services
echo Starting platform services...
docker compose -f infra/docker/docker-compose.yml up -d identity-service tenant-service

echo.

echo ================================================================================
echo Installation Complete!
echo ================================================================================
echo.
echo Next Steps:
echo   1. Edit .env with your actual credentials
echo   2. Start all services: docker compose -f infra/docker/docker-compose.yml up -d
echo   3. Start frontend: cd frontend/web-app ^& npm run dev
echo.
echo Access Points:
echo   API Gateway:      http://localhost:8000
echo   Web App:          http://localhost:3000
echo   Admin Console:    http://localhost:3002
echo   Grafana:          http://localhost:3001 (admin/admin)
echo   Prometheus:       http://localhost:9090
echo   Jaeger:           http://localhost:16686
echo   MinIO Console:    http://localhost:9001 (minioadmin/minioadmin123)
echo   Kafka UI:         http://localhost:8080
echo.
echo Useful Commands:
echo   View logs:        docker compose -f infra/docker/docker-compose.yml logs -f
echo   Stop all:         docker compose -f infra/docker/docker-compose.yml down
echo   Restart service:  docker compose -f infra/docker/docker-compose.yml restart ^<service^>
echo.
echo Happy coding! ^_^
pause