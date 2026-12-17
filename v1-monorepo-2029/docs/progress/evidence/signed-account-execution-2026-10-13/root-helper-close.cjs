const fs = require('node:fs'), assert = require('node:assert/strict'), crypto = require('node:crypto'), { spawnSync } = require('node:child_process');
const dir = 'docs/progress/evidence/signed-account-execution-2026-10-13';
const hash = (b) => crypto.createHash('sha256').update(b).digest('hex');
const lf = (p) => hash(fs.readFileSync(p, 'utf8').replaceAll('\r\n', '\n'));
const read = (p) => JSON.parse(fs.readFileSync(p));
const r = { startedAt: new Date().toISOString(), result: 'failed', scope: 'New global registry/progress/docs consistency and handoff only; no passed business, Go/Python/client, device or API suite replay.', commands: [] };
function run(id, args, expectedExitCode = 0, program = process.execPath) {
  const startedAt = new Date().toISOString(), p = spawnSync(program, args, { encoding: null, windowsHide: true, timeout: 180000, maxBuffer: 16000000 });
  const c = { id, command: [program, ...args], startedAt, finishedAt: new Date().toISOString(), actualExitCode: p.status, expectedExitCode, error: p.error?.code ?? null };
  for (const k of ['stdout', 'stderr']) { const b = p[k] ?? Buffer.alloc(0), file = `${dir}/closing-${id}.${k}.raw`; fs.writeFileSync(file, b, { flag: 'wx' }); c[k] = { path: file, bytes: b.length, rawSha256: hash(b) }; }
  r.commands.push(c); assert.equal(p.error, undefined, id); if (p.status !== expectedExitCode) console.log(p.stderr.toString().slice(-1800)); assert.equal(p.status, expectedExitCode, id); return p.stdout.toString();
}
try {
  const old = read('.build/sae-old-manifest.json'), manifest = read('docs/protocol-freeze/manifest.json');
  assert.equal(manifest.candidateVersion, '0.36.0'); assert.equal(manifest.domains.flatMap((d) => d.artifacts).length, 275);
  for (const d of old.domains) assert.deepEqual(manifest.domains.find((n) => n.id === d.id).artifacts.slice(0, d.artifacts.length), d.artifacts);
  for (const a of old.domains.flatMap((d) => d.artifacts)) assert.equal(lf(a.path), a.sha256, a.path);
  const metadata = ['docs/protocol-freeze/manifest.json', 'docs/progress/current.json', 'docs/progress/SESSION_LOG.md', 'docs/progress/evidence/signed-account-execution-2026-10-13.md', 'docs/module-map.md', 'CHANGELOG.md'];
  run('format-write', ['node_modules/prettier/bin/prettier.cjs', '--write', '--ignore-path', '.build/empty-prettier-ignore', ...metadata]);
  run('format-check', ['node_modules/prettier/bin/prettier.cjs', '--check', '--ignore-path', '.build/empty-prettier-ignore', ...metadata]);
  for (const s of read(`${dir}/linux-validation.json`).sourceBindings) assert.equal(lf(s.path), s.sha256LF, s.path);
  for (const b of read(`${dir}/engineering-review.json`).bindings) assert.equal(lf(b.path), b.sha256LF, b.path);
  const frozen = JSON.parse(run('freeze-check', ['scripts/check-protocol-freeze.mjs']));
  assert.equal(frozen.result, 'passed'); assert.equal(frozen.ready, false); assert.equal(frozen.artifacts, 275); assert.equal(frozen.pending.length, 41); r.freeze = frozen;
  const gate = JSON.parse(run('freeze-ready', ['scripts/check-protocol-freeze.mjs', '--require-frozen'], 1)); assert.deepEqual(gate, frozen);
  run('git-status', ['status', '--short'], 0, 'git');
  run('handoff-sync', ['scripts/handoff.mjs', 'sync']);
  run('handoff-check', ['scripts/handoff.mjs', 'check']);
  const current = read('docs/progress/current.json'); assert.equal(current.workPackages.find((p) => p.id === 'M0.04').status, 'in_progress'); assert.equal(current.session.activeWorkPackage, null);
  r.sourceSnapshot = current.session.sourceSnapshot;
  r.softwareVersion = read('package.json').version; assert.equal(r.softwareVersion, '0.0.1');
  const sources = read('docs/progress/source-snapshot.json'); r.sourceSnapshot = { sourceDigest: sources.sourceDigest, entries: sources.entries.length, gitHead: sources.gitHead, capturedAt: sources.capturedAt };
  r.sourceAndOld266Stable = true; r.result = 'passed'; r.actualExitCode = 0;
} catch (e) { r.error = e.stack; r.actualExitCode = 1; }
r.finishedAt = new Date().toISOString(); fs.writeFileSync(`${dir}/closing.json`, JSON.stringify(r, null, 2) + '\n', { flag: 'wx' }); console.log(JSON.stringify({ result: r.result, commands: r.commands.length, pending: r.freeze?.pending.length, sourceSnapshot: r.sourceSnapshot, error: r.error ?? null })); process.exitCode = r.actualExitCode;
