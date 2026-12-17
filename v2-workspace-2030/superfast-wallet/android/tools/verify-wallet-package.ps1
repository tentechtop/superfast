[CmdletBinding()]
param(
    [Parameter(Mandatory)] [string]$ApkPath,
    [string]$ProjectRoot = ([IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..')))
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
Add-Type -AssemblyName System.IO.Compression
. (Join-Path $PSScriptRoot 'dependencies.ps1')
$jars = @(Get-WalletDependencyJars -ProjectRoot $ProjectRoot)
$cryptoPath = @($jars | Where-Object { [IO.Path]::GetFileName($_) -eq 'crypto-4.8.9-android.jar' })[0]

function Read-EntryBytes($Entry) {
    if (-not $Entry) { throw 'Required APK resource missing.' }
    $stream = $Entry.Open()
    $memory = [IO.MemoryStream]::new()
    try { $stream.CopyTo($memory); return ,$memory.ToArray() }
    finally { $stream.Dispose(); $memory.Dispose() }
}
function Hash-Bytes([byte[]]$Bytes) {
    [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($Bytes)).ToLowerInvariant()
}

$ApkPath = [IO.Path]::GetFullPath($ApkPath)
$sourceEvidence = Get-Content -LiteralPath ($ApkPath + '.sources.json') -Raw | ConvertFrom-Json
$apkHash = (Get-FileHash -LiteralPath $ApkPath -Algorithm SHA256).Hash.ToLowerInvariant()
if ($sourceEvidence.apk_sha256 -ne $apkHash -or -not $sourceEvidence.source_tree_unchanged_during_build) { throw 'APK source evidence does not match the build.' }
$currentSources = @(Get-ChildItem -LiteralPath (Join-Path $ProjectRoot 'app/src/main') -File -Recurse)
if ($currentSources.Count -ne @($sourceEvidence.sourceHashes.PSObject.Properties).Count) { throw 'Application source file inventory has changed since build.' }
foreach ($sourceFile in $currentSources) {
    $relative = [IO.Path]::GetRelativePath($ProjectRoot, $sourceFile.FullName).Replace('\', '/')
    if ($sourceEvidence.sourceHashes.PSObject.Properties[$relative].Value -ne (Get-FileHash -LiteralPath $sourceFile.FullName -Algorithm SHA256).Hash.ToLowerInvariant()) { throw 'Application sources no longer match the build.' }
}
$apk = [IO.Compression.ZipFile]::OpenRead($ApkPath)
$crypto = [IO.Compression.ZipFile]::OpenRead($cryptoPath)
try {
    $wordlist = Read-EntryBytes $apk.GetEntry('en-mnemonic-word-list.txt')
    if ((Hash-Bytes $wordlist) -ne (Hash-Bytes (Read-EntryBytes $crypto.GetEntry('en-mnemonic-word-list.txt')))) { throw 'APK BIP39 wordlist differs from pinned library.' }
    $wordCount = ([Text.Encoding]::UTF8.GetString($wordlist).Split("`n", [StringSplitOptions]::RemoveEmptyEntries)).Length
    if ($wordCount -ne 2048) { throw 'APK BIP39 wordlist count invalid.' }
    $licenses = @(Get-ChildItem -LiteralPath (Join-Path $ProjectRoot 'tools/licenses') -File)
    foreach ($license in $licenses) {
        $entry = $apk.GetEntry('assets/licenses/crypto-' + $license.Name)
        if ((Hash-Bytes (Read-EntryBytes $entry)) -ne (Get-FileHash -LiteralPath $license.FullName -Algorithm SHA256).Hash.ToLowerInvariant()) { throw 'APK dependency license differs from source.' }
    }
    if ((Hash-Bytes (Read-EntryBytes $apk.GetEntry('assets/crypto-dependencies.lock.json'))) -ne (Get-FileHash -LiteralPath (Join-Path $ProjectRoot 'tools/dependencies.lock.json') -Algorithm SHA256).Hash.ToLowerInvariant()) { throw 'APK dependency lock differs.' }
    $forbidden = @('WalletDeviceTests', 'Lio/superfast/wallet/android/acceptance/', 'WalletTests', 'CoreTests', 'offline-test-password-123', 'new-offline-password-456', 'fixturepass')
    $dexFiles = @($apk.Entries | Where-Object { $_.FullName -match '^classes[0-9]*\.dex$' })
    $hasEngine = $false; $hasWeb3j = $false
    foreach ($dexFile in $dexFiles) {
        $content = [Text.Encoding]::UTF8.GetString((Read-EntryBytes $dexFile))
        foreach ($marker in $forbidden) { if ($content.Contains($marker)) { throw ('Production APK contains test marker: ' + $marker) } }
        $hasEngine = $hasEngine -or $content.Contains('Lio/superfast/wallet/android/core/WalletEngine;')
        $hasWeb3j = $hasWeb3j -or $content.Contains('Lorg/web3j/crypto/TransactionEncoder;')
    }
    if (-not $hasEngine -or -not $hasWeb3j) { throw 'Wallet engine or signing library missing from APK.' }
    $report = [ordered]@{
        result = 'PASS'
        apk_sha256 = $apkHash
        source_tree_unchanged_during_build = $true
        sourceHashes = $sourceEvidence.sourceHashes
        bip39_word_count = $wordCount
        wordlist_matches_locked_library = $true
        dependency_license_files = $licenses.Count
        dependency_licenses_verified = $true
        dependency_lock_verified = $true
        dex_files = $dexFiles.Count
        wallet_engine_present = $hasEngine
        web3j_transaction_encoder_present = $hasWeb3j
        test_classes_and_fixture_passwords_absent = $true
        device_ui_tested = $false
    }
    $report | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath ($ApkPath + '.verification.json') -Encoding utf8
    $report | ConvertTo-Json -Depth 5
} finally { $apk.Dispose(); $crypto.Dispose() }
