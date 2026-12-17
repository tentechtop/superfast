param([ValidateSet('wallet','admin')][string]$Product)
$ErrorActionPreference = 'Stop'
$env:JAVA_HOME = 'D:\SoftwareSpace\JAVA\java21\jdk21'
$env:ANDROID_HOME = 'F:\DependencyLibrary\AndroidSdk'
$env:GRADLE_USER_HOME = 'F:\Users\hcg\.gradle'
Push-Location -LiteralPath (Join-Path 'F:\workSpace2029\superfast' "superfast-$Product/android")
try {
    & './gradlew.bat' ':app:assemblePreview' '--offline' '--no-daemon' '--max-workers=2' '--console=plain' '-PreactNativeArchitectures=x86_64'
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally { Pop-Location }
