param([string]$Apk)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::OpenRead($Apk)
try {
    $entry = $archive.GetEntry('lib/x86_64/libsuperfast_task_journal_jni.so')
    if (-not $entry) { throw 'JNI_MISSING' }
    $stream = $entry.Open()
    try { $hash = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($stream)).ToLowerInvariant() } finally { $stream.Dispose() }
    [ordered]@{ entry=$entry.FullName; bytes=$entry.Length; rawSha256=$hash } | ConvertTo-Json
} finally { $archive.Dispose() }
