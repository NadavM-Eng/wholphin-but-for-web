# Builds a test release for before/after measurements: a git commit, optionally with patch files applied, into the perf engineer's own native home (never dev\native), the same way tools\windows\build-release.ps1 builds a live release.
#
#   $env:WW_NATIVE_HOME = '<repo>\shots\out\perf\native-home'
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\perf\build-variant.ps1 -Name <folder name> [-Ref HEAD] [-Patch a.diff,b.diff]
#
# Start it afterwards with tools\windows\start.ps1 -Config $env:WW_NATIVE_HOME\perf.env -Release <name>.
param(
  [Parameter(Mandatory)] [string]$Name,
  [string]$Ref = 'HEAD',
  [string[]]$Patch = @()
)
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
if (-not $env:WW_NATIVE_HOME) { throw 'Set WW_NATIVE_HOME to the perf native home (shots\out\perf\native-home); this script never builds into dev\native' }
$home2 = [IO.Path]::GetFullPath($env:WW_NATIVE_HOME).TrimEnd('\')
if ($home2 -like "*\dev\native") { throw 'WW_NATIVE_HOME points at the live site''s folder' }
$target = Join-Path $home2 "releases\$Name"
if (Test-Path -LiteralPath $target) { throw "$target exists already" }
$work = Join-Path $home2 "work\$Name-$([guid]::NewGuid().ToString('N').Substring(0, 8))"
$src = Join-Path $work 'src'
New-Item -ItemType Directory -Force -Path $src | Out-Null

function Invoke-Quiet([string]$File, [string[]]$Arguments, [string]$WorkDir, [string]$What) {
  $p = Start-Process -FilePath $File -ArgumentList $Arguments -WorkingDirectory $WorkDir -NoNewWindow -PassThru
  $null = $p.Handle
  try { $p.PriorityClass = 'BelowNormal' } catch { }
  $p.WaitForExit()
  if ($p.ExitCode -ne 0) { throw "$What failed (exit $($p.ExitCode))" }
}

$commit = (& git -C $repo rev-parse --verify "$Ref^{commit}").Trim()
$tar = Join-Path $work 'source.tar'
& git -C $repo archive --format=tar -o $tar $commit
& tar.exe -xf $tar -C $src
Remove-Item -LiteralPath $tar
# the work folder sits inside this repository: stop git from finding it, so a patch applies to the export, not the checkout
$env:GIT_CEILING_DIRECTORIES = $work
foreach ($p in $Patch) {
  $full = (Resolve-Path $p).Path
  & git -C $src apply $full
  if ($LASTEXITCODE -ne 0) { throw "patch $p does not apply to $commit" }
}
# like the live build: no .env files, no VITE_/DEV_ variables
foreach ($k in @(Get-ChildItem Env: | Where-Object { $_.Name -like 'VITE_*' -or $_.Name -like 'DEV_*' -or $_.Name -eq 'NODE_ENV' })) { Remove-Item "Env:$($k.Name)" }
$env:WW_VITE_CACHE = Join-Path $work 'vite-cache'
$node = (Get-Command node.exe).Source
$vite = Join-Path $repo 'node_modules\vite\bin\vite.js'
Invoke-Quiet $node @("`"$vite`"", 'build') $src 'vite build'
Invoke-Quiet $node @("`"$vite`"", 'build', '--config', 'server/vite.config.ts') $src 'server bundle'
New-Item -ItemType Directory -Force -Path $target | Out-Null
Copy-Item -LiteralPath (Join-Path $src 'dist') -Destination (Join-Path $target 'dist') -Recurse
Copy-Item -LiteralPath (Join-Path $src 'dist-server\index.js') -Destination (Join-Path $target 'server.js')
foreach ($f in 'LICENSE', 'LICENSE-EXCEPTION.md', 'THIRD-PARTY-NOTICES.md') { if (Test-Path -LiteralPath (Join-Path $src $f)) { Copy-Item -LiteralPath (Join-Path $src $f) -Destination $target } }
$meta = [ordered]@{ name = $Name; commit = $commit; dirty = [bool]$Patch.Count; patches = @($Patch | ForEach-Object { Split-Path $_ -Leaf }); builtAt = (Get-Date).ToString('o'); builtWithNode = (& $node --version) }
[IO.File]::WriteAllText((Join-Path $target 'release.json'), ($meta | ConvertTo-Json))
Remove-Item -LiteralPath $work -Recurse -Force
Write-Host "Built $Name from $($commit.Substring(0, 7))$(if ($Patch.Count) { ' + ' + ($Patch -join ', ') }) into $target"
