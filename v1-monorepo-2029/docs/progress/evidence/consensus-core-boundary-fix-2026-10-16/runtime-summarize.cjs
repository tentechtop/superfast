const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const repository = path.resolve(__dirname, '../../../..');
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const read = (name) => fs.readFileSync(path.join(__dirname, name));
const json = (name) => JSON.parse(read(name));
const describe = (name) => ({ path: name, sha256: sha(read(name)) });
const before = json('runtime-before-01-result.json');
const after = json('runtime-after-01-result.json');
const setup = json('runtime-state.json');
const stdout = read('runtime-after-01-execute-1.stdout.raw').toString('utf8');
const stderr = read('runtime-after-01-execute-1.stderr.raw').toString('utf8');
const oldInputs = json('runtime-before-01-source-manifest.json');
const inputs = json('runtime-after-01-source-manifest.json');
const compiler = json('runtime-after-01-compiler-input-hashes.stdout.raw');
for (const entry of inputs)
  if (sha(fs.readFileSync(path.join(repository, entry.path))) !== entry.sha256)
    throw new Error('Current source differs from fixed execution:' + entry.path);
const commands = [...json('runtime-setup-commands.json'), ...before.commands, ...after.commands];
for (const command of commands) {
  if (!(command.expectedExitCodes ?? [0]).includes(command.exitCode) || command.signal || command.spawnError)
    throw new Error('Unexpected command outcome:' + command.name);
  if (sha(read(command.stdout)) !== command.stdoutSha256 ||
      sha(read(command.stderr)) !== command.stderrSha256)
    throw new Error('Raw identity mismatch:' + command.name);
}
for (const phase of ['before-01', 'after-01'])
  if (sha(read('runtime-' + phase + '-compiler-input-hashes.stdout.raw')) !==
      sha(read('runtime-' + phase + '-compiler-after-hashes.stdout.raw')))
    throw new Error('Compiler input drift:' + phase);
const oldMap = new Map(oldInputs.map((entry) => [entry.path, entry]));
const changes = inputs.filter((entry) => oldMap.get(entry.path)?.sha256 !== entry.sha256).map((entry) => ({
  path: entry.path, beforeSha256: oldMap.get(entry.path)?.sha256 ?? null, afterSha256: entry.sha256,
}));
const oldExecutions = before.executions.map((entry, index) => ({
  selector: entry.selector, executions: 1, exitCode: entry.exitCode,
  signal: entry.signal, spawnError: entry.spawnError,
  timeoutObserved: [124, 137].includes(entry.exitCode),
  diagnostic: read('runtime-before-01-execute-' + (index + 1) + '.stdout.raw').toString('utf8').trim(),
}));
const observation = stdout.match(/single observed linearization: ([^\r\n]+)/)?.[1] ?? null;
const summary = {
  schemaVersion: 1, status: 'two_old_regressions_and_one_fixed_related_execution_recorded',
  scope: 'Finite author Linux/race evidence, not independent or professional acceptance',
  environment: { linux: setup.linux, go: '1.24.6', zig: '0.14.1', GOOS: 'linux', GOARCH: 'amd64',
    CGO_ENABLED: '1', race: true, privateCachesOnly: true, downloads: 0, installs: 0,
    sourceCacheReadOnly: setup.sourceCacheReadOnly },
  old: { sourceBasis: before.sourceBasis, fixedPreimageBasis: before.fixedPreimageBasis,
    regressionInput: before.regressionInput, binary: before.binary, executions: oldExecutions,
    old020GroupsExecuted: 0, normalExpectedGoFailures: true, platformRejection: false },
  fixed: { executions: 1, selector: '^Test', exitCode: 0,
    topLevelPass: (stdout.match(/^--- PASS: Test/gm) ?? []).length,
    nestedPass: (stdout.match(/^\s+--- PASS: Test/gm) ?? []).length,
    dataRaceWarnings: ((stdout + stderr).match(/WARNING: DATA RACE/g) ?? []).length,
    newTopLevelGroups: 14, affectedPriorSamePackageGroups: 14,
    binary: after.binary, singleActualAckConflictRaceObserved: observation,
    interleavingsExhaustive: false,
    note: 'Nested PASS entries belong to the same 28 tests; one barrier race observed one serial order only',
  },
  inputs: { beforeStagedFiles: oldInputs.length, fixedStagedFiles: inputs.length,
    selectedFixedNonstandardCompilerFiles: compiler.inputs.length,
    selectedFixedNonstandardPackages: compiler.packages.length,
    standardPackagesBoundToPinnedToolchain: compiler.standardPackagesBoundToPinnedToolchain,
    stagedBeforeAfterMismatch: 0, selectedCompilerBeforeAfterMismatch: 0,
    currentSourceMismatchAtSummary: 0, changes },
  commandRawAssociationsVerified: commands.length,
  records: [describe('runtime-before-01-result.json'), describe('runtime-after-01-result.json'),
    describe('runtime-before-01-execute-1.stdout.raw'), describe('runtime-before-01-execute-2.stdout.raw'),
    describe('runtime-after-01-execute-1.stdout.raw'), describe('runtime-after-01-execute-1.stderr.raw'),
    describe('runtime-after-01-source-manifest.json'), describe('runtime-format-after-result.json'),
    describe('regression-association.json')],
  stderr: 'Existing WSL host proxy/NAT startup diagnostic retained; no fixed Go test or race diagnostic',
  externalOldSuitesExecuted: 0,
  notRun: ['real durable consensus responsibility adapter', 'wallet015/F001', 'C/JNI/auth/device',
    'external crypto/models/node suites', 'live P2P/production consensus/finality/funds', 'professional/full freeze'],
  producerSha256: sha(fs.readFileSync(__filename)),
};
fs.writeFileSync(path.join(__dirname, 'runtime-summary.json'), JSON.stringify(summary, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: summary.status,
  oldExitCodes: oldExecutions.map((entry) => entry.exitCode),
  fixedTopLevelPass: summary.fixed.topLevelPass, fixedNestedPass: summary.fixed.nestedPass,
  singleActualAckConflictRaceObserved: observation, currentSourceMismatches: 0,
  commandRawAssociationsVerified: commands.length }));
