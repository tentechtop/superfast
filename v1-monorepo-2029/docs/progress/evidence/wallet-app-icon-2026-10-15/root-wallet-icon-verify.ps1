$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$taskDir = 'docs/progress/evidence/wallet-app-icon-2026-10-15'
$taskStart = Get-Content -LiteralPath "$taskDir/start.json" -Raw | ConvertFrom-Json
$taskSource = $taskStart.source.path
if ((Get-FileHash -LiteralPath $taskSource -Algorithm SHA256).Hash.ToLowerInvariant() -ne $taskStart.source.sha256) { throw 'Original source bytes changed.' }
$taskRows = [Collections.Generic.List[object]]::new()
function Check-Png([string]$Path, [int]$Size, [bool]$Opaque) {
    $image = [Drawing.Bitmap]::new((Join-Path (Get-Location).Path $Path))
    try {
        if ($image.Width -ne $Size -or $image.Height -ne $Size) { throw "Incorrect size: $Path" }
        if ($Opaque -and $image.PixelFormat -ne [Drawing.Imaging.PixelFormat]::Format24bppRgb) { throw "iOS icon has alpha: $Path" }
        $taskRows.Add([ordered]@{ path = $Path; width = $image.Width; height = $image.Height; pixelFormat = $image.PixelFormat.ToString(); sha256 = (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant() })
    } finally { $image.Dispose() }
}
foreach ($density in @(@('mdpi',48,108),@('hdpi',72,162),@('xhdpi',96,216),@('xxhdpi',144,324),@('xxxhdpi',192,432))) {
    $base = "superfast-wallet/android/app/src/main/res/mipmap-$($density[0])"
    Check-Png "$base/ic_launcher.png" $density[1] $false
    Check-Png "$base/ic_launcher_round.png" $density[1] $false
    Check-Png "$base/ic_launcher_foreground.png" $density[2] $false
    if ((Get-FileHash "$base/ic_launcher.png").Hash -ne (Get-FileHash "$base/ic_launcher_round.png").Hash) { throw 'Legacy/round mismatch.' }
}
$taskContents = Get-Content 'superfast-wallet/ios/SuperfastWallet/Images.xcassets/AppIcon.appiconset/Contents.json' -Raw | ConvertFrom-Json
if ($taskContents.images.Count -ne 18) { throw 'iPhone/iPad/marketing slots missing.' }
foreach ($entry in $taskContents.images) {
    $size = [double]::Parse($entry.size.Split('x')[0], [Globalization.CultureInfo]::InvariantCulture) * [int]$entry.scale.TrimEnd('x')
    Check-Png "superfast-wallet/ios/SuperfastWallet/Images.xcassets/AppIcon.appiconset/$($entry.filename)" $size $true
}
foreach ($name in @('ic_launcher','ic_launcher_round')) {
    [xml]$xml = Get-Content "superfast-wallet/android/app/src/main/res/mipmap-anydpi-v26/$name.xml" -Raw
    if ($xml.'adaptive-icon'.foreground.GetAttribute('drawable','http://schemas.android.com/apk/res/android') -ne '@mipmap/ic_launcher_foreground') { throw 'Invalid adaptive foreground reference.' }
    if ($xml.'adaptive-icon'.background.GetAttribute('drawable','http://schemas.android.com/apk/res/android') -ne '@color/wallet_launcher_background') { throw 'Invalid adaptive background reference.' }
}
foreach ($entry in $taskStart.protectedArtifacts) {
    if ((Get-FileHash -LiteralPath $entry.path -Algorithm SHA256).Hash.ToLowerInvariant() -ne $entry.sha256) { throw "Unrelated protocol source changed: $($entry.path)" }
}
[ordered]@{ result = 'passed'; sourceOriginalBytesPreserved = $true; androidPngResources = 15; iosSlots = 18; iosHasAlpha = $false; protectedProtocolArtifactsUnchanged = $taskStart.protectedArtifacts.Count; images = $taskRows; iosNativeBuild = 'not_run: macOS/Xcode unavailable' } | ConvertTo-Json -Depth 6 | Set-Content "$taskDir/resource-check.json" -Encoding utf8
Write-Output 'Passed original identity, 15 Android PNGs/adaptive references, 18 opaque iOS slots, and all 416 protected protocol artifacts unchanged.'
