#Requires -Version 7.0
param()

$ErrorActionPreference = 'Stop'
if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT) { throw 'This preview builder targets Windows.' }
$workspace = Split-Path -Parent $PSScriptRoot
$releaseDirectory = Join-Path $workspace '.build/releases'
$packageDirectory = Join-Path $releaseDirectory 'superfast-node-0.0.1-preview-windows-x64'
New-Item -ItemType Directory -Path $packageDirectory -Force | Out-Null
$nodeBinary = Join-Path $packageDirectory 'superfast-node.exe'
$previousGoArch = $env:GOARCH
$previousGoOs = $env:GOOS
try {
    $env:GOARCH = 'amd64'
    $env:GOOS = 'windows'
    Push-Location -LiteralPath (Join-Path $workspace 'superfas-node')
    try {
        & go build -trimpath -o $nodeBinary './cmd/superfast-node'
        if ($LASTEXITCODE -ne 0) { throw 'Node preview compilation failed.' }
    } finally { Pop-Location }
} finally {
    $env:GOARCH = $previousGoArch
    $env:GOOS = $previousGoOs
}
$softwareVersion = & $nodeBinary --version
if ($LASTEXITCODE -ne 0) { throw 'Node version smoke check failed.' }
Copy-Item -LiteralPath (Join-Path $workspace 'docs/node-runtime-preview.txt') -Destination (Join-Path $packageDirectory 'README.txt')
$archivePath = "$packageDirectory.zip"
Compress-Archive -Path (Join-Path $packageDirectory '*') -DestinationPath $archivePath -Force
$receipt = [ordered]@{
    component = 'Superfast Blockchain Node runtime preview'
    version = $softwareVersion
    platform = 'windows-x64'
    archive = (Split-Path -Leaf $archivePath)
    sha256 = (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash.ToLowerInvariant()
    executableSha256 = (Get-FileHash -LiteralPath $nodeBinary -Algorithm SHA256).Hash.ToLowerInvariant()
    builtAt = [DateTime]::UtcNow.ToString('o')
    scope = 'read-only loopback runtime; no chain or funds'
    desktopInstaller = 'not_implemented'
}
$receipt | ConvertTo-Json | Set-Content -LiteralPath "$archivePath.json" -Encoding UTF8
Write-Output "Built portable node preview: $archivePath"
Write-Output "SHA256: $($receipt.sha256)"
