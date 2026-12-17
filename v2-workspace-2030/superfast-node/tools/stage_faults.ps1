[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$Root)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$taskRoot=[IO.Path]::GetFullPath($Root)
$taskController=Join-Path $PSScriptRoot 'stage_hotstuff2.ps1'
# Let the controller enforce workspace, manifest and process identity before any mutation.
& $taskController -Action Status -Root $taskRoot | Out-Null
$taskManifest=Get-Content -LiteralPath (Join-Path $taskRoot 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
function Invoke-StageRead([int]$Index,[string]$Method,[object[]]$Parameters){
    $taskNode=$taskManifest.nodes | Where-Object index -eq $Index
    $taskUri=[Uri]$taskNode.rpc
    if($taskUri.Scheme -ne 'http' -or $taskUri.Host -ne '127.0.0.1' -or $taskUri.IsDefaultPort){throw 'Stage fault RPC must be loopback'}
    $taskBody=@{jsonrpc='2.0';id=1;method=$Method;params=$Parameters} | ConvertTo-Json -Depth 5 -Compress
    $taskResponse=Invoke-RestMethod -Uri $taskNode.rpc -Method Post -ContentType 'application/json' -Body $taskBody -TimeoutSec 4
    if($taskResponse.PSObject.Properties.Name -contains 'error'){throw ($taskResponse.error | ConvertTo-Json -Compress)}
    return $taskResponse.result
}
$taskReport=@{chain_id=$taskManifest.chain_id;started_at=[DateTimeOffset]::UtcNow.ToString('o');complete=$false}
try {
    & $taskController -Action Stop -Root $taskRoot -Node 4
    # Measure progress only after disconnection, not while CIM validates the PID.
    $taskBefore=Invoke-StageRead 1 'getLatestBlockhash' @()
    $taskWatch=[Diagnostics.Stopwatch]::StartNew()
    do {
        Start-Sleep -Milliseconds 200
        $taskAfter=Invoke-StageRead 1 'getLatestBlockhash' @()
        if($taskWatch.Elapsed.TotalSeconds -gt 30){throw 'Three-validator stage did not continue finalizing'}
    } while($taskAfter.height -lt $taskBefore.height+4)
    $taskReport.one_node_down=@{before_height=$taskBefore.height;after_height=$taskAfter.height;elapsed_seconds=$taskWatch.Elapsed.TotalSeconds;continued=$true}
    & $taskController -Action Stop -Root $taskRoot -Node 3
    Start-Sleep -Seconds 3
    $taskPaused=Invoke-StageRead 1 'getLatestBlockhash' @()
    Start-Sleep -Seconds 4
    $taskStill=Invoke-StageRead 1 'getLatestBlockhash' @()
    $taskOther=Invoke-StageRead 2 'getLatestBlockhash' @()
    if($taskStill.height -ne $taskPaused.height -or $taskStill.blockhash -ne $taskPaused.blockhash -or $taskOther.blockhash -ne $taskStill.blockhash){throw 'Finality changed without the required greater-than-two-thirds quorum'}
    $taskReport.two_nodes_down=@{before_height=$taskPaused.height;after_height=$taskStill.height;hash=$taskStill.blockhash;drain_seconds=3;observation_seconds=4;safely_stopped=$true}
    & $taskController -Action Start -Root $taskRoot -Node 3
    & $taskController -Action Start -Root $taskRoot -Node 4
    $taskWatch.Restart()
    do {
        Start-Sleep -Milliseconds 200
        $taskHeads=@(foreach($taskIndex in 1..4){Invoke-StageRead $taskIndex 'getLatestBlockhash' @()})
        $taskMin=$taskHeads | Sort-Object height | Select-Object -First 1
        $taskMax=$taskHeads | Sort-Object height -Descending | Select-Object -First 1
        if($taskWatch.Elapsed.TotalSeconds -gt 120){throw 'Restored nodes did not catch up'}
    } while($taskMin.height -le $taskStill.height -or $taskMax.height-$taskMin.height -gt 3)
    $taskCanonical=@(foreach($taskIndex in 1..4){Invoke-StageRead $taskIndex 'getBlock' @($taskMin.slot)})
    foreach($taskBlock in $taskCanonical){
        if($taskBlock.blockhash -ne $taskMin.blockhash -or $taskBlock.state_root -ne $taskCanonical[0].state_root -or $taskBlock.receipt_root -ne $taskCanonical[0].receipt_root){throw 'Recovered nodes disagree on finalized history'}
    }
    $taskTransactions=Get-Content -LiteralPath (Join-Path $taskRoot 'transfers-report.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    $taskSamples=@($taskTransactions.signatures[0],$taskTransactions.signatures[[int]($taskTransactions.signatures.Count/2)],$taskTransactions.signatures[-1])
    foreach($taskSignature in $taskSamples){
        $taskReceipts=@(foreach($taskIndex in 1..4){Invoke-StageRead $taskIndex 'getTransaction' @($taskSignature)})
        foreach($taskReceipt in $taskReceipts){
            if(-not $taskReceipt.found -or -not $taskReceipt.finalized -or $taskReceipt.blockhash -ne $taskReceipts[0].blockhash -or ($taskReceipt.PSObject.Properties.Name -contains 'error' -and $taskReceipt.error)){throw 'A finalized transaction was lost or changed after restart'}
        }
    }
    $taskReport.recovery=@{elapsed_after_both_started_seconds=$taskWatch.Elapsed.TotalSeconds;common_slot=$taskMin.slot;common_height=$taskMin.height;common_hash=$taskMin.blockhash;common_state_root=$taskCanonical[0].state_root;four_canonical_histories_equal=$true;persistent_transaction_samples=$taskSamples}
    $taskReport.complete=$true
    Write-Output 'Stage fault checks passed: one down continued, quorum loss stopped finality, both restored and retained finalized state/transactions.'
} catch {
    $taskReport.error=$_.Exception.Message
    throw
} finally {
    $taskReport.finished_at=[DateTimeOffset]::UtcNow.ToString('o')
    [IO.File]::WriteAllText((Join-Path $taskRoot 'faults-report.json'),($taskReport | ConvertTo-Json -Depth 10),[Text.UTF8Encoding]::new($false))
}
