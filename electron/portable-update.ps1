param(
  [Parameter(Mandatory = $true)][int]$WaitPid,
  [Parameter(Mandatory = $true)][string]$ZipPath,
  [Parameter(Mandatory = $true)][string]$AppDir,
  [Parameter(Mandatory = $true)][string]$ExeName,
  [Parameter(Mandatory = $true)][string]$LogPath
)

# Portable (zip) update helper.
# 1. wait for the running app to exit
# 2. rename the current program directory to a backup
# 3. extract the new zip into the program directory
# 4. copy the user data files back
# 5. start the new exe; on any failure restore the backup and start the old exe

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem

$userFiles = @('pos-data.sqlite', 'pos-data.sqlite.tmp')
$exePath = Join-Path $AppDir $ExeName
$parentDir = Split-Path -Parent $AppDir
$appName = Split-Path -Leaf $AppDir
$backupDir = Join-Path $parentDir ('{0}.backup-{1}' -f $appName, (Get-Date -Format 'yyyyMMddHHmmss'))

function Write-Log([string]$message) {
  try {
    $line = '{0} {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $message
    Add-Content -LiteralPath $LogPath -Value $line -Encoding UTF8
  } catch {
  }
}

function Start-App {
  if (Test-Path -LiteralPath $exePath) {
    Start-Process -FilePath $exePath -WorkingDirectory $AppDir | Out-Null
  }
}

function Restore-Previous([string]$reason) {
  Write-Log ('restore previous version: ' + $reason)
  if (Test-Path -LiteralPath $AppDir) {
    Remove-Item -LiteralPath $AppDir -Recurse -Force -ErrorAction SilentlyContinue
  }
  if (Test-Path -LiteralPath $backupDir) {
    Move-Item -LiteralPath $backupDir -Destination $AppDir -Force
  }
  Start-App
}

Write-Log ('update helper started, waiting for pid ' + $WaitPid)

$exited = $false
for ($i = 0; $i -lt 240; $i++) {
  if (-not (Get-Process -Id $WaitPid -ErrorAction SilentlyContinue)) {
    $exited = $true
    break
  }
  Start-Sleep -Milliseconds 500
}

if (-not $exited) {
  Write-Log 'timeout waiting for the app to exit'
  Start-App
  exit 2
}

if (-not (Test-Path -LiteralPath $ZipPath)) {
  Write-Log 'update package missing'
  Start-App
  exit 3
}

try {
  if (Test-Path -LiteralPath $backupDir) {
    Remove-Item -LiteralPath $backupDir -Recurse -Force
  }
  Move-Item -LiteralPath $AppDir -Destination $backupDir -Force
  Write-Log ('current version moved to ' + $backupDir)
} catch {
  Write-Log ('cannot move the current version to backup: ' + $_.Exception.Message)
  Start-App
  exit 4
}

try {
  [System.IO.Compression.ZipFile]::ExtractToDirectory($ZipPath, $AppDir)
  foreach ($name in $userFiles) {
    $source = Join-Path $backupDir $name
    if (Test-Path -LiteralPath $source) {
      Copy-Item -LiteralPath $source -Destination (Join-Path $AppDir $name) -Force
      Write-Log ('user data kept: ' + $name)
    }
  }
} catch {
  Restore-Previous ('extract failed: ' + $_.Exception.Message)
  exit 5
}

$process = Start-Process -FilePath $exePath -WorkingDirectory $AppDir -PassThru
Start-Sleep -Seconds 12

if ($process -and $process.HasExited) {
  Restore-Previous ('new version exited with code ' + $process.ExitCode)
  exit 6
}

Remove-Item -LiteralPath $backupDir -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -LiteralPath $ZipPath -Force -ErrorAction SilentlyContinue
Write-Log 'update completed'
exit 0
