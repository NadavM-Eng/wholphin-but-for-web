# Samples a process tree about once a second into a CSV (CPU, memory, handles, GPU engines) until <Out>.stop appears.
#   powershell -NoProfile -File tools\perf\sample.ps1 -RootPid <pid> -Out <file.csv> [-IntervalMs 1000] [-NoTree]
# Columns: t (s since start), procs, cpu_cores (CPU time per wall second: 1.0 = one full logical core busy),
# ws_mb (working set), priv_mb (private bytes), handles, gpu_3d / gpu_vdec / gpu_copy / gpu_vproc / gpu_other
# (Windows "GPU Engine" utilisation %, the same numbers as Task Manager's GPU column, summed over the tree's processes
# per engine type), gpu_ded_mb (dedicated GPU memory of the tree).
param(
  [Parameter(Mandatory)] [int]$RootPid,
  [Parameter(Mandatory)] [string]$Out,
  [int]$IntervalMs = 1000,
  [switch]$NoTree
)
$ErrorActionPreference = 'SilentlyContinue'
try { (Get-Process -Id $PID).PriorityClass = 'BelowNormal' } catch { }

function Get-Tree([int]$Root) {
  if ($NoTree) { return @($Root) }
  $all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId
  $kids = @{}
  foreach ($p in $all) { $k = [int]$p.ParentProcessId; if (-not $kids.ContainsKey($k)) { $kids[$k] = New-Object System.Collections.ArrayList }; [void]$kids[$k].Add([int]$p.ProcessId) }
  $seen = New-Object System.Collections.Generic.HashSet[int]
  [void]$seen.Add($Root)
  $q = New-Object System.Collections.Queue
  $q.Enqueue($Root)
  while ($q.Count) { $x = $q.Dequeue(); if ($kids.ContainsKey($x)) { foreach ($c in $kids[$x]) { if ($seen.Add($c)) { $q.Enqueue($c) } } } }
  return @($seen)
}

"t,procs,cpu_cores,ws_mb,priv_mb,handles,gpu_3d,gpu_vdec,gpu_copy,gpu_vproc,gpu_other,gpu_ded_mb" | Set-Content -LiteralPath $Out -Encoding ascii
$stop = "$Out.stop"
Remove-Item -LiteralPath $stop -ErrorAction SilentlyContinue
$start = [DateTime]::UtcNow
$prevCpu = @{}
$prevT = $start
$tree = Get-Tree $RootPid
$lastTree = $start
while (-not (Test-Path -LiteralPath $stop)) {
  if (([DateTime]::UtcNow - $lastTree).TotalSeconds -ge 4) { $tree = Get-Tree $RootPid; $lastTree = [DateTime]::UtcNow }
  if (-not (Get-Process -Id $RootPid)) { break }
  # GPU counters are rates: Get-Counter itself takes about one second, which is also the sampling clock.
  $paths = @()
  foreach ($p in $tree) { $paths += "\GPU Engine(pid_$($p)_*)\Utilization Percentage"; $paths += "\GPU Process Memory(pid_$($p)_*)\Dedicated Usage" }
  $g = @{ '3d' = 0.0; 'videodecode' = 0.0; 'copy' = 0.0; 'videoprocessing' = 0.0; 'other' = 0.0 }
  $ded = 0.0
  $sw = [Diagnostics.Stopwatch]::StartNew()
  $cs = (Get-Counter -Counter $paths -SampleInterval 1 -MaxSamples 1).CounterSamples
  foreach ($s in $cs) {
    if ($s.Path -like '*gpu process memory*') { $ded += $s.CookedValue; continue }
    if ($s.InstanceName -match 'engtype_(.+)$') {
      $e = $Matches[1].ToLowerInvariant()
      if ($g.ContainsKey($e)) { $g[$e] += $s.CookedValue } else { $g['other'] += $s.CookedValue }
    }
  }
  if ($sw.ElapsedMilliseconds -lt $IntervalMs) { Start-Sleep -Milliseconds ($IntervalMs - $sw.ElapsedMilliseconds) }
  $now = [DateTime]::UtcNow
  $procs = Get-Process -Id $tree
  $cpu = 0.0; $ws = 0.0; $pb = 0.0; $h = 0
  $cur = @{}
  foreach ($p in $procs) {
    $tt = $p.TotalProcessorTime.TotalSeconds
    $cur[$p.Id] = $tt
    if ($prevCpu.ContainsKey($p.Id)) { $cpu += ($tt - $prevCpu[$p.Id]) }
    $ws += $p.WorkingSet64; $pb += $p.PrivateMemorySize64; $h += $p.HandleCount
  }
  $dt = ($now - $prevT).TotalSeconds
  $prevCpu = $cur; $prevT = $now
  $t = [math]::Round(($now - $start).TotalSeconds, 2)
  $vals = [object[]]@($t, @($procs).Count, ($(if ($dt -gt 0) { $cpu / $dt } else { 0 })), ($ws / 1MB), ($pb / 1MB), $h, $g['3d'], $g['videodecode'], $g['copy'], $g['videoprocessing'], $g['other'], ($ded / 1MB))
  $line = [string]::Format([Globalization.CultureInfo]::InvariantCulture, '{0},{1},{2:F3},{3:F1},{4:F1},{5},{6:F2},{7:F2},{8:F2},{9:F2},{10:F2},{11:F1}', $vals)
  [IO.File]::AppendAllText($Out, $line + "`r`n")
}
Remove-Item -LiteralPath $stop -ErrorAction SilentlyContinue
