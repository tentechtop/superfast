[CmdletBinding()]
param([switch]$SkipTests)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$taskRepo = Split-Path $PSScriptRoot -Parent
$taskOldToolchain = $env:GOTOOLCHAIN
$taskOldCGO = $env:CGO_ENABLED
$taskQualityLock = $null
Push-Location $taskRepo
try {
    $env:GOTOOLCHAIN = 'go1.25.12'
    $env:CGO_ENABLED = '0'
    $taskLogDir = Join-Path $taskRepo 'tmp/quality'
    $taskStartedAt = [DateTimeOffset]::UtcNow.ToString('o')
    New-Item -ItemType Directory -Path $taskLogDir -Force | Out-Null
    # This command publishes one coherent result.json/tests.jsonl pair. Reject
    # concurrent publishers before truncating either file or running checks.
    try {
        $taskQualityLock = [IO.FileStream]::new((Join-Path $taskLogDir 'quality-run.lock'), [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
    } catch {
        throw 'A quality run already owns tmp/quality; wait for it to finish before publishing another result.'
    }
    $taskPackages = @(& go list ./...)
    if ($LASTEXITCODE -ne 0) { throw 'Package discovery failed' }
    $taskGoFiles = @(& go list -f '{{range .GoFiles}}{{$.Dir}}/{{.}}{{"\n"}}{{end}}{{range .TestGoFiles}}{{$.Dir}}/{{.}}{{"\n"}}{{end}}{{range .XTestGoFiles}}{{$.Dir}}/{{.}}{{"\n"}}{{end}}' ./... | Where-Object { $_.Trim() })
    if ($LASTEXITCODE -ne 0) { throw 'Source discovery failed' }
    $taskUnformatted = @()
    for ($taskOffset = 0; $taskOffset -lt $taskGoFiles.Count; $taskOffset += 64) {
        $taskLast = [Math]::Min($taskOffset + 63, $taskGoFiles.Count - 1)
        $taskUnformatted += @(& gofmt -l @($taskGoFiles[$taskOffset..$taskLast]))
        if ($LASTEXITCODE -ne 0) { throw 'gofmt failed' }
    }
    if ($taskUnformatted.Count -ne 0) { throw ('Run gofmt on: ' + ($taskUnformatted -join ', ')) }
    & go mod verify
    if ($LASTEXITCODE -ne 0) { throw 'Module verification failed' }
    & go run ./tools/sourceaudit -baseline-json docs/audit-baseline.json -max-file-lines 2000 -out docs/audit-current.json
    if ($LASTEXITCODE -ne 0) { throw 'Source structure gate failed' }
    [IO.File]::WriteAllText((Join-Path $taskLogDir 'vet.log'), '')
    & go vet @taskPackages 2>&1 | Tee-Object -FilePath (Join-Path $taskLogDir 'vet.log')
    if ($LASTEXITCODE -ne 0) { throw 'go vet failed' }
    if (-not $SkipTests) {
        & go test @taskPackages -count=1 -skip '^TestHotStuff2NativeLatencyProfileOffline$' -timeout 10m -json > (Join-Path $taskLogDir 'tests.jsonl')
        if ($LASTEXITCODE -ne 0) { throw 'Functional regressions failed; see tmp/quality/tests.jsonl' }
    }
    & go build -trimpath -o (Join-Path $taskLogDir 'superfast-node.exe') ./cmd/superfast-node
    if ($LASTEXITCODE -ne 0) { throw 'Node build failed' }
    $taskSummary = [ordered]@{
        complete = $true
        started_at = $taskStartedAt
        finished_at = [DateTimeOffset]::UtcNow.ToString('o')
        go_toolchain = 'go1.25.12'
        cgo_enabled = $false
        packages = $taskPackages.Count
        format_passed = $true
        module_integrity_passed = $true
        source_structure_passed = $true
        vet_passed = $true
        functional_tests_ran = -not $SkipTests
        functional_tests_passed = $(if ($SkipTests) { $null } else { $true })
        separate_latency_profile = '^TestHotStuff2NativeLatencyProfileOffline$'
        binary_sha256 = (Get-FileHash -LiteralPath (Join-Path $taskLogDir 'superfast-node.exe') -Algorithm SHA256).Hash
    }
    [IO.File]::WriteAllText((Join-Path $taskLogDir 'result.json'), ($taskSummary | ConvertTo-Json), [Text.UTF8Encoding]::new($false))
    Write-Output ('Passed: ' + $taskPackages.Count + ' packages. Performance requires a separate isolated stage run.')
} finally {
    if ($null -ne $taskQualityLock) { $taskQualityLock.Dispose() }
    $env:GOTOOLCHAIN = $taskOldToolchain
    $env:CGO_ENABLED = $taskOldCGO
    Pop-Location
}
