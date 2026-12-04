# Switches back to the previous release (or a named one) and restarts the running server on it.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\windows\rollback.ps1 [-Release <name>] [-Config <file>] [-Port <n>] [-NoRestart]
#
# Running it twice toggles between the two releases, because update.ps1 keeps the one it replaces as "previous".
param(
  [string]$Release,
  [string]$Config,
  [int]$Port = 0,
  [switch]$NoRestart,
  [string]$TaskName
)
. (Join-Path $PSScriptRoot 'common.ps1')

if (-not $Release) { $Release = Get-Pointer 'previous' }
if (-not $Release) { throw 'No previous release recorded; name one with -Release (status.ps1 lists them)' }
$fwd = @{ Release = $Release }
if ($Config) { $fwd.Config = $Config }
if ($Port -gt 0) { $fwd.Port = $Port }
if ($NoRestart) { $fwd.NoRestart = $true }
if ($TaskName) { $fwd.TaskName = $TaskName }
& (Join-Path $PSScriptRoot 'update.ps1') @fwd
exit $LASTEXITCODE
