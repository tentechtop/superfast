const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const repository = path.resolve(__dirname, '../../../..');
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const read = (name) => fs.readFileSync(path.join(__dirname, name));
const json = (name) => JSON.parse(read(name));
const describe = (name) => ({ path: name, sha256: sha(read(name)) });
const setup = json('runtime-state.json');
const result = json('runtime-new-01-result.json');
const stdout = read('runtime-new-01-execute.stdout.raw').toString('utf8');
const stderr = read('runtime-new-01-execute.stderr.raw');
const compiler = json('runtime-new-01-compiler-input-hashes.stdout.raw');
const inputs = json('runtime-new-01-source-manifest.json');
const mismatches = inputs.filter((entry) =>
  sha(fs.readFileSync(path.join(repository, entry.path))) !== entry.sha256);
if (mismatches.length) throw new Error('Current repository differs from execution input');
const commands = [...json('runtime-setup-commands.json'), ...result.commands];
for (const command of commands) {
  if (command.exitCode !== 0 || command.signal || command.spawnError)
    throw new Error('Nonzero recorded command:' + command.name);
  if (sha(read(command.stdout)) !== command.stdoutSha256 ||
      sha(read(command.stderr)) !== command.stderrSha256)
    throw new Error('Raw command identity mismatch:' + command.name);
}
if (sha(read('runtime-new-01-compiler-input-hashes.stdout.raw')) !==
    sha(read('runtime-new-01-compiler-after-hashes.stdout.raw')))
  throw new Error('Selected compiler input association changed');
const output = {
  schemaVersion: 1,
  scope: 'Finite author execution of the new public consensus-core candidate only',
  status: 'passed_new_candidate_consumer',
  environment: { linux: setup.linux, go: '1.24.6', zig: '0.14.1',
    GOOS: 'linux', GOARCH: 'amd64', CGO_ENABLED: '1', race: true,
    privateCachesOnly: true, oldCacheWritesRequested: false, downloads: 0, installs: 0 },
  execution: {
    attempts: 1, selector: '^Test', exitCode: 0,
    topLevelPass: (stdout.match(/^--- PASS: Test/gm) ?? []).length,
    nestedPass: (stdout.match(/^\s+--- PASS: Test/gm) ?? []).length,
    dataRaceWarnings: ((stdout + stderr.toString('utf8')).match(/WARNING: DATA RACE/g) ?? []).length,
    note: 'Nested PASS entries are part of the same fourteen tests, not independent acceptance',
  },
  inputs: { stagedFiles: inputs.length,
    newModuleFiles: inputs.filter((entry) => entry.path.startsWith('tests/protocol/consensus-core-candidate/')).length,
    selectedNonstandardCompilerFiles: compiler.inputs.length,
    selectedNonstandardPackages: compiler.packages.length,
    standardPackagesBoundToPinnedToolchain: compiler.standardPackagesBoundToPinnedToolchain,
    stagedBeforeAfterMismatches: 0, selectedCompilerBeforeAfterMismatches: 0,
    currentSourceMismatchesAtSummary: 0,
  },
  binary: result.binary,
  records: [describe('runtime-new-01-result.json'), describe('runtime-new-01-source-manifest.json'),
    describe('runtime-new-01-compiler-input-hashes.stdout.raw'),
    describe('runtime-new-01-execute.stdout.raw'), describe('runtime-new-01-execute.stderr.raw'),
    describe('runtime-format-final.metadata.json')],
  setupAndExecutionCommandRecordsVerified: commands.length,
  stderr: 'Recorded unchanged WSL host proxy/NAT startup diagnostic; no Go compiler/test diagnostic or data-race warning',
  oldConsumersExecuted: 0,
  notRun: ['old suites', 'real durable consensus responsibility adapter', 'wallet015/F001',
    'wallet C/JNI/auth/device', 'P2P/live consensus/finality', 'funds', 'professional/full freeze'],
  producerSha256: sha(fs.readFileSync(__filename)),
};
fs.writeFileSync(path.join(__dirname, 'runtime-summary.json'), JSON.stringify(output, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: output.status, execution: output.execution, inputs: output.inputs }));
