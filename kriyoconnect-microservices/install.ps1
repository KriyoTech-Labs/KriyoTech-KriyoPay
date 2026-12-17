# =============================================================================
# KriyoConnect Microservices - Windows Installation Script
# =============================================================================
# Run with: .\install.ps1
# Or: powershell -ExecutionPolicy Bypass -File .\install.ps1
# =============================================================================

param(
    [switch]$SkipDocker,
    [switch]$SkipFrontend,
    [switch]$SkipServices,
    [switch]$DevContainer
)

$ErrorActionPreference = "Stop"
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
Set-Location $scriptDir

Write-Host "================================================================================" -ForegroundColor Cyan
Write-Host "  KriyoConnect Microservices - Windows Installation" -ForegroundColor Cyan
Write-Host "================================================================================" -ForegroundColor Cyan
Write-Host ""

# =============================================================================
# Helper Functions
# =============================================================================

function Write-Step($message) {
    Write-Host "`n[$(Get-Date -Format 'HH:mm:ss')] $message" -ForegroundColor Yellow
}

function Write-Success($message) {
    Write-Host "  ✓ $message" -ForegroundColor Green
}

function Write-Error($message) {
    Write-Host "  ✗ $message" -ForegroundColor Red
}

function Write-Info($message) {
    Write-Host "  → $message" -ForegroundColor Gray
}

function Test-Command($command) {
    try {
        Get-Command $command -ErrorAction Stop | Out-Null
        return $true
    } catch {
        return $false
    }
}

function Invoke-WithRetry($scriptBlock, $maxAttempts = 3, $delaySeconds = 5) {
    $attempt = 0
    while ($attempt -lt $maxAttempts) {
        try {
            return & $scriptBlock
        } catch {
            $attempt++
            if ($attempt -ge $maxAttempts) { throw }
            Write-Warning "Attempt $attempt failed: $_. Retrying in $delaySeconds seconds..."
            Start-Sleep $delaySeconds
        }
    }
}

# =============================================================================
# Check Prerequisites
# =============================================================================

Write-Step "Checking prerequisites..."

$prereqs = @(
    @{ Name = "docker"; Command = "docker" },
    @{ Name = "docker compose"; Command = "docker compose" },
    @{ Name = "python"; Command = "python" },
    @{ Name = "pip"; Command = "pip" },
    @{ Name = "node"; Command = "node" },
    @{ Name = "npm"; Command = "npm" },
    @{ Name = "git"; Command = "git" }
)

$missing = @()
foreach ($prereq in $prereqs) {
    if (Test-Command $prereq.Command) {
        $version = & $prereq.Command --version 2>&1 | Select-Object -First 1
        Write-Success "$($prereq.Name): $version"
    } else {
        Write-Error "$($prereq.Name) not found"
        $missing += $prereq.Name
    }
}

if ($missing.Count -gt 0) {
    Write-Error "Missing prerequisites: $($missing -join ', ')"
    Write-Host "`nPlease install missing tools and re-run this script." -ForegroundColor Red
    exit 1
}

# Check Python version
$pythonVersion = python --version 2>&1
if ($pythonVersion -notmatch '3\.(1[0-2]|[0-9])') {
    Write-Warning "Python 3.10+ recommended. Current: $pythonVersion"
}

# Check Node version
$nodeVersion = node --version 2>&1
if ($nodeVersion -notmatch 'v(1[8-9]|[2-9]\d)') {
    Write-Warning "Node.js 18+ recommended. Current: $nodeVersion"
}

# =============================================================================
# Create .env file
# =============================================================================

Write-Step "Setting up environment configuration..."

if (-not (Test-Path ".env")) {
    Copy-Item ".env.example" ".env"
    Write-Success "Created .env from .env.example"
    Write-Warning "Please edit .env with your actual credentials before running services!"
} else {
    Write-Info ".env already exists, skipping"
}

# =============================================================================
# Install Python Dependencies
# =============================================================================

if (-not $SkipServices) {
    Write-Step "Installing shared kernel packages..."
    
    $sharedPackages = @(
        "platform/shared-kernel/kriyo-shared[dev]",
        "platform/shared-kernel/kriyo-events[dev]",
        "platform/shared-kernel/kriyo-clients[dev]"
    )
    
    foreach ($pkg in $sharedPackages) {
        Write-Info "Installing $pkg..."
        try {
            pip install -e $pkg -q
            Write-Success "Installed $pkg"
        } catch {
            Write-Error "Failed to install $pkg: $_"
        }
    }
    
    Write-Step "Installing service dependencies..."
    
    $services = Get-ChildItem "services" -Directory | Where-Object { Test-Path "$($_.FullName)\pyproject.toml" }
    
    foreach ($service in $services) {
        $serviceName = $service.Name
        Write-Info "Installing $serviceName..."
        try {
            pip install -e "services/$serviceName[dev,test]" -q
            Write-Success "Installed $serviceName"
        } catch {
            Write-Error "Failed to install $serviceName: $_"
        }
    }
}

# =============================================================================
# Install Frontend Dependencies
# =============================================================================

if (-not $SkipFrontend) {
    Write-Step "Installing frontend dependencies..."
    
    $frontendApps = Get-ChildItem "frontend" -Directory | Where-Object { Test-Path "$($_.FullName)\package.json" }
    
    foreach ($app in $frontendApps) {
        $appName = $app.Name
        Write-Info "Installing $appName..."
        try {
            Push-Location "frontend/$appName"
            npm ci --prefer-offline --no-audit --progress=false 2>&1 | Out-Null
            Pop-Location
            Write-Success "Installed $appName"
        } catch {
            Write-Error "Failed to install $appName: $_"
            Pop-Location
        }
    }
}

# =============================================================================
# Setup Pre-commit Hooks
# =============================================================================

Write-Step "Setting up pre-commit hooks..."

if (Test-Command "pre-commit") {
    try {
        pre-commit install
        pre-commit install --hook-type commit-msg
        Write-Success "Pre-commit hooks installed"
    } catch {
        Write-Warning "Pre-commit setup failed (non-critical): $_"
    }
} else {
    Write-Warning "pre-commit not installed, skipping hooks"
}

# =============================================================================
# Start Infrastructure Services
# =============================================================================

if (-not $SkipDocker) {
    Write-Step "Starting infrastructure services (PostgreSQL, Redis, Kafka, MinIO)..."
    
    try {
        docker compose -f infra/docker/docker-compose.yml up -d postgres redis kafka zookeeper minio
        Write-Success "Infrastructure containers started"
    } catch {
        Write-Error "Failed to start infrastructure: $_"
    }
    
    Write-Step "Waiting for services to be healthy..."
    
    $services = @("postgres", "redis", "kafka", "minio")
    foreach ($service in $services) {
        Write-Info "Waiting for $service..."
        $healthy = $false
        for ($i = 0; $i -lt 30; $i++) {
            $status = docker inspect --format='{{.State.Health.Status}}' "kriyo-$service" 2>$null
            if ($status -eq "healthy") {
                $healthy = $true
                break
            }
            Start-Sleep 2
        }
        if ($healthy) {
            Write-Success "$service is healthy"
        } else {
            Write-Warning "$service health check timed out"
        }
    }
}

# =============================================================================
# Run Database Migrations
# =============================================================================

if (-not $SkipServices -and -not $SkipDocker) {
    Write-Step "Running database migrations..."
    
    $services = Get-ChildItem "services" -Directory | Where-Object { Test-Path "$($_.FullName)\alembic.ini" }
    
    foreach ($service in $services) {
        $serviceName = $service.Name
        Write-Info "Migrating $serviceName..."
        try {
            Push-Location "services/$serviceName"
            alembic upgrade head 2>&1 | Out-Null
            Pop-Location
            Write-Success "Migrated $serviceName"
        } catch {
            Write-Warning "Migration failed for $serviceName (may be expected for template services): $_"
            Pop-Location
        }
    }
}

# =============================================================================
# Seed Database (Optional)
# =============================================================================

if (-not $SkipServices -and -not $SkipDocker) {
    Write-Step "Seeding database with initial data..."
    
    $services = Get-ChildItem "services" -Directory | Where-Object { Test-Path "$($_.FullName)\scripts\seed.sh" }
    
    foreach ($service in $services) {
        $serviceName = $service.Name
        Write-Info "Seeding $serviceName..."
        try {
            Push-Location "services/$serviceName"
            if (Test-Path "scripts/seed.sh") {
                bash scripts/seed.sh 2>&1 | Out-Null
            }
            Pop-Location
            Write-Success "Seeded $serviceName"
        } catch {
            Write-Warning "Seeding failed for $serviceName: $_"
            Pop-Location
        }
    }
}

# =============================================================================
# Start Platform Services
# =============================================================================

if (-not $SkipServices -and -not $SkipDocker) {
    Write-Step "Starting platform services..."
    
    try {
        docker compose -f infra/docker/docker-compose.yml up -d identity-service tenant-service
        Write-Success "Platform services started"
    } catch {
        Write-Error "Failed to start platform services: $_"
    }
}

# =============================================================================
# Print Summary
# =============================================================================

Write-Host "`n================================================================================" -ForegroundColor Cyan
Write-Host "  Installation Complete!" -ForegroundColor Cyan
Write-Host "================================================================================" -ForegroundColor Cyan
Write-Host ""

Write-Host "Next Steps:" -ForegroundColor Yellow
Write-Host "  1. Edit .env with your actual credentials" -ForegroundColor White
Write-Host "  2. Start all services: docker compose -f infra/docker/docker-compose.yml up -d" -ForegroundColor White
Write-Host "  3. Start frontend: cd frontend/web-app && npm run dev" -ForegroundColor White
Write-Host ""

Write-Host "Access Points:" -ForegroundColor Yellow
Write-Host "  • API Gateway:      http://localhost:8000" -ForegroundColor White
Write-Host "  • Web App:          http://localhost:3000" -ForegroundColor White
Write-Host "  • Admin Console:    http://localhost:3002" -ForegroundColor White
Write-Host "  • Grafana:          http://localhost:3001 (admin/admin)" -ForegroundColor White
Write-Host "  • Prometheus:       http://localhost:9090" -ForegroundColor White
Write-Host "  • Jaeger:           http://localhost:16686" -ForegroundColor White
Write-Host "  • MinIO Console:    http://localhost:9001 (minioadmin/minioadmin123)" -ForegroundColor White
Write-Host "  • Kafka UI:         http://localhost:8080" -ForegroundColor White
Write-Host ""

Write-Host "Useful Commands:" -ForegroundColor Yellow
Write-Host "  • View logs:        docker compose -f infra/docker/docker-compose.yml logs -f" -ForegroundColor White
Write-Host "  • Stop all:         docker compose -f infra/docker/docker-compose.yml down" -ForegroundColor White
Write-Host "  • Restart service:  docker compose -f infra/docker/docker-compose.yml restart <service>" -ForegroundColor White
Write-Host ""

if ($DevContainer) {
    Write-Host "Dev Container:" -ForegroundColor Yellow
    Write-Host "  Open in VS Code and run 'Dev Containers: Reopen in Container'" -ForegroundColor White
}

Write-Host "`nHappy coding! 🚀" -ForegroundColor Green