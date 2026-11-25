# Handmatige nood-deploy vanaf Windows (zelfde aanpak als de GitHub-workflow).
# Gebruik:  powershell -ExecutionPolicy Bypass -File scripts/deploy.ps1
# Optioneel: -SkipBuild, -Fresh, -SshPort 22, -AppPath /home/oogstplan/domains/oogstplan.nl
param(
  [string]$SshHost = "s14.webhost.company",
  [string]$SshUser = "oogstplan",
  [int]$SshPort = 22,
  [string]$AppPath = "/home/oogstplan/domains/oogstplan.nl",
  [string]$KeyPath = "$env:USERPROFILE\.ssh\oogstplan_deploy",
  [switch]$SkipBuild,
  [switch]$Fresh
)

$ErrorActionPreference = "Stop"

foreach ($cmd in "tar", "scp", "ssh") {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) {
    throw "$cmd niet gevonden. OpenSSH en tar horen standaard op Windows te staan."
  }
}
if (-not (Test-Path $KeyPath)) {
  throw "SSH-key niet gevonden: $KeyPath"
}

Push-Location (Split-Path $PSScriptRoot -Parent)
try {
  if (-not $SkipBuild) {
    if ($Fresh) { npm ci; if ($LASTEXITCODE) { throw "npm ci mislukt" } }
    npm run build; if ($LASTEXITCODE) { throw "npm run build mislukt" }
    npm run build:server; if ($LASTEXITCODE) { throw "npm run build:server mislukt" }
  }

  $archive = Join-Path $env:TEMP "oogstplan-deploy.tgz"
  if (Test-Path $archive) { Remove-Item $archive -Force }
  tar -czf $archive dist build package.json package-lock.json
  if ($LASTEXITCODE) { throw "tar maken mislukt" }

  Write-Host "SSH testen..."
  & ssh -i $KeyPath -p $SshPort -o BatchMode=yes -o StrictHostKeyChecking=accept-new "$SshUser@$SshHost" "echo ok"
  if ($LASTEXITCODE) { throw "SSH-login mislukt. Staat de public key in DirectAdmin?" }

  Write-Host "Uploaden..."
  & scp -i $KeyPath -P $SshPort -o BatchMode=yes -o StrictHostKeyChecking=accept-new $archive "$SshUser@${SshHost}:~/oogstplan-deploy.tgz"
  if ($LASTEXITCODE) { throw "scp mislukt" }

  Write-Host "Installeren en herstarten..."
  $remote = "set -e; cd '$AppPath'; tar -xzf ~/oogstplan-deploy.tgz; rm -f ~/oogstplan-deploy.tgz; npm ci --omit=dev --no-audit --no-fund; mkdir -p tmp; touch tmp/restart.txt; echo DEPLOY_OK"
  & ssh -i $KeyPath -p $SshPort -o BatchMode=yes -o StrictHostKeyChecking=accept-new "$SshUser@$SshHost" $remote
  if ($LASTEXITCODE) { throw "Remote installatie/herstart mislukt" }

  Write-Host "Klaar. Controleer https://oogstplan.nl en herstart de Node-app in DirectAdmin als de site niet meteen updated is." -ForegroundColor Green
}
finally {
  Pop-Location
}
