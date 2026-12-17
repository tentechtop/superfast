param([Parameter(Mandatory = $true)][string]$Payload)
$ErrorActionPreference = 'Stop'
if (-not ('SuperfastAcceptanceWindows' -as [type])) {
    Add-Type @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class SuperfastAcceptanceWindows {
    delegate bool Callback(IntPtr window, IntPtr parameter);
    [DllImport("user32.dll")] static extern bool EnumWindows(Callback callback, IntPtr parameter);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr window, StringBuilder text, int count);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr window, uint message, IntPtr w, IntPtr l);
    public static IntPtr Find(int pid) {
        IntPtr found = IntPtr.Zero;
        EnumWindows((window, parameter) => {
            uint owner; GetWindowThreadProcessId(window, out owner);
            if (owner != pid) return true;
            var title = new StringBuilder(256); GetWindowText(window, title, title.Capacity);
            if (title.ToString() != "superfast Cosmos Node") return true;
            found = window; return false;
        }, IntPtr.Zero);
        return found;
    }
    public static bool Close(int pid) {
        var window = Find(pid);
        return window != IntPtr.Zero && PostMessage(window, 0x10, IntPtr.Zero, IntPtr.Zero);
    }
}
'@
}
$source = (Resolve-Path -LiteralPath $Payload).Path
if (Test-Path -LiteralPath (Join-Path $source 'data')) { throw 'Payload must not contain user data' }
$stageParent = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../../superfast-node/tmp'))
$stage = Join-Path $stageParent ('superfast-stage-cosmos-installed-' + [Guid]::NewGuid().ToString('N').Substring(0, 10))
$application = Join-Path $stage 'application'
New-Item -ItemType Directory -Path $application | Out-Null
Get-ChildItem -LiteralPath $source -Force | Copy-Item -Destination $application -Recurse
$executable = Join-Path $application 'superfast Cosmos Node.exe'
$started = [System.Diagnostics.Stopwatch]::StartNew()
$process = $null
$repeat = $null
$result = [ordered]@{ stage = $stage; executable = $executable; installerExecuted = $false }
try {
    $process = Start-Process -FilePath $executable -WorkingDirectory $application -WindowStyle Hidden -PassThru
    while ($started.Elapsed.TotalSeconds -lt 30) {
        Start-Sleep -Milliseconds 100
        $process.Refresh()
        if ($process.HasExited) { throw "Application exited before window: $($process.ExitCode)" }
        if ([SuperfastAcceptanceWindows]::Find($process.Id) -ne [IntPtr]::Zero) { break }
    }
    if ([SuperfastAcceptanceWindows]::Find($process.Id) -eq [IntPtr]::Zero) { throw 'No main window within 30 seconds' }
    $result.windowMilliseconds = $started.ElapsedMilliseconds
    $children = @(Get-CimInstance Win32_Process | Where-Object { $_.ParentProcessId -eq $process.Id })
    $result.rendererPresent = @($children | Where-Object { $_.Name -eq 'superfast Cosmos Node.exe' -and $_.CommandLine -match '--type=renderer' }).Count -gt 0
    if (-not $result.rendererPresent) { throw 'No Electron child process' }
    $result.nodesStarted = @($children | Where-Object { $_.Name -eq 'superfastd.exe' }).Count
    if ($result.nodesStarted -ne 0) { throw 'Application automatically started a node' }
    $result.dataDirectory = Join-Path $application 'data/cosmos'
    if (-not (Test-Path -LiteralPath $result.dataDirectory)) { throw 'Missing isolated data directory' }
    $result.walletCreated = Test-Path -LiteralPath (Join-Path $result.dataDirectory 'wallet-vault.json')
    if ($result.walletCreated) { throw 'Application automatically created a wallet' }
    $repeat = Start-Process -FilePath $executable -WorkingDirectory $application -WindowStyle Hidden -PassThru
    if (-not $repeat.WaitForExit(15000)) { throw 'Second instance did not exit' }
    $result.secondInstanceExitCode = $repeat.ExitCode
    if ($repeat.ExitCode -ne 0) { throw 'Second instance failed' }
} finally {
    foreach ($owned in @($repeat, $process)) {
        if ($null -ne $owned) {
            $owned.Refresh()
            if (-not $owned.HasExited) {
                if (-not [SuperfastAcceptanceWindows]::Close($owned.Id)) { throw "Cannot gracefully close acceptance process $($owned.Id)" }
                if (-not $owned.WaitForExit(30000)) { throw "Acceptance process $($owned.Id) did not gracefully exit" }
            }
        }
    }
    if ($null -ne $process -and $process.HasExited) { $result.exitCode = $process.ExitCode }
    $result | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $stage 'installed-payload-startup.json') -Encoding utf8
}
if ($process.ExitCode -ne 0) { throw "Application exited with code $($process.ExitCode)" }
$result | ConvertTo-Json -Depth 5
