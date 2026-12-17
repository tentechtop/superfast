$ErrorActionPreference = 'Stop'
$taskRoot = 'F:\workSpace2029\superfast'
$taskEvidence = Join-Path $taskRoot 'docs\progress\evidence\signed-account-journal-2026-10-14'
[System.IO.Directory]::CreateDirectory($taskEvidence) | Out-Null
$taskPython = 'C:\Users\hcg\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe'
$taskArguments = @('-B', 'tests/vectors/transactions/signed_journal_reference.py', '--generate', '--output', 'docs/progress/evidence/signed-account-journal-2026-10-14/reference-generation.json')
function Write-TaskExclusive([string] $path, [string] $contents) {
  $bytes = [System.Text.UTF8Encoding]::new($false).GetBytes($contents)
  $stream = [System.IO.FileStream]::new($path, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write)
  try { $stream.Write($bytes, 0, $bytes.Length) } finally { $stream.Dispose() }
}
function Get-TaskBinding([string] $path) {
  $bytes = [System.IO.File]::ReadAllBytes($path)
  @{ path = $path; bytes = $bytes.Length; sha256 = [System.Convert]::ToHexString([System.Security.Cryptography.SHA256]::HashData($bytes)).ToLowerInvariant() }
}
[System.IO.File]::Copy((Join-Path $taskRoot 'tests\vectors\transactions\signed_journal_reference.py'), (Join-Path $taskEvidence 'reference-source.py.snapshot'), $false)
$taskStart = [System.Diagnostics.ProcessStartInfo]::new()
$taskStart.FileName = $taskPython
$taskStart.WorkingDirectory = $taskRoot
$taskStart.UseShellExecute = $false
$taskStart.CreateNoWindow = $true
$taskStart.RedirectStandardOutput = $true
$taskStart.RedirectStandardError = $true
foreach ($value in $taskArguments) { $taskStart.ArgumentList.Add($value) }
$taskProcess = [System.Diagnostics.Process]::new()
$taskProcess.StartInfo = $taskStart
$startedAtUtc = [System.DateTimeOffset]::UtcNow.ToString('o')
$null = $taskProcess.Start()
$stdoutTask = $taskProcess.StandardOutput.ReadToEndAsync()
$stderrTask = $taskProcess.StandardError.ReadToEndAsync()
$taskProcess.WaitForExit()
$completedAtUtc = [System.DateTimeOffset]::UtcNow.ToString('o')
$taskStdout = $stdoutTask.GetAwaiter().GetResult()
$taskStderr = $stderrTask.GetAwaiter().GetResult()
Write-TaskExclusive (Join-Path $taskEvidence 'reference-stdout.txt') $taskStdout
Write-TaskExclusive (Join-Path $taskEvidence 'reference-stderr.txt') $taskStderr
$taskCorpus = Join-Path $taskRoot 'tests\vectors\transactions\signed-journal-v0.1.json'
if ([System.IO.File]::Exists($taskCorpus)) {
  [System.IO.File]::Copy($taskCorpus, (Join-Path $taskEvidence 'reference-corpus.json.snapshot'), $false)
}
$taskObservation = @{
  format = 'superfast.command-observation.v1'; executable = $taskPython; argv = $taskArguments; cwd = $taskRoot;
  startedAtUtc = $startedAtUtc; completedAtUtc = $completedAtUtc; actualExitCode = $taskProcess.ExitCode;
  stdout = Get-TaskBinding (Join-Path $taskEvidence 'reference-stdout.txt');
  stderr = Get-TaskBinding (Join-Path $taskEvidence 'reference-stderr.txt');
  sourceSnapshot = Get-TaskBinding (Join-Path $taskEvidence 'reference-source.py.snapshot');
  wrapper = Get-TaskBinding $PSCommandPath
}
Write-TaskExclusive (Join-Path $taskEvidence 'reference-command.json') (($taskObservation | ConvertTo-Json -Depth 8) + "`n")
Write-Output $taskStdout
if ($taskProcess.ExitCode -ne 0) { throw "Independent reference command exited $($taskProcess.ExitCode); saved raw streams." }
