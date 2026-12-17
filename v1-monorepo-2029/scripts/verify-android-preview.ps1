#Requires -Version 7.0
param(
    [Parameter(Mandatory = $true)][string]$Apk,
    [Parameter(Mandatory = $true)][ValidateSet('wallet', 'admin')][string]$Product,
    [ValidateSet('arm64-v8a', 'x86_64', 'all')][string]$Architectures = 'arm64-v8a',
    [switch]$RequireSourceFreshness
)

$ErrorActionPreference = 'Stop'
$workspace = Split-Path -Parent $PSScriptRoot
$apkPath = (Resolve-Path -LiteralPath $Apk).Path
$toolsDirectory = Join-Path $env:ANDROID_HOME 'build-tools/36.0.0'
$aapt = Join-Path $toolsDirectory 'aapt.exe'
$apkSigner = Join-Path $toolsDirectory 'apksigner.bat'
$keytool = Join-Path $env:JAVA_HOME 'bin/keytool.exe'
foreach ($tool in @($aapt, $apkSigner, $keytool)) {
    if (-not (Test-Path -LiteralPath $tool)) { throw "Missing verification tool: $tool" }
}

$badging = (& $aapt dump badging $apkPath) -join "`n"
if ($LASTEXITCODE -ne 0) { throw 'APK metadata decode failed.' }
$packageMatch = [regex]::Match($badging, "package: name='([^']+)' versionCode='([^']+)' versionName='([^']+)'")
$expectedPackage = "com.superfast$Product.preview"
if (-not $packageMatch.Success -or $packageMatch.Groups[1].Value -ne $expectedPackage -or $packageMatch.Groups[3].Value -ne '0.0.1-preview') {
    throw 'Unexpected preview package or version.'
}
if ($badging -notmatch "targetSdkVersion:'36'") { throw 'Unexpected target SDK.' }

$signatureOutput = (& $apkSigner verify --print-certs $apkPath) -join "`n"
if ($LASTEXITCODE -ne 0) { throw 'APK signature verification failed.' }
$signer = [regex]::Match($signatureOutput, 'Signer #1 certificate SHA-256 digest: ([a-f0-9]{64})')
if (-not $signer.Success -or $signatureOutput -match 'Signer #2 certificate') { throw 'Unexpected preview signer set.' }
$verificationDirectory = Join-Path $workspace '.build/preview-verification'
New-Item -ItemType Directory -Path $verificationDirectory -Force | Out-Null
$certificateFile = Join-Path $verificationDirectory (([guid]::NewGuid().ToString()) + '.public-debug-cert.der')
# Only export the public certificate from the repository's public template debug key.
& $keytool -exportcert -alias androiddebugkey -storepass android -keystore (Join-Path $workspace "superfast-$Product/android/app/debug.keystore") -file $certificateFile 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not export template public certificate.' }
$expectedSigner = (Get-FileHash -LiteralPath $certificateFile -Algorithm SHA256).Hash.ToLowerInvariant()
if ($signer.Groups[1].Value -ne $expectedSigner) { throw 'APK was not signed with the template preview key.' }

Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [System.IO.Compression.ZipFile]::OpenRead($apkPath)
try {
    foreach ($requiredEntry in @('assets/index.android.bundle', 'classes.dex', 'AndroidManifest.xml')) {
        $entry = $archive.GetEntry($requiredEntry)
        if (-not $entry -or $entry.Length -eq 0) { throw "Missing APK content: $requiredEntry" }
    }
    $bundle = $archive.GetEntry('assets/index.android.bundle')
    $stream = $bundle.Open()
    try {
        $header = New-Object byte[] 12
        if ($stream.Read($header, 0, 12) -ne 12 -or [BitConverter]::ToString($header, 0, 8) -ne 'C6-1F-BC-03-C1-03-19-1F') {
            throw 'Embedded bundle is not Hermes bytecode.'
        }
        $bytecodeVersion = [BitConverter]::ToUInt32($header, 8)
        if ($bytecodeVersion -ne 98) { throw 'Unexpected bytecode version for locked Hermes compiler/runtime.' }
    } finally { $stream.Dispose() }
    $bundleStream = $bundle.Open()
    try {
        $embeddedBundleSha256 = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bundleStream)).ToLowerInvariant()
    } finally { $bundleStream.Dispose() }
    $nativeArchitectures = @($archive.Entries | Where-Object {$_.FullName -match '^lib/[^/]+/.+\.so$'} | ForEach-Object {$_.FullName.Split('/')[1]} | Sort-Object -Unique)
    $expectedArchitectures = @($Architectures)
    if ($Architectures -eq 'all') {
        $properties = Get-Content -LiteralPath (Join-Path $workspace "superfast-$Product/android/gradle.properties") -Raw
        $architectureMatch = [regex]::Match($properties, '(?m)^reactNativeArchitectures=([^\r\n]+)')
        if (-not $architectureMatch.Success) { throw 'Missing architecture configuration.' }
        $expectedArchitectures = @($architectureMatch.Groups[1].Value.Split(','))
    }
    if (-not $nativeArchitectures.Count -or (Compare-Object $expectedArchitectures $nativeArchitectures)) { throw 'Unexpected native ABI set.' }
    foreach ($architecture in $nativeArchitectures) {
        foreach ($library in @('libreactnative.so', 'libhermesvm.so', 'libappmodules.so')) {
            if (-not $archive.GetEntry("lib/$architecture/$library")) { throw "Missing native library: $architecture/$library" }
        }
    }
} finally { $archive.Dispose() }

$sourceFreshness = [ordered]@{ result = 'not_run'; reason = 'Standalone APK verification without its paired build outputs.' }
if ($RequireSourceFreshness) {
    $generatedRoot = Join-Path $workspace "superfast-$Product/android/app/build/generated"
    $generatedBundle = Join-Path $generatedRoot 'assets/react/preview/index.android.bundle'
    $composedMap = Join-Path $generatedRoot 'sourcemaps/react/preview/index.android.bundle.map'
    if (-not (Test-Path -LiteralPath $generatedBundle -PathType Leaf) -or -not (Test-Path -LiteralPath $composedMap -PathType Leaf)) {
        throw 'Missing generated Hermes bundle or paired composed source map.'
    }
    $freshnessJson = & node (Join-Path $PSScriptRoot 'verify-bundle-sources.mjs') $Product $composedMap $generatedBundle
    if ($LASTEXITCODE -ne 0) { throw 'Bundled workspace source freshness verification failed.' }
    $sourceFreshness = $freshnessJson | ConvertFrom-Json
    if ($sourceFreshness.result -ne 'passed' -or $sourceFreshness.generatedBundleSha256 -ne $embeddedBundleSha256) {
        throw 'APK embedded Hermes bundle differs from source-verified build output.'
    }
}

# AAPT resource optimization renames XML paths; resolve the actual compiled resource.
$resources = (& $aapt dump --values resources $apkPath) -join "`n"
if ($LASTEXITCODE -ne 0) { throw 'APK resources decode failed.' }
# AAPT may recompress PNGs. Compare decoded pixels rather than compressed bytes,
# resolving the resource table's actual renamed APK entry for each Metro asset.
if ($RequireSourceFreshness -and $sourceFreshness.workspaceAssets.Count -gt 0) {
    Add-Type -AssemblyName System.Drawing
    function Read-PngPixels([IO.Stream]$Stream) {
        $image = [Drawing.Bitmap]::new($Stream)
        try {
            $rect = [Drawing.Rectangle]::new(0, 0, $image.Width, $image.Height)
            $copy = $image.Clone($rect, [Drawing.Imaging.PixelFormat]::Format32bppArgb)
            try {
                $bits = $copy.LockBits($rect, [Drawing.Imaging.ImageLockMode]::ReadOnly, [Drawing.Imaging.PixelFormat]::Format32bppArgb)
                try {
                    $pixels = [byte[]]::new([Math]::Abs($bits.Stride) * $bits.Height)
                    [Runtime.InteropServices.Marshal]::Copy($bits.Scan0, $pixels, 0, $pixels.Length)
                    return "$($image.Width)x$($image.Height):$([Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($pixels)))"
                } finally { $copy.UnlockBits($bits) }
            } finally { $copy.Dispose() }
        } finally { $image.Dispose() }
    }
    $assetArchive = [IO.Compression.ZipFile]::OpenRead($apkPath)
    try {
        foreach ($asset in $sourceFreshness.workspaceAssets) {
            $name = [regex]::Escape($asset.resourceName)
            $entryMatch = [regex]::Match($resources, "resource 0x[0-9a-f]+ [^\r\n]*:drawable/${name}:[^\r\n]*\n\s+\(string8\) `"([^`"]+)`"")
            if (-not $entryMatch.Success) { throw "Missing compiled asset: $($asset.path)" }
            $entry = $assetArchive.GetEntry($entryMatch.Groups[1].Value)
            if (-not $entry) { throw "Missing APK asset bytes: $($asset.path)" }
            $originalStream = [IO.File]::OpenRead((Join-Path $workspace $asset.path))
            $packedStream = $entry.Open()
            $memory = [IO.MemoryStream]::new()
            try {
                $packedStream.CopyTo($memory); $memory.Position = 0
                if ((Read-PngPixels $originalStream) -ne (Read-PngPixels $memory)) { throw "Stale compiled PNG: $($asset.path)" }
            } finally { $originalStream.Dispose(); $packedStream.Dispose(); $memory.Dispose() }
        }
        $sourceFreshness | Add-Member -NotePropertyName apkAssetPixels -NotePropertyValue 'passed'
    } finally { $assetArchive.Dispose() }
}
$networkResource = [regex]::Match($resources, 'resource (0x[0-9a-f]+) [^\r\n]*:xml/preview_network_security_config:[^\r\n]*\n\s+\(string8\) "([^"]+)"')
if (-not $networkResource.Success) { throw 'Missing preview network security resource.' }
$networkTree = (& $aapt dump xmltree $apkPath $networkResource.Groups[2].Value) -join "`n"
if ($LASTEXITCODE -ne 0) { throw 'Network security XML decode failed.' }
if ($networkTree -notmatch '(?s)E: base-config[^\n]*\n\s+A: cleartextTrafficPermitted=\(type 0x12\)0x0' -or
    $networkTree -notmatch '(?s)E: domain-config[^\n]*\n\s+A: cleartextTrafficPermitted=\(type 0x12\)0xffffffff') {
    throw 'Unexpected cleartext network policy.'
}
$domainValues = @([regex]::Matches($networkTree, 'C: "([^"]+)"') | ForEach-Object {$_.Groups[1].Value} | Sort-Object)
if (Compare-Object @('127.0.0.1', 'localhost') $domainValues) { throw 'Unexpected cleartext domains.' }
if ([regex]::Matches($networkTree, 'E: base-config').Count -ne 1 -or
    [regex]::Matches($networkTree, 'E: domain-config').Count -ne 1 -or
    [regex]::Matches($networkTree, 'A: includeSubdomains=\(type 0x12\)0x0').Count -ne 2) {
    throw 'Unexpected network configuration boundaries.'
}
$manifestTree = (& $aapt dump xmltree $apkPath AndroidManifest.xml) -join "`n"
$networkReference = 'android:networkSecurityConfig\([^\)]+\)=@' + [regex]::Escape($networkResource.Groups[1].Value)
if ($LASTEXITCODE -ne 0 -or $manifestTree -notmatch $networkReference -or
    $manifestTree -notmatch 'android:usesCleartextTraffic\([^\)]+\)=\(type 0x12\)0x0' -or
    $manifestTree -notmatch 'android:allowBackup\([^\)]+\)=\(type 0x12\)0x0') {
    throw 'Network or backup policy is not attached to the application.'
}

[pscustomobject][ordered]@{
    result = 'passed'
    applicationId = $expectedPackage
    versionName = $packageMatch.Groups[3].Value
    sha256 = (Get-FileHash -LiteralPath $apkPath -Algorithm SHA256).Hash.ToLowerInvariant()
    signerCertificateSha256 = $expectedSigner
    bytecodeVersion = $bytecodeVersion
    bundledJavaScriptBytes = $bundle.Length
    embeddedBundleSha256 = $embeddedBundleSha256
    sourceFreshness = $sourceFreshness
    nativeArchitectures = $nativeArchitectures
    cleartextDomains = $domainValues
    scope = 'APK structure, metadata, signature, bytecode header, native ABI and compiled loopback policy; not installation/device acceptance'
}
