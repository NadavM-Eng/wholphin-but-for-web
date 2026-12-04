# Stops the supervised production server on one port cleanly: asks the supervisor through a stop request file, waits, and kills only as a last resort.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\windows\stop.ps1 [-Config <file>] [-Port <n>] [-TimeoutSec 20]
#
# The supervisor asks the server to close (IPC), waits up to 8 s, then exits. A "hold" file in the run folder keeps
# the auto-start task (and its watchdog) from starting it again until start.ps1 is run.
# Exit code 0: nothing of ours listens on the port any more. 1: the port is still taken (the message says by what).
param(
  [string]$Config,
  [int]$Port = 0,
  [int]$TimeoutSec = 20
)
. (Join-Path $PSScriptRoot 'common.ps1')

$cfgPath = Resolve-ConfigPath $Config
$cfg = Read-NativeConfig $cfgPath
$p = Get-NativePort $cfg $Port

$runDir = Get-RunDir $p
# Hold: the auto-start task's watchdog must not bring the server back until start.ps1 runs again.
New-Item -ItemType Directory -Force -Path $runDir | Out-Null
[IO.File]::WriteAllText((Join-Path $runDir 'hold'), (Get-Date).ToString('o'))

$sup = Get-Supervisor $p
if (-not $sup) {
  # A supervisor that is just starting writes its state file within moments: look once more.
  Start-Sleep -Seconds 2
  $sup = Get-Supervisor $p
}
if (-not $sup) {
  if (Test-PortListening $p) { [void](Stop-OrphanServer $p) }
  if (Test-PortListening $p) {
    $owner = Get-PortOwner $p
    if ($owner -and -not $owner.Visible) { Write-Host "Port $p is held by pid $($owner.Pid), whose command line this account cannot read (a supervisor of another account?). Not stopped." }
    else { Write-Host "Port $p is used by another program ($(if ($owner) { $owner.Name } else { '?' })), not by this checkout's server." }
    exit 1
  }
  Write-Host "Nothing runs on port $p under the supervisor (it stays stopped until start.ps1)."
  exit 0
}
$supPid = [int]$sup.ProcessId
$server = Get-ServerProcess $supPid
$serverPid = if ($server) { [int]$server.ProcessId } else { 0 }

[IO.File]::WriteAllText((Join-Path $runDir 'stop.request'), (Get-Date).ToString('o'))

$until = (Get-Date).AddSeconds($TimeoutSec)
while ((Get-Date) -lt $until -and (Get-Process -Id $supPid -ErrorAction SilentlyContinue)) { Start-Sleep -Milliseconds 250 }

if (Get-Process -Id $supPid -ErrorAction SilentlyContinue) {
  Write-Host "Supervisor $supPid did not stop within $TimeoutSec s; ending it."
  Stop-Process -Id $supPid -Force -ErrorAction SilentlyContinue
}
if ($serverPid -and (Get-Process -Id $serverPid -ErrorAction SilentlyContinue)) {
  # Without its supervisor the server stops by itself (IPC disconnect); give it a moment, then end it.
  Start-Sleep -Seconds 3
  $left = Get-CimInstance Win32_Process -Filter "ProcessId=$serverPid"
  if ($left -and $left.Name -eq 'node.exe' -and $left.ParentProcessId -eq $supPid) { Stop-Process -Id $serverPid -Force -ErrorAction SilentlyContinue }
}
Remove-Item -LiteralPath (Join-Path $runDir 'stop.request'), (Join-Path $runDir 'state.json') -ErrorAction SilentlyContinue

$until = (Get-Date).AddSeconds(5)
while ((Get-Date) -lt $until -and (Test-PortListening $p)) { Start-Sleep -Milliseconds 250 }
if (Test-PortListening $p) { [void](Stop-OrphanServer $p) }
if (Test-PortListening $p) { Write-Host "Warning: port $p is still in use."; exit 1 }
Write-Host "Stopped the server on port $p (it stays stopped until start.ps1, also across restarts of the PC)."
exit 0
