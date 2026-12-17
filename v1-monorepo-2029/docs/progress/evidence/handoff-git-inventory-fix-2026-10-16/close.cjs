const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '../../../..');
const dir = path.relative(root, __dirname).replaceAll('\\', '/');
const read = (p) => fs.readFileSync(path.join(root, p));
const json = (p) => JSON.parse(read(p));
const hash = (b) => crypto.createHash('sha256').update(b).digest('hex');
const sha = (p) => hash(read(p));
const lf = (p) => {
  const b = read(p), text = b.toString('utf8');
  return hash(!b.includes(0) && Buffer.from(text, 'utf8').equals(b) ? text.replaceAll('\r\n', '\n') : b);
};
const item = (p) => ({ path: p, sha256: sha(p) });
const write = (name, value) => fs.writeFileSync(path.join(__dirname, name), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
if (fs.existsSync(path.join(__dirname, 'closure.json'))) throw new Error('Already closed');
const prep = json(dir + '/preparation.json');
const sourceChange = json(dir + '/source-change.json');
for (const record of prep.inputs) if (sha(dir + '/' + record.preimage) !== record.sha256) throw new Error('Preimage changed');
if (sha(prep.prior017Closure.path) !== prep.prior017Closure.sha256) throw new Error('017 closure changed');
for (const p of ['docs/protocol-freeze/manifest.json', 'package.json'])
  if (sha(p) !== prep.inputs.find((r) => r.path === p).sha256) throw new Error('Unexpected registry/package mutation');
const source = 'scripts/handoff.mjs';
if (sha(source) !== sourceChange.afterSha256 || sha(dir + '/handoff.mjs.fixed.snapshot') !== sourceChange.afterSha256) throw new Error('Fixed source drift');
const old = json(dir + '/source-snapshot-before.json');
const current = json('docs/progress/source-snapshot.json');
if (old.entries.length !== 845 || current.entries.length !== 845 || JSON.stringify(old.entries.map((r) => r.path)) !== JSON.stringify(current.entries.map((r) => r.path))) throw new Error('Inventory paths changed');
const oldMap = new Map(old.entries.map((r) => [r.path, r.sha256]));
const delta = current.entries.filter((r) => oldMap.get(r.path) !== r.sha256);
if (delta.length !== 1 || delta[0].path !== source) throw new Error('Additional source drift');
for (const record of current.entries) if (lf(record.path) !== record.sha256) throw new Error('Snapshot no longer current');
if (hash(current.entries.map((r) => r.path + '\0' + r.sha256 + '\n').join('')) !== current.sourceDigest) throw new Error('Bad digest');
const commands = ['after-source-check', 'sync', 'check'].map((phase) => {
  const metaPath = dir + '/' + phase + '.metadata.json';
  const meta = json(metaPath);
  const expected = phase === 'after-source-check' ? 1 : 0;
  if (meta.exitCode !== expected || meta.spawnError || meta.signal || meta.sourceBefore !== sourceChange.afterSha256 || meta.sourceAfter !== sourceChange.afterSha256) throw new Error('Unexpected standard command result');
  if (meta.args.length !== 2 || meta.args[0] !== 'scripts/handoff.mjs' || meta.args[1] !== (phase === 'sync' ? 'sync' : 'check')) throw new Error('Not standard CLI');
  for (const raw of meta.raw) if (sha(raw.path) !== raw.sha256) throw new Error('Raw changed');
  return { ...item(metaPath), exitCode: meta.exitCode, args: meta.args, raw: meta.raw };
});
const checkOutput = read(dir + '/check.stdout.raw.txt').toString('utf8');
if (!checkOutput.includes('845') || !checkOutput.includes(current.sourceDigest)) throw new Error('Final standard check is not current');
const beforeState = json(dir + '/current-before.json');
const state = json('docs/progress/current.json');
for (const record of beforeState.workPackages) if (state.workPackages.find((w) => w.id === record.id).status !== record.status) throw new Error('Work status raised');
const peer = { scope: 'Internal bounded read-only source review,no program execution', reviewer: '/root/review_q2_cleanup',
  disposition: 'no_new_actionable_issue', source: item(source), beforeSha256: sourceChange.beforeSha256,
  conclusions: ['Only Git helper changed;entire prefix/suffix outside helper identical',
    'source filter,NUL split,sort,path rules,sourceHash/digest and view/status validation unchanged',
    '64MiB explicit;error/signal/abnormal null status rejected;normal optional integer-nonzero revparse semantics preserved',
    'No partial stdout accepted or dirty exclusion;diagnostic only code/signal/status',
    'No existing manifest handoff entry;normal source snapshot registration sufficient,0.69.0/556 retained'],
  firstCheckRead: 'expected source-only drift;not called final pass by reviewer', professional: 'not_run' };
write('peer-review.json', peer);
const currentRefs = ['scripts/handoff.mjs', 'docs/progress/current.json', 'docs/progress/SESSION_LOG.md', 'docs/progress/MILESTONES.md', 'docs/progress/NEXT_TASK.md', 'docs/progress/source-snapshot.json', 'docs/protocol-freeze/manifest.json', 'package.json'].map(item);
const closing = { at: new Date().toISOString(), sourceCount: 845, changedPaths: [source], other844SourcesUnchanged: true,
  beforeDigest: old.sourceDigest, afterDigest: current.sourceDigest, manifestAndPackageUnchanged: true,
  old017ClosureUnchanged: true, allWorkPackageStatusesUnchanged: true,
  standardPostSourceCheck: 'exit1_expected_only_handoff_source_drift_after_successful_inventory',
  standardFinalSync: 'exit0', standardFinalCheck: 'exit0', npmAlias: 'same exact module;not separately executed',
  standardModuleAdapterOrEnvironmentReplacement: false, projectBusinessExecutions: 0,
  errorBranches: 'bounded source review only;no synthetic mirror tests or claimed dynamic error coverage',
  F001: 'open', original015Retried: false, fullProtocolFrozen: false, fundsEnabled: false, milestoneCompleted: false };
write('closing-verification.json', closing);
const ownFiles = fs.readdirSync(__dirname).filter((name) => fs.statSync(path.join(__dirname, name)).isFile()).map((name) => item(dir + '/' + name));
const closure = { at: new Date().toISOString(), batch: prep.batch, dispatch: 'MANAGER-WALLET-018',
  stage: 'standard_node_handoff_git_inventory_fixed_sync_check_passed_metadata_only',
  source: item(source), preimage: item(dir + '/handoff.mjs.before'), fixedSnapshot: item(dir + '/handoff.mjs.fixed.snapshot'), diff: item(dir + '/handoff.mjs.diff'),
  preparation: item(dir + '/preparation.json'), sourceChange: item(dir + '/source-change.json'),
  managerFailureAssociation: prep.managerFailure, historical017: prep.prior017Closure,
  commands, npmAliases: item(dir + '/npm-alias-association.json'), peerReview: item(dir + '/peer-review.json'),
  closing: item(dir + '/closing-verification.json'), currentRefs, ownFiles,
  candidate: '0.69.0 unchanged', artifacts: 556, sourceCount: 845, sourceDigest: current.sourceDigest,
  softwareVersion: '0.0.1', manifestDecision: prep.manifestRegistration,
  noTruncationSuccess: 'Collector returns stdout only on no-error/no-signal/status0. Capture beyond64MiB still fails with code/signal/status;no retry/filter relaxation',
  notRun: ['old-source reproduction (manager evidence reused)', 'freeze matrix', 'TS/JS business/Go/C/Hermes/build tests', 'npm duplicate alias execution', 'API/config/credentials/device/ADB/APK', 'original015/F001/auth/funds execution'],
  projectBusinessExecutions: 0, F001: 'open', original015Retried: false, professional: 'not_run', fullProtocolFrozen: false,
  fundsEnabled: false, milestoneCompleted: false, commitCreated: false, tagCreated: false, pushedOrPublished: false,
  next: 'Existing017 next-core-dependencies remains;this tool repair adds no consensus/sync/block or wallet financial capability',
};
write('closure.json', closure);
write('handoff.json', { batch: prep.batch, dispatch: 'MANAGER-WALLET-018', closure: item(dir + '/closure.json'),
  status: closure.stage, sourceCount: 845, sourceDigest: current.sourceDigest,
  standardCommands: 'node scripts/handoff.mjs sync/check both exit0;no017adapter/env substitution',
  sourceDelta: 'scripts/handoff.mjs Git collector only;other844 unchanged', candidate: '0.69.0 unchanged', artifacts: 556,
  softwareVersion: '0.0.1', original017: 'adapted-only history retained;not retroactive default-entry pass',
  next: 'docs/progress/evidence/reviewed-candidate-integration-2026-10-16/next-core-dependencies.json',
  milestoneCompleted: false, fundsEnabled: false });
console.log(JSON.stringify({ standardHandoff: 'sync/check passed', sourceCount: 845, sourceDigest: current.sourceDigest,
  sourceDelta: [source], other844Unchanged: true, candidate: '0.69.0 unchanged', projectBusinessExecutions: 0 }));
