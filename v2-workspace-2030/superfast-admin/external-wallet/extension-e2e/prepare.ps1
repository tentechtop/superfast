$ErrorActionPreference = 'Stop'
$adminRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$testRoot = Join-Path $adminRoot ('.local/snap-extension-e2e-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + [guid]::NewGuid().ToString('N').Substring(0,8))
New-Item -ItemType Directory -Path $testRoot | Out-Null
$assets = @(
  @{name='metamask-chrome-13.50.0-flask.0.zip';url='https://github.com/MetaMask/metamask-extension/releases/download/v13.50.0/metamask-chrome-13.50.0-flask.0.zip';sha256='34a939f012913ba2840bda6449c3181aa96f9ed1d85422eca7c4a0a76735e16c';directory='flask-13.50-extension'},
  @{name='chrome-stable-win64.zip';url='https://storage.googleapis.com/chrome-for-testing-public/156.0.8078.47/win64/chrome-win64.zip';sha256='a4e0d57245e167e98a9d465af1e3774d2b4ec9f04e483d19bcd97a6f63cf46dd';directory='chrome-stable'}
)
foreach ($asset in $assets) {
  $archive = Join-Path $testRoot $asset.name
  Invoke-WebRequest $asset.url -OutFile $archive
  if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -ne $asset.sha256) { throw 'Official archive hash mismatch' }
  Expand-Archive -LiteralPath $archive -DestinationPath (Join-Path $testRoot $asset.directory)
}
# Only the new public browser binaries get AppContainer read/execute access.
# Profiles, generated wallets, existing directories and ACLs are untouched.
$browserRoot = Join-Path $testRoot 'chrome-stable'
& icacls $browserRoot /grant '*S-1-15-2-1:(OI)(CI)(RX)' /T /Q
if ($LASTEXITCODE -ne 0) { throw 'Browser sandbox ACL setup failed' }
@{version='13.50.0-flask.0';url=$assets[0].url;sha256=$assets[0].sha256} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $testRoot 'flask-13.50-verified.json') -Encoding utf8
@{version='156.0.8078.47';url=$assets[1].url;sha256=$assets[1].sha256} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $testRoot 'chrome-stable-verified.json') -Encoding utf8
Set-Content -LiteralPath (Join-Path $adminRoot '.local/active-snap-extension-e2e.txt') -Value $testRoot -Encoding utf8
Write-Output "Prepared new isolated browser: $testRoot"
