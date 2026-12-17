#requires -Version 7.0
[CmdletBinding()]
param([switch]$SkipBuild)
$ErrorActionPreference = 'Stop'
if (-not $IsWindows) { throw 'This acceptance requires native Windows.' }
if (-not $SkipBuild) { & "$PSScriptRoot/build-windows.ps1" }
Push-Location "$PSScriptRoot/evm-client"
try {
    npm ci --ignore-scripts --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw 'EVM test client dependency installation failed.' }
    node smoke.mjs
    if ($LASTEXITCODE -ne 0) { throw 'EVM Windows acceptance failed.' }
} finally { Pop-Location }
