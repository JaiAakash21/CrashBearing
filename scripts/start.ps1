# Start CrashBearing backend (:8000) and operator console (:3000) locally.
# Simulation only — not for live dispatch.
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$Py = Join-Path $Root ".venv\Scripts\python.exe"
if (-not (Test-Path $Py)) {
    $Py = "python"
}

Write-Host "Starting CrashBearing API on http://localhost:8000 ..."
$Backend = Start-Process -FilePath $Py -ArgumentList "-m", "uvicorn", "backend.app.main:app", "--host", "127.0.0.1", "--port", "8000" -WorkingDirectory $Root -PassThru

Write-Host "Starting CrashBearing Operator Console on http://localhost:3000 ..."
$env:NEXT_PUBLIC_API_BASE = "http://localhost:8000"
$Frontend = Start-Process -FilePath "npm" -ArgumentList "run", "dev" -WorkingDirectory (Join-Path $Root "frontend") -PassThru

Write-Host "CrashBearing is running:"
Write-Host "  Operator Console: http://localhost:3000"
Write-Host "  Simulation API:   http://localhost:8000/docs"
Write-Host "Press Ctrl+C to stop both services."

try {
    Wait-Process -Id $Backend.Id, $Frontend.Id
} finally {
    if (-not $Backend.HasExited) { Stop-Process -Id $Backend.Id -Force }
    if (-not $Frontend.HasExited) { Stop-Process -Id $Frontend.Id -Force }
}
