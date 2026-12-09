# Builds a self-contained release of the production server (the app's dist/ plus the one-file server) from a git commit into dev/native/releases/<commit>/.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\windows\build-release.ps1 [-Ref <commit>] [-AllowDirty] [-Activate]
#
# The source is exported from git (git archive) into a scratch folder, so uncommitted edits, a branch switch or a
# build in the working tree never leak into a release, and a release never depends on the working tree afterwards.
# -AllowDirty builds the working tree's tracked files as they are now instead (git stash create; nothing is stashed),
# named <commit>-dirty-<time>. The build itself is the Dockerfile's: `vite build`, then `npm run serve:build`.
# It uses this checkout's node_modules, so the commit's package-lock.json must match what npm installed
# (node_modules\.package-lock.json), and the working tree's vendor/ must equal the commit's.
# Releases are never deleted here; the list with sizes is printed at the end. The first release built becomes current;
# later ones become current only with -Activate, which moves the pointers but does not restart a running server
# (update.ps1 does that, with a health check and rollback to the release that was running).
param(
  [string]$Ref = 'HEAD',
  [switch]$AllowDirty,
  [switch]$Activate
)
. (Join-Path $PSScriptRoot 'common.ps1')

function Invoke-Git {
  $out = & git -C $script:RepoRoot @args
  if ($LASTEXITCODE -ne 0) { throw "git $($args -join ' ') failed" }
  return $out
}

function Invoke-Quiet([string]$File, [string[]]$Arguments, [string]$WorkDir, [string]$What) {
  # BelowNormal priority: the machine is in use while this runs. Same console, no new window.
  $p = Start-Process -FilePath $File -ArgumentList $Arguments -WorkingDirectory $WorkDir -NoNewWindow -PassThru
  $null = $p.Handle
  try { $p.PriorityClass = 'BelowNormal' } catch { }
  $p.WaitForExit()
  if ($p.ExitCode -ne 0) { throw "$What failed (exit $($p.ExitCode))" }
}

$commit = (Invoke-Git rev-parse --verify "$Ref^{commit}") | Select-Object -First 1
$short = (Invoke-Git rev-parse --short $commit) | Select-Object -First 1
$treeish = $commit
$dirty = $false
$name = $short
if ($AllowDirty) {
  if ($Ref -ne 'HEAD') { throw '-AllowDirty builds the working tree; it cannot be combined with -Ref' }
  $changes = Invoke-Git status --porcelain --untracked-files=no
  if ($changes) {
    $stash = (Invoke-Git stash create) | Select-Object -First 1
    if ($stash) {
      $treeish = $stash
      $dirty = $true
      $name = "$short-dirty-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
    }
  }
} elseif ($Ref -eq 'HEAD' -and (Invoke-Git status --porcelain --untracked-files=no)) {
  Write-Host "Note: the working tree has uncommitted changes; they are NOT in this release (it is built from $short)."
}

# Pointers only: a running server is switched by update.ps1, which also checks health and rolls back.
function Set-CurrentRelease([string]$Name) {
  $old = Get-Pointer 'current'
  if ($old -eq $Name) { return }
  if ($old) { Set-Pointer 'previous' $old }
  Set-Pointer 'current' $Name
  Write-Host "Current release: $Name (previous: $(if ($old) { $old } else { 'none' })). A running server keeps its release until update.ps1 or a restart."
}

$target = Join-Path $script:ReleasesDir $name
if (Test-Path -LiteralPath $target) {
  if (Test-Release $name) {
    Write-Host "Release $name already exists; nothing to build."
    if ($Activate -or -not (Get-Pointer 'current')) { Set-CurrentRelease $name }
    exit 0
  }
  throw "Folder $target exists but is not a complete release; move it away first (releases are never deleted by these scripts)."
}

$installedLock = Join-Path $script:RepoRoot 'node_modules\.package-lock.json'
if (-not (Test-Path -LiteralPath (Join-Path $script:RepoRoot 'node_modules\vite\bin\vite.js')) -or -not (Test-Path -LiteralPath $installedLock)) { throw 'node_modules is missing: run npm ci in the repository first' }
# vendor/ reaches the build through a link in node_modules to the working tree's vendor/: it must equal the commit's.
& git -C $script:RepoRoot diff --quiet $treeish -- vendor
$vendorDiffers = ($LASTEXITCODE -ne 0) -or [bool](Invoke-Git status --porcelain --untracked-files=all -- vendor)
if ($vendorDiffers) { throw "vendor/ in the working tree differs from $name; check out that commit's vendor/ (or build the checked-out commit)" }

$workRoot = Join-Path $script:NativeDir 'work'
if (Test-Path -LiteralPath $workRoot) {
  foreach ($w in Get-ChildItem -LiteralPath $workRoot -Directory) {
    $mb = (Get-ChildItem -LiteralPath $w.FullName -Recurse -File -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum / 1MB
    Write-Host ("Note: dev\native\work\{0} ({1:N1} MB) is left over from another build (still running, or killed); delete it by hand when no build runs." -f $w.Name, $mb)
  }
}
$work = Join-Path $workRoot "$name-$([guid]::NewGuid().ToString('N').Substring(0, 8))"
$src = Join-Path $work 'src'
$stage = Join-Path $work 'release'
New-Item -ItemType Directory -Force -Path $src, $stage | Out-Null

$saved = @{}
foreach ($k in @(Get-ChildItem Env: | Where-Object { $_.Name -like 'VITE_*' -or $_.Name -like 'DEV_*' -or $_.Name -in @('NODE_ENV', 'WW_VITE_CACHE') })) { $saved[$k.Name] = $k.Value }
try {
  Write-Host "Exporting $name from git..."
  $tar = Join-Path $work 'source.tar'
  Invoke-Git archive --format=tar -o $tar $treeish | Out-Null
  & tar.exe -xf $tar -C $src
  if ($LASTEXITCODE -ne 0) { throw 'extracting the source failed' }
  Remove-Item -LiteralPath $tar

  $lockHash = (Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $src 'package-lock.json')).Hash
  # Against what npm actually installed (node_modules\.package-lock.json), not the checkout's package-lock.json.
  $problems = & (Get-NodeForScripts) $script:NativeCli check-lock (Join-Path $src 'package-lock.json') $installedLock
  if ($LASTEXITCODE -ne 0) {
    throw "node_modules does not match the lockfile of ${name}: run npm ci (for that commit) first.`n  $($problems -join "`n  ")"
  }

  # The Docker build has no .env files and no VITE_/DEV_ variables: neither does this one.
  foreach ($k in $saved.Keys) { Remove-Item "Env:$k" }
  $env:WW_VITE_CACHE = Join-Path $work 'vite-cache'
  # The export has no .git: the app learns which release it is from these (vite.config.ts buildInfo).
  $env:WW_BUILD_COMMIT = $(if ($dirty) { "$short-dirty" } else { $short })
  $env:WW_BUILD_DATE = (Get-Date).ToString('yyyy-MM-dd')

  $node = (Get-Command node.exe).Source
  $vite = Join-Path $script:RepoRoot 'node_modules\vite\bin\vite.js'
  Write-Host 'Building the app (vite build)...'
  Invoke-Quiet $node @("`"$vite`"", 'build') $src 'vite build'
  Write-Host 'Bundling the server (serve:build)...'
  Invoke-Quiet $node @("`"$vite`"", 'build', '--config', 'server/vite.config.ts') $src 'server bundle'

  Copy-Item -LiteralPath (Join-Path $src 'dist') -Destination (Join-Path $stage 'dist') -Recurse
  Copy-Item -LiteralPath (Join-Path $src 'dist-server\index.js') -Destination (Join-Path $stage 'server.js')
  foreach ($f in 'LICENSE', 'LICENSE-EXCEPTION.md', 'THIRD-PARTY-NOTICES.md') {
    if (Test-Path -LiteralPath (Join-Path $src $f)) { Copy-Item -LiteralPath (Join-Path $src $f) -Destination $stage }
  }
  $bytes = (Get-ChildItem -LiteralPath $stage -Recurse -File | Measure-Object -Property Length -Sum).Sum
  $meta = [ordered]@{
    name           = $name
    commit         = $commit
    dirty          = $dirty
    sourceTree     = $(if ($dirty) { $treeish } else { $commit })
    builtAt        = (Get-Date).ToString('o')
    builtWithNode  = (& $node --version)
    lockfileSha256 = $lockHash
    sizeBytes      = $bytes
  }
  [IO.File]::WriteAllText((Join-Path $stage 'release.json'), ($meta | ConvertTo-Json))

  New-Item -ItemType Directory -Force -Path $script:ReleasesDir | Out-Null
  # Directory.Move fails if another build created the same release meanwhile (Move-Item would nest one inside it).
  if (Test-Path -LiteralPath $target) { throw "$target appeared during the build (another build of the same commit?)" }
  [IO.Directory]::Move($stage, $target)
} finally {
  foreach ($k in $saved.Keys) { Set-Item "Env:$k" $saved[$k] }
  if (-not $saved.ContainsKey('WW_VITE_CACHE')) { Remove-Item Env:WW_VITE_CACHE -ErrorAction SilentlyContinue }
  Remove-Item Env:WW_BUILD_COMMIT, Env:WW_BUILD_DATE -ErrorAction SilentlyContinue
  if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force }
  if ((Test-Path -LiteralPath $workRoot) -and -not (Get-ChildItem -LiteralPath $workRoot -Force)) { Remove-Item -LiteralPath $workRoot }
}

Write-Host ("Built release {0} ({1:N1} MB) in {2}" -f $name, ($bytes / 1MB), $target)
if ($Activate -or -not (Get-Pointer 'current')) {
  if ($dirty) { Write-Host 'Warning: this release is DIRTY (built from uncommitted files).' }
  Set-CurrentRelease $name
}
$all = @(Get-Releases)
Write-Host ''
Write-Host ("Releases kept: {0}, {1:N1} MB in all (none is deleted automatically). Current: {2}" -f $all.Count, (($all | Measure-Object -Property SizeMB -Sum).Sum), (Get-Pointer 'current'))
