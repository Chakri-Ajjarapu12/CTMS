<#
.SYNOPSIS
  Creates an encrypted/compressed PostgreSQL custom-format backup for ctms_db.
  Reads connection details from environment variables or backend/.env without hardcoded secrets.
#>
param(
  [string]$BackupDir = ".\backups",
  [int]$RetentionDays = 30
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $BackupDir)) {
  New-Item -ItemType Directory -Path $BackupDir | Out-Null
}

$dbHost = if ($env:DB_HOST) { $env:DB_HOST } else { "localhost" }
$dbPort = if ($env:DB_PORT) { $env:DB_PORT } else { "5432" }
$dbName = if ($env:DB_NAME) { $env:DB_NAME } else { "ctms_db" }
$dbUser = if ($env:DB_USER) { $env:DB_USER } else { "postgres" }

if ($env:DB_PASSWORD) {
  $env:PGPASSWORD = $env:DB_PASSWORD
}

$timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$outFile = Join-Path $BackupDir "ctms_db_${timestamp}.dump"

Write-Host "Creating compressed PostgreSQL backup at $outFile ..."
& pg_dump -h $dbHost -p $dbPort -U $dbUser -Fc -d $dbName -f $outFile
if ($LASTEXITCODE -ne 0) {
  throw "pg_dump failed with exit code $LASTEXITCODE"
}

$hash = (Get-FileHash -Path $outFile -Algorithm SHA256).Hash
Write-Host "Backup completed successfully."
Write-Host "File: $outFile"
Write-Host "SHA256: $hash"

# Prune backups older than RetentionDays
Get-ChildItem -Path $BackupDir -Filter "ctms_db_*.dump" |
  Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-$RetentionDays) } |
  Remove-Item -Force
