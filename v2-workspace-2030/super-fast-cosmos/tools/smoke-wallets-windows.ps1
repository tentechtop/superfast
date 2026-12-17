#requires -Version 7.0
[CmdletBinding()]
param([switch]$SkipBuild)
$ErrorActionPreference = 'Stop'
if (-not $IsWindows) { throw 'This acceptance requires native Windows.' }
if (-not $SkipBuild) { & "$PSScriptRoot/build-windows.ps1" }
Push-Location (Join-Path (Split-Path -Parent $PSScriptRoot) 'wallets')
try {
    npm ci --ignore-scripts --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw 'Wallet dependency installation failed.' }
    npm test
    if ($LASTEXITCODE -ne 0) { throw 'Wallet adapter tests failed.' }
    npm run build
    if ($LASTEXITCODE -ne 0) { throw 'Wallet portal build failed.' }
    node smoke-node.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Wallet and economic-policy Windows acceptance failed.' }
} finally { Pop-Location }
