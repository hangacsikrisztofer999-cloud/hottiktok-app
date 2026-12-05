Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$src = Join-Path $PSScriptRoot "icon-source.jpg"
$outDir = Join-Path $root "sites-build\public\icons"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

function Save-Resized($source, $path, $size) {
  $img = [System.Drawing.Image]::FromFile($source)
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.DrawImage($img, 0, 0, $size, $size)
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose(); $img.Dispose()
}

Save-Resized $src (Join-Path $outDir "icon-192.png") 192
Save-Resized $src (Join-Path $outDir "icon-512.png") 512
Save-Resized $src (Join-Path $outDir "icon-512-maskable.png") 512
Save-Resized $src (Join-Path $outDir "apple-touch-icon.png") 180
Save-Resized $src (Join-Path $outDir "favicon.png") 64

Write-Output "icons done"
Get-ChildItem $outDir | Select-Object Name, Length | Format-Table -AutoSize
