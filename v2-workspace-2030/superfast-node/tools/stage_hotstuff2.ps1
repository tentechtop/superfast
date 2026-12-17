[CmdletBinding()]
param(
    [ValidateSet('Prepare','Start','Stop','Status')][string]$Action='Prepare',
    [string]$Root='',
    [ValidateRange(0,4)][int]$Node=0,
    [int]$BaseRpcPort=36551,
    [int]$BaseP2PPort=36651
)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$taskRepo=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$taskAllowed=[IO.Path]::GetFullPath((Join-Path $taskRepo 'tmp'))+[IO.Path]::DirectorySeparatorChar
$env:GOTOOLCHAIN='go1.25.12'
if($Action -eq 'Prepare') {
    if([string]::IsNullOrWhiteSpace($Root)) { $Root=Join-Path $taskAllowed ('superfast-stage-'+(Get-Date -Format 'yyyyMMdd-HHmmss')+'-'+[Guid]::NewGuid().ToString('N').Substring(0,6)) }
}
if([string]::IsNullOrWhiteSpace($Root)){throw 'Provide the isolated stage root'}
$taskRoot=[IO.Path]::GetFullPath($Root)
if(-not $taskRoot.StartsWith($taskAllowed,[StringComparison]::OrdinalIgnoreCase) -or -not ([IO.Path]::GetFileName($taskRoot)).StartsWith('superfast-stage-')) { throw 'Refusing a directory outside tmp/superfast-stage-*' }
Push-Location $taskRepo
try {
    if($Action -eq 'Prepare') {
        if(Test-Path -LiteralPath $taskRoot){throw 'Stage root already exists; preserve it and choose a new root'}
        $taskTool=Join-Path $taskRepo 'tmp/hotstuff2-offline-build/stagenet.exe'
        & go build -o $taskTool ./tools/stagenet
        if($LASTEXITCODE -ne 0){throw 'Stage tool build failed'}
        & $taskTool -mode prepare -root $taskRoot -rpc-port $BaseRpcPort -p2p-port $BaseP2PPort
        if($LASTEXITCODE -ne 0){throw 'Stage configuration preparation failed'}
        $taskBinary=Join-Path $taskRoot 'bin/superfast-node.exe'
        & go build -o $taskBinary ./cmd/superfast-node
        if($LASTEXITCODE -ne 0){throw 'Stage node build failed'}
        $taskManifestPath=Join-Path $taskRoot 'manifest.json'
        $taskManifest=Get-Content -LiteralPath $taskManifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
        $taskManifest | Add-Member -NotePropertyName binary_sha256 -NotePropertyValue (Get-FileHash -LiteralPath $taskBinary -Algorithm SHA256).Hash
        [IO.File]::WriteAllText($taskManifestPath,($taskManifest | ConvertTo-Json -Depth 12),[Text.UTF8Encoding]::new($false))
        Write-Output ('Prepared stage root: '+$taskRoot)
        return
    }
    $taskManifest=Get-Content -LiteralPath (Join-Path $taskRoot 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    if(-not $taskManifest.chain_id.StartsWith('superfast-stage-') -or [IO.Path]::GetFullPath($taskManifest.root) -ne $taskRoot){throw 'Stage manifest identity mismatch'}
    $taskProcessFile=Join-Path $taskRoot 'processes.json'
    $taskRecords=@()
    if(Test-Path -LiteralPath $taskProcessFile){$taskRecords=@(Get-Content -LiteralPath $taskProcessFile -Raw -Encoding UTF8 | ConvertFrom-Json)}
    if($Action -eq 'Status') {
        foreach($taskEntry in $taskManifest.nodes){
            try {
                $taskReply=Invoke-RestMethod -Uri $taskEntry.rpc -Method Post -ContentType 'application/json' -Body '{"jsonrpc":"2.0","id":1,"method":"getNodeStatus","params":[]}' -TimeoutSec 3
                [pscustomobject]@{node=$taskEntry.index;height=$taskReply.result.finalized_height;hash=$taskReply.result.finalized_hash;peers=$taskReply.result.known_peer_count;latency=$taskReply.result.consensus.finality_latency}
            } catch {[pscustomobject]@{node=$taskEntry.index;error=$_.Exception.Message}}
        }
        return
    }
    if($Action -eq 'Stop') {
        foreach($taskRecord in $taskRecords){
            if($Node -ne 0 -and $taskRecord.index -ne $Node){continue}
            $taskProcess=Get-CimInstance Win32_Process -Filter ('ProcessId = '+[int]$taskRecord.pid)
            if($null -eq $taskProcess){continue}
            $taskExpectedBinary=[IO.Path]::GetFullPath((Join-Path $taskRoot 'bin/superfast-node.exe'))
            if([IO.Path]::GetFullPath($taskProcess.ExecutablePath) -ne $taskExpectedBinary -or -not $taskProcess.CommandLine.Contains([string]$taskRecord.config)){throw 'Refusing to stop a reused or mismatched PID'}
            Stop-Process -Id ([int]$taskRecord.pid) -Force
            Write-Output ('Stopped isolated stage node '+$taskRecord.index)
        }
        return
    }
    $taskBinary=Join-Path $taskRoot 'bin/superfast-node.exe'
    if((Get-FileHash -LiteralPath $taskBinary -Algorithm SHA256).Hash -ne $taskManifest.binary_sha256){throw 'Stage binary changed; prepare a new network'}
    foreach($taskEntry in $taskManifest.nodes){
        if($Node -ne 0 -and $taskEntry.index -ne $Node){continue}
        $taskOld=$taskRecords | Where-Object index -eq $taskEntry.index
        if($taskOld -and (Get-Process -Id ([int]$taskOld.pid) -ErrorAction SilentlyContinue)){throw 'Saved PID is alive; stop and verify it before starting'}
        $taskConfig=[IO.Path]::GetFullPath($taskEntry.config)
        if(-not $taskConfig.StartsWith($taskRoot+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)){throw 'Config escapes stage root'}
        $taskSettings=Get-Content -LiteralPath $taskConfig -Raw -Encoding UTF8 | ConvertFrom-Json
        if($taskSettings.listen_ip -ne '127.0.0.1' -or $taskSettings.rpc_listen_ip -ne '127.0.0.1' -or $taskSettings.chain_id -ne $taskManifest.chain_id){throw 'Stage config must use the manifest chain and loopback addresses'}
        $taskData=[IO.Path]::GetFullPath($taskSettings.data_path)
        if(-not $taskData.StartsWith($taskRoot+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)){throw 'Ledger escapes stage root'}
        foreach($taskPort in @([int]$taskSettings.listen_port,[int]$taskSettings.rpc_port)) {
            $taskListener=Get-NetTCPConnection -LocalPort $taskPort -State Listen -ErrorAction SilentlyContinue
            if($taskListener){throw ('Stage port is already occupied: '+$taskPort)}
        }
        $taskStamp=Get-Date -Format 'yyyyMMdd-HHmmss-fff'
        $taskProcess=Start-Process -FilePath $taskBinary -ArgumentList @('-config',('"{0}"' -f $taskConfig)) -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $taskRoot ('logs/node'+$taskEntry.index+'-'+$taskStamp+'.out.log')) -RedirectStandardError (Join-Path $taskRoot ('logs/node'+$taskEntry.index+'-'+$taskStamp+'.err.log'))
        $taskRecords=@($taskRecords | Where-Object index -ne $taskEntry.index)+@([pscustomobject]@{index=$taskEntry.index;pid=$taskProcess.Id;binary=$taskBinary;config=$taskConfig})
        [IO.File]::WriteAllText($taskProcessFile,($taskRecords | ConvertTo-Json),[Text.UTF8Encoding]::new($false))
        Write-Output ('Started isolated stage node '+$taskEntry.index+' PID '+$taskProcess.Id)
    }
} finally {Pop-Location}
