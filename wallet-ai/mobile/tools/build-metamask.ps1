[CmdletBinding()]
param(
    [string]$AndroidSdk = $env:ANDROID_HOME,
    [string]$JdkHome = $env:JAVA_HOME,
    [string]$CmakeStagingDirectory,
    [string]$OutputDirectory,
    [string]$OutputFileName = 'superfast-wallet-0.5.0-dev-preview-arm64-v8a.apk',
    [string]$GradleJvmArgs = '-Xmx4g -XX:MaxMetaspaceSize=2048m',
    [ValidateRange(1, 16)][int]$MaxWorkers = 2,
    [switch]$SkipPrepare,
    [switch]$PrepareOnly,
    [switch]$ConfigureOnly
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$androidProject = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$repo = Join-Path $androidProject 'metamask-mobile'
$yarn = Join-Path $repo '.yarn/releases/yarn-4.14.1.cjs'
$ninja = Join-Path $AndroidSdk 'cmake/4.0.2/bin/ninja.exe'
foreach ($inputFile in @($yarn, (Join-Path $JdkHome 'bin/java.exe'), (Join-Path $AndroidSdk 'platforms/android-36/android.jar'), (Join-Path $AndroidSdk 'ndk/27.1.12297006/source.properties'), $ninja, (Join-Path $androidProject '.local/build-signing/debug.p12'))) {
    if (-not (Test-Path -LiteralPath $inputFile -PathType Leaf)) { throw "Required input missing: $inputFile" }
}
$env:JAVA_HOME = $JdkHome
$env:ANDROID_HOME = $AndroidSdk
$env:ANDROID_SDK_ROOT = $AndroidSdk
$env:PATH = (Join-Path $JdkHome 'bin') + ';' + $env:PATH
$env:SUPERFAST_BUILD = 'true'
$env:SUPERFAST_NINJA = [IO.Path]::GetFullPath($ninja)
$env:SUPERFAST_CMAKE_STAGING = if ($CmakeStagingDirectory) {
    [IO.Path]::GetFullPath($CmakeStagingDirectory)
} else {
    Join-Path $repo '.cxx/sf'
}
$env:SUPERFAST_SIGNING_STORE = Join-Path $androidProject '.local/build-signing/debug.p12'
$env:METAMASK_BUILD_TYPE = 'main'
$env:METAMASK_ENVIRONMENT = 'production'
$env:TOOL_USAGE_COLLECTION_OPT_IN = 'false'
$env:SKILLS_AUTO_UPDATE = '0'
$env:EXPO_NO_TELEMETRY = '1'
$env:EXPO_NO_DOTENV = '1'
$env:SENTRY_DISABLE_AUTO_UPLOAD = 'true'
$env:SENTRY_ALLOW_FAILURE = 'true'
$env:METRO_MAX_WORKERS = '2'
$env:METRO_ADDITIONAL_ARTIFACT_DIRS = '.cxx,android/.gradle,android/app/.cxx,android/app/build,android/build,tests/coverage'
$env:NODE_OPTIONS = '--max-old-space-size=12288'
# No upstream secrets or test fixture overrides. A custom RPC needs no Infura key.
$env:MM_INFURA_PROJECT_ID = 'superfast-unconfigured'
$env:MM_SENTRY_DSN = ''
$env:SEGMENT_WRITE_KEY = ''
$env:SEGMENT_PROXY_URL = ''
$env:MM_BRAZE_API_KEY_ANDROID = ''
$env:MM_BRAZE_SDK_ENDPOINT = ''
$env:MM_BRANCH_KEY_LIVE = ''
$env:MM_BRANCH_KEY_TEST = ''
$env:HAS_TEST_OVERRIDES = 'false'
$env:SEEDLESS_ONBOARDING_ENABLED = 'false'
$env:E2E = 'false'
function Run([string]$Directory, [string]$Executable, [string[]]$Arguments) {
    Push-Location $Directory
    try { & $Executable @Arguments; if ($LASTEXITCODE -ne 0) { throw "Command failed ($LASTEXITCODE): $Executable" } }
    finally { Pop-Location }
}
if (-not $SkipPrepare) {
    Run $repo 'node' @($yarn, 'install', '--immutable')
    Run $repo 'node' @($yarn, 'patch-package', '--error-on-fail')
    $notice = Get-Content -LiteralPath (Join-Path $repo 'docs/superfast-preview-notice.html') -Raw
    $noticeJson = ConvertTo-Json -InputObject $notice -Compress
    [IO.File]::WriteAllText((Join-Path $repo 'app/util/termsOfUse/termsOfUseContent.ts'), "export default $noticeJson;`n", [Text.UTF8Encoding]::new($false))
    # Build directly through webpack: the upstream shell script deletes dist first.
    # This entrypoint needs no recursive deletion and works in Windows PowerShell.
    Run (Join-Path $repo 'scripts/inpage-bridge') 'node' @($yarn, 'webpack', '--config', 'webpack.config.js')
    Copy-Item -LiteralPath (Join-Path $repo 'scripts/inpage-bridge/dist/index.js') -Destination (Join-Path $repo 'app/core/InpageBridgeWeb3.js') -Force
}
if ($PrepareOnly) { return }
$task = if ($ConfigureOnly) { ':app:tasks' } else { ':app:assembleSuperfastRelease' }
if (-not $ConfigureOnly) {
    # Removed branding assets can remain in React Native's generated resource
    # directory after an incremental build. Clean before packaging so the APK
    # cannot carry deleted Fox/MetaMask resources forward.
    Run (Join-Path $repo 'android') '.\gradlew.bat' @(':app:clean', '--no-daemon', "--max-workers=$MaxWorkers", "-Dorg.gradle.jvmargs=$GradleJvmArgs", '--console=plain')
}
Run (Join-Path $repo 'android') '.\gradlew.bat' @($task, '-PreactNativeArchitectures=arm64-v8a', '--no-daemon', "--max-workers=$MaxWorkers", "-Dorg.gradle.jvmargs=$GradleJvmArgs", '--console=plain')
if ($ConfigureOnly) { return }
$built = Join-Path $repo 'android/app/build/outputs/apk/superfast/release/app-superfast-release.apk'
if (-not (Test-Path -LiteralPath $built -PathType Leaf)) { throw 'Gradle completed without the expected APK.' }
$verification = & (Join-Path $PSScriptRoot 'verify-metamask-package.ps1') -ApkPath $built -AndroidSdk $AndroidSdk
$resolvedOutputDirectory = if ($OutputDirectory) {
    [IO.Path]::GetFullPath($OutputDirectory)
} else {
    Join-Path $androidProject 'build/metamask-0.5.0-dev'
}
if (-not $OutputFileName -or [IO.Path]::GetFileName($OutputFileName) -cne $OutputFileName) {
    throw 'OutputFileName must be a file name without a directory.'
}
New-Item -ItemType Directory -Path $resolvedOutputDirectory -Force | Out-Null
$output = Join-Path $resolvedOutputDirectory $OutputFileName
Copy-Item -LiteralPath $built -Destination $output -Force
$verification | Set-Content -LiteralPath ($output + '.verification.json') -Encoding utf8
(Get-FileHash -LiteralPath $output -Algorithm SHA256).Hash.ToLowerInvariant() | Set-Content -LiteralPath ($output + '.sha256')
Write-Output $output
