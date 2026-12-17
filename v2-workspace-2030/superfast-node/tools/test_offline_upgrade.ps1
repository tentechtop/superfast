param([switch]$SkipCompile, [switch]$SkipLatencyProfile, [switch]$ReportOnly)
$ErrorActionPreference='Stop'
$taskCoreRoot=Split-Path $PSScriptRoot -Parent
Push-Location $taskCoreRoot
try {
    & go test ./vm/... ./contracts/templates ./contracts/airdrop ./programs/vm ./programs/bpfloader ./programs/stake ./programs/treasurybudget ./runtime ./consensus ./blockchain ./structure ./database/... ./rpc ./cmd/evmpack ./cmd/evm-template ./cmd/airdrop-manifest ./cmd/wallet -count=1
    if($LASTEXITCODE -ne 0){throw 'Offline VM, consensus, ledger or database regression failed'}
    # These tests instantiate local objects and temporary databases. They never
    # call node.start(), start RPC/P2P listeners or contact phone nodes.
    & go test ./internal/posnode -run '^TestHotStuff2' -skip 'LatencyProfile' -count=1 -v
    if($LASTEXITCODE -ne 0){throw 'Offline HotStuff-2 integration failed'}
    & go test ./internal/posnode -run '^FuzzHotStuff2Wire' -count=1
    if($LASTEXITCODE -ne 0){throw 'HotStuff-2 wire regression corpus failed'}
    if(-not $SkipCompile){
        $taskPackages=@(& go list -e ./... | Where-Object {$_ -notmatch '/tmp(?:/|$)'})
        if($LASTEXITCODE -ne 0){throw 'Package discovery failed'}
        & go test @taskPackages -run '^$'
        if($LASTEXITCODE -ne 0){throw 'Active source package compilation failed'}
    }
    if(-not $SkipLatencyProfile){
        $taskPreviousEnforcement=$env:SUPERFAST_ENFORCE_1S
        try {
            if($ReportOnly){$env:SUPERFAST_ENFORCE_1S='0'}else{$env:SUPERFAST_ENFORCE_1S='1'}
            & go test ./internal/posnode -run '^TestHotStuff2NativeLatencyProfileOffline$' -count=1 -v
            if($LASTEXITCODE -ne 0){throw 'Offline latency profile failed'}
        } finally {$env:SUPERFAST_ENFORCE_1S=$taskPreviousEnforcement}
    }
} finally {Pop-Location}
