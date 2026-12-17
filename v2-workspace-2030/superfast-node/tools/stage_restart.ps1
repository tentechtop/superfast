[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Root,
    [ValidateRange(1, 32)][int]$TransactionSamplesPerKind = 3,
    [ValidateRange(10, 300)][int]$RecoveryTimeoutSeconds = 120,
    [switch]$ValidateOnly
)
# This test closes every process together. It never prepares, resets or deletes a ledger.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$taskRepo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$taskTmp = [IO.Path]::GetFullPath((Join-Path $taskRepo 'tmp'))
$taskRoot = [IO.Path]::GetFullPath($Root).TrimEnd([IO.Path]::DirectorySeparatorChar)
$taskController = Join-Path $PSScriptRoot 'stage_hotstuff2.ps1'
if ([IO.Path]::GetDirectoryName($taskRoot) -ne $taskTmp -or [IO.Path]::GetFileName($taskRoot) -notmatch '^superfast-stage-[A-Za-z0-9-]+$') {
    throw 'Only a direct child of this project tmp/superfast-stage-* is accepted'
}

function Assert-StagePath([string]$Path, [bool]$AllowRoot = $false) {
    $taskPath = [IO.Path]::GetFullPath($Path)
    if (-not $taskPath.StartsWith($taskRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase) -and -not ($AllowRoot -and $taskPath -eq $taskRoot)) {
        throw 'A stage path escapes the isolated root'
    }
    # A junction inside the lexical root must not redirect a process to an old ledger.
    $taskCursor = $taskPath
    while ($taskCursor -and $taskCursor.StartsWith($taskTmp, [StringComparison]::OrdinalIgnoreCase)) {
        $taskItem = Get-Item -LiteralPath $taskCursor -Force
        if ($taskItem.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Stage paths must not contain symlinks or junctions' }
        $taskCursor = [IO.Path]::GetDirectoryName($taskCursor)
    }
    return $taskPath
}

function Read-StageJson([string]$Path) {
    $taskPath = Assert-StagePath $Path
    if ((Get-Item -LiteralPath $taskPath).Length -gt 16MB) { throw 'Stage input exceeds 16 MiB' }
    return Get-Content -LiteralPath $taskPath -Raw -Encoding UTF8 | ConvertFrom-Json
}

Assert-StagePath $taskRoot $true | Out-Null
$taskManifest = Read-StageJson (Join-Path $taskRoot 'manifest.json')
if ([IO.Path]::GetFullPath($taskManifest.root) -ne $taskRoot -or $taskManifest.chain_id -notmatch '^superfast-stage-[A-Za-z0-9-]+$' -or @($taskManifest.nodes).Count -ne 4) {
    throw 'A four-node isolated stage manifest is required'
}
$taskBinary = Assert-StagePath (Join-Path $taskRoot 'bin/superfast-node.exe')
if ((Get-FileHash -LiteralPath $taskBinary -Algorithm SHA256).Hash -ne $taskManifest.binary_sha256) { throw 'Stage binary does not match the prepared manifest' }
$taskConfigHashes = [ordered]@{}
$taskPorts = [Collections.Generic.HashSet[int]]::new()
$taskDataPaths = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
$taskIndices = @($taskManifest.nodes | ForEach-Object { [int]$_.index } | Sort-Object)
if (($taskIndices -join ',') -ne '1,2,3,4') { throw 'Stage must contain exactly nodes 1 through 4' }
foreach ($taskEntry in $taskManifest.nodes) {
    $taskUri = [Uri]$taskEntry.rpc
    if ($taskUri.Scheme -ne 'http' -or $taskUri.Host -ne '127.0.0.1' -or $taskUri.IsDefaultPort -or $taskUri.UserInfo -or $taskUri.Query -or $taskUri.Fragment -or $taskUri.AbsolutePath -ne '/') { throw 'Stage RPC must use an explicit loopback HTTP port' }
    $taskConfig = Read-StageJson $taskEntry.config
    if ($taskConfig.listen_ip -ne '127.0.0.1' -or $taskConfig.rpc_listen_ip -ne '127.0.0.1' -or $taskConfig.chain_id -ne $taskManifest.chain_id -or $taskConfig.consensus_protocol -ne 'hotstuff2_v1' -or [int]$taskConfig.rpc_port -ne $taskUri.Port) { throw 'Stage configuration identity or loopback binding mismatch' }
    $taskData = Assert-StagePath $taskConfig.data_path
    if (-not $taskDataPaths.Add($taskData)) { throw 'Each node requires its own existing ledger directory' }
    foreach ($taskPort in @([int]$taskConfig.listen_port, [int]$taskConfig.rpc_port)) {
        if ($taskPort -lt 1024 -or $taskPort -gt 65535 -or -not $taskPorts.Add($taskPort)) { throw 'Stage ports must be distinct unprivileged ports' }
    }
    $taskConfigHashes[[string]$taskEntry.index] = (Get-FileHash -LiteralPath $taskEntry.config -Algorithm SHA256).Hash
}
if ($ValidateOnly) {
    [pscustomobject]@{ valid = $true; chain_id = $taskManifest.chain_id; nodes = 4; read_only = $true }
    return
}
$taskReportPath = Join-Path $taskRoot 'restart-report.json'
if (Test-Path -LiteralPath $taskReportPath) { throw 'Restart report already exists; preserve it and use a freshly prepared stage' }
$taskHandler = [Net.Http.HttpClientHandler]::new()
$taskHandler.UseProxy = $false
$taskHandler.AllowAutoRedirect = $false
$taskClient = [Net.Http.HttpClient]::new($taskHandler)
$taskClient.Timeout = [TimeSpan]::FromSeconds(4)
$taskClient.MaxResponseContentBufferSize = 16MB
$taskRequestID = 0

function Invoke-StageRead([int]$Index, [string]$Method, [object[]]$Parameters) {
    $taskEntry = $taskManifest.nodes | Where-Object index -eq $Index
    $script:taskRequestID++
    $taskBody = @{ jsonrpc = '2.0'; id = $script:taskRequestID; method = $Method; params = $Parameters } | ConvertTo-Json -Depth 8 -Compress
    $taskContent = [Net.Http.StringContent]::new($taskBody, [Text.Encoding]::UTF8, 'application/json')
    $taskResponse = $null
    try {
        $taskResponse = $taskClient.PostAsync([string]$taskEntry.rpc, $taskContent).GetAwaiter().GetResult()
        if (-not $taskResponse.IsSuccessStatusCode) { throw ('Stage RPC HTTP status ' + [int]$taskResponse.StatusCode) }
        $taskReply = $taskResponse.Content.ReadAsStringAsync().GetAwaiter().GetResult() | ConvertFrom-Json
        if ($taskReply.jsonrpc -ne '2.0' -or $taskReply.id -ne $script:taskRequestID -or $taskReply.PSObject.Properties.Name -contains 'error' -or $taskReply.PSObject.Properties.Name -notcontains 'result') { throw 'Invalid stage RPC response envelope' }
        return $taskReply.result
    } finally {
        if ($null -ne $taskResponse) { $taskResponse.Dispose() }
        $taskContent.Dispose()
    }
}

function Get-StageProcess([int]$Index) {
    $taskRecords = @(Read-StageJson (Join-Path $taskRoot 'processes.json'))
    $taskRecords = @($taskRecords | Where-Object index -eq $Index)
    if ($taskRecords.Count -ne 1) { throw 'Each stage node requires exactly one saved process record' }
    $taskRecord = $taskRecords[0]
    $taskEntry = $taskManifest.nodes | Where-Object index -eq $Index
    if ([IO.Path]::GetFullPath($taskRecord.config) -ne [IO.Path]::GetFullPath($taskEntry.config) -or [IO.Path]::GetFullPath($taskRecord.binary) -ne $taskBinary -or [int]$taskRecord.pid -le 0) { throw 'Saved stage process identity mismatch' }
    $taskProcess = Get-CimInstance Win32_Process -Filter ('ProcessId = ' + [int]$taskRecord.pid)
    if ($null -ne $taskProcess -and (-not $taskProcess.ExecutablePath -or [IO.Path]::GetFullPath($taskProcess.ExecutablePath) -ne $taskBinary -or -not $taskProcess.CommandLine.Contains([string]$taskEntry.config))) { throw 'Refusing a reused or mismatched stage PID' }
    return $taskProcess
}

function Get-StageHeads {
    return @(foreach ($taskIndex in 1..4) {
        $taskStatus = Invoke-StageRead $taskIndex 'getNodeStatus' @()
        $taskEntry = $taskManifest.nodes | Where-Object index -eq $taskIndex
        if ($taskStatus.chain_id -ne $taskManifest.chain_id -or $taskStatus.peer_id -ne $taskEntry.peer_id) { throw 'Running node does not match the prepared stage identity' }
        Invoke-StageRead $taskIndex 'getLatestBlockhash' @()
    })
}

function Get-JSONFingerprint([object]$Value) {
    # ConvertFrom-Json retains uint64 values; serialize a stable RPC object without floating point conversion.
    $taskJSON = $Value | ConvertTo-Json -Depth 64 -Compress
    $taskSHA = [Security.Cryptography.SHA256]::Create()
    try { return [Convert]::ToHexString($taskSHA.ComputeHash([Text.Encoding]::UTF8.GetBytes($taskJSON))).ToLowerInvariant() }
    finally { $taskSHA.Dispose() }
}

function Get-BlockCommitment([object]$Block) {
    if (-not $Block.blockhash -or -not $Block.state_root -or -not $Block.receipt_root) { throw 'Expected finalized block commitments are missing' }
    return [ordered]@{ slot = $Block.slot; height = $Block.height; blockhash = $Block.blockhash; parent_slot = $Block.parentSlot; state_root = $Block.state_root; receipt_root = $Block.receipt_root; tx_root = $Block.tx_root; transactions = @($Block.transactions) }
}

function Get-SignatureSamples([object[]]$Signatures) {
    if ($Signatures.Count -eq 0) { throw 'A completed stage business report must contain transactions' }
    $taskCount = [Math]::Min($TransactionSamplesPerKind, $Signatures.Count)
    return @(for ($taskAt = 0; $taskAt -lt $taskCount; $taskAt++) {
        $taskPosition = 0
        if ($taskCount -gt 1) { $taskPosition = [int][Math]::Floor($taskAt * ($Signatures.Count - 1) / ($taskCount - 1)) }
        [string]$Signatures[$taskPosition]
    })
}

$taskReport = [ordered]@{ chain_id = $taskManifest.chain_id; started_at = [DateTimeOffset]::UtcNow.ToString('o'); complete = $false; all_stopped_together = $false; configuration_and_binary_unchanged = $false; historical_commitments_unchanged = $false; sampled_transactions_unchanged = $false; four_nodes_resumed_finalizing = $false; scope = 'Common finalized anchor and sampled historical blocks/complete transaction RPC contents on all four nodes; not an exhaustive database byte comparison'; config_sha256 = $taskConfigHashes; binary_sha256 = $taskManifest.binary_sha256 }
$taskMutated = $false
$taskFailure = $null
try {
    $taskSavedIndices = @(@(Read-StageJson (Join-Path $taskRoot 'processes.json')) | ForEach-Object { [int]$_.index } | Sort-Object)
    if (($taskSavedIndices -join ',') -ne '1,2,3,4') { throw 'Process registry must contain exactly the four manifest nodes' }
    foreach ($taskIndex in 1..4) { if ($null -eq (Get-StageProcess $taskIndex)) { throw 'All four prepared stage processes must already be running' } }
    $taskTransfers = Read-StageJson (Join-Path $taskRoot 'transfers-report.json')
    $taskContracts = Read-StageJson (Join-Path $taskRoot 'contracts-report.json')
    if ($taskTransfers.chain_id -ne $taskManifest.chain_id -or -not $taskTransfers.all_four_finalized -or $taskContracts.chain_id -ne $taskManifest.chain_id -or -not $taskContracts.complete) { throw 'Completed transfer and contract reports for this stage are required' }
    $taskSignatures = @(@(Get-SignatureSamples @($taskTransfers.signatures)) + @(Get-SignatureSamples @($taskContracts.transactions | ForEach-Object signature)) | Select-Object -Unique)
    $taskHeads = Get-StageHeads
    $taskAnchor = $taskHeads | Sort-Object height | Select-Object -First 1
    if ($taskAnchor.height -lt 1) { throw 'Stage has no finalized history to preserve' }
    $taskBlocks = [ordered]@{}
    $taskTransactions = [ordered]@{}
    foreach ($taskSignature in $taskSignatures) {
        $taskReference = $null
        foreach ($taskIndex in 1..4) {
            $taskDetail = Invoke-StageRead $taskIndex 'getTransaction' @($taskSignature)
            if (-not $taskDetail.found -or -not $taskDetail.finalized -or $taskDetail.signature -ne $taskSignature -or -not $taskDetail.execution_receipt -or $taskDetail.execution_receipt.chain_id -ne $taskManifest.chain_id) { throw 'A sampled transaction is not finalized with a persisted receipt' }
            $taskFingerprint = Get-JSONFingerprint $taskDetail
            if ($null -eq $taskReference) { $taskReference = $taskFingerprint }
            elseif ($taskFingerprint -ne $taskReference) { throw 'Four nodes disagree on a sampled finalized transaction before shutdown' }
            $taskBlocks[[string]$taskDetail.slot] = $null
        }
        $taskTransactions[$taskSignature] = $taskReference
    }
    $taskBlocks[[string]$taskAnchor.slot] = $null
    foreach ($taskSlot in @($taskBlocks.Keys)) {
        $taskReference = $null
        foreach ($taskIndex in 1..4) {
            $taskCommitment = Get-BlockCommitment (Invoke-StageRead $taskIndex 'getBlock' @([uint64]$taskSlot))
            $taskFingerprint = Get-JSONFingerprint $taskCommitment
            if ($null -eq $taskReference) { $taskReference = $taskFingerprint; $taskBlocks[$taskSlot] = $taskCommitment }
            elseif ($taskFingerprint -ne $taskReference) { throw 'Four nodes disagree on finalized block commitments before shutdown' }
        }
    }
    $taskReport.anchor = $taskBlocks[[string]$taskAnchor.slot]
    $taskReport.historical_blocks = @($taskBlocks.Values)
    $taskReport.transaction_fingerprints = $taskTransactions
    $taskMutated = $true
    foreach ($taskIndex in 1..4) { & $taskController -Action Stop -Root $taskRoot -Node $taskIndex | Out-Host }
    $taskWatch = [Diagnostics.Stopwatch]::StartNew()
    do {
        $taskAlive = @(foreach ($taskIndex in 1..4) { Get-StageProcess $taskIndex })
        $taskListeners = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $taskPorts.Contains([int]$_.LocalPort) })
        if ($taskWatch.Elapsed.TotalSeconds -gt 15) { throw 'Stage processes or isolated ports did not close' }
        if ($taskAlive.Count -or $taskListeners.Count) { Start-Sleep -Milliseconds 100 }
    } while ($taskAlive.Count -or $taskListeners.Count)
    $taskReport.all_stopped_together = $true
    $taskReport.all_stopped_at = [DateTimeOffset]::UtcNow.ToString('o')
    & $taskController -Action Start -Root $taskRoot | Out-Host
    $taskWatch.Restart()
    do {
        $taskReady = $false
        try {
            $taskHeads = Get-StageHeads
            $taskMin = $taskHeads | Sort-Object height | Select-Object -First 1
            $taskMax = $taskHeads | Sort-Object height -Descending | Select-Object -First 1
            $taskReady = $taskMin.height -ge $taskAnchor.height + 4 -and $taskMax.height - $taskMin.height -le 3
        } catch { $taskReport.last_recovery_observation = $_.Exception.Message }
        if ($taskWatch.Elapsed.TotalSeconds -gt $RecoveryTimeoutSeconds) { throw 'Four nodes did not resume finalizing after all-process restart' }
        if (-not $taskReady) { Start-Sleep -Milliseconds 200 }
    } while (-not $taskReady)
    $taskReport.recovery_seconds = $taskWatch.Elapsed.TotalSeconds
    $taskReport.resumed_min_height = $taskMin.height
    $taskRecoveredReference = $null
    foreach ($taskIndex in 1..4) {
        $taskRecovered = Get-BlockCommitment (Invoke-StageRead $taskIndex 'getBlock' @([uint64]$taskMin.slot))
        $taskFingerprint = Get-JSONFingerprint $taskRecovered
        if ($null -eq $taskRecoveredReference) { $taskRecoveredReference = $taskFingerprint; $taskReport.recovered_common_block = $taskRecovered }
        elseif ($taskFingerprint -ne $taskRecoveredReference) { throw 'Four nodes disagree on newly finalized history after restart' }
    }
    $taskReport.four_nodes_resumed_finalizing = $true
    foreach ($taskSlot in @($taskBlocks.Keys)) {
        foreach ($taskIndex in 1..4) {
            $taskActual = Get-BlockCommitment (Invoke-StageRead $taskIndex 'getBlock' @([uint64]$taskSlot))
            if ((Get-JSONFingerprint $taskActual) -ne (Get-JSONFingerprint $taskBlocks[$taskSlot])) { throw 'Historical block hash, state root, receipt root or transaction order changed after restart' }
        }
    }
    $taskReport.historical_commitments_unchanged = $true
    foreach ($taskSignature in $taskSignatures) {
        foreach ($taskIndex in 1..4) {
            if ((Get-JSONFingerprint (Invoke-StageRead $taskIndex 'getTransaction' @($taskSignature))) -ne $taskTransactions[$taskSignature]) { throw 'Finalized transaction or persisted receipt contents changed after restart' }
        }
    }
    $taskReport.sampled_transactions_unchanged = $true
    foreach ($taskEntry in $taskManifest.nodes) {
        if ((Get-FileHash -LiteralPath $taskEntry.config -Algorithm SHA256).Hash -ne $taskConfigHashes[[string]$taskEntry.index]) { throw 'Stage configuration changed during restart' }
    }
    if ((Get-FileHash -LiteralPath $taskBinary -Algorithm SHA256).Hash -ne $taskManifest.binary_sha256) { throw 'Stage binary changed during restart' }
    $taskReport.configuration_and_binary_unchanged = $true
    $taskReport.complete = $true
    Write-Output 'All-process stage restart passed: finalized commitments and sampled receipts retained; all four nodes resumed finality.'
} catch {
    $taskFailure = $_
    $taskReport.error = $_.Exception.Message
} finally {
    if ($taskMutated -and -not $taskReport.complete) {
        $taskRestoreErrors = @()
        foreach ($taskIndex in 1..4) {
            try { if ($null -eq (Get-StageProcess $taskIndex)) { & $taskController -Action Start -Root $taskRoot -Node $taskIndex | Out-Host } }
            catch { $taskRestoreErrors += 'node ' + $taskIndex + ': ' + $_.Exception.Message }
        }
        $taskReport.best_effort_restore = [ordered]@{ attempted = $true; process_start_errors = $taskRestoreErrors; healthy_finality_not_recertified = $true }
    }
    $taskReport.finished_at = [DateTimeOffset]::UtcNow.ToString('o')
    [IO.File]::WriteAllText($taskReportPath, ($taskReport | ConvertTo-Json -Depth 64), [Text.UTF8Encoding]::new($false))
    $taskClient.Dispose()
}
if ($null -ne $taskFailure) { throw $taskFailure }
