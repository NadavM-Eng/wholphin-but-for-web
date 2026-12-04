# Removes the scheduled task that starts the Windows-native production server by itself; with -Stop it also stops the running server (and quits its tray app) first.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\windows\uninstall-autostart.ps1 [-TaskName <name>] [-Stop] [-Config <file>] [-Port <n>]
#
# Removing the task does not stop a server it already started; stop.ps1 (or -Stop) does.
param(
  [string]$TaskName = 'Wholphin Web (native)',
  [switch]$Stop,
  [string]$Config,
  [int]$Port = 0
)
. (Join-Path $PSScriptRoot 'common.ps1')

if ($Stop) {
  $fwd = @{}
  if ($Config) { $fwd.Config = $Config }
  if ($Port -gt 0) { $fwd.Port = $Port }
  & (Join-Path $PSScriptRoot 'stop.ps1') @fwd
  $cfg = Read-NativeConfig (Resolve-ConfigPath $Config)
  $p = Get-NativePort $cfg $Port
  if (Get-Tray $p) { [void](Send-TrayCommand $p 'quit'); Write-Host "Asked the tray app of port $p to quit." }
}
$task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if (-not $task) {
  Write-Host "No scheduled task named '$TaskName'."
  exit 0
}
Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) { Write-Host "The task '$TaskName' is still there."; exit 1 }
Write-Host "Removed scheduled task '$TaskName'."
