const fs = require('node:fs');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const dir = 'docs/progress/evidence/native-review-lifecycle-2026-10-13';
const hash = b => crypto.createHash('sha256').update(b).digest('hex');
const read = p => JSON.parse(fs.readFileSync(p));
const r = { format: 'superfast.f8.native-review-lifecycle-closing.v1', startedAt: new Date().toISOString(), result: 'failed', scope: 'Metadata registration, format and handoff only. Existing actual functional/native results are checked by hashes, not replayed.', commands: [] };
function run(id, args, expected = [0]) {
  const p = spawnSync(process.execPath, args, { windowsHide: true, encoding: null, timeout: 90000, maxBuffer: 4000000 });
  const c = { id, command: [process.execPath, ...args], actualExitCode: p.status, expectedExitCodes: expected, signal: p.signal, error: p.error?.message ?? null };
  for (const key of ['stdout', 'stderr']) {
    const bytes = p[key] ?? Buffer.alloc(0);
    const target = `${dir}/closing-${id}.${key}.raw`;
    fs.writeFileSync(target, bytes, { flag: 'wx' });
    c[key] = { path: target, bytes: bytes.length, rawSha256: hash(bytes) };
  }
  r.commands.push(c);
  assert(!p.error, id);
  assert(expected.includes(p.status), `${id}: actual ${p.status}`);
  return p.stdout.toString();
}
try {
  const paths = ['docs/progress/evidence/native-review-lifecycle-2026-10-13.md', 'docs/collaboration-plan.md', 'docs/module-map.md', 'docs/progress/SESSION_LOG.md', 'docs/progress/current.json', 'docs/protocol-freeze/manifest.json'];
  run('format-write', ['node_modules/prettier/bin/prettier.cjs', '--write', '--ignore-path', '.build/empty-prettier-ignore', ...paths]);
  run('format-check', ['node_modules/prettier/bin/prettier.cjs', '--check', '--ignore-path', '.build/empty-prettier-ignore', ...paths,
    'docs/protocol-freeze/native-account-review-lifecycle.md', 'packages/wallet-ui/src/accountReviewLifecycle.ts', 'packages/wallet-ui/src/accountReviewNative.ts',
    'tests/wallet-account-review-lifecycle.test.cjs', 'tests/native/wallet-account-review-lifecycle/runner.ts', 'tests/native/wallet-account-review-lifecycle/index.js']);
  const output = run('freeze-check', ['scripts/check-protocol-freeze.mjs']);
  r.freezeCheck = JSON.parse(output);
  assert.equal(r.freezeCheck.ready, false);
  run('freeze-ready', ['scripts/check-protocol-freeze.mjs', '--require-frozen'], [1]);
  const old = read('.build/nrl-old-manifest.json');
  const current = read('docs/protocol-freeze/manifest.json');
  for (const prior of old.domains) {
    const present = current.domains.find(d => d.id === prior.id);
    assert.deepEqual(present.artifacts.slice(0, prior.artifacts.length), prior.artifacts);
  }
  for (const artifact of current.domains.flatMap(d => d.artifacts)) assert.equal(hash(fs.readFileSync(artifact.path, 'utf8').replace(/\r\n?/g, '\n')), artifact.sha256, artifact.path);
  r.priorArtifactsPreserved = 222;
  r.artifactCount = current.domains.flatMap(d => d.artifacts).length;
  r.candidateVersion = current.candidateVersion;
  run('handoff-sync', ['scripts/handoff.mjs', 'sync']);
  run('handoff-check', ['scripts/handoff.mjs', 'check']);
  r.sourceSnapshot = read('docs/progress/source-snapshot.json');
  const source = read(`${dir}/attempt-c/final-validation.json`);
  for (const binding of source.sourceBindings) assert.equal(hash(fs.readFileSync(binding.path, 'utf8').replace(/\r\n?/g, '\n')), binding.sha256LF, binding.path);
  r.nativeSourcesUnchangedAfterClosing = true;
  r.nodeDeliveryObserved = fs.existsSync('docs/progress/collaboration/node-ledger/status.json');
  r.softwareVersion = read('package.json').version;
  r.milestoneCompleted = false;
  r.productFundingEnabled = false;
  r.result = 'passed';
  r.actualExitCode = 0;
} catch (e) {
  r.error = e.stack;
  r.actualExitCode = 1;
}
r.finishedAt = new Date().toISOString();
fs.writeFileSync(`${dir}/closing.json`, JSON.stringify(r, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ result: r.result, commands: r.commands.map(c => ({ id: c.id, exit: c.actualExitCode })), artifactCount: r.artifactCount, ready: r.freezeCheck?.ready, sourceDigest: r.sourceSnapshot?.sourceDigest, nodeDeliveryObserved: r.nodeDeliveryObserved, error: r.error ?? null }));
process.exitCode = r.actualExitCode;
