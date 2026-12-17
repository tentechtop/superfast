const fs = require('node:fs');
const cp = require('node:child_process');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const dir = 'docs/progress/evidence/android-journal-host-2026-10-14';
const out = dir + '/closing.json';
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const json = p => JSON.parse(fs.readFileSync(p));
assert(!fs.existsSync(out));
const actual = json(dir + '/device-associated.json');
const start = json(dir + '/start.json');
const review = json(dir + '/engineering-review.json');
const fixedReports = ['device-first.json', 'foreground-association-correction.json', 'device-associated.json', 'platform-pre-execution-findings.json', 'source-review.json', 'source-review-completion.json', 'engineering-review.json', 'build-first.json', 'build-association-first.json'].map(name => {
  const path = dir + '/' + name, b = fs.readFileSync(path);
  return { path, bytes: b.length, rawSha256: sha(b) };
});
function verify() {
  for (const b of [...actual.sourceBindings, ...start.protectedArtifacts, ...fixedReports]) assert.equal(sha(fs.readFileSync(b.path)), b.rawSha256, b.path);
  const m = json('docs/protocol-freeze/manifest.json');
  assert.equal(m.candidateVersion, '0.50.0');
  assert.equal(m.domains.flatMap(d => d.artifacts).length, 388);
  assert(m.domains.every(d => d.status === 'draft'));
  assert.equal(review.professionalApproval, false);
  assert.deepEqual(review.unresolvedFindings, []);
}
verify();
const commands = [];
const save = () => fs.writeFileSync(out, JSON.stringify({ at: new Date().toISOString(), commands, fixedReports }, null, 2) + '\n');
function run(name, args, expected = 0) {
  const r = cp.spawnSync(process.execPath, args, { windowsHide: true, timeout: 90000, maxBuffer: 8 * 1024 * 1024 });
  const row = { name, command: process.execPath, args, expectedExit: expected, actualExitCode: r.status, error: r.error?.code ?? null };
  for (const k of ['stdout', 'stderr']) {
    const path = dir + `/closing-${commands.length}-${k}.raw`, b = r[k] ?? Buffer.alloc(0);
    fs.writeFileSync(path, b, { flag: 'wx' });
    row[k] = { path, bytes: b.length, rawSha256: sha(b) };
  }
  commands.push(row);
  save();
  console.log(JSON.stringify({ name, exit: r.status, expected }));
  assert(!r.error);
  assert.equal(r.status, expected, name);
}
const metadataPaths = ['docs/module-map.md', 'docs/progress/evidence/android-journal-host-2026-10-14.md', 'docs/progress/current.json', 'docs/protocol-freeze/manifest.json'];
run('metadata-format', ['node_modules/prettier/bin/prettier.cjs', '--write', ...metadataPaths]);
run('metadata-format-check', ['node_modules/prettier/bin/prettier.cjs', '--check', ...metadataPaths]);
verify();
run('freeze-check', ['scripts/check-protocol-freeze.mjs']);
run('freeze-not-ready', ['scripts/check-protocol-freeze.mjs', '--require-frozen'], 1);
run('dirty-observation', ['-e', "const r=require('node:child_process').spawnSync('git',['status','--short'],{windowsHide:true});process.stdout.write(r.stdout);process.stderr.write(r.stderr);process.exit(r.status??1)"]);
const archive = ['android-journal-start.cjs', 'android-journal-emulator.ps1', 'android-journal-build.cjs', 'android-journal-device.cjs', 'android-journal-associate.cjs', 'android-journal-evidence.cjs', 'android-journal-register.cjs', 'android-journal-close.cjs'].map(name => {
  const source = '.build/' + name, target = dir + '/root-' + name;
  fs.copyFileSync(source, target, fs.constants.COPYFILE_EXCL);
  return { source, target, rawSha256: sha(fs.readFileSync(target)) };
});
fs.writeFileSync(dir + '/helper-archive.json', JSON.stringify({ at: new Date().toISOString(), archive, liveEmulatorLogNote: 'task-emulator stdout/stderr belong to the still-running task AVD. They are not claimed to be a finished/static compiler/source record. Original driver-before snapshots, original audit failure and separate association correction are retained.' }, null, 2) + '\n', { flag: 'wx' });
run('handoff-sync', ['scripts/handoff.mjs', 'sync']);
run('handoff-check', ['scripts/handoff.mjs', 'check']);
verify();
const s = json('docs/progress/source-snapshot.json');
const freeze = json(commands.find(c => c.name === 'freeze-check').stdout.path);
assert.equal(freeze.ready, false);
const r = json(out);
Object.assign(r, {
  result: 'passed_metadata_closure_only',
  sourceSnapshot: { entries: s.entries.length, sourceDigest: s.sourceDigest, gitHead: s.gitHead },
  candidate: '0.50.0', artifacts: 388, pendingFreeze: freeze.pending.length,
  all11NewAnd377OldSourceRawPreserved: true,
  fixedEvidenceRawPreserved: true, independentScopedReview: 'passed',
  actualNewNativeCaseGroups: actual.cases, originalRuntimeAuditFailedRetained: true,
  auditCorrectionRuntimeCalls: 0, behaviorOrOldModelsReplayedAtClosure: false,
  professionalApproval: false, strictFinancialDeliveryRecordIntegrated: false,
  rnProductIntegrated: false, completeWallet: false, consensusImplemented: false,
  remoteCI: 'not_run', milestoneCompleted: false, fundsAuthorized: false,
  softwareVersion: json('package.json').version,
  userDeferredDeviceLockUnchanged: true, windowsDeliveryCancelled: true
});
fs.writeFileSync(out, JSON.stringify(r, null, 2) + '\n');
console.log(JSON.stringify({ result: r.result, entries: s.entries.length, sourceDigest: s.sourceDigest, pendingFreeze: r.pendingFreeze, candidate: r.candidate, artifacts: r.artifacts }));
