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
    $files = Get-ChildItem -Path app,cmd,x,tools/evidence-fixture -Recurse -Filter '*.go' | Select-Object -ExpandProperty FullName
    $unformatted = gofmt -l @files
    if ($LASTEXITCODE -ne 0 -or $unformatted) { throw "Unformatted Go sources: $unformatted" }
    go mod verify
    if ($LASTEXITCODE -ne 0) { throw 'Module verification failed' }
    go test -mod=readonly ./...
    if ($LASTEXITCODE -ne 0) { throw 'Go tests failed' }
    go vet -mod=readonly ./...
    if ($LASTEXITCODE -ne 0) { throw 'Go vet failed' }
    & "$PSScriptRoot/build-windows.ps1"
} finally {
    $env:GOTOOLCHAIN, $env:CGO_ENABLED, $env:GOOS, $env:GOARCH = $previousToolchain, $previousCGO, $previousOS, $previousArch
    Pop-Location
}
