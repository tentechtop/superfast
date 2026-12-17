#requires -Version 7.0
[CmdletBinding()]
param([switch]$SkipBuild)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if (-not $IsWindows) { throw 'This acceptance test must run natively on Windows.' }
$projectRoot = Split-Path -Parent $PSScriptRoot
if (-not $SkipBuild) { & "$PSScriptRoot/build-windows.ps1" }
$binary = Join-Path $projectRoot 'bin/superfastd.exe'
$suffix = (Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + [Guid]::NewGuid().ToString('N').Substring(0, 6)
$stageRoot = [IO.Path]::GetFullPath((Join-Path $projectRoot "../superfast-node/tmp/superfast-stage-cosmos-$suffix"))
if (Test-Path -LiteralPath $stageRoot) { throw 'Stage directory already exists; refusing to overwrite.' }
New-Item -ItemType Directory -Path $stageRoot | Out-Null
$nodeHome = Join-Path $stageRoot 'node1'
$chainID = 'superfast-local-' + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds().ToString()
$nodeProcess = $null
$runNumber = 0

function New-ProcessInfo([string[]]$Arguments) {
    $info = [Diagnostics.ProcessStartInfo]::new()
    $info.FileName = $binary
    $info.WorkingDirectory = $projectRoot
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.RedirectStandardInput = $true
    $info.RedirectStandardOutput = $true
    $info.RedirectStandardError = $true
    foreach ($argument in $Arguments) { $info.ArgumentList.Add($argument) }
    return $info
}

function Invoke-NodeCLI([string[]]$Arguments, [switch]$AllowFailure) {
    $process = [Diagnostics.Process]::new()
    $process.StartInfo = New-ProcessInfo ($Arguments + @('--home', $nodeHome))
    try {
        [void]$process.Start()
        $stdout = $process.StandardOutput.ReadToEndAsync()
        $stderr = $process.StandardError.ReadToEndAsync()
        $process.StandardInput.Close()
        if (-not $process.WaitForExit(60000)) { throw "CLI command timed out: $($Arguments[0])" }
        $out = $stdout.GetAwaiter().GetResult()
        $err = $stderr.GetAwaiter().GetResult()
        if ($process.ExitCode -ne 0 -and -not $AllowFailure) { throw "CLI $($Arguments[0]) failed: $err" }
        if ($AllowFailure) { return @{ ExitCode=$process.ExitCode; Output=$out; Error=$err } }
        return $out
    } finally { $process.Dispose() }
}

function Get-FreePort {
    $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
    $listener.Start()
    try { return $listener.LocalEndpoint.Port } finally { $listener.Stop() }
}

$rpcPort = Get-FreePort
do { $p2pPort = Get-FreePort } while ($p2pPort -eq $rpcPort)
do { $grpcPort = Get-FreePort } while ($grpcPort -in @($rpcPort, $p2pPort))
$rpcAddress = "tcp://127.0.0.1:$rpcPort"
$rpcHTTP = "http://127.0.0.1:$rpcPort"

function Start-TestNode {
    $script:runNumber++
    $script:nodeProcess = [Diagnostics.Process]::new()
    $script:nodeProcess.StartInfo = New-ProcessInfo @('start','--home',$nodeHome,'--managed','--rpc.laddr',$rpcAddress,'--p2p.laddr',"tcp://127.0.0.1:$p2pPort",'--grpc.address',"127.0.0.1:$grpcPort",'--log_no_color','--json-rpc.enable=false')
    [void]$script:nodeProcess.Start()
    $script:nodeStdout = $script:nodeProcess.StandardOutput.ReadToEndAsync()
    $script:nodeStderr = $script:nodeProcess.StandardError.ReadToEndAsync()
}

function Stop-TestNode {
    if ($null -eq $script:nodeProcess) { return }
    try {
        if (-not $script:nodeProcess.HasExited) {
            $script:nodeProcess.StandardInput.WriteLine('shutdown')
            $script:nodeProcess.StandardInput.Flush()
            if (-not $script:nodeProcess.WaitForExit(30000)) { throw 'Graceful shutdown timed out; the owned process remains running.' }
        }
        $stdout = $script:nodeStdout.GetAwaiter().GetResult()
        $stderr = $script:nodeStderr.GetAwaiter().GetResult()
        [IO.File]::WriteAllText((Join-Path $stageRoot "node-$runNumber.stdout.log"), $stdout)
        [IO.File]::WriteAllText((Join-Path $stageRoot "node-$runNumber.stderr.log"), $stderr)
        if ($script:nodeProcess.ExitCode -ne 0) { throw "Node exit $($script:nodeProcess.ExitCode): $stderr" }
        if ($stdout -notmatch 'graceful shutdown requested' -and $stderr -notmatch 'graceful shutdown requested') { throw 'Missing graceful shutdown confirmation.' }
    } finally {
        if ($script:nodeProcess.HasExited) { $script:nodeProcess.Dispose(); $script:nodeProcess = $null }
    }
}

function Wait-Height([long]$Minimum) {
    $deadline = [DateTime]::UtcNow.AddSeconds(60)
    while ([DateTime]::UtcNow -lt $deadline) {
        if ($script:nodeProcess.HasExited) { throw 'Node exited before reaching target height; see stage logs.' }
        try {
            $status = Invoke-RestMethod -Uri "$rpcHTTP/status" -TimeoutSec 2
            $height = [long]$status.result.sync_info.latest_block_height
            if ($height -ge $Minimum) { return $height }
        } catch [System.Net.Http.HttpRequestException] { } catch [System.Threading.Tasks.TaskCanceledException] { }
        Start-Sleep -Milliseconds 250
    }
    throw "No committed block at height $Minimum within 60 seconds."
}

function Send-Transaction([string[]]$Arguments) {
    $response = Invoke-NodeCLI ($Arguments + @('--from','validator','--keyring-backend','test','--chain-id',$chainID,'--node',$rpcAddress,'--fees','250000000000000asfast','--gas','250000','--broadcast-mode','sync','--yes','--output','json')) | ConvertFrom-Json
    if ([int]$response.code -ne 0) { throw "CheckTx failed: $($response.raw_log)" }
    $deadline = [DateTime]::UtcNow.AddSeconds(60)
    while ([DateTime]::UtcNow -lt $deadline) {
        $query = Invoke-NodeCLI @('query','tx',$response.txhash,'--node',$rpcAddress,'--output','json') -AllowFailure
        if ($query.ExitCode -eq 0) {
            $committed = $query.Output | ConvertFrom-Json
            if ([int]$committed.code -ne 0) { throw "DeliverTx failed: $($committed.raw_log)" }
            return $committed
        }
        Start-Sleep -Milliseconds 300
    }
    throw 'Transaction was not committed within 60 seconds.'
}

function Get-Balance([string]$Address) {
    $result = Invoke-NodeCLI @('query','bank','balances',$Address,'--node',$rpcAddress,'--output','json') | ConvertFrom-Json
    $coins = @($result.balances | Where-Object denom -eq 'asfast')
    if ($coins.Count -eq 0) { return [System.Numerics.BigInteger]::Zero }
    return [System.Numerics.BigInteger]::Parse($coins[0].amount)
}

try {
    Write-Output "Stage: $stageRoot"
    Invoke-NodeCLI @('init','windows-local','--chain-id',$chainID) | Out-Null
    # --no-backup prevents generated mnemonic output. These identities are only test assets.
    Invoke-NodeCLI @('keys','add','validator','--no-backup','--algo','eth_secp256k1','--keyring-backend','test','--output','json') | Out-Null
    Invoke-NodeCLI @('keys','add','recipient','--no-backup','--algo','eth_secp256k1','--keyring-backend','test','--output','json') | Out-Null
    $validator = @{ address=(Invoke-NodeCLI @('keys','show','validator','--address','--keyring-backend','test')).Trim() }
    $recipient = @{ address=(Invoke-NodeCLI @('keys','show','recipient','--address','--keyring-backend','test')).Trim() }
    $operator = (Invoke-NodeCLI @('keys','show','validator','--bech','val','--address','--keyring-backend','test')).Trim()
    Invoke-NodeCLI @('genesis','add-genesis-account',$validator.address,'1000000000000000000000000asfast') | Out-Null
    Invoke-NodeCLI @('genesis','gentx','validator','100000000000000000000000asfast','--chain-id',$chainID,'--keyring-backend','test') | Out-Null
    Invoke-NodeCLI @('genesis','collect-gentxs') | Out-Null
    Invoke-NodeCLI @('genesis','validate-genesis') | Out-Null
    Start-TestNode
    $firstHeight = Wait-Height 2
    $before = Get-Balance $validator.address
    $send = Send-Transaction @('tx','bank','send',$validator.address,$recipient.address,'1000000000000000000asfast')
    $recipientBalance = Get-Balance $recipient.address
    $after = Get-Balance $validator.address
    if ($recipientBalance -ne [bigint]'1000000000000000000' -or ($before - $after) -ne [bigint]'1000250000000000000') { throw 'Transfer amount or sender fee is incorrect.' }
    $delegate = Send-Transaction @('tx','staking','delegate',$operator,'1000000000000000000asfast')
    $delegation = Invoke-NodeCLI @('query','staking','delegation',$validator.address,$operator,'--node',$rpcAddress,'--output','json') | ConvertFrom-Json
    if ([bigint]$delegation.delegation_response.balance.amount -ne [bigint]'100001000000000000000000') { throw 'Delegated amount is incorrect.' }
    $undelegate = Send-Transaction @('tx','staking','unbond',$operator,'1000000000000000000asfast')
    $unbonding = Invoke-NodeCLI @('query','staking','unbonding-delegation',$validator.address,$operator,'--node',$rpcAddress,'--output','json') | ConvertFrom-Json
    $entry = $unbonding.unbond.entries[0]
    if ([bigint]$entry.balance -ne [bigint]'1000000000000000000') { throw 'Unbonding amount is incorrect.' }
    $block = Invoke-RestMethod -Uri "$rpcHTTP/block?height=$($undelegate.height)" -TimeoutSec 5
    if (([DateTimeOffset]$entry.completion_time - [DateTimeOffset]$block.result.block.header.time).TotalSeconds -lt 604800) { throw 'Unbonding period is shorter than seven days.' }
    $zeroFee = Invoke-NodeCLI @('tx','bank','send',$validator.address,$recipient.address,'1asfast','--from','validator','--keyring-backend','test','--chain-id',$chainID,'--node',$rpcAddress,'--fees','0asfast','--gas','250000','--yes','--output','json') -AllowFailure
    if ($zeroFee.ExitCode -eq 0) {
        $rejection = $zeroFee.Output | ConvertFrom-Json
        if ([int]$rejection.code -eq 0 -or $rejection.raw_log -notmatch 'requires a positive fee') { throw 'Zero-fee transaction did not fail for the expected fee reason.' }
    } elseif ($zeroFee.Error -notmatch 'requires a positive fee') { throw 'Zero-fee transaction failed for an unrelated reason.' }
    $original = Invoke-RestMethod -Uri "$rpcHTTP/tx?hash=0x$($send.txhash)" -TimeoutSec 5
    $replayRequest = @{jsonrpc='2.0'; id=1; method='broadcast_tx_sync'; params=@{tx=$original.result.tx}} | ConvertTo-Json -Depth 4 -Compress
    $replay = Invoke-RestMethod -Uri $rpcHTTP -Method Post -ContentType 'application/json' -Body $replayRequest -TimeoutSec 5
    if ($replay.PSObject.Properties['result']) {
        if ([int]$replay.result.code -eq 0 -or $replay.result.log -notmatch 'account sequence mismatch') { throw 'Previously committed signed transaction was not rejected as a replay.' }
    } elseif ($replay.PSObject.Properties['error']) {
        if (($replay.error | ConvertTo-Json -Compress) -notmatch 'already exists in cache|already in cache') { throw "Unexpected replay RPC error: $($replay.error | ConvertTo-Json -Compress)" }
    } else { throw 'Missing replay RPC response.' }
    $supply = Invoke-NodeCLI @('query','bank','total','--node',$rpcAddress,'--output','json') | ConvertFrom-Json
    if ($supply.supply.Count -ne 1 -or $supply.supply[0].denom -ne 'asfast' -or [bigint]$supply.supply[0].amount -ne [bigint]'1000000000000000000000000') { throw 'Unexpected supply change.' }
    $stopHeight = Wait-Height ([long]$undelegate.height + 1)
    Stop-TestNode
    Start-TestNode
    $restartHeight = Wait-Height ($stopHeight + 1)
    if ((Get-Balance $recipient.address) -ne $recipientBalance) { throw 'Recipient balance did not survive restart.' }
    $restored = Invoke-NodeCLI @('query','staking','unbonding-delegation',$validator.address,$operator,'--node',$rpcAddress,'--output','json') | ConvertFrom-Json
    if ($restored.unbond.entries[0].balance -ne $entry.balance -or $restored.unbond.entries[0].completion_time -ne $entry.completion_time) { throw 'Unbonding state did not survive restart.' }
    Stop-TestNode
    foreach ($port in @($rpcPort,$p2pPort,$grpcPort)) {
        $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $port)
        $listener.Start(); $listener.Stop()
    }
    $report = [ordered]@{
        result='PASS'; platform='windows/amd64'; chain_id=$chainID; binary_sha256=(Get-FileHash -LiteralPath $binary -Algorithm SHA256).Hash
        first_height=$firstHeight; restart_height=$restartHeight; transfer_tx=$send.txhash; delegation_tx=$delegate.txhash; unbonding_tx=$undelegate.txhash
        recipient_asfast=$recipientBalance.ToString(); total_supply_asfast='1000000000000000000000000'; unbonding_seconds=604800
        zero_fee_rejected=$true; signed_replay_rejected=$true; graceful_shutdowns=2; restart_persistence=$true; ports_released=$true
        rpc_port=$rpcPort; p2p_port=$p2pPort; grpc_port=$grpcPort
    }
    $report | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $stageRoot 'verification.json') -Encoding utf8NoBOM
    $report | ConvertTo-Json -Depth 6
} finally { Stop-TestNode }

