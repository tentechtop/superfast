#requires -Version 7.0
[CmdletBinding()]
param([switch]$SkipBuild)
$ErrorActionPreference = 'Stop'
if (-not $IsWindows) { throw 'This acceptance requires native Windows.' }
if (-not $SkipBuild) { & "$PSScriptRoot/build-windows.ps1" }
$previousCGO, $previousToolchain = $env:CGO_ENABLED, $env:GOTOOLCHAIN
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    $env:CGO_ENABLED = '0'
    $env:GOTOOLCHAIN = 'go1.25.12'
    go build -mod=readonly -trimpath -o bin/evidence-fixture.exe ./tools/evidence-fixture
    if ($LASTEXITCODE -ne 0) { throw 'Evidence fixture build failed.' }
    Push-Location "$PSScriptRoot/evm-client"
    try {
        npm ci --ignore-scripts --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) { throw 'Acceptance dependency installation failed.' }
        node public-network.mjs
        if ($LASTEXITCODE -ne 0) { throw 'Public-chain Windows acceptance failed.' }
    } finally { Pop-Location }
} finally {
    Pop-Location
    $env:CGO_ENABLED, $env:GOTOOLCHAIN = $previousCGO, $previousToolchain
}
