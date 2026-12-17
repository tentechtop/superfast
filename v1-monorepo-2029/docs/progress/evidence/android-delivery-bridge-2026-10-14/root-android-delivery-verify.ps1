param([string]$Apk,[ValidateSet('wallet','admin')][string]$Product)
$ErrorActionPreference = 'Stop'
$env:JAVA_HOME = 'D:\SoftwareSpace\JAVA\java21\jdk21'
$env:ANDROID_HOME = 'F:\DependencyLibrary\AndroidSdk'
& 'F:\workSpace2029\superfast\scripts\verify-android-preview.ps1' -Apk $Apk -Product $Product -Architectures x86_64 -RequireSourceFreshness | ConvertTo-Json -Depth 16
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
