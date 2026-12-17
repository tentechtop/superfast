#Requires -Version 7.0
param([string]$OutputPath)

$ErrorActionPreference = 'Stop'
$workspace = Split-Path -Parent $PSScriptRoot
$checks = [System.Collections.Generic.List[object]]::new()
$instances = @()
$requirements = $null
$resolvedOutput = $null
if ($OutputPath) {
    $resolvedOutput = $(if ([System.IO.Path]::IsPathRooted($OutputPath)) { [System.IO.Path]::GetFullPath($OutputPath) } else { [System.IO.Path]::GetFullPath((Join-Path $workspace $OutputPath)) })
    $reportRoots = @((Join-Path $workspace '.build'), (Join-Path $workspace 'docs/progress/evidence'))
    $inReportDirectory = @($reportRoots | Where-Object {
        $resolvedOutput.StartsWith(($_ + [System.IO.Path]::DirectorySeparatorChar), [StringComparison]::OrdinalIgnoreCase)
    }).Count -gt 0
    if (-not $inReportDirectory -or [System.IO.Path]::GetExtension($resolvedOutput) -ne '.json') {
        throw '-OutputPath must be a JSON report under the workspace .build or docs/progress/evidence directory.'
    }
}

function Add-Check {
    param([string]$Id, [string]$Scope, [bool]$Passed, $Actual, [string]$Recovery)
    $checks.Add([ordered]@{
        id = $Id
        scope = $Scope
        status = $(if ($Passed) { 'passed' } else { 'failed' })
        actual = $Actual
        recovery = $(if ($Passed) { $null } else { $Recovery })
    })
}

function Get-RequiredMatch {
    param([string]$Text, [string]$Pattern, [string]$Name)
    $matchesFound = [regex]::Matches($Text, $Pattern)
    if ($matchesFound.Count -ne 1) { throw "Cannot unambiguously read $Name from the locked RNW source; review the checker before using a changed dependency." }
    return $matchesFound[0].Groups[1].Value
}

function Get-FileFacts {
    param([string[]]$Paths)
    return @($Paths | ForEach-Object {
        $exists = Test-Path -LiteralPath $_ -PathType Leaf
        [ordered]@{ path = $_; exists = $exists }
    })
}

$onWindows = [Environment]::OSVersion.Platform -eq [PlatformID]::Win32NT
Add-Check 'host' 'shared' $onWindows ([ordered]@{
    platform = [Environment]::OSVersion.Platform.ToString()
    powershell = $PSVersionTable.PSVersion.ToString()
}) 'Run this checker with PowerShell 7 on Windows.'

# Read requirements from installed, lock-matched 0.84.0 sources. Do not execute
# rnw-dependencies.ps1: its installation and system-setting changes are out of scope.
try {
    $lock = Get-Content -LiteralPath (Join-Path $workspace 'package-lock.json') -Raw | ConvertFrom-Json -AsHashtable
    $sourceFiles = [ordered]@{
        rnwPackage = Join-Path $workspace 'node_modules/react-native-windows/package.json'
        cliPackage = Join-Path $workspace 'node_modules/@react-native-windows/cli/package.json'
        cliMsbuild = Join-Path $workspace 'node_modules/@react-native-windows/cli/lib-commonjs/utils/msbuildtools.js'
        dependencies = Join-Path $workspace 'node_modules/react-native-windows/Scripts/rnw-dependencies.ps1'
        sdkDefaults = Join-Path $workspace 'node_modules/react-native-windows/PropertySheets/External/Microsoft.ReactNative.WindowsSdk.Default.props'
        project = Join-Path $workspace 'superfast-admin/windows/SuperfastAdmin/SuperfastAdmin.vcxproj'
    }
    $rnw = Get-Content -LiteralPath $sourceFiles.rnwPackage -Raw | ConvertFrom-Json
    $cli = Get-Content -LiteralPath $sourceFiles.cliPackage -Raw | ConvertFrom-Json
    if ($rnw.version -ne '0.84.0' -or $cli.version -ne '0.84.0' -or
        $lock.packages['node_modules/react-native-windows'].version -ne $rnw.version -or
        $lock.packages['node_modules/@react-native-windows/cli'].version -ne $cli.version) {
        throw 'This checker covers locked RNW/CLI 0.84.0 only; installed and locked versions must match.'
    }
    $cliSource = Get-Content -LiteralPath $sourceFiles.cliMsbuild -Raw
    $dependencySource = Get-Content -LiteralPath $sourceFiles.dependencies -Raw
    $sdkSource = Get-Content -LiteralPath $sourceFiles.sdkDefaults -Raw
    $projectSource = Get-Content -LiteralPath $sourceFiles.project -Raw
    $cliMinimum = Get-RequiredMatch $cliSource '(?s)const minVersion = process\.env\.MinimumVisualStudioVersion \|\|\s*process\.env\.VisualStudioVersion \|\|\s*''([0-9.]+)'';' 'CLI Visual Studio minimum'
    $dependencyMinimum = Get-RequiredMatch $dependencySource '(?m)^\$vsver = "([0-9.]+)";' 'dependency Visual Studio minimum'
    $dotnetSeries = Get-RequiredMatch $dependencySource '(?m)^\$dotnetver = "([0-9.]+)";' '.NET SDK series'
    $sdkVersion = Get-RequiredMatch $sdkSource '<WindowsTargetPlatformVersion Condition="(?![^"\r\n]*RnwNewArch)[^"\r\n]+">([0-9.]+)</WindowsTargetPlatformVersion>' 'default Windows SDK'
    $toolset = Get-RequiredMatch $projectSource '<PlatformToolset>([^<]+)</PlatformToolset>' 'admin platform toolset'
    if ($toolset -ne 'v145') { throw 'The admin project no longer targets the supported v145 baseline; review the change before proceeding.' }
    $minimum = @([version]$cliMinimum, [version]$dependencyMinimum) | Sort-Object -Descending | Select-Object -First 1
    $requirements = [ordered]@{
        reactNativeWindows = $rnw.version
        cli = $cli.version
        cliMinimumVisualStudio = $cliMinimum
        dependencyMinimumVisualStudio = $dependencyMinimum
        effectiveMinimumVisualStudio = $minimum.ToString()
        toolset = $toolset
        dotnetSdkSeries = $dotnetSeries
        windowsSdk = $sdkVersion
        platform = 'x64'
        configuration = 'Release'
        sources = @($sourceFiles.GetEnumerator() | ForEach-Object {
            [ordered]@{
                name = $_.Key
                path = $_.Value
                sha256 = (Get-FileHash -LiteralPath $_.Value -Algorithm SHA256).Hash.ToLowerInvariant()
            }
        })
    }
    Add-Check 'locked-requirements' 'shared' $true $requirements ''
} catch {
    Add-Check 'locked-requirements' 'shared' $false $_.Exception.Message 'Restore the repository lockfile dependencies using the authorized dependency workflow; review changed requirement sources instead of supplying a lower version.'
}

if ($onWindows -and $requirements) {
    $vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio/Installer/vswhere.exe'
    $componentIds = @(
        'Microsoft.Component.MSBuild',
        'Microsoft.VisualStudio.Component.VC.Tools.x86.x64',
        'Microsoft.VisualStudio.ComponentGroup.NativeDesktop.Core',
        'Microsoft.VisualStudio.ComponentGroup.UWP.Support',
        'Microsoft.VisualStudio.ComponentGroup.UWP.BuildTools',
        'Microsoft.VisualStudio.Component.Windows11SDK.22621'
    )
    $coreComponents = $componentIds[0..2]
    try {
        if (-not (Test-Path -LiteralPath $vswhere -PathType Leaf)) { throw "vswhere is missing: $vswhere" }
        $inventory = (& $vswhere -all -products '*' -prerelease -format json -utf8) -join "`n"
        if ($LASTEXITCODE -ne 0) { throw "vswhere inventory failed with exit code $LASTEXITCODE." }
        $reportedInstances = @($inventory | ConvertFrom-Json)
        $componentInstances = @{}
        foreach ($componentId in $componentIds) {
            $ids = @(& $vswhere -all -products '*' -prerelease -requires $componentId -property instanceId -utf8)
            if ($LASTEXITCODE -ne 0) { throw "vswhere component query failed: $componentId" }
            $componentInstances[$componentId] = @($ids | Where-Object { $_ })
        }
        $instances = @($reportedInstances | ForEach-Object {
            $instance = $_
            $installPath = $instance.installationPath
            $components = @($componentIds | ForEach-Object {
                [ordered]@{ id = $_; installed = $componentInstances[$_] -contains $instance.instanceId }
            })
            $msbuildPath = Join-Path $installPath 'MSBuild/Current/Bin/amd64/MSBuild.exe'
            $msbuild = @(Get-FileFacts @($msbuildPath))
            $defaultFile = Join-Path $installPath 'VC/Auxiliary/Build/Microsoft.VCToolsVersion.v145.default.txt'
            if (-not (Test-Path -LiteralPath $defaultFile -PathType Leaf)) {
                $defaultFile = Join-Path $installPath 'VC/Auxiliary/Build/Microsoft.VCToolsVersion.default.txt'
            }
            $vcVersion = $null
            if (Test-Path -LiteralPath $defaultFile -PathType Leaf) { $vcVersion = (Get-Content -LiteralPath $defaultFile -Raw).Trim() }
            $vcFacts = @()
            $toolsetProps = Join-Path $installPath 'MSBuild/Microsoft/VC/v180/Platforms/x64/PlatformToolsets/v145/Toolset.props'
            $vcFacts += Get-FileFacts @($toolsetProps)
            if ($vcVersion -match '^14\.5[0-9]\.\d+$') {
                $vcFacts += Get-FileFacts @(
                    (Join-Path $installPath "VC/Tools/MSVC/$vcVersion/bin/Hostx64/x64/cl.exe"),
                    (Join-Path $installPath "VC/Tools/MSVC/$vcVersion/bin/Hostx64/x64/link.exe"),
                    (Join-Path $installPath "VC/Tools/MSVC/$vcVersion/include/yvals_core.h"),
                    (Join-Path $installPath "VC/Tools/MSVC/$vcVersion/lib/x64/libcmt.lib")
                )
            }
            $vcReady = ($vcVersion -match '^14\.5[0-9]\.\d+$') -and @($vcFacts | Where-Object { -not $_.exists }).Count -eq 0
            $desktopBridge = Get-FileFacts @(
                (Join-Path $installPath 'MSBuild/Microsoft/DesktopBridge/Microsoft.DesktopBridge.props'),
                (Join-Path $installPath 'MSBuild/Microsoft/DesktopBridge/Microsoft.DesktopBridge.targets')
            )
            $versionReady = [version]$instance.installationVersion -ge $minimum
            $coreReady = @($components | Where-Object { $_.id -in $coreComponents -and -not $_.installed }).Count -eq 0
            $nativeReady = $instance.isComplete -and -not $instance.isPrerelease -and $versionReady -and $coreReady -and
                @($msbuild | Where-Object { -not $_.exists }).Count -eq 0 -and $vcReady
            # Build Tools exposes DesktopBridge through UWP.BuildTools; IDE
            # editions use UWP.Support. Both still require actual props/targets.
            $packagingComponent = if ($instance.productId -eq 'Microsoft.VisualStudio.Product.BuildTools') {
                'Microsoft.VisualStudio.ComponentGroup.UWP.BuildTools'
            } else { 'Microsoft.VisualStudio.ComponentGroup.UWP.Support' }
            $packagingReady = $nativeReady -and @($desktopBridge | Where-Object { -not $_.exists }).Count -eq 0 -and
                $componentInstances[$packagingComponent] -contains $instance.instanceId
            [ordered]@{
                instanceId = $instance.instanceId
                installationPath = $installPath
                installationVersion = $instance.installationVersion
                productId = $instance.productId
                requiredPackagingComponent = $packagingComponent
                complete = $instance.isComplete
                prerelease = $instance.isPrerelease
                meetsMinimumVersion = $versionReady
                components = $components
                msbuild = $msbuild
                msvcDefaultFile = $defaultFile
                msvcDefaultVersion = $vcVersion
                msvcV145 = $vcFacts
                msvcV145Ready = [bool]$vcReady
                desktopBridge = $desktopBridge
                nativeCandidate = [bool]$nativeReady
                packagingCandidate = [bool]$packagingReady
            }
        })
        Add-Check 'visual-studio-native' 'native' (@($instances | Where-Object { $_.nativeCandidate }).Count -gt 0) $instances "Install or update a stable Visual Studio 2026 instance to >= $minimum with MSBuild, Desktop C++ x64 tools, NativeDesktop.Core, and v145. Keep the locked project toolset; v143 is not a supported replacement."
        Add-Check 'desktop-bridge' 'packaging' (@($instances | Where-Object { $_.packagingCandidate }).Count -gt 0) ([ordered]@{
            component = 'Microsoft.VisualStudio.ComponentGroup.UWP.Support'
            files = 'Microsoft.DesktopBridge.props and Microsoft.DesktopBridge.targets'
            candidates = @($instances | ForEach-Object { [ordered]@{ instanceId = $_.instanceId; ready = $_.packagingCandidate; files = $_.desktopBridge } })
        }) 'Add the Windows application packaging/UWP Support components to a qualifying Visual Studio 2026 instance. Direct vcxproj compilation alone does not validate the wapproj or an installer.'
    } catch {
        Add-Check 'visual-studio-inventory' 'shared' $false $_.Exception.Message 'Repair Visual Studio Installer/vswhere and retry the read-only inventory; do not infer components from directory names.'
    }

    try {
        $kitRoots = @('HKLM:/SOFTWARE/Microsoft/Windows Kits/Installed Roots', 'HKLM:/SOFTWARE/WOW6432Node/Microsoft/Windows Kits/Installed Roots') |
            ForEach-Object { if (Test-Path -LiteralPath $_) { (Get-ItemProperty -LiteralPath $_ -Name KitsRoot10 -ErrorAction SilentlyContinue).KitsRoot10 } } |
            Where-Object { $_ } | Sort-Object -Unique
        $sdkCandidates = @($kitRoots | ForEach-Object {
            $kitRoot = $_
            $sdkFacts = Get-FileFacts @(
                (Join-Path $kitRoot "Include/$sdkVersion/um/Windows.h"),
                (Join-Path $kitRoot "Include/$sdkVersion/shared/sdkddkver.h"),
                (Join-Path $kitRoot "Include/$sdkVersion/ucrt/stdio.h"),
                (Join-Path $kitRoot "Lib/$sdkVersion/um/x64/windowsapp.lib"),
                (Join-Path $kitRoot "Lib/$sdkVersion/ucrt/x64/ucrt.lib"),
                (Join-Path $kitRoot "bin/$sdkVersion/x64/rc.exe"),
                (Join-Path $kitRoot "bin/$sdkVersion/x64/midl.exe"),
                (Join-Path $kitRoot "UnionMetadata/$sdkVersion/Windows.winmd")
            )
            $packagingFacts = Get-FileFacts @(
                (Join-Path $kitRoot "bin/$sdkVersion/x64/makeappx.exe"),
                (Join-Path $kitRoot "bin/$sdkVersion/x64/signtool.exe")
            )
            [ordered]@{
                root = $kitRoot
                files = $sdkFacts
                ready = @($sdkFacts | Where-Object { -not $_.exists }).Count -eq 0
                packagingTools = $packagingFacts
                packagingToolsReady = @($packagingFacts | Where-Object { -not $_.exists }).Count -eq 0
            }
        })
        Add-Check 'windows-sdk' 'native' (@($sdkCandidates | Where-Object { $_.ready }).Count -gt 0) ([ordered]@{ version = $sdkVersion; candidates = $sdkCandidates }) "Install/repair Windows SDK $sdkVersion with x64 headers, libraries, rc, midl and metadata. Preserve the registered SDK path; do not point the build at an empty directory."
        Add-Check 'windows-packaging-tools' 'packaging' (@($sdkCandidates | Where-Object { $_.ready -and $_.packagingToolsReady }).Count -gt 0) ([ordered]@{
            version = $sdkVersion
            candidates = @($sdkCandidates | ForEach-Object { [ordered]@{ root = $_.root; files = $_.packagingTools; ready = $_.packagingToolsReady } })
        }) "Install/repair the x64 MakeAppx and SignTool tools in Windows SDK $sdkVersion. Tool presence does not validate an MSIX build or a release signing identity."
    } catch {
        Add-Check 'windows-sdk' 'native' $false $_.Exception.Message "Repair the registered Windows SDK $sdkVersion installation and rerun the checker."
        Add-Check 'windows-packaging-tools' 'packaging' $false $_.Exception.Message "Repair the registered Windows SDK $sdkVersion MakeAppx and SignTool tools and rerun the checker."
    }

    try {
        $dotnetCommand = Get-Command dotnet.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1
        $sdkLines = @(& $dotnetCommand.Source --list-sdks 2>&1 | ForEach-Object { $_.ToString() })
        if ($LASTEXITCODE -ne 0) { throw "dotnet --list-sdks failed with exit code $LASTEXITCODE." }
        $dotnetSdks = @($sdkLines | ForEach-Object {
            $sdkMatch = [regex]::Match($_, '^([0-9.]+(?:-[^ ]+)?) \[(.+)\]$')
            if ($sdkMatch.Success) {
                $installedVersion = $sdkMatch.Groups[1].Value
                $sdkRoot = Join-Path $sdkMatch.Groups[2].Value $installedVersion
                $files = Get-FileFacts @((Join-Path $sdkRoot 'dotnet.dll'), (Join-Path $sdkRoot 'MSBuild.dll'), (Join-Path $sdkRoot 'Sdks/Microsoft.NET.Sdk/Sdk/Sdk.props'))
                [ordered]@{
                    version = $installedVersion
                    root = $sdkRoot
                    files = $files
                    supportedSeries = $installedVersion -match ('^' + [regex]::Escape($dotnetSeries) + '\.\d+$')
                    ready = ($installedVersion -match ('^' + [regex]::Escape($dotnetSeries) + '\.\d+$')) -and @($files | Where-Object { -not $_.exists }).Count -eq 0
                }
            }
        })
        Add-Check 'dotnet-sdk' 'native' (@($dotnetSdks | Where-Object { $_.ready }).Count -gt 0) ([ordered]@{
            executable = $dotnetCommand.Source
            series = $dotnetSeries
            rawSdkInventory = $sdkLines
            sdks = $dotnetSdks
        }) "Provide a stable .NET SDK $dotnetSeries using the approved installation or an integrity-verified local SDK, expose its dotnet.exe on this build process PATH, and rerun --list-sdks. An installed .NET runtime is insufficient."
    } catch {
        Add-Check 'dotnet-sdk' 'native' $false $_.Exception.Message "Provide a stable .NET SDK $dotnetSeries and expose its dotnet.exe on this build process PATH; a runtime or an SDK directory alone is insufficient."
    }
}

$nativeFailed = @($checks | Where-Object { $_.scope -in @('shared', 'native') -and $_.status -eq 'failed' })
$packagingFailed = @($checks | Where-Object { $_.status -eq 'failed' })
$report = [ordered]@{
    schemaVersion = 1
    checkedAt = [DateTime]::UtcNow.ToString('o')
    workspace = $workspace
    scope = 'Locked RNW 0.84.0 admin Release x64 build prerequisites and separate DesktopBridge packaging prerequisites; read-only host checks.'
    requirements = $requirements
    results = [ordered]@{
        adminNativePrerequisites = $(if ($nativeFailed.Count -eq 0) { 'passed' } else { 'failed' })
        adminPackagingPrerequisites = $(if ($packagingFailed.Count -eq 0) { 'passed' } else { 'failed' })
        build = 'not_run'
        installer = 'not_run'
    }
    checks = $checks.ToArray()
    recoverySteps = @($packagingFailed | ForEach-Object { [ordered]@{ id = $_.id; scope = $_.scope; action = $_.recovery } })
    limitations = @(
        'A passed prerequisite check does not validate NuGet restore, compilation, native module compatibility, runtime, release signing, or installation.',
        'The checker does not install components, run the dependency installer, launch a build, or lower RNW version requirements.',
        'The SDK target is the locked RNW default 10.0.22621.0 for this x64 work package; other SDK targets require separate validation.'
    )
}
$json = $report | ConvertTo-Json -Depth 16
if ($OutputPath) {
    New-Item -ItemType Directory -Path (Split-Path -Parent $resolvedOutput) -Force | Out-Null
    Set-Content -LiteralPath $resolvedOutput -Value $json -Encoding utf8
}
Write-Output $json
if ($packagingFailed.Count -gt 0) { exit 1 }
exit 0
