$ErrorActionPreference = 'Stop'
$taskRoot = (Resolve-Path -LiteralPath '.build/emulator-avd').Path
$taskEvidence = (Resolve-Path -LiteralPath 'docs/progress/evidence/wallet-app-icon-2026-10-15').Path
$taskAdb = 'F:/DependencyLibrary/AndroidSdk/platform-tools/adb.exe'
$taskDevices = & $taskAdb devices -l
if ($LASTEXITCODE -ne 0) { throw 'ADB inventory failed.' }
if ($taskDevices -match 'emulator-5554') { Write-Output 'Existing emulator found; no new launch.'; exit 0 }
if (Get-CimInstance Win32_Process -Filter "Name='emulator.exe' OR Name='qemu-system-x86_64.exe' OR Name='qemu-system-x86_64-headless.exe'") { throw 'Preserve existing emulator process.' }
$taskIni = Get-Content -LiteralPath (Join-Path $taskRoot 'superfast-m0-preview.ini') -Raw
if (-not $taskIni.Contains('path=' + (Join-Path $taskRoot 'superfast-m0-preview.avd'))) { throw 'Unexpected AVD identity.' }
$env:ANDROID_AVD_HOME = $taskRoot
$env:ANDROID_HOME = 'F:/DependencyLibrary/AndroidSdk'
$taskArguments = @('-avd', 'superfast-m0-preview', '-port', '5554', '-no-audio', '-no-snapshot', '-gpu', 'swiftshader')
$taskProcess = Start-Process -FilePath 'F:/DependencyLibrary/AndroidSdk/emulator/emulator.exe' -ArgumentList $taskArguments -WindowStyle Normal -PassThru -RedirectStandardOutput (Join-Path $taskEvidence 'emulator.stdout.raw') -RedirectStandardError (Join-Path $taskEvidence 'emulator.stderr.raw')
[ordered]@{ at = [DateTime]::UtcNow.ToString('o'); pid = $taskProcess.Id; avd = 'superfast-m0-preview'; avdRoot = $taskRoot; arguments = $taskArguments; windowStyle = 'Normal'; preserveUserdata = $true; phoneOperated = $false; authorization = 'Existing user request to use and open this task AVD for wallet testing.' } | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $taskEvidence 'emulator-start.json') -Encoding utf8
Write-Output "Opened existing wallet AVD window, helper PID $($taskProcess.Id)."
