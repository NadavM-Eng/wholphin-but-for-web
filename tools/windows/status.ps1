# Shows the state of the Windows-native production server: running or not, its release, process ids, restarts, health, log size, auto-start task and every release kept with its size.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\windows\status.ps1 [-Config <file>] [-Port <n>] [-TaskName <name>]
#
# Never prints configuration values: only which keys are set.
param(
  [string]$Config,
  [int]$Port = 0,
  [string]$TaskName = $null
)
. (Join-Path $PSScriptRoot 'common.ps1')
if (-not $TaskName) { $TaskName = $script:DefaultTaskName }

$cfgPath = Resolve-ConfigPath $Config
$cfg = Read-NativeConfig $cfgPath
$p = Get-NativePort $cfg $Port

Write-Host "Configuration: $cfgPath"
Write-Host "  keys set: $((@($cfg.Keys | Where-Object { $cfg[$_] }) | Sort-Object) -join ', ')"
Write-Host "Current release: $(Get-Pointer 'current')   previous: $(Get-Pointer 'previous')"

$hh = Get-HealthHost $cfg
$sup = Get-Supervisor $p
# state.json is read with a handle that shares delete, so this never blocks the supervisor's rewrite of it.
$state = Get-State $p
if ($sup -and $state) {
  $server = Get-ServerProcess ([int]$sup.ProcessId)
  Write-Host "Port ${p}: RUNNING release $($state.release)"
  Write-Host "  supervisor pid $($sup.ProcessId) (session $($sup.SessionId)), started $($state.startedAt), node $($state.node)"
  if ($server) { Write-Host "  server pid $($server.ProcessId)" } else { Write-Host '  server: not running (waiting to restart)' }
  Write-Host "  restarts after a crash: $($state.restarts)"
  if ($state.lastExit) { Write-Host "  last exit: code $($state.lastExit.code) signal $($state.lastExit.signal) at $($state.lastExit.at)" }
  Write-Host "  health: $(if (Test-Health $p $hh) { 'ok' } else { 'NOT OK' })"
} else {
  $owner = Get-PortOwner $p
  $note = ''
  if ($owner -and $owner.OurOrphan) { $note = " (an orphaned server of this checkout, pid $($owner.Pid), listens on it: stop.ps1 ends it)" }
  elseif ($owner -and -not $owner.Visible) { $note = " (pid $($owner.Pid) listens on it; this account cannot read its command line: another account's supervisor?)" }
  elseif ($owner) { $note = " (another program listens on it: $($owner.Name))" }
  Write-Host "Port ${p}: not running under the supervisor$note"
}
if (Test-Path -LiteralPath (Join-Path (Get-RunDir $p) 'quit')) { Write-Host '  quit: closed with the tray app''s Quit; stays closed until the next sign-in, start.ps1, or starting WholphinWeb.exe' }
if (Test-Path -LiteralPath (Join-Path (Get-RunDir $p) 'hold')) { Write-Host '  held: stopped on purpose (stop.ps1); the auto-start task will not start it until start.ps1 runs' }
$tray = Get-Tray $p
if ($tray) { Write-Host "Tray app (WholphinWeb.exe): pid $($tray.Pid), shows '$($tray.State)'" }
elseif (Test-Path -LiteralPath $script:TrayExe) { Write-Host 'Tray app (WholphinWeb.exe): built, not running for this port' }
$others = @(Get-SupervisorProcesses | Where-Object { -not $sup -or $_.ProcessId -ne $sup.ProcessId })
if ($others.Count) { Write-Host "Other supervisors of this checkout: pids $(($others | ForEach-Object { $_.ProcessId }) -join ', ')" }

$logDir = Get-LogDir $p
if (Test-Path -LiteralPath $logDir) {
  $logs = @(Get-ChildItem -LiteralPath $logDir -File)
  Write-Host ("Logs: {0} ({1} files, {2:N2} MB)" -f $logDir, $logs.Count, (($logs | Measure-Object -Property Length -Sum).Sum / 1MB))
}

$task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($task) {
  $ti = $task | Get-ScheduledTaskInfo
  Write-Host "Auto-start task '$TaskName': $($task.State), logon type $($task.Principal.LogonType), last run $($ti.LastRunTime), last result $($ti.LastTaskResult)"
} else {
  Write-Host "Auto-start task '$TaskName': not installed"
}

Write-Host ''
Write-Host 'Releases (never deleted automatically):'
$rel = @(Get-Releases)
$cur = Get-Pointer 'current'; $prev = Get-Pointer 'previous'
$rel | ForEach-Object {
  $mark = if ($_.Name -eq $cur) { 'current' } elseif ($_.Name -eq $prev) { 'previous' } else { '' }
  [pscustomobject]@{ Release = $_.Name; Commit = "$($_.Commit)".Substring(0, [math]::Min(12, "$($_.Commit)".Length)); Dirty = $_.Dirty; Built = $_.Built; SizeMB = $_.SizeMB; Complete = $_.Valid; Pointer = $mark }
} | Format-Table -AutoSize | Out-String -Width 200 | Write-Host
Write-Host ("Total: {0:N1} MB in {1} release(s)" -f (($rel | Measure-Object -Property SizeMB -Sum).Sum), $rel.Count)
$work = Join-Path $script:NativeDir 'work'
if (Test-Path -LiteralPath $work) {
  foreach ($w in Get-ChildItem -LiteralPath $work -Directory) {
    $mb = (Get-ChildItem -LiteralPath $w.FullName -Recurse -File -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum / 1MB
    Write-Host ("Left-over build folder (a build that was killed; delete it by hand when no build runs): dev\native\work\{0} ({1:N1} MB)" -f $w.Name, $mb)
  }
}
