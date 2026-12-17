#Requires -Version 7.0
param(
    [string]$Archive = '.build/native-downloads/dotnet-sdk-10.0.401-win-x64.zip',
    [string]$OutputPath = '.build/tools/dotnet-10.0.401-win-x64.receipt.json',
    [switch]$VerifyOnly
)

$ErrorActionPreference = 'Stop'
$workspace = [System.IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot))
$sdkVersion = '10.0.401'
$artifactName = "dotnet-sdk-$sdkVersion-win-x64.zip"
$downloadsRoot = Join-Path $workspace '.build/native-downloads'
$toolsRoot = Join-Path $workspace '.build/tools'
$sdkRoot = Join-Path $toolsRoot "dotnet-$sdkVersion-win-x64"
$markerName = '.superfast-dotnet-sdk.json'
$cliHome = Join-Path $toolsRoot "dotnet-cli-home-$sdkVersion-win-x64"
$source = $null
$stage = $null
$tree = $null
$validation = $null
$action = $null
$archiveStream = $null
$zip = $null

function Resolve-WorkspacePath {
    param([string]$Path)
    if ([System.IO.Path]::IsPathRooted($Path)) { return [System.IO.Path]::GetFullPath($Path) }
    return [System.IO.Path]::GetFullPath((Join-Path $workspace $Path))
}

function Assert-InDirectory {
    param([string]$Path, [string]$Root)
    if (-not $Path.StartsWith(($Root.TrimEnd([char[]]'\/') + [System.IO.Path]::DirectorySeparatorChar), [StringComparison]::OrdinalIgnoreCase)) {
        throw "Path must stay inside $Root`: $Path"
    }
}

function Assert-NoReparsePath {
    param([string]$Path)
    $current = $Path
    while ($current -and $current.Length -ge $workspace.Length) {
        if (Test-Path -LiteralPath $current) {
            $item = Get-Item -LiteralPath $current -Force
            if (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) { throw "Reparse paths are not allowed: $current" }
        }
        if ($current.Equals($workspace, [StringComparison]::OrdinalIgnoreCase)) { break }
        $current = Split-Path -Parent $current
    }
}

function Get-StreamSha512 {
    param([System.IO.Stream]$Stream)
    $algorithm = [System.Security.Cryptography.SHA512]::Create()
    try { return [Convert]::ToHexString($algorithm.ComputeHash($Stream)).ToLowerInvariant() }
    finally { $algorithm.Dispose() }
}

function Get-ZipPlan {
    param([System.IO.Compression.ZipArchive]$ArchiveObject)
    $paths = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    $files = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    $directories = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    $fileEntries = [System.Collections.Generic.Dictionary[string, object]]::new([StringComparer]::OrdinalIgnoreCase)
    $entries = [System.Collections.Generic.List[object]]::new()
    $expandedBytes = [long]0
    foreach ($entry in $ArchiveObject.Entries) {
        if ($entries.Count -ge 50000) { throw 'SDK ZIP exceeds the bounded entry-count budget.' }
        $name = $entry.FullName.Replace('\', '/')
        if (-not $name -or $name.Length -gt 1024 -or $name.StartsWith('/') -or $name -match '[\x00-\x1f<>:"|?*]') {
            throw "Invalid ZIP entry path: $name"
        }
        $directory = $name.EndsWith('/')
        $relative = $name.TrimEnd('/')
        $segments = $relative.Split('/')
        foreach ($segment in $segments) {
            if (-not $segment -or $segment -in @('.', '..') -or $segment.EndsWith('.') -or $segment.EndsWith(' ') -or
                $segment -match '^(?i:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$') {
                throw "Unsafe ZIP path segment: $name"
            }
        }
        if (-not $paths.Add($relative)) { throw "Duplicate or case-alias ZIP entry: $name" }
        $unixKind = ($entry.ExternalAttributes -shr 16) -band 0xf000
        if ($unixKind -notin @(0, 0x8000, 0x4000) -or ($entry.ExternalAttributes -band 0x400) -ne 0 -or
            ($unixKind -eq 0x4000 -and -not $directory) -or ($directory -and $entry.Length -ne 0)) {
            throw "ZIP links or non-regular entries are not allowed: $name"
        }
        if (-not $directory) {
            if ($entry.Length -gt 512MB) { throw "Oversized SDK ZIP entry: $name" }
            $expandedBytes += $entry.Length
            if ($expandedBytes -gt 5GB) { throw 'SDK ZIP exceeds the bounded extraction budget.' }
            [void]$files.Add($relative)
            $fileEntries.Add($relative, $entry)
        } else {
            [void]$directories.Add($relative)
        }
        $entries.Add([ordered]@{ relative = $relative; directory = $directory; entry = $entry })
    }
    foreach ($item in $entries) {
        $ancestor = $item.relative
        while ($ancestor.Contains('/')) {
            $ancestor = $ancestor.Substring(0, $ancestor.LastIndexOf('/'))
            if ($files.Contains($ancestor)) { throw "ZIP file/directory collision: $($item.relative)" }
            [void]$directories.Add($ancestor)
        }
    }
    foreach ($required in @('dotnet.exe', "sdk/$sdkVersion/dotnet.dll", "sdk/$sdkVersion/MSBuild.dll", "sdk/$sdkVersion/Sdks/Microsoft.NET.Sdk/Sdk/Sdk.props")) {
        if (-not $files.Contains($required)) { throw "The official SDK ZIP is missing required content: $required" }
    }
    if ($paths.Contains($markerName)) { throw 'The SDK ZIP unexpectedly contains the preparation marker.' }
    return [ordered]@{ entries = $entries.ToArray(); files = $files; directories = $directories; fileEntries = $fileEntries; fileCount = $files.Count; expandedBytes = $expandedBytes }
}

function Get-VerifiedTree {
    param([string]$Root, $Plan, [bool]$AllowMarker)
    Assert-NoReparsePath $Root
    $observed = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    $directories = [System.Collections.Generic.Stack[string]]::new()
    $directories.Push($Root)
    while ($directories.Count) {
        foreach ($item in Get-ChildItem -LiteralPath $directories.Pop() -Force) {
            if (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) { throw "SDK tree contains a reparse path: $($item.FullName)" }
            $relative = [System.IO.Path]::GetRelativePath($Root, $item.FullName).Replace('\', '/')
            if ($item.PSIsContainer) {
                if (-not $Plan.directories.Contains($relative)) { throw "SDK tree contains an unknown directory: $relative" }
                $directories.Push($item.FullName)
                continue
            }
            if ($AllowMarker -and $relative -eq $markerName) { continue }
            if (-not $Plan.files.Contains($relative) -or -not $observed.Add($relative)) { throw "SDK tree contains an unknown file: $relative" }
        }
    }
    if ($observed.Count -ne $Plan.fileCount) { throw 'SDK tree is incomplete; existing directories are not reused as a successful installation.' }
    $treeAlgorithm = [System.Security.Cryptography.IncrementalHash]::CreateHash([System.Security.Cryptography.HashAlgorithmName]::SHA512)
    try {
        $fileNames = [string[]]@($Plan.files)
        [Array]::Sort($fileNames, [StringComparer]::OrdinalIgnoreCase)
        foreach ($relative in $fileNames) {
            $entry = $Plan.fileEntries[$relative]
            $path = [System.IO.Path]::GetFullPath((Join-Path $Root $relative))
            Assert-InDirectory $path $Root
            $diskStream = [System.IO.File]::Open($path, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::Read)
            try {
                if ($diskStream.Length -ne $entry.Length) { throw "SDK file length differs from the ZIP: $relative" }
                $diskHash = Get-StreamSha512 $diskStream
            } finally { $diskStream.Dispose() }
            $zipStream = $entry.Open()
            try { $zipHash = Get-StreamSha512 $zipStream } finally { $zipStream.Dispose() }
            if ($diskHash -ne $zipHash) { throw "SDK file contents differ from the verified ZIP: $relative" }
            $treeAlgorithm.AppendData([Text.Encoding]::UTF8.GetBytes("$($relative.ToLowerInvariant())`t$($entry.Length)`t$diskHash`n"))
        }
        return [ordered]@{
            files = $Plan.fileCount
            bytes = $Plan.expandedBytes
            sha512 = [Convert]::ToHexString($treeAlgorithm.GetHashAndReset()).ToLowerInvariant()
            verifiedAgainst = 'Every SDK file was compared with the complete SHA512-verified official ZIP; no unknown files or reparse paths were accepted.'
        }
    } finally { $treeAlgorithm.Dispose() }
}

function Invoke-PrivateDotnet {
    param([string]$Root, [string]$Argument)
    Assert-NoReparsePath $cliHome
    [void][System.IO.Directory]::CreateDirectory($cliHome)
    $startInfo = [System.Diagnostics.ProcessStartInfo]::new()
    $startInfo.FileName = Join-Path $Root 'dotnet.exe'
    $startInfo.ArgumentList.Add($Argument)
    $startInfo.WorkingDirectory = $toolsRoot
    $startInfo.UseShellExecute = $false
    $startInfo.CreateNoWindow = $true
    $startInfo.RedirectStandardOutput = $true
    $startInfo.RedirectStandardError = $true
    # Keep inherited DOTNET settings and possible credential-bearing values out
    # of --info diagnostics. Only this child's explicit private settings apply.
    foreach ($key in @($startInfo.Environment.Keys)) {
        if ($key.StartsWith('DOTNET_', [StringComparison]::OrdinalIgnoreCase)) { [void]$startInfo.Environment.Remove($key) }
    }
    $startInfo.Environment['PATH'] = $Root + [IO.Path]::PathSeparator + $startInfo.Environment['PATH']
    $startInfo.Environment['DOTNET_ROOT'] = $Root
    $startInfo.Environment['DOTNET_ROOT_X64'] = $Root
    $startInfo.Environment['DOTNET_MULTILEVEL_LOOKUP'] = '0'
    $startInfo.Environment['DOTNET_CLI_HOME'] = $cliHome
    $startInfo.Environment['DOTNET_CLI_TELEMETRY_OPTOUT'] = '1'
    $startInfo.Environment['DOTNET_CLI_WORKLOAD_UPDATE_NOTIFY_DISABLE'] = 'true'
    $startInfo.Environment['DOTNET_GENERATE_ASPNET_CERTIFICATE'] = 'false'
    $startInfo.Environment['DOTNET_ADD_GLOBAL_TOOLS_TO_PATH'] = 'false'
    $startInfo.Environment['DOTNET_NOLOGO'] = '1'
    $startInfo.Environment['DOTNET_CLI_UI_LANGUAGE'] = 'en-US'
    $child = [System.Diagnostics.Process]::new()
    $child.StartInfo = $startInfo
    try {
        [void]$child.Start()
        $stdout = $child.StandardOutput.ReadToEndAsync()
        $stderr = $child.StandardError.ReadToEndAsync()
        if (-not $child.WaitForExit(30000)) {
            $child.Kill($true)
            $child.WaitForExit()
            throw "Private dotnet $Argument timed out after 30 seconds."
        }
        $result = [ordered]@{ argument = $Argument; exitCode = $child.ExitCode; stdout = $stdout.GetAwaiter().GetResult(); stderr = $stderr.GetAwaiter().GetResult() }
        if ($child.ExitCode -ne 0) { throw "Private dotnet $Argument failed with exit code $($child.ExitCode): $($result.stderr)" }
        return $result
    } finally { $child.Dispose() }
}

function Test-PrivateSdk {
    param([string]$Root)
    $sdkList = Invoke-PrivateDotnet $Root '--list-sdks'
    $lines = @($sdkList.stdout -split '\r?\n' | Where-Object { $_.Trim() })
    if ($lines.Count -ne 1) { throw 'Private dotnet SDK inventory is not exactly one SDK.' }
    $sdkMatch = [regex]::Match($lines[0], '^10\.0\.401 \[(.+)\]$')
    if (-not $sdkMatch.Success -or -not ([IO.Path]::GetFullPath($sdkMatch.Groups[1].Value)).Equals((Join-Path $Root 'sdk'), [StringComparison]::OrdinalIgnoreCase)) {
        throw 'Private dotnet did not report exactly SDK 10.0.401 from its own SDK directory.'
    }
    $info = Invoke-PrivateDotnet $Root '--info'
    $basePath = [regex]::Match($info.stdout, '(?m)^\s*Base Path:\s*(.+?)\s*$')
    if ($info.stdout -notmatch '(?m)^\s*Version:\s+10\.0\.401\s*$' -or $info.stdout -notmatch '(?m)^\s*Architecture:\s+x64\s*$' -or
        -not $basePath.Success -or -not ([IO.Path]::GetFullPath($basePath.Groups[1].Value).TrimEnd([char[]]'\/')).Equals((Join-Path $Root "sdk/$sdkVersion"), [StringComparison]::OrdinalIgnoreCase)) {
        throw 'Private dotnet --info did not confirm the exact SDK base path, version and x64 architecture.'
    }
    return [ordered]@{ sdkList = $sdkList; info = $info; executable = Join-Path $Root 'dotnet.exe'; cliHome = $cliHome }
}

$report = [ordered]@{
    format = 'superfast-private-dotnet-sdk-v1'
    checkedAt = [DateTime]::UtcNow.ToString('o')
    status = 'failed'
    mode = $(if ($VerifyOnly) { 'verify-only' } else { 'prepare' })
    sdkVersion = $sdkVersion
    rid = 'win-x64'
    sdkRoot = $sdkRoot
    archive = $null
    tree = $null
    validation = $null
    action = $null
    retainedStagingDirectory = $null
    error = $null
    scope = 'Private .NET SDK preparation only; no global installation, Visual Studio changes, native app compilation or installer validation.'
    use = 'Invoke the absolute dotnet.exe path or prepend this SDK root to PATH in the specific build process. No parent or persistent environment variable was changed.'
}
$exitCode = 1
$outputFile = $null
try {
    if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT) { throw 'This SDK preparation entry targets Windows x64.' }
    if ([Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne [Runtime.InteropServices.Architecture]::X64) { throw 'This SDK preparation entry requires a Windows x64 host.' }
    $outputFile = Resolve-WorkspacePath $OutputPath
    $reportRoots = @((Join-Path $workspace '.build'), (Join-Path $workspace 'docs/progress/evidence'))
    if ([IO.Path]::GetExtension($outputFile) -ne '.json' -or @($reportRoots | Where-Object { $outputFile.StartsWith(($_ + [IO.Path]::DirectorySeparatorChar), [StringComparison]::OrdinalIgnoreCase) }).Count -eq 0) {
        $outputFile = $null
        throw '-OutputPath must be a JSON report under the workspace .build or docs/progress/evidence directory.'
    }
    if ($outputFile.StartsWith(($sdkRoot + [IO.Path]::DirectorySeparatorChar), [StringComparison]::OrdinalIgnoreCase) -or
        $outputFile.StartsWith(($cliHome + [IO.Path]::DirectorySeparatorChar), [StringComparison]::OrdinalIgnoreCase)) {
        $outputFile = $null
        throw 'The external report must not be written inside the SDK or its private CLI home.'
    }
    Assert-NoReparsePath $outputFile
    $archiveFile = Resolve-WorkspacePath $Archive
    Assert-InDirectory $archiveFile $downloadsRoot
    Assert-NoReparsePath $archiveFile
    Assert-NoReparsePath $toolsRoot
    $manifestPath = Join-Path $workspace 'scripts/native-artifacts.json'
    $metadata = @(Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json | Where-Object { $_.name -eq $artifactName })
    if ($metadata.Count -ne 1) { throw 'The native artifact manifest must contain exactly one SDK 10.0.401 win-x64 source.' }
    $source = $metadata[0]
    if ($source.url -ne "https://builds.dotnet.microsoft.com/dotnet/Sdk/$sdkVersion/$artifactName" -or $source.size -ne 300608304 -or $source.sha512 -notmatch '^[a-f0-9]{128}$') {
        throw 'Unexpected official SDK artifact metadata; review the selected version instead of substituting a different SDK.'
    }
    $report.archive = [ordered]@{ path = $archiveFile; url = $source.url; bytes = $source.size; sha512 = $source.sha512; manifest = $manifestPath }
    # Hold a read-only file handle without write/delete sharing throughout hash,
    # ZIP validation and extraction. Partial downloader output is never consumed.
    $archiveStream = [IO.File]::Open($archiveFile, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::Read)
    if ($archiveStream.Length -ne $source.size) { throw "SDK ZIP is incomplete: expected $($source.size) bytes, found $($archiveStream.Length). Run the existing prefetch workflow and retry after whole-file validation." }
    if ((Get-StreamSha512 $archiveStream) -ne $source.sha512) { throw 'SDK ZIP SHA512 differs from the official manifest; no SDK file was extracted or executed.' }
    $archiveStream.Position = 0
    $zip = [IO.Compression.ZipArchive]::new($archiveStream, [IO.Compression.ZipArchiveMode]::Read, $true)
    $plan = Get-ZipPlan $zip
    Assert-NoReparsePath $sdkRoot
    if (Test-Path -LiteralPath $sdkRoot) {
        if (-not (Test-Path -LiteralPath $sdkRoot -PathType Container)) { throw 'The fixed SDK destination exists and is not a directory; it was preserved.' }
        $markerPath = Join-Path $sdkRoot $markerName
        Assert-NoReparsePath $markerPath
        if (-not (Test-Path -LiteralPath $markerPath -PathType Leaf)) { throw 'The SDK directory has no completed receipt; it was preserved rather than accepted, replaced or deleted.' }
        if ((Get-Item -LiteralPath $markerPath).Length -gt 128KB) { throw 'The existing SDK receipt exceeds the bounded receipt size; the directory was preserved.' }
        $marker = Get-Content -LiteralPath $markerPath -Raw | ConvertFrom-Json
        if ($marker.format -ne $report.format -or $marker.status -ne 'passed' -or $marker.sdkVersion -ne $sdkVersion -or
            $marker.rid -ne 'win-x64' -or $marker.archive.sha512 -ne $source.sha512 -or $marker.archive.bytes -ne $source.size) {
            throw 'The existing SDK receipt does not match the complete official artifact; the directory was preserved.'
        }
        $tree = Get-VerifiedTree $sdkRoot $plan $true
        if ($marker.tree.sha512 -ne $tree.sha512) { throw 'The existing SDK tree differs from its completed receipt; the directory was preserved.' }
        $action = 'reverified-existing-private-sdk'
    } else {
        if ($VerifyOnly) { throw 'The private SDK directory is absent; verify-only does not extract or prepare it.' }
        [void][IO.Directory]::CreateDirectory($toolsRoot)
        $stage = Join-Path $toolsRoot (".dotnet-$sdkVersion-win-x64.staging-" + [guid]::NewGuid().ToString('N'))
        Assert-InDirectory $stage $toolsRoot
        Assert-InDirectory $sdkRoot $toolsRoot
        Assert-NoReparsePath $stage
        if (Test-Path -LiteralPath $stage) { throw 'The new staging path already exists; it was preserved.' }
        [void][IO.Directory]::CreateDirectory($stage)
        foreach ($item in $plan.entries) {
            $destination = [IO.Path]::GetFullPath((Join-Path $stage $item.relative))
            Assert-InDirectory $destination $stage
            if ($item.directory) { [void][IO.Directory]::CreateDirectory($destination); continue }
            [void][IO.Directory]::CreateDirectory((Split-Path -Parent $destination))
            $inputStream = $item.entry.Open()
            try {
                $outputStream = [IO.File]::Open($destination, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
                try { $inputStream.CopyTo($outputStream) } finally { $outputStream.Dispose() }
            } finally { $inputStream.Dispose() }
        }
        $tree = Get-VerifiedTree $stage $plan $false
        # Directory.Move cannot replace an existing target. Both absolute paths
        # are inside the checked private tools root; no existing folder is moved.
        # Run the host only after moving: an SDK's live/just-exited runtime may
        # keep Windows file handles open and prevent relocation after execution.
        Assert-NoReparsePath $sdkRoot
        if (Test-Path -LiteralPath $sdkRoot) { throw 'The SDK destination appeared during preparation; both directories were preserved.' }
        [IO.Directory]::Move($stage, $sdkRoot)
        $stage = $null
        $action = 'prepared-new-private-sdk'
    }
    $validation = Test-PrivateSdk $sdkRoot
    $report.status = 'passed'
    $report.tree = $tree
    $report.validation = $validation
    $report.action = $action
    $report.checkedAt = [DateTime]::UtcNow.ToString('o')
    if (-not $VerifyOnly) {
        $markerPath = Join-Path $sdkRoot $markerName
        Set-Content -LiteralPath $markerPath -Value ($report | ConvertTo-Json -Depth 12) -Encoding utf8
    }
    $exitCode = 0
} catch {
    $report.status = 'failed'
    $report.error = $_.Exception.Message
    $report.tree = $tree
    $report.validation = $validation
    $report.action = $action
    $report.retainedStagingDirectory = $stage
} finally {
    if ($zip) { $zip.Dispose() }
    if ($archiveStream) { $archiveStream.Dispose() }
}
$json = $report | ConvertTo-Json -Depth 12
if ($outputFile) {
    Assert-NoReparsePath $outputFile
    [void][IO.Directory]::CreateDirectory((Split-Path -Parent $outputFile))
    Set-Content -LiteralPath $outputFile -Value $json -Encoding utf8
}
Write-Output $json
exit $exitCode
