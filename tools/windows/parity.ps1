# Compares the running Windows-native server with another copy of the server (by default the Docker container on 127.0.0.1:8090) request by request, and checks that HSTS follows the configuration.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\windows\parity.ps1 [-Config <file>] [-Port <n>] [-Other http://127.0.0.1:8090] [-NoHstsCheck] [-OnlyDifferences]
#
# For the HSTS check it starts a second, short-lived server from the same release with HSTS flipped on the next
# free port (Port+1 upwards, never 8090), hidden, and stops it afterwards. All requests are read-only
# (see parity.mjs). Prints no configuration values.
param(
  [string]$Config,
  [int]$Port = 0,
  [string]$Other = 'http://127.0.0.1:8090',
  [switch]$NoHstsCheck,
  [switch]$OnlyDifferences
)
. (Join-Path $PSScriptRoot 'common.ps1')

$cfgPath = Resolve-ConfigPath $Config
$cfg = Read-NativeConfig $cfgPath
$p = Get-NativePort $cfg $Port
$node = Get-NodeExe $cfg
$hh = Get-HealthHost $cfg
if (-not (Test-Health $p $hh)) { throw "The native server on port $p is not healthy (start.ps1 first)" }
# After the switch the native server itself is on 8090: comparing it with -Other's default would compare it with itself.
$o = [Uri]$Other
if ($o.Port -eq $p -and ($o.IsLoopback -or $o.Host -eq $hh.Trim('[', ']'))) {
  Write-Host "-Other ($Other) is the native server itself (port $p): pass -Other with the address of the copy to compare with."
  exit 2
}

$parityArgs = @((Join-Path $PSScriptRoot 'parity.mjs'), '--a', "http://${hh}:$p", '--b', $Other, '--label-a', "native :$p", '--label-b', $Other)
if ($OnlyDifferences) { $parityArgs += '--only-differences' }
$state = Get-State $p
$release = if ($state) { $state.release } else { Get-Pointer 'current' }
$parityArgs += @('--assets-dir', (Join-Path $script:ReleasesDir "$release\dist\assets"))

$extra = $null
$saved = @{}
try {
  if (-not $NoHstsCheck) {
    $flipPort = $p + 1
    while ($flipPort -in @(8090, 8096, 8097, 5055, 2019) -or (Test-PortListening $flipPort)) { $flipPort++ }
    $hstsOn = $true
    if ($cfg.ContainsKey('HSTS') -and $cfg['HSTS'] -and $cfg['HSTS'] -notmatch '^(1|true|yes|on)$') { $hstsOn = $false }
    # The extra instance gets the same settings through its environment (process scope only, restored below).
    $keys = 'JELLYFIN_URL', 'SEERR_URL', 'SERVER_NAME', 'TRUST_PROXY', 'CSP_EXTRA_ORIGINS', 'MAX_BODY_MB', 'SEERR_TIMEOUT_SECONDS', 'ACCESS_LOG', 'PORT', 'HOST', 'HSTS', 'DIST_DIR', 'NODE_ENV'
    foreach ($k in $keys) { $saved[$k] = [Environment]::GetEnvironmentVariable($k, 'Process') }
    foreach ($k in $keys) { [Environment]::SetEnvironmentVariable($k, $null, 'Process') }
    foreach ($k in $keys) { if ($cfg.ContainsKey($k) -and $cfg[$k]) { [Environment]::SetEnvironmentVariable($k, $cfg[$k], 'Process') } }
    $env:PORT = "$flipPort"
    $env:HOST = '127.0.0.1'
    $env:HSTS = $(if ($hstsOn) { 'false' } else { 'true' })
    $env:DIST_DIR = Join-Path $script:ReleasesDir "$release\dist"
    $env:NODE_ENV = 'production'
    $extra = Start-Process -FilePath $node -ArgumentList "`"$(Join-Path $script:ReleasesDir "$release\server.js")`"" -WindowStyle Hidden -PassThru
    if (-not (Wait-Health $flipPort '127.0.0.1' 15)) { throw "The extra HSTS instance did not start on port $flipPort" }
    $parityArgs += @('--hsts-flipped', "http://127.0.0.1:$flipPort")
  }
  & $node @parityArgs
  $code = $LASTEXITCODE
} finally {
  foreach ($k in $saved.Keys) { [Environment]::SetEnvironmentVariable($k, $saved[$k], 'Process') }
  if ($extra -and -not $extra.HasExited) { Stop-Process -Id $extra.Id -Force }
}
exit $code
