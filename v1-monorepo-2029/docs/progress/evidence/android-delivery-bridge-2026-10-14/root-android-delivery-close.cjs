const fs = require('node:fs'), cp = require('node:child_process'), crypto = require('node:crypto'), assert = require('node:assert/strict');
const dir = 'docs/progress/evidence/android-delivery-bridge-2026-10-14', out = dir + '/closing.json';
const sha = b => crypto.createHash('sha256').update(b).digest('hex'), json = p => JSON.parse(fs.readFileSync(p));
assert(!fs.existsSync(out));
const actual = json(dir + '/build-continuation-first.json'), start = json(dir + '/start.json'), review = json(dir + '/engineering-review.json');
const fixedReports = ['validation-first.json', 'consumer-association-correction.json', 'build-continuation-first.json', 'source-review.json', 'engineering-review.json', 'wiring.json', 'shared-wiring.json', 'shared-wiring-format-association.json', 'apk-association.json', 'apk-association-command.json'].map(name => {
  const path = dir + '/' + name, b = fs.readFileSync(path); return { path, bytes: b.length, rawSha256: sha(b) };
});
function verify() {
  for (const b of [...actual.sourceBindingsBefore, ...start.protectedArtifacts, ...fixedReports]) assert.equal(sha(fs.readFileSync(b.path)), b.rawSha256, b.path);
  const m = json('docs/protocol-freeze/manifest.json'); assert.equal(m.candidateVersion, '0.51.0'); assert.equal(m.domains.flatMap(d => d.artifacts).length, 406);
  assert(m.domains.every(d => d.status === 'draft')); assert.equal(review.professionalApproval, false); assert.deepEqual(review.unresolvedFindings, []);
}
verify();
const commands = [], save = () => fs.writeFileSync(out, JSON.stringify({ at: new Date().toISOString(), commands, fixedReports }, null, 2) + '\n');
function run(name, args, expected = 0) {
  const r = cp.spawnSync(process.execPath, args, { windowsHide: true, timeout: 90000, maxBuffer: 8 * 1024 * 1024 });
  const row = { name, command: process.execPath, args, expectedExit: expected, actualExitCode: r.status, error: r.error?.code ?? null };
  for (const k of ['stdout', 'stderr']) { const p = dir + `/closing-${commands.length}-${k}.raw`, b = r[k] ?? Buffer.alloc(0); fs.writeFileSync(p, b, { flag: 'wx' }); row[k] = { path: p, bytes: b.length, rawSha256: sha(b) }; }
  commands.push(row); save(); console.log(JSON.stringify({ name, exit: r.status, expected })); assert(!r.error); assert.equal(r.status, expected, name);
}
const paths = ['docs/module-map.md', 'docs/progress/evidence/android-delivery-bridge-2026-10-14.md', 'docs/progress/current.json', 'docs/protocol-freeze/manifest.json'];
run('metadata-format', ['node_modules/prettier/bin/prettier.cjs', '--write', ...paths]);
run('metadata-format-check', ['node_modules/prettier/bin/prettier.cjs', '--check', ...paths]); verify();
run('freeze-check', ['scripts/check-protocol-freeze.mjs']); run('freeze-not-ready', ['scripts/check-protocol-freeze.mjs', '--require-frozen'], 1);
run('dirty-observation', ['-e', "const r=require('node:child_process').spawnSync('git',['status','--short'],{windowsHide:true});process.stdout.write(r.stdout);process.stderr.write(r.stderr);process.exit(r.status??1)"]);
const archive = ['android-delivery-start.cjs', 'android-delivery-wiring.cjs', 'android-delivery-shared-wiring.cjs', 'android-delivery-gradle.ps1', 'android-delivery-verify.ps1', 'android-delivery-validate.cjs', 'android-delivery-consumer-associate.cjs', 'android-delivery-build.cjs', 'android-delivery-wiring-associate.cjs', 'android-delivery-apk-associate.ps1', 'android-delivery-apk-command.cjs', 'android-delivery-evidence.cjs', 'android-delivery-register.cjs', 'android-delivery-close.cjs'].map(name => {
  const source = '.build/' + name, target = dir + '/root-' + name; fs.copyFileSync(source, target, fs.constants.COPYFILE_EXCL); return { source, target, rawSha256: sha(fs.readFileSync(target)) };
});
fs.writeFileSync(dir + '/helper-archive.json', JSON.stringify({ at: new Date().toISOString(), archive, scope: 'Original failed count-parser driver and separate association/continuation retained; original pre-format after tuple retained without recreating an absent raw snapshot. No device/runtime/tests performed at closure.' }, null, 2) + '\n', { flag: 'wx' });
run('handoff-sync', ['scripts/handoff.mjs', 'sync']); run('handoff-check', ['scripts/handoff.mjs', 'check']); verify();
const s = json('docs/progress/source-snapshot.json'), freeze = json(commands.find(c => c.name === 'freeze-check').stdout.path); assert.equal(freeze.ready, false);
const r = json(out); Object.assign(r, {
  result: 'passed_metadata_closure_only', sourceSnapshot: { entries: s.entries.length, sourceDigest: s.sourceDigest, gitHead: s.gitHead },
  candidate: '0.51.0', artifacts: 406, pendingFreeze: freeze.pending.length,
  all18NewRegisteredAnd388OldSourcesRawPreserved: true, fixedEvidenceRawPreserved: true,
  originalReporterAuditFailureRetained: true, originalPreFormatAfterRawSnapshotExisted: false,
  correctionRuntimeCalls: 0, oldOrNewBehaviorReplayedAtClosure: false,
  scopedIndependentReview: 'passed', professionalApproval: false,
  actualProductBuilds: 2, installation: 'not_run', actualRnProductUIDRuntime: 'not_run',
  sameNativeModuleRecoveryPassed: false, nativeFinancialRevalidationImplemented: false,
  completeWallet: false, consensusImplemented: false, fundsAuthorized: false,
  remoteCI: 'not_run', milestoneCompleted: false, softwareVersion: json('package.json').version,
  emulatorOrApiOrUserDataOrLockOperated: false, windowsDeliveryCancelled: true
}); fs.writeFileSync(out, JSON.stringify(r, null, 2) + '\n');
console.log(JSON.stringify({ result: r.result, entries: s.entries.length, sourceDigest: s.sourceDigest, pendingFreeze: r.pendingFreeze, candidate: r.candidate, artifacts: r.artifacts }));
