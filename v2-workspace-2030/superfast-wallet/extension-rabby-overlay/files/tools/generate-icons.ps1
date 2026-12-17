$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$iconRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../_raw/images'))
foreach ($size in @(16,19,32,38,48,64,128,512)) {
  $bitmap = [Drawing.Bitmap]::new($size,$size)
  $graphics = [Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = [Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.Clear([Drawing.ColorTranslator]::FromHtml('#0e1728'))
  $pen = [Drawing.Pen]::new([Drawing.ColorTranslator]::FromHtml('#4cf5b0'), [single]($size*7/64))
  $pen.StartCap = $pen.EndCap = [Drawing.Drawing2D.LineCap]::Round
  $pen.LineJoin = [Drawing.Drawing2D.LineJoin]::Round
  $points = [Drawing.PointF[]]@(
    [Drawing.PointF]::new($size*46/64,$size*18/64),[Drawing.PointF]::new($size*25/64,$size*18/64),
    [Drawing.PointF]::new($size*17/64,$size*31/64),[Drawing.PointF]::new($size*44/64,$size*31/64),
    [Drawing.PointF]::new($size*36/64,$size*46/64),[Drawing.PointF]::new($size*16/64,$size*46/64))
  $graphics.DrawLines($pen,$points)
  $bitmap.Save((Join-Path $iconRoot "icon-$size.png"),[Drawing.Imaging.ImageFormat]::Png)
  if ($size -in @(16,19,32,48,128)) {
    # Preserve a distinct locked state rather than reusing the unlocked icon.
    $badgeBrush = [Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml('#0e1728'))
    $lockBrush = [Drawing.SolidBrush]::new([Drawing.Color]::White)
    $lockPen = [Drawing.Pen]::new([Drawing.Color]::White,[single]($size*2.5/64))
    $graphics.FillEllipse($badgeBrush,[single]($size*.5),[single]($size*.5),[single]($size*.5),[single]($size*.5))
    $graphics.DrawArc($lockPen,[single]($size*.66),[single]($size*.58),[single]($size*.18),[single]($size*.22),180,180)
    $graphics.FillRectangle($lockBrush,[single]($size*.61),[single]($size*.72),[single]($size*.28),[single]($size*.2))
    $bitmap.Save((Join-Path $iconRoot "icon-lock-$size.png"),[Drawing.Imaging.ImageFormat]::Png)
    $lockPen.Dispose(); $lockBrush.Dispose(); $badgeBrush.Dispose()
  }
  $pen.Dispose(); $graphics.Dispose(); $bitmap.Dispose()
}
foreach ($name in @('favicon-latest.png','rabby-site-logo.png')) {
  Copy-Item -LiteralPath (Join-Path $iconRoot 'icon-128.png') -Destination (Join-Path $iconRoot $name)
}
Copy-Item -LiteralPath (Join-Path $iconRoot 'icon-128.png') -Destination (Join-Path $PSScriptRoot '../src/ui/assets/rabby-chain-logo.png')
