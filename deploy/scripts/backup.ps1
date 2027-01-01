<#
.SYNOPSIS
  BizzLab Tenant — Backup Otomatis Windows (MongoDB + Encrypted PII Vault)
.EXAMPLE
  .\deploy\scripts\backup.ps1 -BackupRoot ".\backups" -RetentionDays 14
#>
param(
  [string]$BackupRoot = ".\backups",
  [int]$RetentionDays = 14,
  [string]$DbName = "bizzlab_tenant",
  [string]$MongoUri = "mongodb://127.0.0.1:27017/bizzlab_tenant",
  [string]$PrivateStorageDir = ".\server\storage\private",
  [switch]$UseDocker,
  [string]$MongoContainer = "bizzlab-tenant-mongo"
)

$ErrorActionPreference = "Stop"
$Stamp = (Get-Date).ToUniversalTime().ToString("yyyyMMddTHHmmssZ")
$TargetDir = Join-Path $BackupRoot $Stamp
New-Item -ItemType Directory -Force -Path $TargetDir | Out-Null

Write-Host "[$(Get-Date -Format o)] Memulai backup BizzLab Tenant -> $TargetDir"

$MongoArchive = Join-Path $TargetDir "mongodb-$DbName.archive.gz"
if ($UseDocker) {
  cmd /c "docker exec $MongoContainer mongodump --db=$DbName --archive --gzip > `"$MongoArchive`""
  if ($LASTEXITCODE -ne 0) { throw "mongodump via Docker gagal (exit $LASTEXITCODE)" }
} else {
  & mongodump --uri="$MongoUri" --archive="$MongoArchive" --gzip
  if ($LASTEXITCODE -ne 0) { throw "mongodump lokal gagal (exit $LASTEXITCODE)" }
}

$PiiZip = Join-Path $TargetDir "pii-storage-private.zip"
if (Test-Path $PrivateStorageDir) {
  Compress-Archive -Path "$PrivateStorageDir\*" -DestinationPath $PiiZip -Force -ErrorAction SilentlyContinue
}

# Generate SHA-256 checksums
$HashLines = @()
foreach ($f in @($MongoArchive, $PiiZip)) {
  if (Test-Path $f) {
    $h = (Get-FileHash -Path $f -Algorithm SHA256).Hash.ToLower()
    $HashLines += "$h  $(Split-Path -Leaf $f)"
  }
}
Set-Content -Path (Join-Path $TargetDir "SHA256SUMS.txt") -Value $HashLines -Encoding UTF8

# Prune backups older than RetentionDays
$Cutoff = (Get-Date).AddDays(-$RetentionDays)
Get-ChildItem -Path $BackupRoot -Directory | Where-Object { $_.LastWriteTime -lt $Cutoff } | Remove-Item -Recurse -Force

Write-Host "[$(Get-Date -Format o)] Backup selesai: $TargetDir"
