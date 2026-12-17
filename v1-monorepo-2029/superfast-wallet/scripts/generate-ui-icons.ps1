#Requires -Version 7.0
# One original 24-unit path catalog -> editable SVG + 4x native alpha images.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$taskRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$taskAssets = Join-Path $taskRoot 'packages/wallet-ui/assets/icons'
$taskCatalog = Get-Content (Join-Path $taskAssets 'geometry.json') -Raw | ConvertFrom-Json -AsHashtable
$taskExports = [ordered]@{}
foreach ($taskName in $taskCatalog.Keys | Sort-Object) {
    $taskBitmap = [System.Drawing.Bitmap]::new(96, 96, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $taskGraphics = [System.Drawing.Graphics]::FromImage($taskBitmap)
    $taskPen = [System.Drawing.Pen]::new([System.Drawing.Color]::White, 1.75)
    $taskPen.StartCap = $taskPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $taskPen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
    $taskSvg = [System.Collections.Generic.List[string]]::new()
    try {
        $taskGraphics.Clear([System.Drawing.Color]::Transparent)
        $taskGraphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
        $taskGraphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $taskGraphics.ScaleTransform(4,4)
        foreach ($taskCommands in $taskCatalog[$taskName]) {
            $taskPath = [System.Drawing.Drawing2D.GraphicsPath]::new()
            $taskD = [System.Collections.Generic.List[string]]::new()
            $taskX = $taskY = 0.0
            try {
                foreach ($taskCommand in $taskCommands) {
                    $taskD.Add(($taskCommand -join ' '))
                    switch ($taskCommand[0]) {
                        'M' { $taskPath.StartFigure(); $taskX=[single]$taskCommand[1]; $taskY=[single]$taskCommand[2] }
                        'L' { $taskPath.AddLine([single]$taskX,[single]$taskY,[single]$taskCommand[1],[single]$taskCommand[2]); $taskX=[single]$taskCommand[1]; $taskY=[single]$taskCommand[2] }
                        'C' { $taskPath.AddBezier([single]$taskX,[single]$taskY,[single]$taskCommand[1],[single]$taskCommand[2],[single]$taskCommand[3],[single]$taskCommand[4],[single]$taskCommand[5],[single]$taskCommand[6]); $taskX=[single]$taskCommand[5]; $taskY=[single]$taskCommand[6] }
                        'Z' { $taskPath.CloseFigure() }
                        default { throw 'Unknown path command' }
                    }
                }
                $taskGraphics.DrawPath($taskPen,$taskPath)
                $taskSvg.Add('<path d="' + ($taskD -join ' ') + '"/>')
            } finally { $taskPath.Dispose() }
        }
        $taskBitmap.Save((Join-Path $taskAssets "$taskName.png"),[System.Drawing.Imaging.ImageFormat]::Png)
        $taskXml = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">' + ($taskSvg -join '') + '</svg>'
        [System.IO.File]::WriteAllText((Join-Path $taskAssets "$taskName.svg"),$taskXml + "`n")
        $taskExports[$taskName] = 'data:image/png;base64,' + [Convert]::ToBase64String([System.IO.File]::ReadAllBytes((Join-Path $taskAssets "$taskName.png")))
    } finally { $taskGraphics.Dispose(); $taskPen.Dispose(); $taskBitmap.Dispose() }
}
$taskSource = '// Generated from assets/icons/geometry.json by generate-ui-icons.ps1. Do not edit.' + "`n" + 'export const iconImages = ' + ($taskExports | ConvertTo-Json -Depth 3) + ' as const;' + "`n"
[System.IO.File]::WriteAllText((Join-Path $taskRoot 'packages/wallet-ui/src/iconImages.ts'),$taskSource)
Write-Output "Generated $($taskExports.Count) original UI icons."
