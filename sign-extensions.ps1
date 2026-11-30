# Signs Sift and Drift as unlisted Firefox add-ons (permanent installs).
# Requires .web-ext-credentials.ps1 in this folder (see .web-ext-credentials.ps1.example).

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$creds = Join-Path $root ".web-ext-credentials.ps1"

if (-not (Test-Path $creds)) {
  Write-Error "Missing $creds — copy .web-ext-credentials.ps1.example, add your AMO API key and secret, then re-run."
}

. $creds
if (-not $env:WEB_EXT_API_KEY -or -not $env:WEB_EXT_API_SECRET) {
  Write-Error "WEB_EXT_API_KEY and WEB_EXT_API_SECRET must be set in .web-ext-credentials.ps1"
}

function Sign-Ext([string]$name, [string]$dir) {
  Write-Host "`n=== Signing $name ===" -ForegroundColor Cyan
  Push-Location $dir
  try {
    if (-not (Test-Path "node_modules\web-ext") -and -not (Test-Path "node_modules\.bin\web-ext.cmd")) {
      npm install --no-fund --no-audit
    }
    npm run sign
  } finally {
    Pop-Location
  }
}

Sign-Ext "Sift" (Join-Path $root "sift")
Sign-Ext "Drift" (Join-Path $root "drift")

Remove-Item Env:WEB_EXT_API_KEY, Env:WEB_EXT_API_SECRET -ErrorAction SilentlyContinue
Write-Host "`nDone. Install the .xpi files from sift\dist and drift\dist (or drift\web-ext-artifacts)." -ForegroundColor Green
