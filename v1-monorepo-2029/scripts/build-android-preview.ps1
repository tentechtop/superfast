#Requires -Version 7.0
param(
    [ValidateSet('wallet', 'admin')][string]$Product = 'wallet',
    [ValidateSet('arm64-v8a', 'x86_64', 'all')][string]$Architectures = 'arm64-v8a',
    [switch]$UseSystemProxy
)

$ErrorActionPreference = 'Stop'
$workspace = Split-Path -Parent $PSScriptRoot
$androidProject = Join-Path $workspace "superfast-$Product/android"
if (-not $env:JAVA_HOME -or -not (Test-Path -LiteralPath (Join-Path $env:JAVA_HOME 'bin/java.exe'))) {
    throw 'Set JAVA_HOME to a supported JDK before building.'
}
if (-not $env:ANDROID_HOME -or -not (Test-Path -LiteralPath (Join-Path $env:ANDROID_HOME 'platforms/android-36/android.jar'))) {
    throw 'Set ANDROID_HOME to the SDK with Android API 36 installed.'
}

$gradleArguments = @(':app:assemblePreview', '--no-daemon', '--max-workers=2', '--console=plain')
if ($Architectures -ne 'all') { $gradleArguments += "-PreactNativeArchitectures=$Architectures" }
$gradleCacheHome = $env:GRADLE_USER_HOME
if (-not $gradleCacheHome) { $gradleCacheHome = Join-Path ([Environment]::GetFolderPath('UserProfile')) '.gradle' }
$nativeArtifacts = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'native-artifacts.json') -Raw | ConvertFrom-Json
foreach ($artifact in $nativeArtifacts) {
    if (-not $artifact.module) { continue }
    $prefetchedFile = Join-Path $workspace ".build/native-downloads/$($artifact.name)"
    if (-not (Test-Path -LiteralPath $prefetchedFile)) { continue }
    if ((Get-FileHash -LiteralPath $prefetchedFile -Algorithm SHA512).Hash.ToLowerInvariant() -ne $artifact.sha512) {
        throw "Invalid prefetched artifact: $($artifact.name)"
    }
    if ($artifact.module.Count -ne 3 -or ($artifact.module | Where-Object {$_ -notmatch '^[a-zA-Z0-9_.-]+$' -or $_.Contains('..')})) {
        throw 'Invalid Gradle module cache coordinates.'
    }
    $artifactHash = (Get-FileHash -LiteralPath $prefetchedFile -Algorithm SHA1).Hash.ToLowerInvariant()
    if ($artifactHash -ne $artifact.sha1) { throw 'Artifact SHA1 metadata mismatch.' }
    $cacheRelative = 'caches/modules-2/files-2.1/' + ($artifact.module -join '/') + '/' + $artifactHash
    $cacheDirectory = Join-Path $gradleCacheHome $cacheRelative
    New-Item -ItemType Directory -Path $cacheDirectory -Force | Out-Null
    Copy-Item -LiteralPath $prefetchedFile -Destination (Join-Path $cacheDirectory $artifact.name)
}
if ($UseSystemProxy) {
    $internetSettings = Get-ItemProperty -LiteralPath 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings'
    if (-not $internetSettings.ProxyEnable -or -not $internetSettings.ProxyServer) { throw 'No enabled system proxy.' }
    $proxyAddress = $internetSettings.ProxyServer
    if ($proxyAddress -notmatch '://') { $proxyAddress = 'http://' + $proxyAddress }
    $buildProxy = [uri]$proxyAddress
    if (-not $buildProxy.Host -or $buildProxy.UserInfo -or $proxyAddress.Contains(';')) {
        throw 'Use an unauthenticated single system proxy, or configure Gradle privately.'
    }
    foreach ($protocol in @('http', 'https')) {
        $gradleArguments += "-D$protocol.proxyHost=$($buildProxy.Host)"
        $gradleArguments += "-D$protocol.proxyPort=$($buildProxy.Port)"
    }
}

Push-Location -LiteralPath $androidProject
try {
    & (Join-Path $androidProject 'gradlew.bat') @gradleArguments
    if ($LASTEXITCODE -ne 0) { throw "Android $Product preview build failed ($LASTEXITCODE)." }
} finally { Pop-Location }

$builtApk = Join-Path $androidProject 'app/build/outputs/apk/preview/app-preview.apk'
$packageVerification = & (Join-Path $PSScriptRoot 'verify-android-preview.ps1') -Apk $builtApk -Product $Product -Architectures $Architectures -RequireSourceFreshness
if ($packageVerification.result -ne 'passed') { throw 'Preview package verification failed.' }
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [System.IO.Compression.ZipFile]::OpenRead($builtApk)
try {
    foreach ($requiredEntry in @('assets/index.android.bundle', 'classes.dex', 'AndroidManifest.xml')) {
        $entry = $archive.GetEntry($requiredEntry)
        if (-not $entry -or $entry.Length -eq 0) { throw "Missing APK content: $requiredEntry" }
    }
} finally { $archive.Dispose() }

$releaseDirectory = Join-Path $workspace '.build/releases'
New-Item -ItemType Directory -Path $releaseDirectory -Force | Out-Null
$artifactName = "superfast-$Product-0.0.1-preview-$Architectures.apk"
$artifactPath = Join-Path $releaseDirectory $artifactName
Copy-Item -LiteralPath $builtApk -Destination $artifactPath
$receipt = [ordered]@{
    product = $Product
    variant = 'preview'
    applicationId = "com.superfast$Product.preview"
    architectures = $Architectures
    artifact = $artifactName
    sha256 = (Get-FileHash -LiteralPath $artifactPath -Algorithm SHA256).Hash.ToLowerInvariant()
    bytes = (Get-Item -LiteralPath $artifactPath).Length
    builtAt = [DateTime]::UtcNow.ToString('o')
    bundledJavaScript = $true
    signing = 'public Android debug key; preview only'
    packageVerification = $packageVerification
    installation = 'not_run'
    deviceValidation = 'not_run'
}
$receipt | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath "$artifactPath.json" -Encoding UTF8
Write-Output "Built preview: $artifactPath"
Write-Output "SHA256: $($receipt.sha256)"
