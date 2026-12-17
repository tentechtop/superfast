[CmdletBinding()]
param([string]$JdkHome = $env:JAVA_HOME)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if (-not $JdkHome) { throw '请通过 -JdkHome 或 JAVA_HOME 指定 JDK 21。' }
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
. (Join-Path $PSScriptRoot 'dependencies.ps1')
$dependencies = @(Get-WalletDependencyJars -ProjectRoot $projectRoot)
$dependencyClasspath = $dependencies -join [IO.Path]::PathSeparator
$javac = Join-Path $JdkHome 'bin/javac.exe'
$java = Join-Path $JdkHome 'bin/java.exe'
if (-not (Test-Path -LiteralPath $javac)) { throw '指定的 JDK 不包含 javac.exe。' }
$output = Join-Path $projectRoot ('build/tests-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $output -Force | Out-Null
$sources = @(Get-ChildItem -LiteralPath (Join-Path $projectRoot 'app/src/main/java/io/superfast/wallet/android/core') -Filter '*.java' -File)
$sources += @(Get-ChildItem -LiteralPath (Join-Path $projectRoot 'tests') -Filter '*.java' -File -Recurse)
$sourceList = Join-Path $output 'sources.txt'
[IO.File]::WriteAllLines($sourceList, @($sources | ForEach-Object { '"' + $_.FullName.Replace('\', '/') + '"' }), [Text.UTF8Encoding]::new($false))
& $javac --release 17 -encoding UTF-8 -classpath $dependencyClasspath -d $output ('@' + $sourceList)
if ($LASTEXITCODE -ne 0) { throw '核心测试编译失败。' }
& $java -cp ($output + [IO.Path]::PathSeparator + $dependencyClasspath) io.superfast.wallet.android.core.CoreTests
if ($LASTEXITCODE -ne 0) { throw '核心测试未通过。' }
& $java -cp ($output + [IO.Path]::PathSeparator + $dependencyClasspath) io.superfast.wallet.android.core.WalletTests
if ($LASTEXITCODE -ne 0) { throw '钱包加密与授权测试未通过。' }

