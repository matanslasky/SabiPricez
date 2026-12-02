# Refresh only Carrefour prices from a machine that can reach
# https://prices.carrefour.co.il (GitHub Actions runners cannot).
# Commits and pushes the updated data.json / history.json.

param(
    [switch]$SkipPull
)

$ErrorActionPreference = 'Stop'

$repo = Split-Path -Parent $PSScriptRoot
Set-Location $repo

$gitDir = Join-Path $env:ProgramFiles 'Git\cmd'
$ghDir = Join-Path $env:LOCALAPPDATA 'Programs\GitHub CLI\bin'
$env:PATH = "$gitDir;$ghDir;$env:PATH"
$git = Join-Path $gitDir 'git.exe'

if (-not $SkipPull) {
    & $git pull --ff-only origin main
}

& python -X utf8 refresh_carrefour.py
if ($LASTEXITCODE -ne 0) {
    throw "Carrefour refresh failed (exit $LASTEXITCODE)"
}

& $git add data.json history.json
& $git diff --cached --quiet
if ($LASTEXITCODE -eq 0) {
    Write-Host 'No Carrefour data changes to commit.'
    exit 0
}

& $git commit -m "chore: refresh Carrefour prices"
& $git push origin main
if ($LASTEXITCODE -ne 0) {
    throw "Push failed (exit $LASTEXITCODE)"
}

# data.json changes do not auto-trigger the Pages deploy, so start it here.
$gh = Join-Path $ghDir 'gh.exe'
& $gh workflow run deploy-ui.yml --ref main
if ($LASTEXITCODE -ne 0) {
    Write-Warning "Could not trigger deploy-ui.yml; run 'gh workflow run deploy-ui.yml' manually."
}

