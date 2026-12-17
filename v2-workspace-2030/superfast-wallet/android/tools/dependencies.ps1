$script:WalletDependencyToolsRoot = $PSScriptRoot

function Get-WalletDependencyJars {
    [CmdletBinding()]
    param([string]$ProjectRoot = ([IO.Path]::GetFullPath((Join-Path $script:WalletDependencyToolsRoot '..'))))
    $lockPath = Join-Path $ProjectRoot 'tools/dependencies.lock.json'
    $lock = Get-Content -LiteralPath $lockPath -Raw | ConvertFrom-Json
    if ($lock.schema -ne 1 -or $lock.repository -ne 'https://repo.maven.apache.org/maven2') { throw 'Unsupported wallet dependency lock.' }
    $directory = Join-Path $ProjectRoot '.local/crypto-dependencies'
    New-Item -ItemType Directory -Path $directory -Force | Out-Null
    foreach ($artifact in $lock.artifacts) {
        if ($artifact.file -notmatch '^[a-zA-Z0-9.-]+\.jar$' -or $artifact.sha256 -notmatch '^[0-9a-f]{64}$') { throw 'Invalid pinned dependency metadata.' }
        $expectedUrl = $lock.repository + '/' + $artifact.group.Replace('.', '/') + '/' + $artifact.artifact + '/' + $artifact.version + '/' + $artifact.file
        if ($artifact.url -ne $expectedUrl) { throw 'Dependency URL differs from its locked Maven coordinate.' }
        $path = Join-Path $directory $artifact.file
        if (-not (Test-Path -LiteralPath $path)) {
            $partial = $path + '.' + [Guid]::NewGuid().ToString('N') + '.download'
            try {
                Invoke-WebRequest -Uri $artifact.url -OutFile $partial -TimeoutSec 90
                if ((Get-FileHash -LiteralPath $partial -Algorithm SHA256).Hash.ToLowerInvariant() -ne $artifact.sha256) { throw ('SHA256 mismatch: ' + $artifact.file) }
                if (-not (Test-Path -LiteralPath $path)) { Move-Item -LiteralPath $partial -Destination $path }
            } finally { if (Test-Path -LiteralPath $partial) { Remove-Item -LiteralPath $partial } }
        }
        if ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant() -ne $artifact.sha256) { throw ('Cached dependency SHA256 mismatch: ' + $artifact.file) }
        Write-Output ([IO.Path]::GetFullPath($path))
    }
}

function Import-WalletDependencyResources {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)] [IO.Compression.ZipArchive]$Archive,
        [string]$ProjectRoot = ([IO.Path]::GetFullPath((Join-Path $script:WalletDependencyToolsRoot '..')))
    )
    $jars = @(Get-WalletDependencyJars -ProjectRoot $ProjectRoot)
    $crypto = @($jars | Where-Object { [IO.Path]::GetFileName($_) -eq 'crypto-4.8.9-android.jar' })
    if ($crypto.Count -ne 1) { throw 'Pinned web3j crypto JAR missing.' }
    $source = [IO.Compression.ZipFile]::OpenRead($crypto[0])
    try {
        $wordlist = $source.GetEntry('en-mnemonic-word-list.txt')
        if (-not $wordlist -or $wordlist.Length -gt 32768 -or $Archive.GetEntry($wordlist.FullName)) { throw 'Invalid or duplicate BIP39 wordlist resource.' }
        $destination = $Archive.CreateEntry($wordlist.FullName, [IO.Compression.CompressionLevel]::Optimal)
        $input = $wordlist.Open(); $output = $destination.Open()
        try { $input.CopyTo($output) } finally { $input.Dispose(); $output.Dispose() }
    } finally { $source.Dispose() }
    foreach ($license in Get-ChildItem -LiteralPath (Join-Path $ProjectRoot 'tools/licenses') -File) {
        $entryName = 'assets/licenses/crypto-' + $license.Name
        if ($Archive.GetEntry($entryName)) { throw ('Duplicate license entry: ' + $entryName) }
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($Archive, $license.FullName, $entryName, [IO.Compression.CompressionLevel]::Optimal) | Out-Null
    }
    [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($Archive, (Join-Path $ProjectRoot 'tools/dependencies.lock.json'), 'assets/crypto-dependencies.lock.json', [IO.Compression.CompressionLevel]::Optimal) | Out-Null
}
