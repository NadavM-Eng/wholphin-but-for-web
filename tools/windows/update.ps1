# Switches a running server to another release (on the live port it also becomes the current release) and rolls back by itself to the release that was running if the new one does not come up healthy.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\windows\update.ps1 [-Release <name>] [-Config <file>] [-Port <n>] [-NoRestart]
#
# Without -Release it takes a clean (not -AllowDirty) build of the checked-out commit, never simply the newest build,
# and refuses when there is none. The pointers dev\native\current and previous belong to the live port (PORT in the
# configuration): with -Port set to another port (a test instance) they are left alone. -NoRestart only moves the
# pointers; the live server picks the release up at its next start. rollback.ps1 is this script pointed at "previous".
param(
  [string]$Release,
  [string]$Config,
  [int]$Port = 0,
  [switch]$NoRestart,
  [int]$HealthSeconds = 20,
  [string]$TaskName = $null
)
. (Join-Path $PSScriptRoot 'common.ps1')
if (-not $TaskName) { $TaskName = $script:DefaultTaskName }

$cfgPath = Resolve-ConfigPath $Config
$cfg = Read-NativeConfig $cfgPath
$livePort = Get-ConfiguredPort $cfg
$p = Get-NativePort $cfg $Port
$isLive = ($p -eq $livePort)
$hh = Get-HealthHost $cfg

if (-not $Release) {
  $Release = Select-DefaultRelease
  if (-not $Release) { throw 'No clean release of the checked-out commit: build one (build-release.ps1) or name one with -Release (status.ps1 lists them)' }
}
if (-not (Test-Release $Release)) { throw "Release $Release does not exist or is incomplete" }
$info = Get-Releases | Where-Object { $_.Name -eq $Release } | Select-Object -First 1
Write-Host "Release $Release (commit $($info.Commit)$(if ($info.Dirty) { ', DIRTY: built from uncommitted files' }))"

$oldCurrent = Get-Pointer 'current'
$oldPrevious = Get-Pointer 'previous'

function Set-LivePointers([string]$NewCurrent, [string]$NewPrevious) {
  if (-not $isLive) { return }
  Set-Pointer 'previous' $NewPrevious
  Set-Pointer 'current' $NewCurrent
}

if ($NoRestart) {
  if (-not $isLive) { throw "-NoRestart only moves the pointers, and those belong to the live port $livePort" }
  if ($oldCurrent -ne $Release) { Set-LivePointers $Release $oldCurrent }
  Write-Host "Current release: $Release (previous: $(Get-Pointer 'previous')); not restarted."
  exit 0
}

$fwd = @{ Config = $cfgPath; TaskName = $TaskName }
if ($Port -gt 0) { $fwd.Port = $Port }

$sup = Get-Supervisor $p
$state = Get-State $p
if (-not $sup) {
  if ($isLive) {
    if ($oldCurrent -ne $Release) { Set-LivePointers $Release $oldCurrent }
    Write-Host "No server runs on port $p; current release is now $Release, and start.ps1 will run it."
  } else {
    Write-Host "No server runs on port $p; run start.ps1 -Port $p -Release $Release."
  }
  exit 0
}
$running = if ($state) { [string]$state.release } else { '' }
if ($running -eq $Release) {
  if ($isLive -and $oldCurrent -ne $Release) { Set-LivePointers $Release $oldCurrent }
  Write-Host "Port $p already runs $Release; not restarting."
  exit 0
}
# Roll back to what was actually running, not to the pointer (which -Activate or -NoRestart may already have moved).
$rollbackTo = if (Test-Release $running) { $running } elseif ($oldCurrent -ne $Release) { $oldCurrent } else { '' }

$ok = $false
try {
  & (Join-Path $PSScriptRoot 'stop.ps1') @fwd
  if ($LASTEXITCODE -ne 0) { throw 'stop.ps1 could not free the port' }
  Set-LivePointers $Release $(if ($rollbackTo) { $rollbackTo } else { $oldCurrent })
  & (Join-Path $PSScriptRoot 'start.ps1') @fwd -Release $Release -HealthSeconds $HealthSeconds
  $ok = ($LASTEXITCODE -eq 0) -and (Test-Health $p $hh)
} catch {
  Write-Host "Update failed: $($_.Exception.Message)"
}
if ($ok) {
  Write-Host "Port $p now runs $Release and is healthy."
  exit 0
}

Write-Host "Release $Release did not come up healthy on port $p."
if (-not $rollbackTo) { Write-Host 'No release to roll back to.'; exit 1 }
Write-Host "Rolling back to $rollbackTo (the release that was running)."
try {
  & (Join-Path $PSScriptRoot 'stop.ps1') @fwd
  # Pointers back, without the release that just failed, so a later rollback.ps1 does not pick it.
  $prev = if ($oldPrevious -and $oldPrevious -ne $Release -and $oldPrevious -ne $rollbackTo) { $oldPrevious } elseif ($oldCurrent -and $oldCurrent -ne $Release -and $oldCurrent -ne $rollbackTo) { $oldCurrent } else { '' }
  Set-LivePointers $rollbackTo $prev
  & (Join-Path $PSScriptRoot 'start.ps1') @fwd -Release $rollbackTo -HealthSeconds $HealthSeconds
  if ($LASTEXITCODE -ne 0) { Write-Host "ROLLBACK FAILED: $rollbackTo did not come up healthy either (status.ps1)." }
} catch {
  Write-Host "ROLLBACK FAILED: $($_.Exception.Message) (status.ps1)"
}
exit 1
