[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$Root)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$taskRepo=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$taskRoot=[IO.Path]::GetFullPath($Root)
$taskAllowed=[IO.Path]::GetFullPath((Join-Path $taskRepo 'tmp'))+[IO.Path]::DirectorySeparatorChar
if(-not $taskRoot.StartsWith($taskAllowed,[StringComparison]::OrdinalIgnoreCase) -or -not ([IO.Path]::GetFileName($taskRoot)).StartsWith('superfast-stage-')){throw 'Only an isolated local stage root can be audited'}
$taskManifest=Get-Content -LiteralPath (Join-Path $taskRoot 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if(-not $taskManifest.chain_id.StartsWith('superfast-stage-') -or $taskManifest.nodes.Count -ne 4){throw 'Four prepared stage nodes required'}
function Encode-StagePublicKey([byte[]]$Data){
    $taskNumber=[Numerics.BigInteger]::new($Data,$true,$true)
    $taskAlphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
    $taskText=''
    while($taskNumber -gt 0){$taskText=$taskAlphabet[[int]($taskNumber%58)]+$taskText; $taskNumber=[Numerics.BigInteger]::Divide($taskNumber,58)}
    foreach($taskByte in $Data){if($taskByte -ne 0){break}; $taskText='1'+$taskText}
    return $taskText
}
function Hash-StageAddress([byte[]]$Data){return Encode-StagePublicKey ([Security.Cryptography.SHA256]::HashData($Data))}
function Read-StageAccount([string]$Rpc,[string]$Address){
    $taskUri=[Uri]$Rpc
    if($taskUri.Scheme -ne 'http' -or $taskUri.Host -ne '127.0.0.1' -or $taskUri.IsDefaultPort){throw 'Only explicit local stage RPC ports are allowed'}
    $taskBody=@{jsonrpc='2.0';id=1;method='getAccountInfo';params=@($Address)} | ConvertTo-Json -Compress
    $taskReply=Invoke-RestMethod -Uri $Rpc -Method Post -ContentType 'application/json' -Body $taskBody -TimeoutSec 4
    if($taskReply.PSObject.Properties.Name -contains 'error'){throw ($taskReply.error | ConvertTo-Json -Compress)}
    if(-not $taskReply.result.exists -or $taskReply.result.executable){throw 'Required non-executable stage account missing'}
    return $taskReply.result
}
$taskBudgetOwner=Hash-StageAddress ([Text.Encoding]::UTF8.GetBytes('superfast.treasury-budget.program.v1'))
$taskGovernance=Hash-StageAddress ([Text.Encoding]::UTF8.GetBytes('superfast.treasury-budget.governance.v1'))
$taskIssuance=Hash-StageAddress ([Text.Encoding]::UTF8.GetBytes('superfast.hotstuff2.issuance.account.v1'))
$taskIssuanceOwner=Hash-StageAddress ([Text.Encoding]::UTF8.GetBytes('superfast.hotstuff2.issuance.owner.v1'))
$taskBasisPoints=@(2999,2000,2000,800,200,1500,500,1)
$taskPurposes=@('community','developer','network','team','founder','operations','liquidity','airdrop')
$taskSupply=[Numerics.BigInteger]::Parse('10000000000000000000')
$taskReports=@()
$taskReference=@{}
foreach($taskNode in $taskManifest.nodes){
    $taskGov=Read-StageAccount $taskNode.rpc $taskGovernance
    $taskGovData=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($taskGov.data_base64)).TrimEnd([char]0) | ConvertFrom-Json
    if($taskGov.owner -ne $taskBudgetOwner -or $taskGovData.threshold -ne 0 -or ($null -ne $taskGovData.governors -and @($taskGovData.governors).Count -ne 0)){throw 'Unconfigured official budgets must remain frozen'}
    $taskBudgets=@()
    for($taskPurpose=1;$taskPurpose -le 8;$taskPurpose++){
        $taskBytes=[Text.Encoding]::UTF8.GetBytes("superfast.treasury-budget.purpose.v1`0")+[byte]$taskPurpose
        $taskAddress=Hash-StageAddress $taskBytes
        $taskAccount=Read-StageAccount $taskNode.rpc $taskAddress
        $taskData=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($taskAccount.data_base64)).TrimEnd([char]0) | ConvertFrom-Json
        $taskExpected=[Numerics.BigInteger]::Divide(($taskSupply*$taskBasisPoints[$taskPurpose-1]),10000)
        if($taskAccount.owner -ne $taskBudgetOwner -or $taskData.purpose -ne $taskPurpose -or [Numerics.BigInteger]$taskData.allocation -ne $taskExpected -or [Numerics.BigInteger]$taskAccount.lamports -ne ($taskExpected-[Numerics.BigInteger]$taskData.spent+[Numerics.BigInteger]$taskData.rent_reserve)){throw 'Purpose ownership, allocation or balance mismatch'}
        if($taskData.nonce -ne 0 -or ($taskPurpose -ne 3 -and $taskPurpose -ne 6 -and $taskData.spent -ne 0)){throw 'Official budget has been spent or configured during stage'}
        if($taskData.policy.initial_inflation_bps -ne 490 -or $taskData.policy.minimum_unbond_seconds -ne 604800 -or $taskData.policy.team_cliff_seconds -ne 31536000 -or $taskData.policy.team_linear_seconds -ne 94608000){throw 'Stage economic policy differs from the accepted defaults'}
        $taskFingerprint=$taskAccount.data_hash+':'+$taskAccount.lamports
        if($taskReference.ContainsKey($taskAddress) -and $taskReference[$taskAddress] -ne $taskFingerprint){throw 'Four-node budget state mismatch'}
        $taskReference[$taskAddress]=$taskFingerprint
        $taskBudgets+=@{purpose=$taskPurposes[$taskPurpose-1];address=$taskAddress;allocation_lamports=$taskExpected.ToString();spent_lamports=$taskData.spent.ToString();balance_lamports=$taskAccount.lamports;data_hash=$taskAccount.data_hash}
    }
    $taskAccount=Read-StageAccount $taskNode.rpc $taskIssuance
    $taskData=[Convert]::FromBase64String($taskAccount.data_base64)
    if($taskAccount.owner -ne $taskIssuanceOwner -or $taskData.Length -ne 8192 -or [Text.Encoding]::ASCII.GetString($taskData,0,8) -ne 'SFISU001' -or [BitConverter]::ToUInt32($taskData,8) -ne 1){throw 'Invalid protected issuance state'}
    $taskGenesis=[BitConverter]::ToInt64($taskData,76)
    $taskLast=[BitConverter]::ToInt64($taskData,84)
    $taskHeight=[BitConverter]::ToUInt64($taskData,92)
    if([BitConverter]::ToUInt64($taskData,100) -ne 0 -or $taskLast -lt $taskGenesis){throw 'This audit requires a fresh first-year stage network'}
    $taskMinted=[Numerics.BigInteger]::Zero
    for($taskBucket=0;$taskBucket -lt 366;$taskBucket++){$taskMinted += [BitConverter]::ToUInt64($taskData,140+16*$taskBucket)}
    $taskTimeAllowance=[Numerics.BigInteger]::Divide(($taskSupply*490*($taskLast-$taskGenesis)),[Numerics.BigInteger]::Parse('315360000000000'))
    if($taskMinted -gt $taskTimeAllowance){throw 'Actual gross issuance exceeds its elapsed-time budget'}
    $taskTreasury=Read-StageAccount $taskNode.rpc '9kwu18BR43jxaL5GUH7ZwWXXYAoGEAXTv82KJFupEMyP'
    $taskReports+=@{node=$taskNode.index;budgets=$taskBudgets;issuance_height=$taskHeight;genesis_unix_milli=$taskGenesis;last_unix_milli=$taskLast;actual_gross_minted_lamports=$taskMinted.ToString();elapsed_time_upper_bound_lamports=$taskTimeAllowance.ToString();treasury_lamports=$taskTreasury.lamports;governance_unconfigured=$true}
}
$taskReport=@{chain_id=$taskManifest.chain_id;audited_at=[DateTimeOffset]::UtcNow.ToString('o');four_budget_states_equal=$true;official_airdrop_reserve_unspent=$true;nodes=$taskReports}
[IO.File]::WriteAllText((Join-Path $taskRoot 'economics-audit.json'),($taskReport | ConvertTo-Json -Depth 10),[Text.UTF8Encoding]::new($false))
Write-Output 'Four-node economic audit passed: eight funded budgets agree, governance frozen, official airdrop unspent, actual gross issuance within elapsed-time budget.'
