# Builds the Windows tray app WholphinWeb.exe (tools\windows\launcher\) into dev\native\bin\, with the app's icon, using the C# compiler of the .NET Framework that ships with Windows (nothing is downloaded).
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\windows\package.ps1
#
# The exe shows "Wholphin Web" in Task Manager and an icon by the clock, and runs the supervisor copy in the same
# folder (supervise.mjs, copied here too) as its child; it runs whichever release dev\native\current names when it
# starts the supervisor, so build-release.ps1, update.ps1 and rollback.ps1 work as before. The exe is not a release:
# it is built from the working tree and does not change with a release. A running exe is not replaced in place: the
# new one is put next to it and takes over at its next start (Quit and start it again, or sign in again).
# Then: install-autostart.ps1 -Launcher App (start at sign-in), or run the exe by hand (it starts the server).
param()
. (Join-Path $PSScriptRoot 'common.ps1')

$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $csc)) { $csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe' }
if (-not (Test-Path -LiteralPath $csc)) { throw 'The C# compiler of the .NET Framework 4 (csc.exe) was not found under %WINDIR%\Microsoft.NET' }
$fx = Split-Path -Parent $csc
$src = Join-Path $PSScriptRoot 'launcher'
$png = Join-Path $script:RepoRoot 'public\icons\icon-512.png'

Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

public static class WholphinIcoWriter
{
    // An .ico with 32-bit images of each size (256 as PNG, the rest as DIBs so every Windows API and .NET can read them).
    public static void Write(string pngPath, string icoPath, int[] sizes)
    {
        var images = new List<byte[]>();
        using (var src = Image.FromFile(pngPath))
        {
            foreach (int s in sizes)
            {
                using (var bmp = new Bitmap(s, s, PixelFormat.Format32bppArgb))
                {
                    using (var g = Graphics.FromImage(bmp))
                    {
                        g.Clear(Color.Transparent);
                        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                        g.CompositingQuality = CompositingQuality.HighQuality;
                        g.SmoothingMode = SmoothingMode.HighQuality;
                        using (var attr = new ImageAttributes())
                        {
                            attr.SetWrapMode(WrapMode.TileFlipXY);
                            g.DrawImage(src, new Rectangle(0, 0, s, s), 0, 0, src.Width, src.Height, GraphicsUnit.Pixel, attr);
                        }
                    }
                    if (s >= 256)
                    {
                        using (var ms = new MemoryStream()) { bmp.Save(ms, ImageFormat.Png); images.Add(ms.ToArray()); }
                    }
                    else images.Add(Dib(bmp));
                }
            }
        }
        using (var fs = File.Create(icoPath))
        using (var w = new BinaryWriter(fs))
        {
            w.Write((short)0); w.Write((short)1); w.Write((short)sizes.Length);
            int offset = 6 + 16 * sizes.Length;
            for (int i = 0; i < sizes.Length; i++)
            {
                int s = sizes[i];
                w.Write((byte)(s >= 256 ? 0 : s)); w.Write((byte)(s >= 256 ? 0 : s));
                w.Write((byte)0); w.Write((byte)0); w.Write((short)1); w.Write((short)32);
                w.Write(images[i].Length); w.Write(offset);
                offset += images[i].Length;
            }
            foreach (var img in images) w.Write(img);
        }
    }

    static byte[] Dib(Bitmap bmp)
    {
        int s = bmp.Width;
        var px = new byte[s * s * 4];
        var data = bmp.LockBits(new Rectangle(0, 0, s, s), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
        try { for (int y = 0; y < s; y++) Marshal.Copy(IntPtr.Add(data.Scan0, y * data.Stride), px, y * s * 4, s * 4); }
        finally { bmp.UnlockBits(data); }
        int maskRow = ((s + 31) / 32) * 4;
        using (var ms = new MemoryStream())
        using (var w = new BinaryWriter(ms))
        {
            w.Write(40); w.Write(s); w.Write(s * 2); w.Write((short)1); w.Write((short)32);
            w.Write(0); w.Write(s * s * 4 + maskRow * s); w.Write(0); w.Write(0); w.Write(0); w.Write(0);
            for (int y = s - 1; y >= 0; y--) w.Write(px, y * s * 4, s * 4);
            for (int y = s - 1; y >= 0; y--)
            {
                var row = new byte[maskRow];
                for (int x = 0; x < s; x++) if (px[(y * s + x) * 4 + 3] == 0) row[x / 8] |= (byte)(0x80 >> (x % 8));
                w.Write(row);
            }
            w.Flush();
            return ms.ToArray();
        }
    }
}
'@

$version = (Get-Content -LiteralPath (Join-Path $script:RepoRoot 'package.json') -Raw | ConvertFrom-Json).version
$numeric = (($version -split '[^0-9]+' | Where-Object { $_ } | Select-Object -First 3) + @('0', '0', '0') | Select-Object -First 3) -join '.'
$commit = (& git -C $script:RepoRoot rev-parse --short HEAD) | Select-Object -First 1
$dirty = [bool](& git -C $script:RepoRoot status --porcelain --untracked-files=no -- tools/windows/launcher)

$work = Join-Path $script:NativeDir "work\package-$([guid]::NewGuid().ToString('N').Substring(0, 8))"
New-Item -ItemType Directory -Force -Path $work | Out-Null
try {
  $ico = Join-Path $work 'WholphinWeb.ico'
  [WholphinIcoWriter]::Write($png, $ico, [int[]]@(16, 20, 24, 32, 40, 48, 64, 256))

  $info = Join-Path $work 'AssemblyInfo.cs'
  $informational = "$version+$commit$(if ($dirty) { '.dirty' })"
  [IO.File]::WriteAllText($info, @"
// Version resource of WholphinWeb.exe, written by tools/windows/package.ps1.
using System.Reflection;
[assembly: AssemblyTitle("Wholphin Web")]
[assembly: AssemblyProduct("Wholphin Web")]
[assembly: AssemblyDescription("Wholphin Web server for Windows (tray app)")]
[assembly: AssemblyCompany("Wholphin Web")]
[assembly: AssemblyCopyright("GPL-2.0-only")]
[assembly: AssemblyVersion("$numeric.0")]
[assembly: AssemblyFileVersion("$numeric.0")]
[assembly: AssemblyInformationalVersion("$informational")]
"@)

  $out = Join-Path $work 'WholphinWeb.exe'
  $sources = @(Get-ChildItem -LiteralPath $src -Filter '*.cs' | ForEach-Object { $_.FullName }) + $info
  $cscArgs = @('/nologo', '/target:winexe', '/optimize+', '/platform:anycpu', '/codepage:65001', '/warn:4',
    "/out:$out", "/win32icon:$ico", "/win32manifest:$(Join-Path $src 'app.manifest')", "/resource:$ico,WholphinWeb.app.ico")
  foreach ($r in 'System.dll', 'System.Core.dll', 'System.Drawing.dll', 'System.Windows.Forms.dll', 'System.Web.Extensions.dll') { $cscArgs += "/reference:$(Join-Path $fx $r)" }
  $cscArgs += $sources
  Write-Host "Compiling WholphinWeb.exe ($informational) with $csc"
  $eap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try { $msgs = & $csc @cscArgs 2>&1 | ForEach-Object { "$_" } } finally { $ErrorActionPreference = $eap }
  # The .NET Framework compiler always notes that it only knows C# 5; that note is not a problem.
  $msgs | Where-Object { $_ -and $_ -notmatch 'only supports language versions up to C# 5|go\.microsoft\.com/fwlink/\?LinkID=533240|^\s*$|This compiler is provided as part of' } | ForEach-Object { Write-Host "  $_" }
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $out)) { throw "csc failed (exit $LASTEXITCODE)" }

  Install-SupervisorCopy
  $dest = $script:TrayExe
  if ((Test-Path -LiteralPath $dest) -and (Get-FileHash -LiteralPath $dest).Hash -eq (Get-FileHash -LiteralPath $out).Hash) {
    Write-Host "Unchanged: $dest"
  } else {
    $tmp = "$dest.$PID.tmp"
    Copy-Item -LiteralPath $out -Destination $tmp -Force
    if (Test-Path -LiteralPath $dest) {
      # A running exe cannot be overwritten or deleted, but it can be renamed: move the old one aside, put the new one
      # in its place, and delete the old one when nothing runs it. A running tray app keeps its code until its next start.
      $aside = "$dest.old-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
      [IO.File]::Move($dest, $aside)
      [IO.File]::Move($tmp, $dest)
      try { Remove-Item -LiteralPath $aside -ErrorAction Stop }
      catch { Write-Host "The old WholphinWeb.exe is still running and was moved aside ($([IO.Path]::GetFileName($aside))); the tray app uses the new one from its next start." }
    } else {
      [IO.File]::Move($tmp, $dest)
    }
    Write-Host "Built $dest"
  }
  # Copies moved aside by earlier runs (and backups an older version of this script left), once nothing runs them.
  Get-ChildItem -LiteralPath $script:BinDir -ErrorAction SilentlyContinue | Where-Object { $_.Name -like 'WholphinWeb.exe.old-*' -or $_.Name -like 'WholphinWeb.exe~RF*.TMP' } | ForEach-Object { Remove-Item -LiteralPath $_.FullName -ErrorAction SilentlyContinue }
} finally {
  if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force }
  $workRoot = Join-Path $script:NativeDir 'work'
  if ((Test-Path -LiteralPath $workRoot) -and -not (Get-ChildItem -LiteralPath $workRoot -Force)) { Remove-Item -LiteralPath $workRoot }
}
Write-Host 'Start it: run the exe (it starts the server of the configured port), or install-autostart.ps1 -Launcher App for sign-in.'
