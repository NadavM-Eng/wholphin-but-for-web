# Registers a Windows scheduled task that starts the supervised production server by itself, with no window, at sign-in (default) or at PC start-up.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\windows\install-autostart.ps1 [-Config <file>] [-TaskName <name>]
#        [-Trigger Logon|Startup] [-LogonType S4U|Interactive] [-Port <n>] [-WatchdogMinutes 5] [-StartNow] [-AllowOtherUser]
#        [-Launcher Node|App]
#
# -Launcher Node (default): the task runs node.exe with the supervisor (through conhost --headless when Interactive).
# -Launcher App: the task runs the tray app dev\native\bin\WholphinWeb.exe (build it with package.ps1 first), which
#   shows an icon by the clock and runs the supervisor as its child. It needs the desktop, so it implies
#   -LogonType Interactive and -Trigger Logon. The watchdog repetition stays: the app brings back a supervisor that
#   died within seconds, and the repetition brings back an app that died (it adopts a supervisor still running). A
#   repeat run while the app runs ends at once without a sign. A server held by stop.ps1 (or the app's "Stop server")
#   stays stopped, also across sign-ins; the icon then shows it stopped. The app's "Quit" (server and icon gone) lasts
#   until the next sign-in, start.ps1, or starting WholphinWeb.exe by hand: the repeat runs leave it closed.
# -LogonType S4U (default): "run whether the user is signed in or not", no password stored. The task runs outside
#   the desktop session (session 0), so no window can ever appear, and with -Trigger Startup it runs before anyone
#   signs in. Needs the account's "Log on as a batch job" right (administrators have it).
# -LogonType Interactive: runs inside the signed-in desktop session only. node.exe is a console program, so it is
#   started through "conhost.exe --headless" to keep any console window from opening.
# -Trigger Logon: when this account signs in; registering it needs no administrator rights.
# -Trigger Startup: when Windows starts; registering it needs an elevated (administrator) PowerShell.
# The task points at the copy of supervise.mjs in dev\native\bin\ and at the configuration file by absolute path,
# so move neither after installing. The supervisor restarts a crashed server; the task itself repeats every -WatchdogMinutes to bring
# back a supervisor that died (a run that finds one running, or finds the hold file stop.ps1 leaves, ends at once).
# Settings: no run-time limit, one instance, runs on battery, normal priority.
param(
  [string]$Config,
  [string]$TaskName = 'Wholphin Web (native)',
  [ValidateSet('Logon', 'Startup')] [string]$Trigger = 'Logon',
  [ValidateSet('S4U', 'Interactive')] [string]$LogonType = 'S4U',
  [int]$Port = 0,
  [ValidateRange(1, 60)] [int]$WatchdogMinutes = 5,
  [switch]$StartNow,
  [switch]$AllowOtherUser,
  [ValidateSet('Node', 'App')] [string]$Launcher = 'Node'
)
. (Join-Path $PSScriptRoot 'common.ps1')

$cfgPath = Resolve-ConfigPath $Config
$cfg = Read-NativeConfig $cfgPath
$p = Get-NativePort $cfg $Port
$node = Get-NodeExe $cfg
if (-not (Test-Release (Get-Pointer 'current'))) { throw 'No current release: run build-release.ps1 first' }
if ($Launcher -eq 'App') {
  if (-not (Test-Path -LiteralPath $script:TrayExe)) { throw "$script:TrayExe not found: run package.ps1 first" }
  if ($PSBoundParameters.ContainsKey('LogonType') -and $LogonType -ne 'Interactive') { throw '-Launcher App shows an icon on the desktop, so it needs -LogonType Interactive' }
  if ($Trigger -ne 'Logon') { throw '-Launcher App starts at sign-in only (-Trigger Logon)' }
  $LogonType = 'Interactive'
}

$principalId = [Security.Principal.WindowsIdentity]::GetCurrent()
$elevated = (New-Object Security.Principal.WindowsPrincipal($principalId)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if ($Trigger -eq 'Startup' -and -not $elevated) {
  Write-Host 'A start-up trigger needs administrator rights: run this from an elevated PowerShell, or use -Trigger Logon.'
  exit 1
}
# Elevation with a separate administrator account would register the task for that account; the daily account's
# stop.ps1, update.ps1 and status.ps1 could then not see its supervisor. Refuse unless asked for explicitly.
$desktopUser = $null
$shell = Get-CimInstance Win32_Process -Filter "Name='explorer.exe'" | Where-Object { $_.SessionId -eq (Get-Process -Id $PID).SessionId } | Select-Object -First 1
if ($shell) { $o = Invoke-CimMethod -InputObject $shell -MethodName GetOwner; if ($o.ReturnValue -eq 0) { $desktopUser = "$($o.Domain)\$($o.User)" } }
if ($desktopUser -and $desktopUser -ne $principalId.Name -and -not $AllowOtherUser) {
  Write-Host "This shell runs as $($principalId.Name), but the desktop belongs to $desktopUser. The task would run as $($principalId.Name),"
  Write-Host 'and the scripts run from the desktop account could not see or stop it. Run elevated as the desktop account, or pass -AllowOtherUser.'
  exit 1
}

Install-SupervisorCopy
# --port always: the task must not depend on how the configuration file spells it.
$supArgs = "`"$script:SupervisorScript`" --home `"$script:NativeDir`" --config `"$cfgPath`" --port $p --auto"
if ($Launcher -eq 'App') {
  # --node: the same node.exe the Node launcher would run (NATIVE_NODE, else the one on PATH now), fixed at install time.
  $appArgs = "--home `"$script:NativeDir`" --config `"$cfgPath`" --port $p --node `"$node`" --auto"
  $action = New-ScheduledTaskAction -Execute $script:TrayExe -Argument $appArgs -WorkingDirectory $script:NativeDir
} elseif ($LogonType -eq 'Interactive') {
  $action = New-ScheduledTaskAction -Execute (Join-Path $env:SystemRoot 'System32\conhost.exe') -Argument "--headless `"$node`" $supArgs" -WorkingDirectory $script:NativeDir
} else {
  $action = New-ScheduledTaskAction -Execute $node -Argument $supArgs -WorkingDirectory $script:NativeDir
}
$user = $principalId.Name
if ($Trigger -eq 'Startup') { $trig = New-ScheduledTaskTrigger -AtStartup } else { $trig = New-ScheduledTaskTrigger -AtLogOn -User $user }
# Watchdog: a second trigger that repeats for ever from now on. While the supervisor runs, the new run is ignored
# (one instance), and a supervisor stopped on purpose leaves a hold file, so this only brings back one that died.
$watchdog = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes $WatchdogMinutes)
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType $LogonType -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew `
  -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -Priority 6
$task = New-ScheduledTask -Action $action -Trigger @($trig, $watchdog) -Principal $principal -Settings $settings `
  -Description "Wholphin Web production server (Windows-native$(if ($Launcher -eq 'App') { ', tray app' })), port $p. Installed by tools\windows\install-autostart.ps1."

try {
  Register-ScheduledTask -TaskName $TaskName -InputObject $task -Force | Out-Null
} catch {
  Write-Host "Registering the task failed: $($_.Exception.Message)"
  if ($LogonType -eq 'S4U') { Write-Host 'S4U needs the "Log on as a batch job" right; without it use -LogonType Interactive, or run elevated.' }
  exit 1
}
Write-Host "Installed scheduled task '$TaskName' ($Trigger trigger, $LogonType, $(if ($Launcher -eq 'App') { 'WholphinWeb.exe' } else { 'node.exe' }), port $p)."
$hold = Join-Path (Get-RunDir $p) 'hold'
if ($StartNow) {
  # Asking to start now overrides an earlier stop.ps1 (and a Quit of the tray app), as start.ps1 does.
  Remove-Item -LiteralPath $hold -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath (Join-Path (Get-RunDir $p) 'quit') -ErrorAction SilentlyContinue
  $tray = Get-Tray $p
  if ($tray) {
    [void](Send-TrayCommand $p 'start')
    if (Wait-Health $p (Get-HealthHost $cfg) 20) { Write-Host "The tray app (pid $($tray.Pid)) runs port $p; it is healthy." } else { Write-Host "Port $p is not healthy yet (status.ps1)."; exit 1 }
  } elseif (Get-Supervisor $p) { Write-Host "A supervisor already runs port $p (started outside the task); the task takes over after that one stops." }
  else {
    Start-ScheduledTask -TaskName $TaskName
    if (Wait-Health $p (Get-HealthHost $cfg) 20) { Write-Host "Started: port $p is healthy." } else { Write-Host "Started the task, but port $p is not healthy yet (status.ps1)."; exit 1 }
  }
} elseif (Test-Path -LiteralPath $hold) {
  Write-Host "Note: port $p is held (stopped with stop.ps1): the task will not start it until start.ps1 (or this script with -StartNow) runs."
}
