param([ValidateSet('wallet','admin')][string]$Product)
$ErrorActionPreference = 'Stop'
$env:JAVA_HOME = 'D:\SoftwareSpace\JAVA\java21\jdk21'
$env:ANDROID_HOME = 'F:\DependencyLibrary\AndroidSdk'
$env:GRADLE_USER_HOME = 'F:\Users\hcg\.gradle'
$taskRoot = 'F:\workSpace2029\superfast'
Push-Location -LiteralPath (Join-Path $taskRoot "superfast-$Product/android")
try {
    & './gradlew.bat' ':app:assemblePreview' '--offline' '--no-daemon' '--max-workers=2' '--console=plain' '-PreactNativeArchitectures=x86_64' '-I' (Join-Path $taskRoot 'tests/native/task-journal-rn/product-build.init.gradle') "-PsuperfastJournalProduct=$Product"
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally { Pop-Location }
