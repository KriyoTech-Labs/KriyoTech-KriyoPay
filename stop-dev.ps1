param(
    [switch] $WithRedis
)

$ErrorActionPreference = "Stop"
$runtimeDir = Join-Path $PSScriptRoot ".dev-runtime"
$statePath = Join-Path $runtimeDir "processes.json"

if (-not (Test-Path $statePath)) {
    Write-Host "No KriyoConnect development process list was found."
    exit 0
}

$state = Get-Content $statePath -Raw | ConvertFrom-Json
foreach ($record in @($state.processes)) {
    try {
        $proc = Get-Process -Id ([int]$record.processId) -ErrorAction Stop
        $started = $proc.StartTime.ToUniversalTime()
        $recorded = [DateTime]::Parse($record.startedAtUtc).ToUniversalTime()
        if ([Math]::Abs(($started - $recorded).TotalSeconds) -lt 2) {
            & taskkill.exe /PID ([string]$record.processId) /T /F | Out-Null
            Write-Host "Stopped $($record.name)."
        }
    } catch {
        Write-Host "$($record.name) is already stopped."
    }
}

if ($WithRedis) {
    $docker = Get-Command docker.exe -ErrorAction SilentlyContinue
    if ($docker) {
        $containerId = docker ps -q --filter "name=^/kriyopay-redis$" 2>$null
        if ($containerId) {
            docker stop kriyopay-redis | Out-Null
            Write-Host "Stopped Redis container (kriyopay-redis)."
        }
        else {
            Write-Host "Redis container (kriyopay-redis) is not running."
        }
    }
    else {
        Write-Warning "Docker CLI not found; could not stop Redis container."
    }
}
else {
    Write-Host "Redis container was left running."
}

Remove-Item -LiteralPath $statePath -Force -ErrorAction SilentlyContinue
Write-Host "All KriyoConnect development processes have been stopped."
