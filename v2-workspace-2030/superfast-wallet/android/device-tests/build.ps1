[CmdletBinding()]
param(
    [string]$AndroidSdk = 'F:\DependencyLibrary\AndroidSdk',
    [string]$JdkHome = 'D:\SoftwareSpace\JAVA\java21\jdk21'
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
. (Join-Path $projectRoot 'tools/dependencies.ps1')
$dependencies = @(Get-WalletDependencyJars -ProjectRoot $projectRoot)
$sourceHashes = [ordered]@{}
foreach ($source in @(Get-ChildItem -LiteralPath (Join-Path $projectRoot 'app/src/main') -File -Recurse) + @(Get-Item -LiteralPath (Join-Path $PSScriptRoot 'WalletDeviceTests.java'))) {
    $sourceHashes[$source.FullName] = (Get-FileHash -LiteralPath $source.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
}
$sdkTools = Join-Path $AndroidSdk 'build-tools/35.0.0'
$androidJar = Join-Path $AndroidSdk 'platforms/android-35/android.jar'
$work = Join-Path $projectRoot ('build/device-test-' + [Guid]::NewGuid().ToString('N'))
$generated = Join-Path $work 'generated'
$classes = Join-Path $work 'classes'
$dex = Join-Path $work 'dex'
foreach ($folder in @($work, $generated, $classes, $dex)) { New-Item -ItemType Directory -Path $folder -Force | Out-Null }
function Invoke-TestBuild([string]$Executable, [string[]]$Arguments) {
    & $Executable @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Device test build failed: $Executable (exit $LASTEXITCODE)" }
}
$oldJavaHome = $env:JAVA_HOME
$oldPath = $env:PATH
try {
    $env:JAVA_HOME = $JdkHome
    $env:PATH = (Join-Path $JdkHome 'bin') + [IO.Path]::PathSeparator + $oldPath
    $compiled = Join-Path $work 'resources.zip'
    $unsigned = Join-Path $work 'unsigned.apk'
    $aligned = Join-Path $work 'aligned.apk'
    Invoke-TestBuild (Join-Path $sdkTools 'aapt2.exe') @('compile', '--dir', (Join-Path $projectRoot 'app/src/main/res'), '-o', $compiled)
    Invoke-TestBuild (Join-Path $sdkTools 'aapt2.exe') @('link', '-I', $androidJar, '--manifest', (Join-Path $PSScriptRoot 'AndroidManifest.xml'), '--custom-package', 'io.superfast.wallet.android', '--java', $generated, '-A', (Join-Path $projectRoot 'app/src/main/assets'), '-o', $unsigned, '--min-sdk-version', '26', '--target-sdk-version', '35', $compiled)
    $sources = @(Get-ChildItem -LiteralPath (Join-Path $projectRoot 'app/src/main/java') -Filter '*.java' -File -Recurse)
    $sources += @(Get-ChildItem -LiteralPath $generated -Filter '*.java' -File -Recurse)
    $sources += Get-Item -LiteralPath (Join-Path $PSScriptRoot 'WalletDeviceTests.java')
    $sourceList = Join-Path $work 'sources.txt'
    [IO.File]::WriteAllLines($sourceList, @($sources | ForEach-Object { '"' + $_.FullName.Replace('\', '/') + '"' }), [Text.UTF8Encoding]::new($false))
    Invoke-TestBuild (Join-Path $JdkHome 'bin/javac.exe') @('--release', '17', '-encoding', 'UTF-8', '-classpath', ((@($androidJar) + $dependencies) -join [IO.Path]::PathSeparator), '-d', $classes, ('@' + $sourceList))
    $classesJar = Join-Path $work 'classes.jar'
    Invoke-TestBuild (Join-Path $JdkHome 'bin/jar.exe') @('cf', $classesJar, '-C', $classes, '.')
    Invoke-TestBuild (Join-Path $sdkTools 'd8.bat') (@('--release', '--min-api', '26', '--lib', $androidJar, '--output', $dex, $classesJar) + $dependencies)
    $archive = [IO.Compression.ZipFile]::Open($unsigned, [IO.Compression.ZipArchiveMode]::Update)
    try {
        Import-WalletDependencyResources -Archive $archive -ProjectRoot $projectRoot
        foreach ($entry in @($archive.Entries | Where-Object { $_.FullName.Contains('\') })) {
            $name = $entry.FullName.Replace('\', '/')
            if ($archive.GetEntry($name)) { throw 'Duplicate ZIP entry' }
            $replacement = $archive.CreateEntry($name, [IO.Compression.CompressionLevel]::Optimal)
            $inputStream = $entry.Open(); $outputStream = $replacement.Open()
            try { $inputStream.CopyTo($outputStream) } finally { $inputStream.Dispose(); $outputStream.Dispose() }
            $entry.Delete()
        }
        foreach ($dexFile in Get-ChildItem -LiteralPath $dex -Filter '*.dex' -File) {
            [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $dexFile.FullName, $dexFile.Name, [IO.Compression.CompressionLevel]::Optimal) | Out-Null
        }
    } finally { $archive.Dispose() }
    Invoke-TestBuild (Join-Path $sdkTools 'zipalign.exe') @('-p', '-f', '4', $unsigned, $aligned)
    $debugStore = Join-Path $projectRoot '.local/build-signing/debug.p12'
    if (-not (Test-Path -LiteralPath $debugStore)) { throw 'Build the development app once to create its local debug signing identity.' }
    $apk = Join-Path $projectRoot 'build/superfast-wallet-android-device-tests.apk'
    Invoke-TestBuild (Join-Path $sdkTools 'apksigner.bat') @('sign', '--ks', $debugStore, '--ks-key-alias', 'androiddebugkey', '--ks-pass', 'pass:android', '--key-pass', 'pass:android', '--out', $apk, $aligned)
    Invoke-TestBuild (Join-Path $sdkTools 'apksigner.bat') @('verify', '--verbose', $apk)
    foreach ($source in $sourceHashes.Keys) {
        if ((Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash.ToLowerInvariant() -ne $sourceHashes[$source]) { throw 'Source changed during test APK build; rebuild before testing.' }
    }
    $sourceHashes | ConvertTo-Json | Set-Content -LiteralPath ($apk + '.sources.json') -Encoding utf8
    Write-Output "TEST-ONLY APK: $apk"
    Get-FileHash -LiteralPath $apk -Algorithm SHA256
} finally { $env:JAVA_HOME = $oldJavaHome; $env:PATH = $oldPath }
