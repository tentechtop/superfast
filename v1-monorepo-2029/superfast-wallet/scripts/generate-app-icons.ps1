#Requires -Version 7.0
# Rasterize platform sizes from the exact user-supplied artwork; no redesign.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$walletRoot = Split-Path -Parent $PSScriptRoot
$sourcePath = Join-Path $walletRoot 'assets/brand/wallet-icon-source.png'
$source = [System.Drawing.Bitmap]::new($sourcePath)
$background = [System.Drawing.Color]::FromArgb(255, 16, 21, 16)
$androidResources = Join-Path $walletRoot 'android/app/src/main/res'
$iosIcons = Join-Path $walletRoot 'ios/SuperfastWallet/Images.xcassets/AppIcon.appiconset'

function Write-Icon([string]$Path, [int]$Size, [double]$ArtworkFraction = 1, [switch]$Opaque) {
    $format = if ($Opaque) { [System.Drawing.Imaging.PixelFormat]::Format24bppRgb } else { [System.Drawing.Imaging.PixelFormat]::Format32bppArgb }
    $bitmap = [System.Drawing.Bitmap]::new($Size, $Size, $format)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $attributes = [System.Drawing.Imaging.ImageAttributes]::new()
    try {
        $graphics.Clear($(if ($Opaque) { $background } else { [System.Drawing.Color]::Transparent }))
        $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
        $attributes.SetWrapMode([System.Drawing.Drawing2D.WrapMode]::TileFlipXY)
        $extent = [int][Math]::Round($Size * $ArtworkFraction)
        $offset = [int](($Size - $extent) / 2)
        $rectangle = [System.Drawing.Rectangle]::new($offset, $offset, $extent, $extent)
        $graphics.DrawImage($source, $rectangle, 0, 0, $source.Width, $source.Height, [System.Drawing.GraphicsUnit]::Pixel, $attributes)
        $bitmap.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
    } finally {
        $attributes.Dispose()
        $graphics.Dispose()
        $bitmap.Dispose()
    }
}

try {
    if ($source.Width -ne 256 -or $source.Height -ne 256) { throw 'Unexpected original artwork dimensions.' }
    $densities = @(
        @{ Name = 'mdpi'; Legacy = 48; Adaptive = 108 },
        @{ Name = 'hdpi'; Legacy = 72; Adaptive = 162 },
        @{ Name = 'xhdpi'; Legacy = 96; Adaptive = 216 },
        @{ Name = 'xxhdpi'; Legacy = 144; Adaptive = 324 },
        @{ Name = 'xxxhdpi'; Legacy = 192; Adaptive = 432 }
    )
    foreach ($density in $densities) {
        $folder = Join-Path $androidResources ('mipmap-' + $density.Name)
        New-Item -ItemType Directory -Path $folder -Force | Out-Null
        Write-Icon (Join-Path $folder 'ic_launcher.png') $density.Legacy
        Copy-Item -LiteralPath (Join-Path $folder 'ic_launcher.png') -Destination (Join-Path $folder 'ic_launcher_round.png')
        # Android's 108dp adaptive layer reserves the central 72dp for the artwork.
        Write-Icon (Join-Path $folder 'ic_launcher_foreground.png') $density.Adaptive (2.0 / 3.0)
    }
    $images = [System.Collections.Generic.List[object]]::new()
    foreach ($definition in @(
        @{ Idiom = 'iphone'; Points = '20'; Scales = @(2, 3) },
        @{ Idiom = 'iphone'; Points = '29'; Scales = @(2, 3) },
        @{ Idiom = 'iphone'; Points = '40'; Scales = @(2, 3) },
        @{ Idiom = 'iphone'; Points = '60'; Scales = @(2, 3) },
        @{ Idiom = 'ipad'; Points = '20'; Scales = @(1, 2) },
        @{ Idiom = 'ipad'; Points = '29'; Scales = @(1, 2) },
        @{ Idiom = 'ipad'; Points = '40'; Scales = @(1, 2) },
        @{ Idiom = 'ipad'; Points = '76'; Scales = @(1, 2) },
        @{ Idiom = 'ipad'; Points = '83.5'; Scales = @(2) },
        @{ Idiom = 'ios-marketing'; Points = '1024'; Scales = @(1) }
    )) {
        foreach ($scale in $definition.Scales) {
            $size = [int]([double]::Parse($definition.Points, [Globalization.CultureInfo]::InvariantCulture) * $scale)
            $filename = "Icon-$size.png"
            Write-Icon (Join-Path $iosIcons $filename) $size -Opaque
            $images.Add([ordered]@{ filename = $filename; idiom = $definition.Idiom; scale = "${scale}x"; size = "$($definition.Points)x$($definition.Points)" })
        }
    }
    [ordered]@{ images = $images; info = @{ author = 'xcode'; version = 1 } } | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $iosIcons 'Contents.json') -Encoding utf8
    Write-Output 'Generated Android legacy/adaptive and iPhone/iPad/marketing icon assets from the original PNG.'
} finally { $source.Dispose() }
