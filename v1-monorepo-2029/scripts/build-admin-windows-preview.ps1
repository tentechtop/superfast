#Requires -Version 7.0
# 未验收草稿：2026-10-12 用户取消 Windows 打包后停止开发，勿作为可用构建入口执行。
param(
    [string]$OutputPath,
    [ValidateRange(60, 3600)][int]$RestoreTimeoutSeconds = 900,
    [ValidateRange(60, 7200)][int]$BuildTimeoutSeconds = 3600
)

$ErrorActionPreference = 'Stop'
$workspace = [IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot))
$runId = [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ') + '-' + [guid]::NewGuid().ToString('N')
$sdkRoot = Join-Path $workspace '.build/tools/dotnet-10.0.401-win-x64'
$project = Join-Path $workspace 'superfast-admin/windows/SuperfastAdmin/SuperfastAdmin.vcxproj'
$solution = Join-Path $workspace 'superfast-admin/windows/SuperfastAdmin.sln'
$lockFile = Join-Path (Split-Path -Parent $project) 'packages.lock.json'
$receiptStream = $null
$activeStep = $null
$exitCode = 1

function Assert-NoReparsePath {
    param([string]$Path)
    $cursor = [IO.Path]::GetFullPath($Path)
    while ($cursor) {
        if (Test-Path -LiteralPath $cursor) {
            if ((Get-Item -LiteralPath $cursor -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {
                throw "A reparse point is not allowed for build reports or outputs: $cursor"
            }
        }
        $parent = Split-Path -Parent $cursor
        if ($parent -eq $cursor) { break }
        $cursor = $parent
    }
}

function Assert-InDirectory {
    param([string]$Path, [string]$Directory)
    $prefix = [IO.Path]::GetFullPath($Directory).TrimEnd([char[]]'\/') + [IO.Path]::DirectorySeparatorChar
    if (-not [IO.Path]::GetFullPath($Path).StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) {
        throw 'A build output path escaped its designated directory.'
    }
}

function Get-ReportPath {
    param([string]$Path)
    if (-not $Path) { $Path = ".build/windows-admin-preview/$runId.receipt.json" }
    $resolved = if ([IO.Path]::IsPathRooted($Path)) { [IO.Path]::GetFullPath($Path) } else { [IO.Path]::GetFullPath((Join-Path $workspace $Path)) }
    $allowedRoots = @((Join-Path $workspace '.build'), (Join-Path $workspace 'docs/progress/evidence'))
    if ([IO.Path]::GetExtension($resolved) -ne '.json' -or @($allowedRoots | Where-Object {
            $resolved.StartsWith(($_ + [IO.Path]::DirectorySeparatorChar), [StringComparison]::OrdinalIgnoreCase)
        }).Count -eq 0) {
        throw '-OutputPath must be a new JSON receipt under workspace .build or docs/progress/evidence.'
    }
    foreach ($segment in $resolved.Substring([IO.Path]::GetPathRoot($resolved).Length).Split([char[]]'\/')) {
        if ($segment -match '[<>:"|?*\x00-\x1f]' -or $segment -match '[. ]$' -or
            $segment -match '^(?i:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)') {
            throw 'OutputPath contains an invalid or ambiguous Windows file name.'
        }
    }
    foreach ($protected in @($sdkRoot, (Join-Path $workspace '.build/tools/dotnet-cli-home-10.0.401-win-x64'))) {
        if ($resolved.StartsWith(($protected + [IO.Path]::DirectorySeparatorChar), [StringComparison]::OrdinalIgnoreCase)) {
            throw 'A receipt must not modify the private SDK or its CLI home.'
        }
    }
    Assert-NoReparsePath $resolved
    if (Test-Path -LiteralPath $resolved) { throw 'OutputPath already exists and was preserved; use a new receipt path.' }
    return $resolved
}

function Save-Receipt {
    $report.checkedAt = [DateTime]::UtcNow.ToString('o')
    $bytes = [Text.UTF8Encoding]::new($false).GetBytes(($report | ConvertTo-Json -Depth 18) + "`n")
    $receiptStream.Position = 0
    $receiptStream.SetLength(0)
    $receiptStream.Write($bytes, 0, $bytes.Length)
    $receiptStream.Flush($true)
}

function Invoke-BuildChild {
    param([string]$Executable, [string[]]$Arguments, [string]$Log, [int]$TimeoutSeconds, [hashtable]$Environment = @{})
    Assert-InDirectory $Log $logDirectory
    Assert-NoReparsePath $Log
    $stream = [IO.File]::Open($Log, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::Read)
    $writer = [IO.StreamWriter]::new($stream, [Text.UTF8Encoding]::new($false))
    $child = [Diagnostics.Process]::new()
    $capture = [Text.StringBuilder]::new()
    $started = [DateTime]::UtcNow
    $timedOut = $false
    try {
        $startInfo = [Diagnostics.ProcessStartInfo]::new()
        $startInfo.FileName = $Executable
        foreach ($argument in $Arguments) { $startInfo.ArgumentList.Add($argument) }
        $startInfo.WorkingDirectory = Join-Path $workspace 'superfast-admin'
        $startInfo.UseShellExecute = $false
        $startInfo.CreateNoWindow = $true
        $startInfo.RedirectStandardOutput = $true
        $startInfo.RedirectStandardError = $true
        # Build configuration is explicit in this child; never mutate parent or persistent PATH.
        foreach ($key in @($startInfo.Environment.Keys)) {
            if ($key.StartsWith('DOTNET_', [StringComparison]::OrdinalIgnoreCase) -or $key -in @(
                    'MinimumVisualStudioVersion', 'VisualStudioVersion', 'VSINSTALLDIR', 'VCINSTALLDIR',
                    'VCTargetsPath', 'PlatformToolset', 'MSBuildSDKsPath', 'MSBUILD_EXE_PATH', 'NODE_OPTIONS')) {
                [void]$startInfo.Environment.Remove($key)
            }
        }
        foreach ($key in $Environment.Keys) { $startInfo.Environment[$key] = $Environment[$key] }
        $child.StartInfo = $startInfo
        [void]$child.Start()
        $pidStarted = $child.Id
        Write-Host "Windows preview child PID $pidStarted; log $Log"
        $stdout = $child.StandardOutput.ReadLineAsync()
        $stderr = $child.StandardError.ReadLineAsync()
        while (-not $child.HasExited -or $null -ne $stdout -or $null -ne $stderr) {
            foreach ($channel in @('stdout', 'stderr')) {
                $pending = if ($channel -eq 'stdout') { $stdout } else { $stderr }
                if ($null -ne $pending -and $pending.IsCompleted) {
                    $line = $pending.GetAwaiter().GetResult()
                    if ($null -eq $line) {
                        if ($channel -eq 'stdout') { $stdout = $null } else { $stderr = $null }
                    } else {
                        $writer.WriteLine($line)
                        $writer.Flush()
                        if ($channel -eq 'stdout' -and $capture.Length -lt 4MB) { [void]$capture.AppendLine($line) }
                        if ($channel -eq 'stdout') { $stdout = $child.StandardOutput.ReadLineAsync() } else { $stderr = $child.StandardError.ReadLineAsync() }
                    }
                }
            }
            if (-not $child.HasExited -and ([DateTime]::UtcNow - $started).TotalSeconds -gt $TimeoutSeconds) {
                $timedOut = $true
                $writer.WriteLine('Owned child process exceeded the bounded step timeout; stopping its process tree.')
                $writer.Flush()
                $child.Kill($true)
            }
            if (-not $child.HasExited) { [void]$child.WaitForExit(50) }
        }
        $child.WaitForExit()
        return [ordered]@{
            result = $(if ($timedOut) { 'interrupted' } elseif ($child.ExitCode -eq 0) { 'passed' } else { 'failed' })
            exitCode = $child.ExitCode; pid = $pidStarted; elapsedSeconds = ([DateTime]::UtcNow - $started).TotalSeconds
            executable = $Executable; arguments = $Arguments; log = $Log; stdout = $capture.ToString()
        }
    } finally {
        if ($child.Id -and -not $child.HasExited) { $child.Kill($true); $child.WaitForExit() }
        $child.Dispose()
        $writer.Dispose()
    }
}

function Invoke-Step {
    param([string]$Name, [string]$Executable, [string[]]$Arguments, [int]$TimeoutSeconds, [hashtable]$Environment = @{})
    $script:activeStep = $Name
    $report.activeStep = $Name
    Save-Receipt
    $childResult = Invoke-BuildChild $Executable $Arguments (Join-Path $logDirectory "$Name.log") $TimeoutSeconds $Environment
    $stdout = $childResult.stdout
    $childResult.Remove('stdout')
    $report.steps[$Name] = $childResult
    Save-Receipt
    if ($childResult.result -ne 'passed') { throw "Windows preview step $Name $($childResult.result), exit $($childResult.exitCode); see its retained log." }
    return $stdout
}

function Get-HermesHeader {
    param([string]$Path)
    Assert-NoReparsePath $Path
    $stream = [IO.File]::OpenRead($Path)
    try {
        $header = [byte[]]::new(12)
        if ($stream.Read($header, 0, 12) -ne 12 -or [BitConverter]::ToString($header, 0, 8) -ne 'C6-1F-BC-03-C1-03-19-1F') {
            throw 'The generated Windows bundle is not Hermes bytecode.'
        }
        return [BitConverter]::ToUInt32($header, 8)
    } finally { $stream.Dispose() }
}

function Assert-X64Executable {
    param([string]$Path)
    Assert-NoReparsePath $Path
    $reader = [IO.BinaryReader]::new([IO.File]::OpenRead($Path))
    try {
        if ($reader.BaseStream.Length -lt 64 -or $reader.ReadUInt16() -ne 0x5a4d) { throw 'Native output is not a Windows PE executable.' }
        $reader.BaseStream.Position = 0x3c
        $offset = $reader.ReadUInt32()
        if ($offset -lt 64 -or $offset -gt $reader.BaseStream.Length - 6) { throw 'Native output has an invalid PE header offset.' }
        $reader.BaseStream.Position = $offset
        if ($reader.ReadUInt32() -ne 0x00004550 -or $reader.ReadUInt16() -ne 0x8664) { throw 'Native output is not an x64 Windows PE executable.' }
    } finally { $reader.Dispose() }
}

# Reject unsafe paths before any report, log or build write. A new receipt is held
# open for the entire run so another writer cannot replace this evidence file.
$resolvedOutput = Get-ReportPath $OutputPath
$logDirectory = Join-Path (Split-Path -Parent $resolvedOutput) "windows-admin-preview-$runId"
$nativeRoot = Join-Path $workspace ".build/windows-admin-preview/$runId/native"
$bundleRoot = Join-Path (Split-Path -Parent $project) ".build/windows-admin-preview/$runId/Bundle"
foreach ($path in @($logDirectory, $nativeRoot, $bundleRoot)) {
    Assert-NoReparsePath $path
    if (Test-Path -LiteralPath $path) { throw 'The unique output directory already exists and was preserved.' }
}
[void][IO.Directory]::CreateDirectory((Split-Path -Parent $resolvedOutput))
$receiptStream = [IO.File]::Open($resolvedOutput, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::Read)
$report = [ordered]@{
    format = 'superfast-admin-windows-native-preview-v1'; result = 'interrupted'; runId = $runId
    startedAt = [DateTime]::UtcNow.ToString('o'); checkedAt = $null; activeStep = $null; error = $null
    product = 'superfast-admin'; configuration = 'Release'; platform = 'x64'; platformToolset = 'v145'
    project = $project; solution = $solution; receipt = $resolvedOutput; logs = $logDirectory
    nativeOutputDirectory = $nativeRoot; generatedBundleDirectory = $bundleRoot
    steps = [ordered]@{
        privateSdk = @{result = 'not_run'}; prerequisites = @{result = 'not_run'}; restore = @{result = 'not_run'}
        windowsHermes = @{result = 'not_run'}; build = @{result = 'not_run'}; sourceFreshness = @{result = 'not_run'}
        nativeOutput = @{result = 'not_run'}
    }
    installer = 'not_run'; installation = 'not_run'; guiRuntime = 'not_run'; trayAndNodeLifecycle = 'not_run'
    professionalLicenseAndSecurityReview = 'not_run'; signatureOrSecurityChecksDisabled = $false; releasePublication = 'not_run'
    scope = 'Direct supported-toolchain vcxproj Release/x64 native build, locked NuGet Restore and bundled-source/output checks only; no GUI installer, signing, installation or runtime acceptance.'
}
try {
    Save-Receipt
    [void][IO.Directory]::CreateDirectory($logDirectory)
    if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT -or
        [Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne [Runtime.InteropServices.Architecture]::X64) { throw 'This build entry requires a Windows x64 host.' }
    foreach ($path in @($project, $solution, $lockFile)) {
        if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { throw 'The native project, solution and existing NuGet lockfile are required.' }
    }
    $projectBefore = (Get-FileHash -LiteralPath $project -Algorithm SHA256).Hash.ToLowerInvariant()
    $lockBefore = (Get-FileHash -LiteralPath $lockFile -Algorithm SHA256).Hash.ToLowerInvariant()
    $report.inputHashes = @{projectSha256 = $projectBefore; nugetLockSha256 = $lockBefore}
    $pwsh = (Get-Process -Id $PID).Path
    $sdkReportPath = Join-Path $logDirectory 'private-sdk.json'
    $null = Invoke-Step 'privateSdk' $pwsh @('-NoProfile', '-NonInteractive', '-File', (Join-Path $PSScriptRoot 'prepare-dotnet-sdk.ps1'), '-VerifyOnly', '-OutputPath', $sdkReportPath) 300
    $sdkReport = Get-Content -LiteralPath $sdkReportPath -Raw | ConvertFrom-Json
    if ($sdkReport.status -ne 'passed' -or $sdkReport.sdkVersion -ne '10.0.401' -or $sdkReport.sdkRoot -ne $sdkRoot) { throw 'The integrity-verified private SDK receipt did not match the fixed SDK.' }
    $report.privateSdkReceipt = $sdkReportPath
    $childEnvironment = @{
        PATH = $sdkRoot + [IO.Path]::PathSeparator + $env:PATH
        DOTNET_ROOT = $sdkRoot; DOTNET_ROOT_X64 = $sdkRoot; DOTNET_MULTILEVEL_LOOKUP = '0'
        DOTNET_CLI_HOME = Join-Path $workspace '.build/tools/dotnet-cli-home-10.0.401-win-x64'
        DOTNET_CLI_TELEMETRY_OPTOUT = '1'; DOTNET_CLI_WORKLOAD_UPDATE_NOTIFY_DISABLE = 'true'
        DOTNET_GENERATE_ASPNET_CERTIFICATE = 'false'; DOTNET_ADD_GLOBAL_TOOLS_TO_PATH = 'false'; DOTNET_NOLOGO = '1'
    }
    $prerequisiteReportPath = Join-Path $logDirectory 'prerequisites.json'
    $null = Invoke-Step 'prerequisites' $pwsh @('-NoProfile', '-NonInteractive', '-File', (Join-Path $PSScriptRoot 'check-windows-prerequisites.ps1'), '-OutputPath', $prerequisiteReportPath) 120 $childEnvironment
    $prerequisites = Get-Content -LiteralPath $prerequisiteReportPath -Raw | ConvertFrom-Json
    if ($prerequisites.results.adminNativePrerequisites -ne 'passed' -or $prerequisites.results.adminPackagingPrerequisites -ne 'passed' -or
        $prerequisites.requirements.toolset -ne 'v145' -or [version]$prerequisites.requirements.effectiveMinimumVisualStudio -lt [version]'18.6.1') { throw 'The locked Windows prerequisite gate did not pass.' }
    $vsCheck = @($prerequisites.checks | Where-Object id -eq 'visual-studio-native')[0]
    $vs = @($vsCheck.actual | Where-Object { $_.nativeCandidate -and $_.packagingCandidate -and $_.complete -and -not $_.prerelease -and [version]$_.installationVersion -ge [version]'18.6.1' } | Sort-Object { [version]$_.installationVersion } -Descending)[0]
    if (-not $vs) { throw 'No stable, complete Visual Studio >=18.6.1 with v145 and packaging components was selected.' }
    $msbuild = @($vs.msbuild)[0].path
    $sdkCheck = @($prerequisites.checks | Where-Object id -eq 'windows-sdk')[0]
    $windowsSdk = @($sdkCheck.actual.candidates | Where-Object { $_.ready -and $_.packagingToolsReady })[0]
    if (-not $windowsSdk -or -not (Test-Path -LiteralPath $msbuild -PathType Leaf)) { throw 'The selected supported MSBuild or Windows SDK is missing.' }
    $node = (Get-Command node.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
    $cli = Join-Path $workspace 'node_modules/react-native/cli.js'
    foreach ($path in @($workspace, $node, $cli, $vs.installationPath, $windowsSdk.root)) {
        if ($path -match '[%;"\x00-\x1f]') { throw 'A selected build path contains unsupported MSBuild/CMD expansion characters.' }
    }
    $childEnvironment.PATH = (Split-Path -Parent $node) + [IO.Path]::PathSeparator + $childEnvironment.PATH
    $childEnvironment.VSINSTALLDIR = $vs.installationPath
    $report.toolchain = @{visualStudioInstanceId = $vs.instanceId; visualStudioVersion = $vs.installationVersion; msbuild = $msbuild; windowsSdkRoot = $windowsSdk.root; windowsSdkVersion = $prerequisites.requirements.windowsSdk; privateSdk = $sdkRoot}
    [void][IO.Directory]::CreateDirectory($nativeRoot)
    [void][IO.Directory]::CreateDirectory($bundleRoot)
    $mapRoot = Join-Path $nativeRoot 'sourcemaps/react'
    $generatedBundle = Join-Path $bundleRoot 'index.windows.bundle'
    $composedMap = Join-Path $mapRoot 'index.windows.bundle.map'
    $commonArguments = @($project, '/nologo', '/m:2', '/nr:false', '/v:minimal', '/p:Configuration=Release', '/p:Platform=x64', '/p:PlatformToolset=v145',
        ('/p:SolutionDir=' + (Split-Path -Parent $solution) + '\'), ('/p:SolutionPath=' + $solution), '/p:SolutionFileName=SuperfastAdmin.sln',
        ('/p:WindowsTargetPlatformVersion=' + $prerequisites.requirements.windowsSdk), ('/p:WindowsSdkDir=' + $windowsSdk.root),
        '/p:RestoreLockedMode=true', '/p:RestorePackagesWithLockFile=true', ('/p:OutDir=' + $nativeRoot + '\'))
    $null = Invoke-Step 'restore' $msbuild ($commonArguments + '/t:Restore') $RestoreTimeoutSeconds $childEnvironment
    if ((Get-FileHash -LiteralPath $lockFile -Algorithm SHA256).Hash.ToLowerInvariant() -ne $lockBefore) { throw 'Locked restore changed the dependency lockfile; the changed file was preserved for review.' }
    $assets = Get-Content -LiteralPath (Join-Path (Split-Path -Parent $project) 'obj/project.assets.json') -Raw | ConvertFrom-Json -AsHashtable
    $nugetLock = Get-Content -LiteralPath $lockFile -Raw | ConvertFrom-Json -AsHashtable
    $hermesVersion = $nugetLock.dependencies['native,Version=v0.0']['Microsoft.JavaScript.Hermes'].resolved
    if (-not $hermesVersion -or $hermesVersion -notmatch '^[a-zA-Z0-9_.-]+$' -or $hermesVersion.Contains('..')) { throw 'Invalid locked Windows Hermes package version.' }
    $hermesLibrary = $assets.libraries["Microsoft.JavaScript.Hermes/$hermesVersion"]
    $hermesPackage = @($assets.packageFolders.Keys | ForEach-Object { Join-Path $_ $hermesLibrary.path } | Where-Object { Test-Path -LiteralPath (Join-Path $_ 'tools/native/release/x86/hermes.exe') -PathType Leaf })[0]
    if (-not $hermesPackage) { throw 'The Windows NuGet Hermes compiler is absent from the normally restored package graph.' }
    $hermes = Join-Path $hermesPackage 'tools/native/release/x86/hermes.exe'
    $versionText = Invoke-Step 'windowsHermes' $hermes @('--version') 60 $childEnvironment
    $hbcMatch = [regex]::Match($versionText, 'HBC bytecode version:\s*(\d+)')
    if (-not $hbcMatch.Success) { throw 'Windows NuGet Hermes did not report its HBC bytecode version.' }
    $expectedHbc = [uint32]$hbcMatch.Groups[1].Value
    $report.windowsHermes = @{packageVersion = $hermesVersion; compiler = $hermes; compilerSha256 = (Get-FileHash -LiteralPath $hermes -Algorithm SHA256).Hash.ToLowerInvariant(); expectedBytecodeVersion = $expectedHbc}
    # Use new bundle/map directories. MSB3073 must fail the build even though
    # locked RNW MakeBundle uses ContinueOnError=true for its Metro Exec task.
    $bundleArguments = @('/t:Build', '/warnAsError:MSB3073', '/p:UseBundle=true', '/p:UseDevBundle=false',
        ('/p:BundleCliCommand="' + $node + '" "' + $cli + '" bundle'), '/p:BundleEntryFile=index.js',
        ('/p:BundleCommandWorkingDir=' + (Join-Path $workspace 'superfast-admin')), ('/p:BundleOutputPath=' + $bundleRoot),
        ('/p:BundleContentRoot=' + $bundleRoot), ('/p:BundleSourceMapDir=' + $mapRoot), ('/p:HermesCompilerCommand=' + $hermes))
    $null = Invoke-Step 'build' $msbuild ($commonArguments + $bundleArguments) $BuildTimeoutSeconds $childEnvironment
    if (Select-String -LiteralPath $report.steps.build.log -Pattern '\bMSB3073\b' -Quiet) { throw 'A continued subprocess failure was logged during native Build; retained outputs are not accepted.' }
    $freshnessText = Invoke-Step 'sourceFreshness' $node @((Join-Path $PSScriptRoot 'verify-bundle-sources.mjs'), 'admin', $composedMap, $generatedBundle) 60 $childEnvironment
    $freshness = $freshnessText | ConvertFrom-Json
    if ($freshness.result -ne 'passed' -or (Get-HermesHeader $generatedBundle) -ne $expectedHbc) { throw 'Windows bundled-source freshness or Windows Hermes bytecode version failed.' }
    $exe = Join-Path $nativeRoot 'SuperfastAdmin.exe'
    Assert-X64Executable $exe
    # Bundle.Cpp.targets links content relative to the project directory. The
    # Win32 host explicitly loads EXE/Bundle, so copy this run's new tree there
    # and verify every destination. No installer or release artifact is copied.
    $runtimeBundleRoot = Join-Path $nativeRoot 'Bundle'
    if (Test-Path -LiteralPath $runtimeBundleRoot) { throw 'An unexpected runtime Bundle directory already exists; it was preserved.' }
    [void][IO.Directory]::CreateDirectory($runtimeBundleRoot)
    $copied = @()
    foreach ($file in Get-ChildItem -LiteralPath $bundleRoot -Recurse -File -Force) {
        Assert-NoReparsePath $file.FullName
        $relativePath = [IO.Path]::GetRelativePath($bundleRoot, $file.FullName)
        $destination = [IO.Path]::GetFullPath((Join-Path $runtimeBundleRoot $relativePath))
        Assert-InDirectory $destination $runtimeBundleRoot
        Assert-NoReparsePath $destination
        [void][IO.Directory]::CreateDirectory((Split-Path -Parent $destination))
        [IO.File]::Copy($file.FullName, $destination, $false)
        $hash = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
        if ((Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash.ToLowerInvariant() -ne $hash) { throw 'A runtime bundle/asset copy differs from its new generated source.' }
        $copied += @{path = $relativePath; bytes = $file.Length; sha256 = $hash}
    }
    $runtimeBundle = Join-Path $runtimeBundleRoot 'index.windows.bundle'
    if ((Get-HermesHeader $runtimeBundle) -ne $expectedHbc -or
        (Get-FileHash -LiteralPath $runtimeBundle -Algorithm SHA256).Hash.ToLowerInvariant() -ne $freshness.generatedBundleSha256) { throw 'The EXE-directory Windows bundle differs from the source-verified Windows build output.' }
    $report.steps.nativeOutput = @{result = 'passed'; executable = $exe; executableBytes = (Get-Item -LiteralPath $exe).Length; executableSha256 = (Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash.ToLowerInvariant(); runtimeBundle = $runtimeBundle; bytecodeVersion = $expectedHbc; copiedBundleAssets = $copied; sourceFreshness = $freshness}
    $report.result = 'passed'
    $exitCode = 0
} catch {
    $report.result = 'failed'
    $report.error = $_.Exception.Message
    if ($activeStep -and $report.steps[$activeStep].result -eq 'not_run') { $report.steps[$activeStep] = @{result = 'failed'; reason = $report.error} }
} finally {
    if ($report.inputHashes) {
        $report.inputHashes.projectUnchanged = (Get-FileHash -LiteralPath $project -Algorithm SHA256).Hash.ToLowerInvariant() -eq $report.inputHashes.projectSha256
        $report.inputHashes.nugetLockUnchanged = (Get-FileHash -LiteralPath $lockFile -Algorithm SHA256).Hash.ToLowerInvariant() -eq $report.inputHashes.nugetLockSha256
        if (-not $report.inputHashes.projectUnchanged -or -not $report.inputHashes.nugetLockUnchanged) {
            $report.result = 'failed'; $report.error = 'A project or lockfile changed during the build; changes were preserved for review.'; $exitCode = 1
        }
    }
    $report.activeStep = $null
    $report.completedAt = [DateTime]::UtcNow.ToString('o')
    try { Save-Receipt } finally { $receiptStream.Dispose() }
}
Write-Output ($report | ConvertTo-Json -Depth 18)
exit $exitCode
