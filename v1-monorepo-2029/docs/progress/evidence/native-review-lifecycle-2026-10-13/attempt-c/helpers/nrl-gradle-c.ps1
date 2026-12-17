param([Parameter(Mandatory=$true)][string]$Preparation)
$ErrorActionPreference='Stop'
$taskMetadata=Get-Content -LiteralPath $Preparation -Raw | ConvertFrom-Json
$taskWorkspace=(Resolve-Path -LiteralPath '.').Path
$taskBuildRoot=(Resolve-Path -LiteralPath (Join-Path $taskWorkspace '.build/native-codec-diagnostic')).Path
$taskAndroid=(Resolve-Path -LiteralPath $taskMetadata.android).Path
if (-not $taskAndroid.StartsWith($taskBuildRoot+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)) { throw 'Android overlay escaped build root.' }
if ($taskMetadata.applicationId -ne 'com.superfastwallet.lifecyclediagnosticc') { throw 'Unexpected lifecycle AppId.' }
if (-not (Test-Path -LiteralPath $taskMetadata.entryFile -PathType Leaf)) { throw 'Lifecycle entry missing.' }
$env:JAVA_HOME=$taskMetadata.javaHome
$env:ANDROID_HOME=$taskMetadata.androidSdk
$env:PATH=(Join-Path $env:JAVA_HOME 'bin')+';'+$env:PATH
Push-Location -LiteralPath $taskAndroid
try {
    & (Join-Path $taskAndroid 'gradlew.bat') ':app:assembleCodecDiagnostic' '--offline' '--no-daemon' '--max-workers=2' '--console=plain' '-PreactNativeArchitectures=x86_64'
    $taskResult=$LASTEXITCODE
} finally { Pop-Location }
exit $taskResult
