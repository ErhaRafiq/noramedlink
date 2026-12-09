<#
Everything needed to SEE the MedGemma summary on this computer (branch feature/medgemma-icse), in one command.

  .\scripts\medgemma\run_local.ps1          start
  .\scripts\medgemma\run_local.ps1 -Stop    stop all of it and remove the test users

What it does, in order:
  1. a scratch local database, noramedlink_medgemma (a copy of the name of your .env database on localhost; your normal database is not touched)
  2. the API with MEDGEMMA_ENABLED=1 and every paid service off (DISABLE_PAID_SERVICES=1); it migrates the scratch database
  3. a test patient with two reports and a test doctor who has access to them (tests/e2e/fixtures.py, "phase0-test-" users)
  4. the llama.cpp server with the Q4_K_M model on 127.0.0.1:8089
  5. the website (npm run dev) on http://localhost:3000
No password and no database URL is printed. Logs are in test-results\medgemma-local\.
#>
param([switch]$Stop)

$ErrorActionPreference = "Stop"
$root = (Resolve-Path "$PSScriptRoot\..\..").Path
$py = "$root\backend\venv\Scripts\python.exe"
$model = "$root\backend\models\medgemma\medgemma-1.5-4b-it-Q4_K_M.gguf"
$server = "$root\backend\models\llama.cpp\bin\llama-server.exe"
$logs = "$root\test-results\medgemma-local"
$users = "$root\test-results\e2e-users.json"

function Stop-Port([int]$port) {
    Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
        ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
}

function Wait-Url([string]$url, [int]$seconds, [string]$name) {
    $until = (Get-Date).AddSeconds($seconds)
    while ((Get-Date) -lt $until) {
        try { if ((Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 5).StatusCode -lt 500) { return } } catch { Start-Sleep -Seconds 2 }
    }
    throw "$name did not start within $seconds seconds (see $logs)."
}

# The scratch database URL: the .env database on localhost, with another name. Never printed.
$helper = Join-Path $env:TEMP "nora_scratch_db.py"
@'
import sys
from dotenv import dotenv_values
from sqlalchemy.engine import make_url
import psycopg2

url = make_url(dotenv_values(sys.argv[1])["DATABASE_URL"])
if url.host not in ("localhost", "127.0.0.1"):
    sys.exit("ABORT: the database in .env is not on localhost.")
conn = psycopg2.connect(host=url.host, port=url.port or 5432, user=url.username, password=url.password, dbname="postgres")
conn.autocommit = True
cur = conn.cursor()
cur.execute("select 1 from pg_database where datname = 'noramedlink_medgemma'")
if not cur.fetchone():
    cur.execute("create database noramedlink_medgemma")
conn.close()
print(url.set(database="noramedlink_medgemma").render_as_string(hide_password=False))
'@ | Set-Content -Path $helper -Encoding UTF8
$env:DATABASE_URL = (& $py $helper "$root\.env").Trim()
if (-not $env:DATABASE_URL) { throw "Could not prepare the scratch database." }

Stop-Port 3000; Stop-Port 8000; Stop-Port 8089

if ($Stop) {
    $env:DISABLE_PAID_SERVICES = "1"
    & $py "$root\tests\e2e\fixtures.py" cleanup
    Remove-Item $users -ErrorAction SilentlyContinue
    Write-Host "Stopped. The test users are removed; the scratch database noramedlink_medgemma stays (drop it any time)."
    return
}

foreach ($file in $model, $server) { if (-not (Test-Path $file)) { throw "Missing $file. See docs/medgemma.md (download, convert, quantize)." } }
New-Item -ItemType Directory -Force $logs | Out-Null

# 2. the API: MedGemma on, every paid service off
$env:MEDGEMMA_ENABLED = "1"
$env:MEDGEMMA_URL = "http://127.0.0.1:8089"
$env:DISABLE_PAID_SERVICES = "1"
$env:HF_HUB_OFFLINE = "1"
Start-Process -FilePath $py -ArgumentList "-m", "uvicorn", "main:app", "--port", "8000" -WorkingDirectory "$root\backend" `
    -WindowStyle Hidden -RedirectStandardOutput "$logs\api.log" -RedirectStandardError "$logs\api.err.log"
Wait-Url "http://localhost:8000/health" 120 "The API"

# 3. the test patient and doctor, with a known throwaway password (written to a git-ignored file, never printed)
$login = "$logs\login.txt"
if (-not (Test-Path $users)) {
    $env:E2E_PASSWORD = "Local-" + [guid]::NewGuid().ToString("N").Substring(0, 12)
    & $py "$root\tests\e2e\fixtures.py" setup $users
    if ($LASTEXITCODE -ne 0) { throw "Could not create the test users." }
    $made = (Get-Content $users -Raw | ConvertFrom-Json).users.doctorWithAccess
    "Doctor email: $($made.email)`r`nPassword: $($env:E2E_PASSWORD)" | Set-Content -Path $login -Encoding UTF8
    Remove-Item Env:\E2E_PASSWORD
}

# 4. the model server
Start-Process -FilePath $server -ArgumentList "-m", "`"$model`"", "--host", "127.0.0.1", "--port", "8089", "-c", "2048", "-t", "4", "--parallel", "1", "--cache-ram", "0" `
    -WindowStyle Hidden -RedirectStandardOutput "$logs\llama.log" -RedirectStandardError "$logs\llama.err.log"
Wait-Url "http://127.0.0.1:8089/health" 180 "The model server"

# 5. the website
Start-Process -FilePath "cmd.exe" -ArgumentList "/c", "npm run dev" -WorkingDirectory $root -WindowStyle Hidden `
    -RedirectStandardOutput "$logs\web.log" -RedirectStandardError "$logs\web.err.log"
Wait-Url "http://localhost:3000/" 180 "The website"

$doctor = (Get-Content $users -Raw | ConvertFrom-Json).users.doctorWithAccess
$patient = (Get-Content $users -Raw | ConvertFrom-Json).users.patient
Write-Host ""
Write-Host "Ready. MedGemma summaries are ON (scratch database, test users only)."
Write-Host "  Website:  http://localhost:3000/login"
Write-Host "  Doctor:   $($doctor.email)"
Write-Host "  Password: in $login (open that file; it is a throwaway test password)"
Write-Host "  Patient to open in the doctor's list: $($patient.fullName)"
Write-Host "Then: Doctor dashboard > click the patient > the Clinical summary card."
Write-Host "Stop everything: .\scripts\medgemma\run_local.ps1 -Stop"
