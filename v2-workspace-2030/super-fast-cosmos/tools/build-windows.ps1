[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Push-Location $projectRoot
$previousToolchain, $previousCGO, $previousOS, $previousArch = $env:GOTOOLCHAIN, $env:CGO_ENABLED, $env:GOOS, $env:GOARCH
try {
    $env:GOTOOLCHAIN = 'go1.25.12'
    $env:CGO_ENABLED = '0'
    $env:GOOS = 'windows'
    $env:GOARCH = 'amd64'
    New-Item -ItemType Directory -Force -Path 'bin' | Out-Null
    go build -mod=readonly -trimpath -o bin/superfastd.exe ./cmd/superfastd
    if ($LASTEXITCODE -ne 0) { throw 'Windows build failed' }
    Get-FileHash -Algorithm SHA256 -LiteralPath 'bin/superfastd.exe'
} finally {
    $env:GOTOOLCHAIN, $env:CGO_ENABLED, $env:GOOS, $env:GOARCH = $previousToolchain, $previousCGO, $previousOS, $previousArch
    Pop-Location
}
