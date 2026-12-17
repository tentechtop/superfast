[CmdletBinding()]
param([Parameter(Mandatory)][string]$Root, [int]$MaximumSeconds = 1800)
$ErrorActionPreference = 'Stop'
$taskRoot = [IO.Path]::GetFullPath($Root).TrimEnd('\')
$taskStageParent = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../tmp')).TrimEnd('\')
if ((Split-Path $taskRoot -Parent) -ne $taskStageParent -or (Split-Path $taskRoot -Leaf) -notlike 'superfast-stage-*') { throw 'New isolated stage required' }
$taskOutput = Join-Path $taskRoot 'resource-samples.jsonl'
if (Test-Path -LiteralPath $taskOutput) { throw 'Refusing to overwrite resource evidence' }
$taskDeadline = [DateTimeOffset]::UtcNow.AddSeconds($MaximumSeconds)
while ([DateTimeOffset]::UtcNow -lt $taskDeadline) {
    if (Test-Path -LiteralPath (Join-Path $taskRoot 'availability-report.json')) { break }
    $taskProcesses = @(Get-CimInstance Win32_Process -Filter "Name='superfast-node.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($taskRoot + '\') })
    # Core filenames may be frozen per-run. Match config directory ownership,
    # not historical PIDs or a broad executable name, and never signal a process.
    if ($taskProcesses.Count -eq 0) {
        $taskProcesses = @(Get-CimInstance Win32_Process | Where-Object { $_.Name.EndsWith('.exe') -and $_.CommandLine -and $_.CommandLine.Contains(' -config ') -and $_.CommandLine.Contains($taskRoot + '\') })
    }
    $taskSamples = @($taskProcesses | ForEach-Object {
        $taskProcess = Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue
        if ($taskProcess) { [ordered]@{ pid=$taskProcess.Id; startedAt=$taskProcess.StartTime.ToUniversalTime().ToString('o'); cpuSeconds=$taskProcess.CPU; workingSetBytes=$taskProcess.WorkingSet64; privateBytes=$taskProcess.PrivateMemorySize64; handles=$taskProcess.HandleCount } }
    })
    [ordered]@{at=[DateTimeOffset]::UtcNow.ToString('o'); scope='read-only exact new-stage config process ownership'; processes=$taskSamples} | ConvertTo-Json -Depth 4 -Compress | Add-Content -LiteralPath $taskOutput -Encoding utf8
    Start-Sleep -Seconds 5
}
