# Shared helpers for the Windows-native hosting scripts (paths, configuration, release pointers, process lookup, health check); dot-source it, do not run it.
Set-StrictMode -Version 2
$ErrorActionPreference = 'Stop'

$script:RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$script:NativeDir = Join-Path $script:RepoRoot 'dev\native'
# WW_NATIVE_HOME: a whole separate home (releases, pointers, bin, run, logs) for testing these scripts next to the
# live one without touching its pointers. Unset for the live site.
if ($env:WW_NATIVE_HOME) { $script:NativeDir = [IO.Path]::GetFullPath($env:WW_NATIVE_HOME).TrimEnd('\') }
$script:ReleasesDir = Join-Path $script:NativeDir 'releases'
$script:DefaultConfig = Join-Path $script:NativeDir 'server.env'
$script:NativeCli = Join-Path $PSScriptRoot 'native-cli.mjs'
$script:BinDir = Join-Path $script:NativeDir 'bin'
# The supervisor runs from this copy, not from tools\: a branch switch must not change or remove it under the live server.
$script:SupervisorScript = Join-Path $script:BinDir 'supervise.mjs'
# The tray app (tools\windows\launcher\, built by package.ps1); it runs the supervisor copy above as its child.
$script:TrayExe = Join-Path $script:BinDir 'WholphinWeb.exe'
$script:DefaultTaskName = 'Wholphin Web (native)'

# Copies supervise.mjs, the library it imports and the CLI the tray app reads its port from to dev\native\bin\ when they differ (start.ps1, install-autostart.ps1, package.ps1).
function Install-SupervisorCopy {
  New-Item -ItemType Directory -Force -Path $script:BinDir | Out-Null
  foreach ($f in 'native-lib.mjs', 'supervise.mjs', 'native-cli.mjs') {
    $src = Join-Path $PSScriptRoot $f
    $dst = Join-Path $script:BinDir $f
    if ((Test-Path -LiteralPath $dst) -and (Get-FileHash -LiteralPath $dst).Hash -eq (Get-FileHash -LiteralPath $src).Hash) { continue }
    $tmp = "$dst.$PID.tmp"
    Copy-Item -LiteralPath $src -Destination $tmp -Force
    Move-FileAtomic $tmp $dst
  }
}

# Replaces a file in one step ([IO.File]::Replace), never "delete, then move" as Move-Item -Force does in PowerShell 5.1.
# Retries for up to 5 s: a virus scan of the file just written (or a reader without delete sharing) holds it for a
# moment, and one such failure used to abort update.ps1 between stopping the server and starting the new release.
function Move-FileAtomic([string]$Tmp, [string]$Dest) {
  $tries = 50
  for ($i = 1; $i -le $tries; $i++) {
    try {
      if (Test-Path -LiteralPath $Dest) { [IO.File]::Replace($Tmp, $Dest, [NullString]::Value) }
      else { [IO.File]::Move($Tmp, $Dest) }
      if ($i -gt 1) { Write-Host "(note: $([IO.Path]::GetFileName($Dest)) was busy; replaced on try $i)" }
      return
    } catch {
      $err = $_.Exception
      if ($err.InnerException) { $err = $err.InnerException }
      if ($i -eq $tries -or -not ($err -is [IO.IOException] -or $err -is [UnauthorizedAccessException])) {
        Remove-Item -LiteralPath $Tmp -ErrorAction SilentlyContinue
        throw "Could not replace ${Dest}: $($err.Message)"
      }
      Start-Sleep -Milliseconds 100
    }
  }
}

# Reads a file that a supervisor may be renaming or rotating at the same moment: the handle shares delete, so the
# writer's rename never fails because of this reader. Returns $null when the file is missing or unreadable.
function Read-SharedText([string]$Path) {
  try {
    $fs = New-Object IO.FileStream($Path, [IO.FileMode]::Open, [IO.FileAccess]::Read, ([IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete))
    try { $r = New-Object IO.StreamReader($fs); return $r.ReadToEnd() } finally { $fs.Dispose() }
  } catch { return $null }
}

function Read-SharedTail([string]$Path, [int]$Lines) {
  $t = Read-SharedText $Path
  if ($null -eq $t) { return @() }
  $all = $t -split "`r?`n" | Where-Object { $_ }
  return @($all | Select-Object -Last $Lines)
}

function Get-NodeForScripts {
  $cmd = Get-Command node.exe -ErrorAction SilentlyContinue
  if (-not $cmd) { throw 'node.exe not found on PATH' }
  return $cmd.Source
}

function Resolve-ConfigPath([string]$Config) {
  if (-not $Config) { $Config = $script:DefaultConfig }
  if (-not (Test-Path -LiteralPath $Config -PathType Leaf)) {
    throw "Configuration file not found: $Config (copy tools\windows\server.example.env and fill it in)"
  }
  return (Resolve-Path -LiteralPath $Config).Path
}

# The configuration as the supervisor reads it: parsed by the same Node code (native-lib.mjs), so the two can never
# disagree. Case-sensitive keys. Values are never printed by any script.
function Read-NativeConfig([string]$Path) {
  $node = Get-NodeForScripts
  # Continue, not Stop: in PowerShell 5.1 a redirected stderr line of a native program is otherwise a terminating error.
  $eap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try { $json = & $node $script:NativeCli config $Path 2>&1 | ForEach-Object { "$_" } } finally { $ErrorActionPreference = $eap }
  if ($LASTEXITCODE -ne 0) { throw "Configuration file: $($json -join ' ')" }
  $parsed = ($json -join "`n") | ConvertFrom-Json
  $cfg = New-Object System.Collections.Hashtable ([StringComparer]::Ordinal)
  foreach ($prop in $parsed.config.PSObject.Properties) { $cfg[$prop.Name] = [string]$prop.Value }
  return $cfg
}

function Get-NativePort($Cfg, [int]$Override) {
  if ($Override -gt 0) { return $Override }
  if (-not $Cfg.ContainsKey('PORT') -or -not $Cfg['PORT']) { throw 'PORT is missing from the configuration file' }
  $p = 0
  if (-not [int]::TryParse($Cfg['PORT'], [ref]$p) -or $p -lt 1 -or $p -gt 65535) { throw 'PORT in the configuration file is not a port number' }
  return $p
}

# The configured port (the live one), ignoring any -Port override.
function Get-ConfiguredPort($Cfg) { return (Get-NativePort $Cfg 0) }

# Host for the health check URL, from HOST (same rule as healthHost in native-lib.mjs).
function Get-HealthHost($Cfg) {
  $h = ''
  if ($Cfg.ContainsKey('HOST')) { $h = $Cfg['HOST'].Trim() }
  if (-not $h -or $h -eq '0.0.0.0') { return '127.0.0.1' }
  if ($h -eq '::' -or $h -eq '::1') { return '[::1]' }
  if ($h.Contains(':')) { return "[$h]" }
  return $h
}

function Get-NodeExe($Cfg) {
  if ($Cfg.ContainsKey('NATIVE_NODE') -and $Cfg['NATIVE_NODE']) {
    if (-not (Test-Path -LiteralPath $Cfg['NATIVE_NODE'] -PathType Leaf)) { throw 'NATIVE_NODE does not name an existing file' }
    return $Cfg['NATIVE_NODE']
  }
  return (Get-NodeForScripts)
}

function Get-Pointer([string]$Name) {
  $t = Read-SharedText (Join-Path $script:NativeDir $Name)
  if ($null -eq $t) { return '' }
  return $t.Trim()
}

function Set-Pointer([string]$Name, [string]$Value) {
  New-Item -ItemType Directory -Force -Path $script:NativeDir | Out-Null
  $p = Join-Path $script:NativeDir $Name
  if (-not $Value) { Remove-Item -LiteralPath $p -ErrorAction SilentlyContinue; return }
  $tmp = "$p.$PID.tmp"
  [IO.File]::WriteAllText($tmp, $Value)
  Move-FileAtomic $tmp $p
}

function Test-Release([string]$Name) {
  if (-not $Name -or $Name -notmatch '^[A-Za-z0-9._-]+$') { return $false }
  $dir = Join-Path $script:ReleasesDir $Name
  return (Test-Path -LiteralPath (Join-Path $dir 'server.js')) -and (Test-Path -LiteralPath (Join-Path $dir 'dist\index.html'))
}

function Test-ReleaseHasIpc([string]$Name) {
  $out = & (Get-NodeForScripts) $script:NativeCli has-ipc (Join-Path $script:ReleasesDir "$Name\server.js")
  return ($out -eq 'true')
}

function Get-Releases {
  if (-not (Test-Path -LiteralPath $script:ReleasesDir)) { return @() }
  $out = @()
  foreach ($d in Get-ChildItem -LiteralPath $script:ReleasesDir -Directory | Sort-Object LastWriteTime) {
    $info = $null
    $meta = Join-Path $d.FullName 'release.json'
    if (Test-Path -LiteralPath $meta) { try { $info = Get-Content -LiteralPath $meta -Raw | ConvertFrom-Json } catch { $info = $null } }
    $bytes = (Get-ChildItem -LiteralPath $d.FullName -Recurse -File | Measure-Object -Property Length -Sum).Sum
    $out += [pscustomobject]@{
      Name   = $d.Name
      Commit = $(if ($info) { $info.commit } else { '' })
      Dirty  = $(if ($info) { [bool]$info.dirty } else { $true })
      Built  = $(if ($info) { $info.builtAt } else { '' })
      SizeMB = [math]::Round($bytes / 1MB, 1)
      Valid  = (Test-Release $d.Name)
    }
  }
  return $out
}

# The release update.ps1 takes when none is named: a clean build of the checked-out commit (native-lib pickRelease).
function Select-DefaultRelease {
  $head = (& git -C $script:RepoRoot rev-parse HEAD) | Select-Object -First 1
  $out = & (Get-NodeForScripts) $script:NativeCli pick-release $script:ReleasesDir $head
  if ($LASTEXITCODE -ne 0 -or -not $out) { return '' }
  return ($out | Select-Object -First 1)
}

function Get-RunDir([int]$Port) { return (Join-Path $script:NativeDir "run\$Port") }
function Get-LogDir([int]$Port) { return (Join-Path $script:NativeDir "logs\$Port") }

function Get-State([int]$Port) {
  $t = Read-SharedText (Join-Path (Get-RunDir $Port) 'state.json')
  if (-not $t) { return $null }
  try { return ($t | ConvertFrom-Json) } catch { return $null }
}

# Every running supervisor of this checkout, whatever its port (command line names this checkout's supervisor copy).
function Get-SupervisorProcesses {
  $needle = $script:SupervisorScript.ToLowerInvariant()
  @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.ToLowerInvariant().Contains($needle) })
}

# The supervisor of one port: the pid from its state file, confirmed by its command line (a reused pid is not ours).
function Get-Supervisor([int]$Port) {
  $state = Get-State $Port
  if (-not $state -or -not $state.supervisorPid) { return $null }
  $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$($state.supervisorPid)"
  if (-not $proc -or -not $proc.CommandLine -or -not $proc.CommandLine.ToLowerInvariant().Contains($script:SupervisorScript.ToLowerInvariant())) { return $null }
  return $proc
}

function Get-ServerProcess([int]$SupervisorPid) {
  Get-CimInstance Win32_Process -Filter "ParentProcessId=$SupervisorPid AND Name='node.exe'" | Select-Object -First 1
}

function Test-PortListening([int]$Port) {
  return [bool](Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue)
}

# Who listens on a port when no supervisor of ours is known: our own orphaned server (a node.exe running a server.js
# from this checkout's releases), or something else (another program, or a process of another account whose command
# line this account cannot read).
function Get-PortOwner([int]$Port) {
  $conn = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $conn) { return $null }
  $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$($conn.OwningProcess)"
  $cmd = if ($proc -and $proc.CommandLine) { $proc.CommandLine } else { '' }
  $ours = $proc -and $proc.Name -eq 'node.exe' -and $cmd.ToLowerInvariant().Contains($script:ReleasesDir.ToLowerInvariant())
  return [pscustomobject]@{ Pid = [int]$conn.OwningProcess; Name = $(if ($proc) { $proc.Name } else { '?' }); OurOrphan = [bool]$ours; Visible = [bool]$cmd }
}

# Ends our own orphaned server on a port (left by a killed supervisor running a release without the IPC stop).
function Stop-OrphanServer([int]$Port) {
  $owner = Get-PortOwner $Port
  if (-not $owner -or -not $owner.OurOrphan) { return $false }
  Write-Host "Ending an orphaned server of this checkout on port $Port (pid $($owner.Pid))."
  Stop-Process -Id $owner.Pid -Force -ErrorAction SilentlyContinue
  $until = (Get-Date).AddSeconds(5)
  while ((Get-Date) -lt $until -and (Test-PortListening $Port)) { Start-Sleep -Milliseconds 200 }
  return $true
}

# The auto-start task of a port: a task with this name whose action runs this checkout's supervisor, or its tray app
# (WholphinWeb.exe), with --port <port>.
function Get-AutostartTask([string]$TaskName, [int]$Port) {
  $task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
  if (-not $task) { return $null }
  foreach ($act in $task.Actions) {
    $line = "$($act.Execute) $($act.Arguments)".ToLowerInvariant()
    $ours = $line.Contains($script:SupervisorScript.ToLowerInvariant()) -or $line.Contains($script:TrayExe.ToLowerInvariant())
    if ($ours -and $line -match "--port $Port(\s|$)") { return $task }
  }
  return $null
}

# Sends one command line to the tray app of a port (WholphinWeb.exe) over its pipe and returns the answer, or $null
# when no tray app runs there. Only this account can write to that pipe.
function Send-TrayCommand([int]$Port, [string]$Command, [int]$TimeoutMs = 1500) {
  $c = New-Object IO.Pipes.NamedPipeClientStream('.', "wholphin-web-tray-$Port", [IO.Pipes.PipeDirection]::InOut)
  try {
    try { $c.Connect($TimeoutMs) } catch { return $null }
    $bytes = (New-Object Text.UTF8Encoding($false)).GetBytes("$Command`n")
    $c.Write($bytes, 0, $bytes.Length)
    $c.Flush()
    $r = New-Object IO.StreamReader($c, (New-Object Text.UTF8Encoding($false)))
    return $r.ReadToEnd().TrimEnd()
  } catch { return $null } finally { $c.Dispose() }
}

# The tray app of a port, when one runs: its pid and state ("pong <pid> <state>").
function Get-Tray([int]$Port) {
  $reply = Send-TrayCommand $Port 'ping' 500
  if (-not $reply -or $reply -notmatch '^pong (\d+) (\S+)') { return $null }
  return [pscustomobject]@{ Pid = [int]$Matches[1]; State = $Matches[2] }
}

function Test-Health([int]$Port, [string]$HostName = '127.0.0.1', [int]$TimeoutSec = 3) {
  try {
    $r = Invoke-WebRequest -UseBasicParsing -Uri "http://${HostName}:$Port/healthz" -TimeoutSec $TimeoutSec
    return ($r.StatusCode -eq 200 -and $r.Content -match '"ok"')
  } catch { return $false }
}

function Wait-Health([int]$Port, [string]$HostName = '127.0.0.1', [int]$Seconds = 20) {
  $until = (Get-Date).AddSeconds($Seconds)
  while ((Get-Date) -lt $until) {
    if (Test-Health $Port $HostName) { return $true }
    Start-Sleep -Milliseconds 500
  }
  return $false
}
