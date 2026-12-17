$ErrorActionPreference = 'Stop'
$adminRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$testRoot = Join-Path $adminRoot ('.local/snap-extension-e2e-stable-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + [guid]::NewGuid().ToString('N').Substring(0,8))
New-Item -ItemType Directory -Path $testRoot | Out-Null
# The existing prepare.ps1 supplies public CFT/Flask binaries. Every run still
# creates a new independent browser profile; no existing wallet is opened.
$runtimeRoot = (Get-Content -LiteralPath (Join-Path $adminRoot '.local/active-snap-extension-e2e.txt') -Raw).Trim()
if (-not (Test-Path -LiteralPath (Join-Path $runtimeRoot 'chrome-stable/chrome-win64/chrome.exe'))) { throw 'Run prepare.ps1 first' }
$url = 'https://github.com/MetaMask/metamask-extension/releases/download/v13.53.0/metamask-chrome-13.53.0.zip'
$archive = Join-Path $testRoot 'metamask-chrome-13.53.0.zip'
Invoke-WebRequest $url -OutFile $archive
$sha = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
if ($sha -ne '57a341a6fbb136cacbf812ddeb97a7757d39e4acb08197e49712fad44ed77ad0') { throw 'Official stable extension hash mismatch' }
Expand-Archive -LiteralPath $archive -DestinationPath (Join-Path $testRoot 'metamask-stable')
@{version='13.53.0';sha256=$sha;url=$url}|ConvertTo-Json|Set-Content -LiteralPath (Join-Path $testRoot 'official-stable-verified.json') -Encoding utf8
Invoke-WebRequest 'https://acl.execution.metamask.io/latest/registry.json' -OutFile (Join-Path $testRoot 'official-registry.json')
Invoke-WebRequest 'https://acl.execution.metamask.io/latest/signature.json' -OutFile (Join-Path $testRoot 'official-registry-signature.json')
# stable-gate verifies the untouched official signature with the public key
# embedded in the unmodified extension before replaying these exact bytes.
Set-Content -LiteralPath (Join-Path $adminRoot '.local/active-stable-snap-e2e.txt') -Value $testRoot -Encoding utf8
Write-Output "Prepared new stable extension test directory: $testRoot"
