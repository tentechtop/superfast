$ErrorActionPreference = 'Stop'
$workspace = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../../../..'))
$bundlePath = Join-Path $workspace 'superfast-wallet/android/app/build/generated/assets/react/preview/index.android.bundle'
$original = [IO.File]::ReadAllBytes($bundlePath)
$before = (Get-FileHash -LiteralPath $bundlePath -Algorithm SHA256).Hash
$report = [ordered]@{ scope = 'Reject an APK whose paired generated HBC differs; original APK and source map are untouched.'; result = 'failed' }
try {
    $changed = $original.Clone()
    $changed[100] = $changed[100] -bxor 1
    [IO.File]::WriteAllBytes($bundlePath, $changed)
    $env:JAVA_HOME = 'D:\SoftwareSpace\JAVA\java21\jdk21'
    $env:ANDROID_HOME = 'F:\DependencyLibrary\AndroidSdk'
    & pwsh -NoProfile -File (Join-Path $workspace 'scripts/verify-android-preview.ps1') -Apk (Join-Path $workspace '.build/releases/superfast-wallet-0.0.1-preview-arm64-v8a.apk') -Product wallet -Architectures arm64-v8a -RequireSourceFreshness *> (Join-Path $workspace 'docs/progress/evidence/android-statusbar-2026-10-12/freshness-hbc-mismatch-negative.log')
    $report.exitCode = $LASTEXITCODE
    $log = Get-Content -LiteralPath (Join-Path $workspace 'docs/progress/evidence/android-statusbar-2026-10-12/freshness-hbc-mismatch-negative.log') -Raw
    $report.rejectedForExpectedReason = $report.exitCode -ne 0 -and $log.Contains('APK embedded Hermes bundle differs')
} finally {
    [IO.File]::WriteAllBytes($bundlePath, $original)
    $report.generatedBundleRestoredExactly = $before -ceq (Get-FileHash -LiteralPath $bundlePath -Algorithm SHA256).Hash
}
if ($report.rejectedForExpectedReason -and $report.generatedBundleRestoredExactly) { $report.result = 'passed' }
$report | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $workspace 'docs/progress/evidence/android-statusbar-2026-10-12/freshness-hbc-mismatch-negative.json') -Encoding utf8
if ($report.result -ne 'passed') { throw 'HBC pairing negative verification failed.' }
$report | ConvertTo-Json
