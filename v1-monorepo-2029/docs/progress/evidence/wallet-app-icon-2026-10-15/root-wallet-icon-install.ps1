$ErrorActionPreference = 'Stop'
$env:JAVA_HOME = 'D:/SoftwareSpace/JAVA/java21/jdk21'
$env:ANDROID_HOME = 'F:/DependencyLibrary/AndroidSdk'
$env:PATH = 'D:/SoftwareSpace/nodejs;' + $env:PATH
$taskDir = 'docs/progress/evidence/wallet-app-icon-2026-10-15'
$taskApk = 'superfast-wallet/android/app/build/outputs/apk/preview/app-preview.apk'
$taskPrior = "$taskDir/apk-check.json"
$taskCheck = if (Test-Path -LiteralPath $taskPrior) { Get-Content -LiteralPath $taskPrior -Raw | ConvertFrom-Json } else { & ./scripts/verify-android-preview.ps1 -Apk $taskApk -Product wallet -Architectures x86_64 -RequireSourceFreshness }
if ($taskCheck.result -ne 'passed') { throw 'Package verification failed.' }
if ((Get-FileHash -LiteralPath $taskApk -Algorithm SHA256).Hash.ToLowerInvariant() -ne $taskCheck.sha256) { throw 'Package changed after verification.' }
$taskCheck | ConvertTo-Json -Depth 12 | Set-Content "$taskDir/apk-check.json" -Encoding utf8
$taskArtifactDirectory = '.build/wallet-app-icon-2026-10-15'
New-Item -ItemType Directory -Path $taskArtifactDirectory -Force | Out-Null
$taskArtifact = Join-Path $taskArtifactDirectory 'superfast-wallet-0.0.1-preview-x86_64.apk'
Copy-Item -LiteralPath $taskApk -Destination $taskArtifact
$taskAapt = 'F:/DependencyLibrary/AndroidSdk/build-tools/36.0.0/aapt.exe'
& $taskAapt dump --values resources $taskArtifact > "$taskDir/apk-resources.raw"
if ($LASTEXITCODE -ne 0) { throw 'Compiled resource decode failed.' }
& $taskAapt dump xmltree $taskArtifact AndroidManifest.xml > "$taskDir/apk-manifest.raw"
if ($LASTEXITCODE -ne 0) { throw 'Compiled manifest decode failed.' }
$taskAdb = 'F:/DependencyLibrary/AndroidSdk/platform-tools/adb.exe'
$taskIdentityBytes = & 'D:/SoftwareSpace/nodejs/node.exe' -e 'const c=require("node:child_process"),f=require("node:fs");const r=c.spawnSync("F:/DependencyLibrary/AndroidSdk/platform-tools/adb.exe",["-s","emulator-5554","emu","avd","name"]);f.writeFileSync("docs/progress/evidence/wallet-app-icon-2026-10-15/avd-identity.raw",r.stdout);process.exit(r.status??1);'
$taskIdentity = (Get-Content "$taskDir/avd-identity.raw" -Raw) -replace "`r{1,2}`n", "`n"
if ($LASTEXITCODE -ne 0 -or $taskIdentity -ne "superfast-m0-preview`nOK`n") { throw 'Unexpected emulator identity.' }
$taskBoot = (& $taskAdb -s emulator-5554 shell getprop sys.boot_completed | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or $taskBoot -ne '1') { throw 'Emulator not booted.' }
$taskUidBefore = (& $taskAdb -s emulator-5554 shell cmd package list packages -U com.superfastwallet.preview | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or $taskUidBefore -notmatch '^package:com\.superfastwallet\.preview uid:\d+$') { throw 'Existing wallet missing; preserve other apps.' }
$taskInstall = & $taskAdb -s emulator-5554 install -r $taskArtifact 2>&1
$taskInstall | Set-Content "$taskDir/adb-install.raw" -Encoding utf8
if ($LASTEXITCODE -ne 0 -or ($taskInstall -join "`n") -notmatch '(?m)^Success\s*$') { throw 'Wallet update failed.' }
$taskUidAfter = (& $taskAdb -s emulator-5554 shell cmd package list packages -U com.superfastwallet.preview | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or $taskUidBefore -ne $taskUidAfter) { throw 'Wallet UID changed.' }
& $taskAdb -s emulator-5554 shell am start -W -n com.superfastwallet.preview/com.superfastwallet.MainActivity > "$taskDir/adb-launch.raw"
if ($LASTEXITCODE -ne 0) { throw 'Wallet launch failed.' }
$taskForeground = @(& $taskAdb -s emulator-5554 shell dumpsys activity activities | Select-String 'topResumedActivity=|mResumedActivity:')
$taskForeground | Set-Content "$taskDir/wallet-foreground.raw" -Encoding utf8
if ($LASTEXITCODE -ne 0 -or ($taskForeground -join "`n") -notmatch 'com\.superfastwallet\.preview/com\.superfastwallet\.MainActivity') { throw 'Wallet not foreground.' }
[ordered]@{ result='passed'; at=[DateTime]::UtcNow.ToString('o'); apk=$taskArtifact; sha256=(Get-FileHash -LiteralPath $taskArtifact -Algorithm SHA256).Hash.ToLowerInvariant(); bytes=(Get-Item -LiteralPath $taskArtifact).Length; avd='superfast-m0-preview'; serial='emulator-5554'; uidBefore=$taskUidBefore; uidAfter=$taskUidAfter; installedWith='adb install -r'; walletForeground=$true; dataCleared=$false; adminUpdated=$false; configurationRead=$false; nativeDeviceLockChanged=$false; signing='existing public debug preview certificate'; scope='Actual wallet icon preview update, same package/UID, source-fresh normal Hermes bundle. iOS source resources only; no chain or wallet funds acceptance.' } | ConvertTo-Json -Depth 6 | Set-Content "$taskDir/install.json" -Encoding utf8
Write-Output 'Wallet updated with new icon, same package/UID, normal product foreground.'
