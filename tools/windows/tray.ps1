# Sends one command to the running tray app (WholphinWeb.exe) of a port and prints its answer: the same code a click on its menu runs.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\windows\tray.ps1 -Command <command> [-Config <file>] [-Port <n>]
#
# Commands: status (the "Show status" text), state, tooltip, menu, ping, and the menu items open, admin, logs,
# show-status, restart, stop, start, quit, double-click. Exit code 1 when no tray app runs the port.
param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('status', 'state', 'tooltip', 'menu', 'ping', 'open', 'admin', 'logs', 'show-status', 'restart', 'stop', 'start', 'quit', 'double-click')]
  [string]$Command,
  [string]$Config,
  [int]$Port = 0
)
. (Join-Path $PSScriptRoot 'common.ps1')

$p = if ($Port -gt 0) { $Port } else { Get-NativePort (Read-NativeConfig (Resolve-ConfigPath $Config)) 0 }
$reply = Send-TrayCommand $p $Command 3000
if ($null -eq $reply) { Write-Host "No Wholphin Web tray app answers on port $p."; exit 1 }
Write-Host $reply
