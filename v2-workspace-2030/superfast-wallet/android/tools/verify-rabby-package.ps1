[CmdletBinding()]
param(
    [Parameter(Mandatory)] [string]$ApkPath,
    [string]$AndroidSdk = $env:ANDROID_HOME,
    [switch]$TestPackage
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
Add-Type -AssemblyName System.IO.Compression
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$ApkPath = [IO.Path]::GetFullPath($ApkPath)
$apkHash = (Get-FileHash -LiteralPath $ApkPath -Algorithm SHA256).Hash.ToLowerInvariant()
$sourceEvidence = Get-Content -LiteralPath ($ApkPath + '.sources.json') -Raw | ConvertFrom-Json
if ($sourceEvidence.apkSha256 -ne $apkHash -or -not $sourceEvidence.sourceTreeUnchangedDuringBuild) { throw 'APK source evidence mismatch.' }
$buildTools = Join-Path $AndroidSdk 'build-tools/35.0.0'
$packageName = if ($TestPackage) { 'io.superfast.wallet.android.acceptance' } else { 'io.superfast.wallet.android' }
$versionName = if ($TestPackage) { '0.3.0-rabby-preview-acceptance' } else { '0.3.0-rabby-preview' }
$badging = & (Join-Path $buildTools 'aapt2.exe') dump badging $ApkPath
if ($LASTEXITCODE -ne 0 -or -not ($badging -match ([regex]::Escape("package: name='$packageName' versionCode='3' versionName='$versionName'")))) { throw 'Unexpected APK application identity or version.' }
if (-not ($badging -match "application-label:'superfast")) { throw 'APK still has an unexpected display name.' }
$signature = & (Join-Path $buildTools 'apksigner.bat') verify --verbose --print-certs $ApkPath
if ($LASTEXITCODE -ne 0 -or -not ($signature -match 'certificate SHA-256 digest: 559ef8a3da4ef946a7a7458e265dced59e8ded0fb74ade67a4e46275d0e4c1f2')) { throw 'APK developer signing certificate differs from the existing preview.' }
function Read-EntryBytes($Entry) {
    if (-not $Entry) { throw 'Required APK entry missing.' }
    $memory = [IO.MemoryStream]::new(); $stream = $Entry.Open()
    try { $stream.CopyTo($memory); return ,$memory.ToArray() }
    finally { $stream.Dispose(); $memory.Dispose() }
}
function Hash-Bytes([byte[]]$Bytes) { [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($Bytes)).ToLowerInvariant() }
$apk = [IO.Compression.ZipFile]::OpenRead($ApkPath)
try {
    $bundle = $apk.GetEntry('assets/index.android.bundle')
    $worker = $apk.GetEntry('assets/threads/worker.thread.bundle')
    if (-not $bundle -or $bundle.Length -lt 1000000 -or -not $worker -or $worker.Length -lt 100000) { throw 'Offline React Native app or worker bundle missing.' }
    $licenseDirectory = Join-Path $projectRoot 'rabby-mobile/apps/mobile/android/app/src/main/assets/licenses'
    $licenseEvidence = [ordered]@{}
    foreach ($file in Get-ChildItem -LiteralPath $licenseDirectory -Filter 'rabby-*' -File) {
        $hash = Hash-Bytes (Read-EntryBytes ($apk.GetEntry('assets/licenses/' + $file.Name)))
        if ($hash -ne (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()) { throw 'Packaged license evidence differs from source.' }
        $licenseEvidence[$file.Name] = $hash
    }
    if ($licenseEvidence.Count -ne 3) { throw 'Dependency/license evidence incomplete.' }
    $inventory = [Text.Encoding]::UTF8.GetString((Read-EntryBytes ($apk.GetEntry('assets/licenses/rabby-dependencies.json')))) | ConvertFrom-Json
    $lockHash = (Get-FileHash -LiteralPath (Join-Path $projectRoot 'rabby-mobile/yarn.lock') -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($inventory.lockfileSha256 -ne $lockHash) { throw 'Dependency inventory does not match the lockfile.' }
    $hasRabbyActivity = $false
    foreach ($entry in @($apk.Entries | Where-Object { $_.FullName -match '^classes[0-9]*\.dex$' })) {
        $content = [Text.Encoding]::UTF8.GetString((Read-EntryBytes $entry))
        $hasRabbyActivity = $hasRabbyActivity -or $content.Contains('Lcom/debank/rabbymobile/MainActivity;')
        foreach ($forbidden in @('Lio/superfast/wallet/android/core/WalletEngine;', 'WalletDeviceTests', 'Lio/superfast/wallet/android/acceptance/', 'fixturepass')) {
            if ($content.Contains($forbidden)) { throw 'Historical Java wallet or device test fixture found in Rabby APK.' }
        }
    }
    if (-not $hasRabbyActivity) { throw 'Rabby React Native Activity missing.' }
    $graphJson = & node (Join-Path $PSScriptRoot 'rabby-bundle-graph.cjs') $(if ($TestPackage) { 'acceptance' } else { 'production' })
    if ($LASTEXITCODE -ne 0) { throw 'Regression bundle graph isolation check failed.' }
    $report = [ordered]@{
        result='PASS'
        apkSha256=$apkHash
        sourceTreeUnchangedDuringBuild=$true
        sourceHashes=$sourceEvidence.sourceHashes
        packageName=$packageName
        versionCode=3
        versionName=$versionName
        regressionGraph=($graphJson | ConvertFrom-Json)
        sameDevelopmentCertificate=$true
        offlineAppBundleBytes=$bundle.Length
        offlineWorkerBundleBytes=$worker.Length
        usesRabbyReactNativeActivity=$true
        historicalJavaWalletAndDeviceFixturesAbsent=$true
        lockfileSha256=$lockHash
        installedPackageInstances=$inventory.packageCount
        dependencyEvidenceHashes=$licenseEvidence
        deviceUiTested=$false
        productionSecurityAudit=$false
    }
    $report | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath ($ApkPath + '.verification.json') -Encoding utf8
    $summary = [ordered]@{}
    foreach ($name in $report.Keys) { if ($name -ne 'sourceHashes') { $summary[$name] = $report[$name] } }
    $summary.sourceHashCount = @($sourceEvidence.sourceHashes.PSObject.Properties).Count
    $summary | ConvertTo-Json -Depth 6
} finally { $apk.Dispose() }
