[CmdletBinding()]
param(
    [string]$AndroidSdk = $env:ANDROID_SDK_ROOT,
    [string]$JdkHome = $env:JAVA_HOME
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if (-not $AndroidSdk) { $AndroidSdk = $env:ANDROID_HOME }
if (-not $AndroidSdk -or -not $JdkHome) { throw '请提供 -AndroidSdk 和 -JdkHome，或设置 ANDROID_SDK_ROOT / JAVA_HOME。' }
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
. (Join-Path $PSScriptRoot 'dependencies.ps1')
$dependencies = @(Get-WalletDependencyJars -ProjectRoot $projectRoot)
$sdkTools = Join-Path $AndroidSdk 'build-tools/35.0.0'
$androidJar = Join-Path $AndroidSdk 'platforms/android-35/android.jar'
$javac = Join-Path $JdkHome 'bin/javac.exe'
$jar = Join-Path $JdkHome 'bin/jar.exe'
$keytool = Join-Path $JdkHome 'bin/keytool.exe'
foreach ($required in @($androidJar, $javac, $jar, $keytool, (Join-Path $sdkTools 'aapt2.exe'), (Join-Path $sdkTools 'd8.bat'), (Join-Path $sdkTools 'zipalign.exe'), (Join-Path $sdkTools 'apksigner.bat'))) {
    if (-not (Test-Path -LiteralPath $required -PathType Leaf)) { throw "缺少构建工具：$required" }
}
function Invoke-BuildTool([string]$Executable, [string[]]$Arguments) {
    & $Executable @Arguments
    if ($LASTEXITCODE -ne 0) { throw "构建工具失败：$Executable (exit $LASTEXITCODE)" }
}
function Get-SourceHashes {
    $hashes = [ordered]@{}
    foreach ($sourceFile in @(Get-ChildItem -LiteralPath (Join-Path $projectRoot 'app/src/main') -File -Recurse | Sort-Object FullName)) {
        $relative = [IO.Path]::GetRelativePath($projectRoot, $sourceFile.FullName).Replace('\', '/')
        $hashes[$relative] = (Get-FileHash -LiteralPath $sourceFile.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    }
    return $hashes
}
$sourceHashesBefore = Get-SourceHashes
# Every build has its own workspace; no recursive cleanup of existing files.
$work = Join-Path $projectRoot ('build/work-' + [Guid]::NewGuid().ToString('N'))
$generated = Join-Path $work 'generated'
$classes = Join-Path $work 'classes'
$dex = Join-Path $work 'dex'
foreach ($folder in @($work, $generated, $classes, $dex)) { New-Item -ItemType Directory -Path $folder -Force | Out-Null }
$manifestSnapshot = Join-Path $work 'AndroidManifest.xml'
Copy-Item -LiteralPath (Join-Path $projectRoot 'app/src/main/AndroidManifest.xml') -Destination $manifestSnapshot
[xml]$manifestInfo = Get-Content -LiteralPath $manifestSnapshot -Raw
$versionName = $manifestInfo.manifest.GetAttribute('versionName', 'http://schemas.android.com/apk/res/android')
if ($versionName -notmatch '^[a-zA-Z0-9._-]+$') { throw 'Unsafe Android version name.' }
$originalJavaHome = $env:JAVA_HOME
$originalPath = $env:PATH
try {
    $env:JAVA_HOME = $JdkHome
    $env:PATH = (Join-Path $JdkHome 'bin') + [IO.Path]::PathSeparator + $originalPath
    $compiled = Join-Path $work 'resources.zip'
    $unsigned = Join-Path $work 'unsigned.apk'
    $aligned = Join-Path $work 'aligned.apk'
    Invoke-BuildTool (Join-Path $sdkTools 'aapt2.exe') @('compile', '--dir', (Join-Path $projectRoot 'app/src/main/res'), '-o', $compiled)
    Invoke-BuildTool (Join-Path $sdkTools 'aapt2.exe') @('link', '-I', $androidJar, '--manifest', $manifestSnapshot, '--java', $generated, '-A', (Join-Path $projectRoot 'app/src/main/assets'), '-o', $unsigned, '--min-sdk-version', '26', '--target-sdk-version', '35', $compiled)
    $sources = @(Get-ChildItem -LiteralPath (Join-Path $projectRoot 'app/src/main/java') -Filter '*.java' -File -Recurse)
    $sources += @(Get-ChildItem -LiteralPath $generated -Filter '*.java' -File -Recurse)
    $sourceList = Join-Path $work 'sources.txt'
    [IO.File]::WriteAllLines($sourceList, @($sources | ForEach-Object { '"' + $_.FullName.Replace('\', '/') + '"' }), [Text.UTF8Encoding]::new($false))
    $compileClasspath = (@($androidJar) + $dependencies) -join [IO.Path]::PathSeparator
    Invoke-BuildTool $javac @('--release', '17', '-encoding', 'UTF-8', '-classpath', $compileClasspath, '-d', $classes, ('@' + $sourceList))
    $classesJar = Join-Path $work 'classes.jar'
    Invoke-BuildTool $jar @('cf', $classesJar, '-C', $classes, '.')
    Invoke-BuildTool (Join-Path $sdkTools 'd8.bat') (@('--release', '--min-api', '26', '--lib', $androidJar, '--output', $dex, $classesJar) + $dependencies)
    Add-Type -AssemblyName System.IO.Compression
    $archive = [IO.Compression.ZipFile]::Open($unsigned, [IO.Compression.ZipArchiveMode]::Update)
    try {
        Import-WalletDependencyResources -Archive $archive -ProjectRoot $projectRoot
        # aapt2 on Windows can emit nested asset entry names containing backslashes.
        # APK/AssetManager names are slash-separated, so normalize before signing.
        foreach ($entry in @($archive.Entries | Where-Object { $_.FullName.Contains('\') })) {
            $normalizedName = $entry.FullName.Replace('\', '/')
            if ($archive.GetEntry($normalizedName)) { throw "APK entry collision: $normalizedName" }
            $replacement = $archive.CreateEntry($normalizedName, [IO.Compression.CompressionLevel]::Optimal)
            $replacement.LastWriteTime = $entry.LastWriteTime
            $inputStream = $entry.Open()
            $outputStream = $replacement.Open()
            try { $inputStream.CopyTo($outputStream) } finally { $inputStream.Dispose(); $outputStream.Dispose() }
            $entry.Delete()
        }
        foreach ($dexFile in Get-ChildItem -LiteralPath $dex -Filter '*.dex' -File) {
            [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $dexFile.FullName, $dexFile.Name, [IO.Compression.CompressionLevel]::Optimal) | Out-Null
        }
        foreach ($requiredEntry in @('AndroidManifest.xml', 'classes.dex', 'en-mnemonic-word-list.txt', 'assets/crypto-dependencies.lock.json', 'assets/THIRD_PARTY_NOTICES.txt', 'assets/licenses/Bech32-BSD-2-Clause.txt')) {
            if (-not $archive.GetEntry($requiredEntry)) { throw "Missing APK entry: $requiredEntry" }
        }
        if (@($archive.Entries | Where-Object { $_.FullName.Contains('\') }).Count -gt 0) { throw 'Invalid APK entry separators' }
    } finally { $archive.Dispose() }
    Invoke-BuildTool (Join-Path $sdkTools 'zipalign.exe') @('-p', '-f', '4', $unsigned, $aligned)
    $signingFolder = Join-Path $projectRoot '.local/build-signing'
    New-Item -ItemType Directory -Path $signingFolder -Force | Out-Null
    $debugStore = Join-Path $signingFolder 'debug.p12'
    if (-not (Test-Path -LiteralPath $debugStore)) {
        Invoke-BuildTool $keytool @('-genkeypair', '-keystore', $debugStore, '-storetype', 'PKCS12', '-alias', 'androiddebugkey', '-storepass', 'android', '-keypass', 'android', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000', '-dname', 'CN=Superfast Development,OU=Local Build,O=Superfast,C=CN', '-noprompt')
    }
    $apk = Join-Path $projectRoot ('build/superfast-wallet-android-' + $versionName + '-debug.apk')
    Invoke-BuildTool (Join-Path $sdkTools 'apksigner.bat') @('sign', '--ks', $debugStore, '--ks-key-alias', 'androiddebugkey', '--ks-pass', 'pass:android', '--key-pass', 'pass:android', '--out', $apk, $aligned)
    Invoke-BuildTool (Join-Path $sdkTools 'zipalign.exe') @('-c', '-p', '4', $apk)
    Invoke-BuildTool (Join-Path $sdkTools 'apksigner.bat') @('verify', '--verbose', '--print-certs', $apk)
    Invoke-BuildTool (Join-Path $sdkTools 'aapt2.exe') @('dump', 'badging', $apk)
    $hash = (Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash.ToLowerInvariant()
    $sourceHashesAfter = Get-SourceHashes
    if (($sourceHashesBefore | ConvertTo-Json -Compress) -ne ($sourceHashesAfter | ConvertTo-Json -Compress)) { throw 'Application sources changed during APK build; rebuild from frozen sources.' }
    [ordered]@{
        apk_sha256 = $hash
        source_tree_unchanged_during_build = $true
        sourceHashes = $sourceHashesBefore
    } | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath ($apk + '.sources.json') -Encoding utf8
    [IO.File]::WriteAllText($apk + '.sha256', "$hash  $([IO.Path]::GetFileName($apk))`n", [Text.UTF8Encoding]::new($false))
    Write-Output "APK: $apk"
    Write-Output "SHA256: $hash"
} finally {
    $env:JAVA_HOME = $originalJavaHome
    $env:PATH = $originalPath
}
