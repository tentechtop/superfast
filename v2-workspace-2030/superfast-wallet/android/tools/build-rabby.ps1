[CmdletBinding()]
param(
    [string]$AndroidSdk = $env:ANDROID_HOME,
    [string]$JdkHome = $env:JAVA_HOME,
    [ValidateSet('arm64-v8a','armeabi-v7a','x86_64')] [string]$Architecture = 'arm64-v8a',
    [switch]$SkipPrepare,
    [switch]$PrepareOnly,
    [switch]$NativeOnly,
    [switch]$TestPackage,
    [string]$RepositoryAlias
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$repo = Join-Path $projectRoot 'rabby-mobile'
if ($RepositoryAlias) {
    $aliasRoot = [IO.Path]::GetFullPath($RepositoryAlias)
    # The short path must refer to this exact repository, never another checkout.
    $originalHead = & git -C $repo rev-parse HEAD
    $aliasHead = & git -C $aliasRoot rev-parse HEAD
    if ($LASTEXITCODE -ne 0 -or $originalHead -cne $aliasHead -or
        (Get-FileHash (Join-Path $repo 'yarn.lock')).Hash -ne (Get-FileHash (Join-Path $aliasRoot 'yarn.lock')).Hash) { throw 'Repository alias does not match this fixed source.' }
    $repo = $aliasRoot
}
$mobile = Join-Path $repo 'apps/mobile'
$yarn = Join-Path $repo '.yarn/releases/yarn-4.12.0.cjs'
$gitRoot = Split-Path (Split-Path (Get-Command git).Source)
$bash = Join-Path $gitRoot 'bin/bash.exe'
foreach ($required in @($yarn,$bash,(Join-Path $JdkHome 'bin/java.exe'),(Join-Path $AndroidSdk 'platforms/android-36/android.jar'),(Join-Path $AndroidSdk 'ndk/27.3.13750724/source.properties'),(Join-Path $projectRoot '.local/build-signing/debug.p12'))) {
    if (-not (Test-Path -LiteralPath $required -PathType Leaf)) { throw "Required build input missing: $required" }
}
function Run([string]$Directory,[string]$Executable,[string[]]$Arguments) {
    Push-Location $Directory
    try { & $Executable @Arguments; if ($LASTEXITCODE -ne 0) { throw "Build command failed ($LASTEXITCODE): $Executable" } }
    finally { Pop-Location }
}
function Yarn([string]$Directory,[string[]]$Arguments) { Run $Directory 'node' (@($yarn) + $Arguments) }
function Copy-Contents([string]$Source,[string]$Destination) {
    if (-not (Test-Path -LiteralPath $Source -PathType Container)) { throw "Generated asset directory missing: $Source" }
    New-Item -ItemType Directory -Path $Destination -Force | Out-Null
    Get-ChildItem -LiteralPath $Source | ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination $Destination -Recurse -Force }
}

# These project-specific build constants follow upstream's security-chain wiring.
# They are embedded app configuration, not a user password or a hardware secret.
# Keep them stable across previews; never reuse upstream deployment credentials.
$configDirectory = Join-Path $projectRoot '.local/rabby-build'
New-Item -ItemType Directory -Path $configDirectory -Force | Out-Null
$configFile = Join-Path $configDirectory 'build-config.json'
if (-not (Test-Path -LiteralPath $configFile)) {
    [ordered]@{
        mobileCode = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLowerInvariant()
        keyringCode = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLowerInvariant()
    } | ConvertTo-Json | Set-Content -LiteralPath $configFile -Encoding utf8
}
$configuration = Get-Content -LiteralPath $configFile -Raw | ConvertFrom-Json
if ($configuration.mobileCode -cnotmatch '^[a-f0-9]{64}$' -or $configuration.keyringCode -cnotmatch '^[a-f0-9]{64}$') { throw 'Invalid local preview build configuration.' }
$dotenvFile = Join-Path $configDirectory 'config.env'
[IO.File]::WriteAllText($dotenvFile, "RABBY_MOBILE_KR_PWD=$($configuration.keyringCode)`n", [Text.UTF8Encoding]::new($false))
$env:JAVA_HOME = $JdkHome
$env:ANDROID_HOME = $AndroidSdk
$env:ANDROID_SDK_ROOT = $AndroidSdk
$env:PATH = (Join-Path $gitRoot 'usr/bin') + ';' + (Join-Path $gitRoot 'bin') + ';' + (Join-Path $JdkHome 'bin') + ';' + $env:PATH
$env:SUPERFAST_MOBILE_CODE = $configuration.mobileCode
$env:SUPERFAST_SIGNING_STORE = Join-Path $projectRoot '.local/build-signing/debug.p12'
$env:SUPERFAST_NINJA = Join-Path $AndroidSdk 'cmake/4.0.2/bin/ninja.exe'
if (-not (Test-Path -LiteralPath $env:SUPERFAST_NINJA -PathType Leaf)) { throw 'The Windows preview requires the installed Ninja 1.12+ from SDK CMake 4.0.2.' }
$env:SUPERFAST_DOTENV_PATH = $dotenvFile
$env:SUPERFAST_APP_VERSION = '0.3.0-rabby-preview'
$env:RABBY_MOBILE_KR_PWD = $configuration.keyringCode
$env:RABBY_MOBILE_BUILD_ENV = if ($TestPackage) { 'regression' } else { 'production' }
$env:RABBY_MOBILE_BUILD_CHANNEL = if ($TestPackage) { 'selfhost-reg' } else { 'selfhost' }
$env:buildchannel = $env:RABBY_MOBILE_BUILD_CHANNEL
$env:APP_ENV = 'superfast'
$env:SENTRY_DISABLE_AUTO_UPLOAD = 'true'
$env:SENTRY_ALLOW_FAILURE = 'true'
$env:RABBY_MOBILE_METRO_MAX_WORKERS = '2'
$env:RABBY_MOBILE_METRO_NODE_MAX_OLD_SPACE_SIZE = '8192'
$env:NODE_OPTIONS = '--max-old-space-size=8192'

if (-not $SkipPrepare) {
    Yarn $repo @('build')
    # Upstream bridge script only rebuilds files within these resolved generated folders.
    $bridge = Join-Path $repo 'packages/rn-webview-bridge/scripts'
    $bridgeOutput = [IO.Path]::GetFullPath((Join-Path $bridge 'inpage-bridge/dist'))
    if (-not $bridgeOutput.StartsWith($repo + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw 'Unsafe generated bridge directory.' }
    Yarn (Join-Path $repo 'packages/rn-webview-bridge') @('exec','bash','./scripts/build-inpage-bridge.sh')
    Yarn (Join-Path $repo 'apps/mobile-local-pages') @('make-theme')
    Yarn (Join-Path $repo 'apps/mobile-local-pages') @('build','--mode','android')
    Copy-Contents (Join-Path $mobile 'assets/fonts') (Join-Path $mobile 'android/app/src/main/assets/fonts')
    New-Item -ItemType Directory -Path (Join-Path $mobile 'android/app/src/main/assets/custom') -Force | Out-Null
    Get-ChildItem -LiteralPath (Join-Path $mobile 'assets/custom') -Filter '*.js' -File | ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $mobile 'android/app/src/main/assets/custom') -Force }
    Copy-Contents (Join-Path $mobile 'assets/android/builtin-pages') (Join-Path $mobile 'android/app/src/main/assets/custom/builtin-pages')
    Yarn $mobile @('buildworker:prod:android','--max-workers','2')
}
if ($PrepareOnly) { Write-Output 'Rabby Android local assets prepared.'; return }

if (-not $NativeOnly) {
    Run $projectRoot 'node' @((Join-Path $PSScriptRoot 'rabby-dependency-notices.cjs'))
    $sourceHashesBefore = & node (Join-Path $PSScriptRoot 'rabby-source-hashes.cjs')
    if ($LASTEXITCODE -ne 0) { throw 'Could not capture build source hashes.' }
}
$variant = if ($TestPackage) { 'SuperfastAcceptance' } else { 'SuperfastPreview' }
$task = if ($NativeOnly) { ':app:externalNativeBuild' + $variant } else { ':app:assemble' + $variant }
Run (Join-Path $mobile 'android') '.\gradlew.bat' @($task,'-PsuperfastFork=true',('-PreactNativeArchitectures=' + $Architecture),'--no-daemon','--max-workers=2','--console=plain')
if ($NativeOnly) { Write-Output 'Rabby Android native compilation completed; no APK packaged.'; return }
$variantDirectory = $variant.Substring(0,1).ToLowerInvariant() + $variant.Substring(1)
$sourceApk = Join-Path $mobile ('android/app/build/outputs/apk/' + $variantDirectory + '/app-' + $variantDirectory + '.apk')
if (-not (Test-Path -LiteralPath $sourceApk -PathType Leaf)) { throw 'Gradle did not produce the preview APK.' }
$outputDirectory = Join-Path $projectRoot $(if ($TestPackage) { 'build/rabby-0.3.0-acceptance' } else { 'build/rabby-0.3.0' })
New-Item -ItemType Directory -Path $outputDirectory -Force | Out-Null
$apk = Join-Path $outputDirectory ('superfast-wallet-0.3.0-rabby-' + $(if ($TestPackage) { 'acceptance-' } else { 'preview-' }) + $Architecture + '.apk')
Copy-Item -LiteralPath $sourceApk -Destination $apk -Force
$buildTools = Join-Path $AndroidSdk 'build-tools/35.0.0'
Run $projectRoot (Join-Path $buildTools 'zipalign.exe') @('-c','-p','4',$apk)
Run $projectRoot (Join-Path $buildTools 'apksigner.bat') @('verify','--verbose','--print-certs',$apk)
Run $projectRoot (Join-Path $buildTools 'aapt2.exe') @('dump','badging',$apk)
$hash = (Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash.ToLowerInvariant()
$sourceHashesAfter = & node (Join-Path $PSScriptRoot 'rabby-source-hashes.cjs')
if ($LASTEXITCODE -ne 0 -or $sourceHashesBefore -cne $sourceHashesAfter) { throw 'Sources changed during build; freeze and rebuild before delivery.' }
[ordered]@{ apkSha256=$hash; sourceTreeUnchangedDuringBuild=$true; sourceHashes=($sourceHashesBefore | ConvertFrom-Json) } | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath ($apk + '.sources.json') -Encoding utf8
[IO.File]::WriteAllText($apk + '.sha256', "$hash  $([IO.Path]::GetFileName($apk))`n", [Text.UTF8Encoding]::new($false))
Write-Output "APK: $apk"
Write-Output "SHA256: $hash"
