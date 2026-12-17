[CmdletBinding()]
param(
    [Parameter(Mandatory)] [string]$ApkPath,
    [string]$AndroidSdk = $env:ANDROID_HOME
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$apkFile = Get-Item -LiteralPath $ApkPath
$buildTools = Join-Path $AndroidSdk 'build-tools/36.0.0'
$aapt = Join-Path $buildTools 'aapt2.exe'
$signer = Join-Path $buildTools 'apksigner.bat'
$packageName = 'io.superfast.wallet.metamask.preview'
$versionName = '0.4.0-metamask-preview'
$versionCode = 4

$badging = & $aapt dump badging $apkFile.FullName
if ($LASTEXITCODE -ne 0) { throw 'Could not read APK identity.' }
$expectedPackage = [regex]::Escape("package: name='$packageName' versionCode='$versionCode' versionName='$versionName'")
if (-not ($badging -cmatch "^$expectedPackage( |$)") -or
    -not ($badging -cmatch "^application-label:'superfast Wallet'$") -or
    -not ($badging -cmatch "^launchable-activity: name='io\.metamask\.MainActivity' ") -or
    -not ($badging -cmatch "^native-code: 'arm64-v8a'$") -or
    ($badging -match '^application-debuggable')) {
    throw 'APK identity, launcher, target ABI, or debug status does not match the superfast preview.'
}

$manifest = & $aapt dump xmltree $apkFile.FullName --file AndroidManifest.xml
if ($LASTEXITCODE -ne 0 -or
    -not ($manifest -match 'android:allowBackup\(0x[0-9a-f]+\)=false$') -or
    ($manifest -match 'com\.google\.firebase\.provider\.FirebaseInitProvider|com\.braze\.push\.BrazeFirebaseMessagingService')) {
    throw 'APK manifest did not disable wallet backup and upstream push initialization.'
}

$signature = & $signer verify --verbose --print-certs $apkFile.FullName
if ($LASTEXITCODE -ne 0) { throw 'APK signature verification failed.' }
$certLine = @($signature -match '^Signer #\d+ certificate SHA-256 digest: [a-f0-9]{64}$')
if ($certLine.Count -ne 1) { throw 'Expected one APK signer.' }

$apk = [IO.Compression.ZipFile]::OpenRead($apkFile.FullName)
try {
    $bundle = $apk.GetEntry('assets/index.android.bundle')
    $hermes = $apk.GetEntry('lib/arm64-v8a/libhermesvm.so')
    $react = $apk.GetEntry('lib/arm64-v8a/libreactnative.so')
    if (-not $bundle -or $bundle.Length -eq 0 -or -not $hermes -or -not $react) {
        throw 'Packaged React Native JavaScript bundle or arm64 native runtime missing.'
    }
    $bundleBytes = $bundle.Length
} finally { $apk.Dispose() }

[ordered]@{
    result = 'PASS'
    apkSha256 = (Get-FileHash -LiteralPath $apkFile.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    apkBytes = $apkFile.Length
    packageName = $packageName
    versionName = $versionName
    versionCode = $versionCode
    abi = 'arm64-v8a'
    signerCertificateSha256 = ($certLine[0] -split ': ', 2)[1]
    embeddedJsBundleBytes = $bundleBytes
    installedOrLaunchedByThisCheck = $false
} | ConvertTo-Json
