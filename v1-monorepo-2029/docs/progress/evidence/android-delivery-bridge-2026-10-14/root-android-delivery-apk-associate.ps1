$ErrorActionPreference = 'Stop'
$evidenceDir = 'F:\workSpace2029\superfast\docs\progress\evidence\android-delivery-bridge-2026-10-14'
$report = Get-Content -LiteralPath (Join-Path $evidenceDir 'build-continuation-first.json') -Raw | ConvertFrom-Json
if ($report.result -ne 'passed_scoped_transport_and_affected_product_builds') { throw 'BUILD_NOT_COMPLETE' }
Add-Type -AssemblyName System.IO.Compression.FileSystem
$rows = @()
foreach ($product in $report.apks) {
    $apkPath = [IO.Path]::GetFullPath($product.apk.path)
    if ((Get-FileHash -LiteralPath $apkPath -Algorithm SHA256).Hash.ToLowerInvariant() -ne $product.apk.rawSha256) { throw 'APK_DRIFT' }
    $archive = [IO.Compression.ZipFile]::OpenRead($apkPath)
    try {
        $entry = $archive.GetEntry('lib/x86_64/libsuperfast_task_journal_jni.so')
        if (-not $entry -or $entry.Length -eq 0) { throw 'JNI_LIBRARY_MISSING' }
        $elfPath = Join-Path $evidenceDir ("apk-" + $product.product + '-jni.snapshot')
        $target = [IO.File]::Open($elfPath, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
        $sourceStream = $entry.Open()
        try { $sourceStream.CopyTo($target) } finally { $sourceStream.Dispose(); $target.Dispose() }
        $names = @('Lcom/superfast/delivery/SuperfastTaskJournalModule;', 'Lcom/superfast/delivery/SuperfastTaskJournalPackage;', 'Lcom/superfast/taskjournal/NativeTaskJournal;')
        $found = @{}
        $dex = @()
        foreach ($item in $archive.Entries) {
            if ($item.FullName -notmatch '^classes[0-9]*\.dex$') { continue }
            $memory = [IO.MemoryStream]::new()
            $stream = $item.Open()
            try { $stream.CopyTo($memory) } finally { $stream.Dispose() }
            $bytes = $memory.ToArray(); $memory.Dispose()
            $text = [Text.Encoding]::UTF8.GetString($bytes)
            foreach ($name in $names) { if ($text.Contains($name)) { $found[$name] = $item.FullName } }
            $dex += [ordered]@{ entry = $item.FullName; bytes = $bytes.Length; rawSha256 = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)).ToLowerInvariant() }
        }
        foreach ($name in $names) { if (-not $found.ContainsKey($name)) { throw 'CLASS_DESCRIPTOR_MISSING' } }
        $factory = @($product.packageVerification.sourceFreshness.workspaceSources | Where-Object { $_.path -eq 'packages/wallet-ui/src/deliveryJournalAndroid.ts' })
        if ($factory.Count -ne 1) { throw 'FACTORY_SOURCE_MAP_MISSING' }
        $rows += [ordered]@{
            product = $product.product
            apk = $product.apk
            jniEntry = $entry.FullName
            extractedJni = [ordered]@{ path = $elfPath; bytes = (Get-Item -LiteralPath $elfPath).Length; rawSha256 = (Get-FileHash -LiteralPath $elfPath -Algorithm SHA256).Hash.ToLowerInvariant() }
            classDescriptors = $found
            dexBindings = $dex
            pairedFactorySource = $factory[0]
            runtime = 'not_run'
        }
    } finally { $archive.Dispose() }
}
[ordered]@{
    result = 'passed_saved_apk_source_association_only'
    at = [DateTime]::UtcNow.ToString('o')
    products = $rows
    scope = 'Saved APK contains the shared JNI and module/package/host DEX descriptors, plus the actual new factory in the paired current-source Hermes map. Not class loading, real RN call, APP UID, native lifecycle fault injection, signature or funds acceptance.'
    newBehaviorRuns = 0
    appInstalled = $false
    fundsAuthorized = $false
} | ConvertTo-Json -Depth 16
