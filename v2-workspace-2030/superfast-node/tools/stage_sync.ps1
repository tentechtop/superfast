[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$Root,
    [ValidateRange(3,1000000)][int]$MinimumHeight=1000
)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$taskRepo=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$taskAllowed=[IO.Path]::GetFullPath((Join-Path $taskRepo 'tmp'))+[IO.Path]::DirectorySeparatorChar
$taskRoot=[IO.Path]::GetFullPath($Root)
if(-not $taskRoot.StartsWith($taskAllowed,[StringComparison]::OrdinalIgnoreCase) -or -not ([IO.Path]::GetFileName($taskRoot)).StartsWith('superfast-stage-')){throw 'Only an isolated tmp/superfast-stage-* network is permitted'}
$taskController=Join-Path $PSScriptRoot 'stage_hotstuff2.ps1'
$taskManifest=Get-Content -LiteralPath (Join-Path $taskRoot 'manifest.json') -Raw | ConvertFrom-Json
if([IO.Path]::GetFullPath($taskManifest.root) -ne $taskRoot -or -not $taskManifest.chain_id.StartsWith('superfast-stage-') -or $taskManifest.nodes.Count -ne 4){throw 'Stage manifest mismatch'}
$taskBinary=Join-Path $taskRoot 'bin/superfast-node.exe'
if((Get-FileHash -LiteralPath $taskBinary -Algorithm SHA256).Hash -ne $taskManifest.binary_sha256){throw 'Stage binary changed'}
$taskTool=Join-Path $taskRoot 'bin/stagenet-sync.exe'
$env:GOTOOLCHAIN='go1.25.12'
$env:CGO_ENABLED='0'
Push-Location $taskRepo
try {
    & go build -o $taskTool ./tools/stagenet
    if($LASTEXITCODE -ne 0){throw 'Sync driver build failed'}
    if(-not (Test-Path -LiteralPath (Join-Path $taskRoot 'sync-observer.json'))){
        & $taskTool -mode sync-prepare -root $taskRoot
        if($LASTEXITCODE -ne 0){throw 'Observer preparation failed'}
    }
    $taskObserver=Get-Content -LiteralPath (Join-Path $taskRoot 'sync-observer.json') -Raw | ConvertFrom-Json
    $taskConfig=[IO.Path]::GetFullPath($taskObserver.config)
    $taskData=[IO.Path]::GetFullPath($taskObserver.data_path)
    if($taskObserver.chain_id -ne $taskManifest.chain_id -or $taskObserver.index -ne 5 -or -not $taskConfig.StartsWith($taskRoot+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase) -or -not $taskData.StartsWith($taskRoot+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)){throw 'Observer manifest escapes stage'}
    if(Test-Path -LiteralPath $taskData){throw 'Observer must have a fresh, absent data directory'}
    $taskSettings=Get-Content -LiteralPath $taskConfig -Raw | ConvertFrom-Json
    if($taskSettings.listen_ip -ne '127.0.0.1' -or $taskSettings.rpc_listen_ip -ne '127.0.0.1' -or $taskSettings.chain_id -ne $taskManifest.chain_id -or $taskSettings.validator_enabled -or $taskSettings.consensus_enabled -or [IO.Path]::GetFullPath($taskSettings.data_path) -ne $taskData){throw 'Observer must be isolated and unable to vote'}
    foreach($taskPort in @([int]$taskSettings.listen_port,[int]$taskSettings.rpc_port)){
        if(Get-NetTCPConnection -LocalPort $taskPort -State Listen -ErrorAction SilentlyContinue){throw 'Observer port is occupied'}
    }
    $taskSource=$taskManifest.nodes | Where-Object index -eq 1
    $taskURI=[Uri]$taskSource.rpc
    if($taskURI.Scheme -ne 'http' -or $taskURI.Host -ne '127.0.0.1' -or $taskURI.IsDefaultPort){throw 'Source must be loopback'}
    $taskDeadline=[DateTimeOffset]::UtcNow.AddMinutes(10)
    do {
        $taskResponse=Invoke-RestMethod -Uri $taskSource.rpc -Method Post -ContentType application/json -Body '{"jsonrpc":"2.0","id":1,"method":"getNodeStatus","params":[]}' -TimeoutSec 5
        if($taskResponse.PSObject.Properties.Name -contains 'error'){throw 'Source status RPC failed'}
        if($taskResponse.result.chain_id -ne $taskManifest.chain_id){throw 'Source is a different chain'}
        if($taskResponse.result.finalized_height -ge $MinimumHeight){break}
        if([DateTimeOffset]::UtcNow -gt $taskDeadline){throw 'Source history did not reach minimum height'}
        Start-Sleep -Milliseconds 500
    } while($true)
    # Quorum loss freezes the existing authenticated history. The remaining
    # process serves it; no checkpoint or consensus packet is injected.
    foreach($taskIndex in 2..4){& $taskController -Action Stop -Root $taskRoot -Node $taskIndex}
    Start-Sleep -Seconds 3
    $taskObserverProcess=$null
    try {
        $taskStart=@{started_at=[DateTimeOffset]::UtcNow.ToString('o');fresh_data_directory_absent=$true;source_validators_online=1;target_minimum_height=$MinimumHeight}
        [IO.File]::WriteAllText((Join-Path $taskRoot 'sync-started.json'),($taskStart | ConvertTo-Json),[Text.UTF8Encoding]::new($false))
        $taskObserverProcess=Start-Process -FilePath $taskBinary -ArgumentList @('-config',('"{0}"' -f $taskConfig)) -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $taskRoot 'logs/node5.out.log') -RedirectStandardError (Join-Path $taskRoot 'logs/node5.err.log')
        $taskRecord=@{pid=$taskObserverProcess.Id;binary=$taskBinary;config=$taskConfig;started_at=$taskStart.started_at}
        [IO.File]::WriteAllText((Join-Path $taskRoot 'observer-process.json'),($taskRecord | ConvertTo-Json),[Text.UTF8Encoding]::new($false))
        & $taskTool -mode sync-measure -root $taskRoot
        if($LASTEXITCODE -ne 0){throw 'Fresh observer failed to synchronize; preserve sync-report.json and logs'}
    } finally {
        if($null -ne $taskObserverProcess){
            $taskLive=Get-CimInstance Win32_Process -Filter ('ProcessId = '+$taskObserverProcess.Id)
            if($null -ne $taskLive){
                if([IO.Path]::GetFullPath($taskLive.ExecutablePath) -ne [IO.Path]::GetFullPath($taskBinary) -or -not $taskLive.CommandLine.Contains($taskConfig)){throw 'Refusing to stop a reused observer PID'}
                Stop-Process -Id $taskObserverProcess.Id -Force
            }
        }
        & $taskController -Action Stop -Root $taskRoot
        [IO.File]::WriteAllText((Join-Path $taskRoot 'sync-stopped.json'),(@{stopped_at=[DateTimeOffset]::UtcNow.ToString('o')} | ConvertTo-Json),[Text.UTF8Encoding]::new($false))
    }
} finally {Pop-Location}
