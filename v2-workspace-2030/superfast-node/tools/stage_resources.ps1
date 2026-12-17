[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$Root,
    [ValidateRange(5,3600)][int]$DurationSeconds=90,
    [ValidateRange(1,30)][int]$SampleSeconds=3
)
# Read-only local process/RPC sampling. No credentials or raw configs are saved.
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$taskRepo=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$taskRoot=[IO.Path]::GetFullPath($Root)
if([IO.Path]::GetDirectoryName($taskRoot) -ne (Join-Path $taskRepo 'tmp') -or [IO.Path]::GetFileName($taskRoot) -notmatch '^superfast-stage-[A-Za-z0-9-]+$'){throw 'Only this project isolated local stage is allowed'}
function Assert-StagePath([string]$Path){
    $taskCheck=[IO.Path]::GetFullPath($Path)
    if($taskCheck -ne $taskRoot -and -not $taskCheck.StartsWith($taskRoot+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)){throw 'Resource input escapes stage'}
    while($taskCheck -and $taskCheck -ne $taskRepo){
        $taskItem=Get-Item -LiteralPath $taskCheck -Force
        if($taskItem.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Resource input contains a junction or symbolic link'}
        $taskCheck=[IO.Path]::GetDirectoryName($taskCheck)
    }
}
Assert-StagePath $taskRoot
Assert-StagePath (Join-Path $taskRoot 'manifest.json')
if(Test-Path -LiteralPath (Join-Path $taskRoot 'resources-report.json')){throw 'Preserve the existing resource report; prepare a new stage'}
$taskManifest=Get-Content -LiteralPath (Join-Path $taskRoot 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if([IO.Path]::GetFullPath($taskManifest.root) -ne $taskRoot -or -not $taskManifest.chain_id.StartsWith('superfast-stage-') -or $taskManifest.nodes.Count -ne 4){throw 'Stage identity mismatch'}
$taskBinary=Join-Path $taskRoot 'bin/superfast-node.exe'
Assert-StagePath $taskBinary
if((Get-FileHash -LiteralPath $taskBinary -Algorithm SHA256).Hash -ne $taskManifest.binary_sha256){throw 'Stage binary changed'}
Assert-StagePath (Join-Path $taskRoot 'processes.json')
$taskRecords=@(Get-Content -LiteralPath (Join-Path $taskRoot 'processes.json') -Raw -Encoding UTF8 | ConvertFrom-Json)
if(@($taskManifest.nodes.index | Sort-Object -Unique).Count -ne 4 -or (@($taskManifest.nodes.index | Sort-Object) -join ',') -ne '1,2,3,4' -or @($taskManifest.nodes.rpc | Sort-Object -Unique).Count -ne 4 -or @($taskManifest.nodes.peer_id | Sort-Object -Unique).Count -ne 4){throw 'Four distinct stage identities and RPCs required'}
if($taskRecords.Count -ne 4 -or @($taskRecords.pid | Sort-Object -Unique).Count -ne 4){throw 'Four distinct process records required'}
$taskProcesses=@{}
$taskData=@{}
foreach($taskNode in $taskManifest.nodes){
    $taskUri=[Uri]$taskNode.rpc
    if($taskUri.Scheme -ne 'http' -or $taskUri.Host -ne '127.0.0.1' -or $taskUri.IsDefaultPort -or $taskUri.UserInfo -or $taskUri.Query){throw 'Sampler only accepts loopback RPC'}
    $taskRecord=@($taskRecords | Where-Object index -eq $taskNode.index)
    if($taskRecord.Count -ne 1){throw 'Each stage node needs exactly one process record'}
    $taskProcess=Get-CimInstance Win32_Process -Filter ('ProcessId = '+[int]$taskRecord[0].pid)
    if($null -eq $taskProcess -or [IO.Path]::GetFullPath($taskProcess.ExecutablePath) -ne $taskBinary -or -not $taskProcess.CommandLine.Contains([string]$taskNode.config)){throw 'PID identity does not match stage'}
    Assert-StagePath $taskNode.config
    $taskSettings=Get-Content -LiteralPath $taskNode.config -Raw -Encoding UTF8 | ConvertFrom-Json
    $taskPath=[IO.Path]::GetFullPath($taskSettings.data_path)
    if(-not $taskPath.StartsWith((Join-Path $taskRoot 'data')+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)){throw 'Data directory escapes this stage'}
    Assert-StagePath $taskPath
    $taskProcesses[[int]$taskNode.index]=[int]$taskRecord[0].pid
    $taskData[[int]$taskNode.index]=$taskPath
}
function Measure-StageFiles([string]$Path){
    $taskFiles=@(Get-ChildItem -LiteralPath $Path -File -Recurse -Force)
    $taskLinks=@(Get-ChildItem -LiteralPath $Path -Recurse -Force | Where-Object {$_.Attributes -band [IO.FileAttributes]::ReparsePoint})
    if($taskLinks.Count){throw 'Data directory contains reparse points'}
    [long]$taskBytes=0
    foreach($taskFile in $taskFiles){$taskBytes+=$taskFile.Length}
    return @{logical_file_bytes=$taskBytes;files=$taskFiles.Count}
}
$taskStarted=[DateTimeOffset]::UtcNow
$taskReport=@{chain_id=$taskManifest.chain_id;complete=$false;started_at=$taskStarted.ToString('o');duration_requested_seconds=$DurationSeconds;sample_seconds=$SampleSeconds;target=@{cpus=8;memory_gib=16};measurement='Four local processes; configured Go concurrency is not dedicated hardware emulation. Windows WorkingSet=resident, PrivateMemory=private commit. File bytes are logical lengths, not allocated sectors/compression. CPU intervals use a per-process monotonic clock and weighted totals.';initial=@();samples=@();summary=@()}
try {
    $taskLastCpu=@{}
    $taskClock=[Diagnostics.Stopwatch]::StartNew()
    $taskLastTime=@{}
    foreach($taskNode in $taskManifest.nodes){
        $taskProcess=Get-Process -Id $taskProcesses[[int]$taskNode.index]
        $taskLastCpu[[int]$taskNode.index]=$taskProcess.TotalProcessorTime.TotalSeconds
        $taskLastTime[[int]$taskNode.index]=$taskClock.Elapsed.TotalSeconds
        $taskReport.initial+=@{index=$taskNode.index;pid=$taskProcess.Id;cpu_seconds=$taskProcess.TotalProcessorTime.TotalSeconds;storage=(Measure-StageFiles $taskData[[int]$taskNode.index])}
    }
    while($taskClock.Elapsed.TotalSeconds -lt $DurationSeconds){
        $taskRemaining=$DurationSeconds-$taskClock.Elapsed.TotalSeconds
        Start-Sleep -Milliseconds ([Math]::Max(1,[Math]::Ceiling(1000*[Math]::Min($SampleSeconds,$taskRemaining))))
        foreach($taskNode in $taskManifest.nodes){
            $taskIndex=[int]$taskNode.index
            $taskProcess=Get-Process -Id $taskProcesses[$taskIndex]
            $taskBody='{"jsonrpc":"2.0","id":1,"method":"getMetrics","params":[]}'
            $taskReply=Invoke-RestMethod -Uri $taskNode.rpc -Method Post -ContentType 'application/json' -Body $taskBody -TimeoutSec 4 -MaximumRedirection 0 -NoProxy
            if($taskReply.PSObject.Properties.Name -contains 'error' -or $taskReply.jsonrpc -ne '2.0' -or $taskReply.id -ne 1){throw 'Metrics RPC failed'}
            $taskMetrics=$taskReply.result
            if($taskMetrics.peer_id -ne $taskNode.peer_id -or $taskMetrics.gomaxprocs -ne 8){throw 'Node identity or intended Go CPU budget differs'}
            $taskProcess.Refresh()
            $taskCpu=$taskProcess.TotalProcessorTime.TotalSeconds
            $taskNow=$taskClock.Elapsed.TotalSeconds
            $taskElapsed=$taskNow-$taskLastTime[$taskIndex]
            $taskCpuDelta=$taskCpu-$taskLastCpu[$taskIndex]
            $taskReport.samples+=@{index=$taskIndex;elapsed_seconds=$taskNow;interval_seconds=$taskElapsed;cpu_seconds_delta=$taskCpuDelta;finalized_height=$taskMetrics.finalized_height;working_set_bytes=$taskProcess.WorkingSet64;private_commit_bytes=$taskProcess.PrivateMemorySize64;go_heap_alloc_bytes=$taskMetrics.runtime_heap_alloc_bytes;go_runtime_sys_bytes=$taskMetrics.runtime_sys_bytes;rpc_resident_bytes=$taskMetrics.runtime_rss_bytes;goroutines=$taskMetrics.runtime_goroutines;gomaxprocs=$taskMetrics.gomaxprocs;go_memory_limit_bytes=$taskMetrics.go_memory_limit_bytes;cpu_percent_of_8=100*$taskCpuDelta/($taskElapsed*8)}
            $taskLastCpu[$taskIndex]=$taskCpu
            $taskLastTime[$taskIndex]=$taskNow
        }
    }
    foreach($taskNode in $taskManifest.nodes){
        $taskIndex=[int]$taskNode.index
        $taskSamples=@($taskReport.samples | Where-Object index -eq $taskIndex)
        $taskInitial=@($taskReport.initial | Where-Object index -eq $taskIndex)[0]
        $taskStorage=Measure-StageFiles $taskData[$taskIndex]
        $taskCpuSum=($taskSamples | Measure-Object cpu_seconds_delta -Sum).Sum
        $taskTimeSum=($taskSamples | Measure-Object interval_seconds -Sum).Sum
        $taskReport.summary+=@{index=$taskIndex;samples=$taskSamples.Count;peak_working_set_bytes=($taskSamples | Measure-Object working_set_bytes -Maximum).Maximum;peak_private_commit_bytes=($taskSamples | Measure-Object private_commit_bytes -Maximum).Maximum;peak_go_heap_alloc_bytes=($taskSamples | Measure-Object go_heap_alloc_bytes -Maximum).Maximum;mean_cpu_percent_of_8=100*$taskCpuSum/($taskTimeSum*8);final_storage=$taskStorage;logical_growth_bytes=$taskStorage.logical_file_bytes-$taskInitial.storage.logical_file_bytes}
    }
    $taskReport.complete=$true
} catch {
    $taskReport.error=$_.Exception.Message
    throw
} finally {
    $taskReport.finished_at=[DateTimeOffset]::UtcNow.ToString('o')
    [IO.File]::WriteAllText((Join-Path $taskRoot 'resources-report.json'),($taskReport | ConvertTo-Json -Depth 12),[Text.UTF8Encoding]::new($false))
}
Write-Output 'Stage process memory/CPU/logical storage sampling completed.'
