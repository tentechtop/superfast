$ErrorActionPreference='Stop'
$taskWorkspace=(Resolve-Path -LiteralPath '.').Path
$taskAvdRoot=(Resolve-Path -LiteralPath '.build/emulator-avd').Path
$taskEvidence=Join-Path $taskWorkspace 'docs/progress/evidence/android-journal-host-2026-10-14'
$taskIni=Get-Content -LiteralPath (Join-Path $taskAvdRoot 'superfast-m0-preview.ini') -Raw
if (-not $taskIni.Contains('path='+(Join-Path $taskAvdRoot 'superfast-m0-preview.avd'))) { throw 'Task AVD path mismatch.' }
$taskDevices=& F:/DependencyLibrary/AndroidSdk/platform-tools/adb.exe devices -l
if ($LASTEXITCODE -ne 0 -or ($taskDevices -match 'emulator-5554')) { throw 'Do not overlap an emulator.' }
if (Get-CimInstance Win32_Process -Filter "Name='emulator.exe' OR Name='qemu-system-x86_64.exe' OR Name='qemu-system-x86_64-headless.exe'") { throw 'Existing emulator process must be preserved.' }
$env:ANDROID_AVD_HOME=$taskAvdRoot
$env:ANDROID_HOME='F:\DependencyLibrary\AndroidSdk'
$taskArgs=@('-avd','superfast-m0-preview','-port','5554','-no-window','-no-audio','-no-snapshot-save','-gpu','swiftshader')
$taskBegan=[DateTime]::UtcNow.ToString('o')
$taskProcess=Start-Process -FilePath 'F:\DependencyLibrary\AndroidSdk\emulator\emulator.exe' -ArgumentList $taskArgs -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $taskEvidence 'task-emulator.stdout.raw') -RedirectStandardError (Join-Path $taskEvidence 'task-emulator.stderr.raw')
[ordered]@{startedAtUtc=$taskBegan;pid=$taskProcess.Id;avd='superfast-m0-preview';avdRoot=$taskAvdRoot;arguments=$taskArgs;preserveUserdata=$true;physicalPhoneOperated=$false;scope='Resume exact prior product-evidence AVD with unchanged userdata, no wipe/reset/PIN or API changes; restore existing wallet preview foreground after real device readiness.'}|ConvertTo-Json -Depth 5|Set-Content -LiteralPath (Join-Path $taskEvidence 'emulator-process.json') -Encoding utf8
Write-Output "Resumed task-owned AVD helper PID $($taskProcess.Id)."
