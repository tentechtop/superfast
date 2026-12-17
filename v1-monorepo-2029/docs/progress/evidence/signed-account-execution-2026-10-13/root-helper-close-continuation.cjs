const fs = require('node:fs'), assert = require('node:assert/strict'), crypto = require('node:crypto'), { spawnSync } = require('node:child_process');
const dir = 'docs/progress/evidence/signed-account-execution-2026-10-13';
const hash = (b) => crypto.createHash('sha256').update(b).digest('hex');
const lf = (p) => hash(fs.readFileSync(p, 'utf8').replaceAll('\r\n', '\n'));
const read = (p) => JSON.parse(fs.readFileSync(p));
const r = { startedAt: new Date().toISOString(), result: 'failed', scope: 'Continue metadata only after artifacts-array association correction; preserve first failure and reuse its passed format/registry check. No business/client/Go/Python/device/API replay.', commands: [], reusedCommands: [] };
function run(id, args, expectedExitCode = 0, program = process.execPath) {
  const startedAt = new Date().toISOString(), p = spawnSync(program, args, { encoding: null, windowsHide: true, timeout: 180000, maxBuffer: 16000000 });
  const c = { id, command: [program, ...args], startedAt, finishedAt: new Date().toISOString(), actualExitCode: p.status, expectedExitCode, error: p.error?.code ?? null };
  for (const k of ['stdout', 'stderr']) { const b = p[k] ?? Buffer.alloc(0), file = `${dir}/continuation-${id}.${k}.raw`; fs.writeFileSync(file, b, { flag: 'wx' }); c[k] = { path: file, bytes: b.length, rawSha256: hash(b) }; }
  r.commands.push(c); assert.equal(p.error, undefined, id); assert.equal(p.status, expectedExitCode, id); return p.stdout.toString();
}
try {
  const first = read(`${dir}/closing-first.json`); assert.equal(first.result, 'failed'); assert.equal(first.commands.length, 3);
  for (const c of first.commands) { assert.equal(c.actualExitCode, 0); for (const k of ['stdout', 'stderr']) assert.equal(hash(fs.readFileSync(c[k].path)), c[k].rawSha256); }
  r.firstAttempt = `${dir}/closing-first.json`; r.reusedCommands = first.commands;
  const frozen = read(first.commands.find((c) => c.id === 'freeze-check').stdout.path); assert.equal(frozen.result, 'passed'); assert.equal(frozen.ready, false); assert.equal(frozen.artifacts.length, 275); assert.equal(frozen.pending.length, 41); r.freeze = frozen;
  const old = read('.build/sae-old-manifest.json'), manifest = read('docs/protocol-freeze/manifest.json'); assert.equal(manifest.candidateVersion, '0.36.0');
  for (const d of old.domains) assert.deepEqual(manifest.domains.find((n) => n.id === d.id).artifacts.slice(0, d.artifacts.length), d.artifacts);
  for (const a of manifest.domains.flatMap((d) => d.artifacts)) assert.equal(lf(a.path), a.sha256, a.path);
  for (const s of read(`${dir}/linux-validation.json`).sourceBindings) assert.equal(lf(s.path), s.sha256LF, s.path);
  for (const b of read(`${dir}/engineering-review.json`).bindings) assert.equal(lf(b.path), b.sha256LF, b.path);
  const changed = ['docs/progress/SESSION_LOG.md', 'docs/progress/evidence/signed-account-execution-2026-10-13.md'];
  run('format-write', ['node_modules/prettier/bin/prettier.cjs', '--write', '--ignore-path', '.build/empty-prettier-ignore', ...changed]);
  run('format-check', ['node_modules/prettier/bin/prettier.cjs', '--check', '--ignore-path', '.build/empty-prettier-ignore', ...changed]);
  const gate = JSON.parse(run('freeze-ready', ['scripts/check-protocol-freeze.mjs', '--require-frozen'], 1)); assert.deepEqual(gate, frozen);
  run('git-status', ['status', '--short'], 0, 'git');
  run('handoff-sync', ['scripts/handoff.mjs', 'sync']);
  run('handoff-check', ['scripts/handoff.mjs', 'check']);
  const current = read('docs/progress/current.json'); assert.equal(current.workPackages.find((p) => p.id === 'M0.04').status, 'in_progress'); assert.equal(current.session.activeWorkPackage, null);
  r.softwareVersion = read('package.json').version; assert.equal(r.softwareVersion, '0.0.1');
  const snapshot = read('docs/progress/source-snapshot.json'); r.sourceSnapshot = { sourceDigest: snapshot.sourceDigest, entries: snapshot.entries.length, gitHead: snapshot.gitHead, capturedAt: snapshot.capturedAt };
  r.currentEvidenceSourceAndOld266Stable = true; r.result = 'passed'; r.actualExitCode = 0;
} catch (e) { r.error = e.stack; r.actualExitCode = 1; }
r.finishedAt = new Date().toISOString(); fs.writeFileSync(`${dir}/closing.json`, JSON.stringify(r, null, 2) + '\n', { flag: 'wx' }); console.log(JSON.stringify({ result: r.result, commands: r.commands.length, reusedCommands: r.reusedCommands.length, pending: r.freeze?.pending.length, sourceSnapshot: r.sourceSnapshot, error: r.error?.slice(0,1400) ?? null })); process.exitCode = r.actualExitCode;
