# FIXFAIR Local Launcher (Windows PowerShell)
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackendDir = Join-Path $Root "backend"
$FrontendDir = Join-Path $Root "frontend"
$Py = Join-Path $BackendDir ".venv\Scripts\python.exe"

if (-not (Test-Path $Py)) {
    Write-Error "Backend virtual environment not found at $Py. See README.md for setup steps."
    exit 1
}

Write-Host "Ensuring database migrations are up to date..." -ForegroundColor Cyan
Push-Location $BackendDir
& $Py -m alembic upgrade head
Pop-Location

Write-Host "Starting FIXFAIR Backend (http://127.0.0.1:8000)..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$BackendDir'; & '$Py' -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload"

Write-Host "Starting FIXFAIR Frontend (http://127.0.0.1:5173)..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$FrontendDir'; npm run dev"

Write-Host "FIXFAIR launched! Open http://127.0.0.1:5173 in your browser." -ForegroundColor Yellow
