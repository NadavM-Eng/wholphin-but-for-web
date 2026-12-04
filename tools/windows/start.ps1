# Starts the production server from the current release under the supervisor, hidden (no window), bound to 127.0.0.1, and waits until it answers its health check.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\windows\start.ps1 [-Config <file>] [-Port <n>] [-Release <name>] [-TaskName <name>]
#
# -Config defaults to dev\native\server.env; -Port overrides its PORT (for a test instance next to the live one);
# -Release runs a release other than the current one. Removes the hold that stop.ps1 leaves (and the quit marker of the tray app's Quit).
# When the current release is asked for and the tray app (WholphinWeb.exe, package.ps1) runs this port, the tray app
# starts it (as its own child). Otherwise, when the auto-start task of this port is installed (install-autostart.ps1),
# the supervisor (or the tray app) is started through that task, so it keeps running after this shell closes.
# Otherwise it is started from this shell, hidden: it then belongs to this sign-in session and ends with it.
param(
  [string]$Config,
  [int]$Port = 0,
  [string]$Release,
  [int]$HealthSeconds = 20,
  [string]$TaskName = $null
)
. (Join-Path $PSScriptRoot 'common.ps1')
if (-not $TaskName) { $TaskName = $script:DefaultTaskName }

$cfgPath = Resolve-ConfigPath $Config
$cfg = Read-NativeConfig $cfgPath
$p = Get-NativePort $cfg $Port
$hh = Get-HealthHost $cfg
$node = Get-NodeExe $cfg

New-Item -ItemType Directory -Force -Path (Get-RunDir $p) | Out-Null
$hold = Join-Path (Get-RunDir $p) 'hold'
# A Quit from the tray app (run\<port>\quit) lasts until a start like this one.
Remove-Item -LiteralPath (Join-Path (Get-RunDir $p) 'quit') -ErrorAction SilentlyContinue
$running = Get-Supervisor $p
if ($running) {
  Remove-Item -LiteralPath $hold -ErrorAction SilentlyContinue
  # It may have been started a moment ago (by the tray app or the task): report only once it answers.
  if (Wait-Health $p $hh $HealthSeconds) {
    Write-Host "Already running on port $p (supervisor pid $($running.ProcessId))."
    exit 0
  }
  Write-Host "A supervisor runs on port $p (pid $($running.ProcessId)), but the server did not answer /healthz within $HealthSeconds s (status.ps1)."
  exit 1
}
if (Test-PortListening $p) {
  [void](Stop-OrphanServer $p)
  if (Test-PortListening $p) {
    $owner = Get-PortOwner $p
    if ($owner -and -not $owner.Visible) { throw "Port $p is held by pid $($owner.Pid), whose command line this account cannot read (a supervisor of another account, or a protected program)" }
    throw "Port $p is already in use by another program ($(if ($owner) { $owner.Name } else { '?' }))"
  }
}

$current = Get-Pointer 'current'
if (-not $Release) { $Release = $current }
if (-not (Test-Release $Release)) { throw "No usable release ('$Release'): run build-release.ps1, or pass -Release" }
if (-not (Test-ReleaseHasIpc $Release)) { Write-Host "Warning: release $Release predates the clean IPC stop: stop.ps1 will kill it after 8 s." }

Install-SupervisorCopy
$task = Get-AutostartTask $TaskName $p
$tray = Get-Tray $p
$startedPid = $null
if ($tray -and $Release -eq $current) {
  # The tray app's own "Start server": it removes the hold and starts the current release as its child.
  Remove-Item -LiteralPath $hold -ErrorAction SilentlyContinue
  [void](Send-TrayCommand $p 'start')
  $how = "by the Wholphin Web tray app (pid $($tray.Pid))"
} elseif ($task -and $Release -eq $current) {
  Remove-Item -LiteralPath $hold -ErrorAction SilentlyContinue
  Start-ScheduledTask -TaskName $TaskName
  $how = "through the scheduled task '$TaskName'"
} else {
  $argList = @("`"$script:SupervisorScript`"", '--home', "`"$script:NativeDir`"", '--config', "`"$cfgPath`"", '--port', "$p", '--release', $Release)
  # -WindowStyle Hidden: the supervisor's console is created hidden; it starts the server with windowsHide, so no window appears.
  $proc = Start-Process -FilePath $node -ArgumentList $argList -WorkingDirectory $script:NativeDir -WindowStyle Hidden -PassThru
  $startedPid = $proc.Id
  $how = 'from this shell (it ends with this sign-in session)'
  # The hold goes only once this supervisor holds the port: a tray app watching the port would otherwise start the
  # current release in the gap, and this one (asked for -Release) would find the port taken.
  $until = (Get-Date).AddSeconds(10)
  do { $st = Get-State $p; if (-not $st -or $st.supervisorPid -ne $startedPid) { Start-Sleep -Milliseconds 200 } } while ((-not $st -or $st.supervisorPid -ne $startedPid) -and -not $proc.HasExited -and (Get-Date) -lt $until)
  Remove-Item -LiteralPath $hold -ErrorAction SilentlyContinue
}

if (Wait-Health $p $hh $HealthSeconds) {
  # The server can answer before the supervisor has written its state file (a virus scan of a new file is slow).
  $until = (Get-Date).AddSeconds(5)
  do { $state = Get-State $p; if (-not $state -or -not $state.serverPid) { Start-Sleep -Milliseconds 200 } } while ((-not $state -or -not $state.serverPid) -and (Get-Date) -lt $until)
  $supPid = if ($state) { $state.supervisorPid } elseif ($startedPid) { $startedPid } else { '?' }
  $serverPid = if ($state) { $state.serverPid } else { '?' }
  Write-Host "Running release $Release on http://${hh}:$p (supervisor pid $supPid, server pid $serverPid), started $how."
  exit 0
}

Write-Host "The server did not answer /healthz on port $p within $HealthSeconds s. Supervisor messages:"
# Only the supervisor's own lines: the server's lines can name configured addresses.
Read-SharedTail (Join-Path (Get-LogDir $p) 'server.log') 300 | Where-Object { $_ -match ' \[supervisor\] ' } | Select-Object -Last 10 | ForEach-Object { Write-Host "  $_" }
Read-SharedTail (Join-Path $script:NativeDir 'logs\supervisor-errors.log') 3 | ForEach-Object { Write-Host "  $_" }
Write-Host 'The supervisor keeps retrying with a growing delay; stop.ps1 stops it.'
exit 1
