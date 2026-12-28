<#
  Build Tu Properties on this PC, upload the built output to the VPS and restart PM2.

    .\deploy.ps1 -Server developer@your-vps
    .\deploy.ps1 -BuildOnly            # build and package only, nothing is uploaded

  Set $env:TUPROPERTIES_SSH = "developer@your-vps" to leave out -Server.
  The app folders on the VPS are read from PM2, so they are not configured here.
#>
param(
    [string]$Server = $env:TUPROPERTIES_SSH,
    [int]$Port = 22,
    [string]$ApiName = "properties-api-prod",
    [string]$FrontName = "properties-front-prod",
    [switch]$BuildOnly
)

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$tar = "$env:SystemRoot\System32\tar.exe"

function Invoke-Step([string]$Label, [scriptblock]$Command) {
    Write-Host "`n==> $Label" -ForegroundColor Cyan
    & $Command
    if ($LASTEXITCODE -ne 0) { throw "$Label failed (exit code $LASTEXITCODE)." }
}

if (-not $BuildOnly -and -not $Server) {
    throw "No server given. Use -Server user@host, or set `$env:TUPROPERTIES_SSH."
}

# .env.local files override .env.production and would end up in the production build.
foreach ($name in ".env.local", ".env.production.local") {
    if (Test-Path "$root\frontend\$name") { throw "frontend\$name would override .env.production. Rename it first." }
}
$publicVars = Get-ChildItem env: | Where-Object Name -like "NEXT_PUBLIC_*"
if ($publicVars) { throw "Clear these shell variables first, they override .env.production: $($publicVars.Name -join ', ')" }

# NEXT_PUBLIC_* values are baked into the build, so a local API address would ship to production.
$envProduction = "$root\frontend\.env.production"
if (-not (Test-Path $envProduction)) { throw "frontend\.env.production is missing." }
$backendUrl = Select-String -Path $envProduction -Pattern '^\s*NEXT_PUBLIC_BACKEND_URL\s*=\s*(.+)$' |
    Select-Object -Last 1 | ForEach-Object { $_.Matches[0].Groups[1].Value.Trim().Trim('"', "'") }
if (-not $backendUrl -or $backendUrl -match 'localhost|127\.0\.0\.1') {
    throw "Set NEXT_PUBLIC_BACKEND_URL in frontend\.env.production to the live API (now: '$backendUrl')."
}
Write-Host "The frontend will call $backendUrl"

Push-Location "$root\backend"
try {
    # Start from an empty dist so deleted source files are not shipped. The build's
    # incremental cache lives in dist too, so this also forces a full compile.
    if (Test-Path dist) { Remove-Item dist -Recurse -Force }
    Invoke-Step "Generate Prisma client" { npm run db:generate }
    Invoke-Step "Build backend" { npm run build }
    if (-not (Test-Path dist\main.js)) { throw "Backend build produced no dist\main.js." }
}
finally { Pop-Location }

Push-Location "$root\frontend"
try {
    Invoke-Step "Build frontend" { npm run build }
}
finally { Pop-Location }

$archive = Join-Path $env:TEMP "tu-properties-release.tar.gz"
Invoke-Step "Package" {
    & $tar -czf $archive -C $root `
        --exclude=frontend/.next/cache --exclude=frontend/.next/dev `
        backend/dist `
        backend/src/prisma/migrations backend/src/prisma/schema.prisma `
        backend/prisma.config.ts backend/package.json backend/package-lock.json backend/scripts `
        frontend/.next frontend/public frontend/next.config.ts frontend/scripts `
        frontend/package.json frontend/package-lock.json
}
Write-Host ("Package: {0} ({1:N1} MB)" -f $archive, ((Get-Item $archive).Length / 1MB))

if ($BuildOnly) { return }

# The server script must have Unix line endings.
$remote = Join-Path $env:TEMP "tu-properties-deploy-remote.sh"
$body = (Get-Content "$root\deploy-remote.sh" -Raw) -replace "`r`n", "`n"
[IO.File]::WriteAllText($remote, $body, (New-Object Text.UTF8Encoding $false))

Invoke-Step "Upload" { scp -P $Port $archive $remote "${Server}:" }
Invoke-Step "Deploy on server" { ssh -p $Port $Server "bash tu-properties-deploy-remote.sh '$ApiName' '$FrontName'" }
Write-Host "`nDeployed." -ForegroundColor Green
