[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Recipient,
    [ValidatePattern('^[1-9][0-9]{0,11}$')][string]$RecipientSfast = '1000',
    [string]$NodeExecutable = 'F:\workSpace2030\superfast\super-fast-cosmos\bin\superfastd.exe'
)

# Creates a new, disposable genesis only. It deliberately never starts a node,
# touches an existing node home, or imports a wallet secret. The SDK test
# keyring produced here is only for the temporary local validator.
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$mobile = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$repo = Join-Path $mobile 'metamask-mobile'
$bech32 = Join-Path $repo 'node_modules/bech32'
$nodeExecutable = [IO.Path]::GetFullPath($NodeExecutable)
if (-not (Test-Path -LiteralPath $nodeExecutable -PathType Leaf)) {
    throw 'The superfastd executable is missing.'
}
if (-not (Test-Path -LiteralPath $bech32 -PathType Container)) {
    throw 'The wallet bech32 dependency is missing.'
}
if ($Recipient -cnotmatch '^superfast1[023456789acdefghjklmnpqrstuvwxyz]{38}$') {
    throw 'Recipient must be a lowercase superfast account address.'
}
$checkAddress = @'
const { bech32 } = require(process.argv[1]);
try {
  const decoded = bech32.decode(process.argv[2]);
  if (decoded.prefix !== 'superfast' || bech32.fromWords(decoded.words).length !== 20) process.exit(1);
} catch { process.exit(1); }
'@
& node '-e' $checkAddress $bech32 $Recipient
if ($LASTEXITCODE -ne 0) { throw 'Recipient address checksum is invalid.' }

$evmId = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds().ToString() +
    [Security.Cryptography.RandomNumberGenerator]::GetInt32(10, 100).ToString('00')
$chainId = 'superfast-local-' + $evmId
$parent = Join-Path $mobile '.local/isolated-testnets'
$directory = Join-Path $parent $chainId
$nodeHome = Join-Path $directory 'node1'
if (Test-Path -LiteralPath $directory) { throw 'Test chain directory already exists.' }
New-Item -ItemType Directory -Path $directory -Force | Out-Null

function Invoke-TestNode([string]$Step, [string[]]$Arguments) {
    # --no-backup suppresses mnemonic output. Suppress all CLI output as an
    # additional guard; no test key material is copied into reports or logs.
    & $nodeExecutable @Arguments *> $null
    if ($LASTEXITCODE -ne 0) {
        throw "Test chain preparation failed at $Step (exit $LASTEXITCODE). The new directory was preserved for inspection."
    }
}

Invoke-TestNode 'init' @('init', 'wallet-test-validator', '--chain-id', $chainId, '--home', $nodeHome)
Invoke-TestNode 'generate disposable validator key' @('keys', 'add', 'validator', '--key-type', 'eth_secp256k1', '--no-backup', '--keyring-backend', 'test', '--home', $nodeHome)
$validator = (& $nodeExecutable 'keys' 'show' 'validator' '--address' '--keyring-backend' 'test' '--home' $nodeHome 2>$null | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or $validator -cnotmatch '^superfast1[023456789acdefghjklmnpqrstuvwxyz]{38}$') {
    throw 'Could not retrieve the disposable validator public address.'
}
if ($validator -ceq $Recipient) { throw 'The recipient and test validator addresses unexpectedly match.' }

# Plain local functional-test genesis, not the fixed-economy network. Amounts
# are calculated as integers and are not assets on any existing chain.
$validatorFunds = '1000000000000000000000000asfast'
$stake = '100000000000000000000000asfast'
$recipientAmount = ([System.Numerics.BigInteger]::Parse($RecipientSfast) * [System.Numerics.BigInteger]::Pow(10, 18)).ToString()
$recipientFunds = $recipientAmount + 'asfast'
Invoke-TestNode 'fund validator' @('genesis', 'add-genesis-account', $validator, $validatorFunds, '--home', $nodeHome)
Invoke-TestNode 'fund recipient' @('genesis', 'add-genesis-account', $Recipient, $recipientFunds, '--home', $nodeHome)
Invoke-TestNode 'prepare genesis validator' @('genesis', 'gentx', 'validator', $stake, '--chain-id', $chainId, '--keyring-backend', 'test', '--home', $nodeHome)
Invoke-TestNode 'collect genesis transactions' @('genesis', 'collect-gentxs', '--home', $nodeHome)
Invoke-TestNode 'validate genesis' @('genesis', 'validate-genesis', '--home', $nodeHome)

$genesisPath = Join-Path $nodeHome 'config/genesis.json'
$genesis = Get-Content -LiteralPath $genesisPath -Raw | ConvertFrom-Json
$recipientEntries = @($genesis.app_state.bank.balances | Where-Object { $_.address -ceq $Recipient })
$coins = if ($recipientEntries.Count -eq 1) { @($recipientEntries[0].coins | Where-Object { $_.denom -ceq 'asfast' }) } else { @() }
if ($genesis.chain_id -cne $chainId -or $coins.Count -ne 1 -or $coins[0].amount -cne $recipientAmount) {
    throw 'Prepared genesis did not contain the expected chain ID and recipient balance.'
}
if ($genesis.app_state.economy.enabled -eq $true) {
    throw 'This preparation must not claim to reproduce fixed-economy governance.'
}

$report = [ordered]@{
    kind = 'isolated-local-functional-test-only'
    status = 'prepared-not-started'
    chainId = $chainId
    evmChainId = $evmId
    denom = 'asfast'
    recipient = $Recipient
    recipientAmountAsfast = $recipientAmount
    validator = $validator
    nodeHome = $nodeHome
    genesisSha256 = (Get-FileHash -LiteralPath $genesisPath -Algorithm SHA256).Hash.ToLowerInvariant()
    fixedEconomy = $false
    governanceAvailable = $false
}
$reportPath = Join-Path $directory 'prepared.json'
$report | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $reportPath -Encoding utf8
Write-Output $reportPath
