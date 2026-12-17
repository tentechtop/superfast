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
const registration = json(dir + '/registration.json');
const before = json(dir + '/manifest-before.json');
const m = json('docs/protocol-freeze/manifest.json');
const snapshot = json('docs/progress/source-snapshot.json');
const c = json('docs/progress/current.json');
for (const record of prep.fixedInputs) if (sha(record.path) !== record.sha256) throw new Error('Historical fixed input drift');
for (const record of prep.preimages) if (sha(record.preimage) !== record.sha256) throw new Error('Baseline preimage changed');
for (const record of prep.pending) if (sha(record.path) !== record.rawSha256 || lf(record.path) !== record.lfSha256) throw new Error('Accepted source drift');
const old016 = json(prep.fixedInputs[2].path);
for (const record of old016.original027Review) if (sha(record.path) !== record.sha256) throw new Error('Original027 review changed');
const artifacts = m.domains.flatMap((d) => d.artifacts);
const artifactMap = new Map(artifacts.map((a) => [a.path, a]));
for (const preserved of registration.preservedEntries) {
  const { domain, ...record } = preserved;
  if (JSON.stringify(artifactMap.get(record.path)) !== JSON.stringify(record) || lf(record.path) !== record.sha256)
    throw new Error('Preserved artifact changed ' + record.path);
  if (!m.domains.find((d) => d.id === domain).artifacts.some((a) => a.path === record.path)) throw new Error('Artifact domain moved');
}
for (const domain of before.domains) {
  const current = m.domains.find((d) => d.id === domain.id);
  const oldCopy = structuredClone(domain), newCopy = structuredClone(current);
  delete oldCopy.artifacts; delete newCopy.artifacts;
  delete oldCopy.modelCheck.boundedChecks; delete newCopy.modelCheck.boundedChecks;
  if (JSON.stringify(oldCopy) !== JSON.stringify(newCopy)) throw new Error('Domain status/rule/check changed');
  const priorChecks = domain.modelCheck.boundedChecks;
  if (JSON.stringify(current.modelCheck.boundedChecks.slice(0, priorChecks.length)) !== JSON.stringify(priorChecks)) throw new Error('Historical checks changed');
  const appended = current.modelCheck.boundedChecks.length - priorChecks.length;
  if (appended !== (domain.id === 'F7' ? 2 : domain.id === 'F8' ? 4 : 0)) throw new Error('Unexpected bounded checks');
}
if (JSON.stringify(m.openItems) !== JSON.stringify(before.openItems)) throw new Error('Open items altered');
const oldChecks = structuredClone(before.checks), newChecks = structuredClone(m.checks);
delete oldChecks.artifactConsistency.report; delete newChecks.artifactConsistency.report;
if (JSON.stringify(oldChecks) !== JSON.stringify(newChecks)) throw new Error('Full checks altered');
if (m.candidateVersion !== '0.69.0' || artifacts.length !== 556 || snapshot.entries.length !== 845 || json('package.json').version !== '0.0.1') throw new Error('Version/count mismatch');
const oldSnapshot = json(dir + '/source-snapshot-before.json');
const oldMap = new Map(oldSnapshot.entries.map((r) => [r.path, r.sha256]));
const newMap = new Map(snapshot.entries.map((r) => [r.path, r.sha256]));
const allowed = new Set([...prep.pending.map((r) => r.path), 'docs/protocol-freeze/manifest.json']);
const sourceChanges = [...new Set([...oldMap.keys(), ...newMap.keys()])].sort().filter((p) => oldMap.get(p) !== newMap.get(p));
if (sourceChanges.length !== 14 || sourceChanges.some((p) => !allowed.has(p))) throw new Error('Snapshot scope exceeded');
for (const record of snapshot.entries) if (lf(record.path) !== record.sha256) throw new Error('Snapshot no longer current ' + record.path);
if (hash(snapshot.entries.map((r) => r.path + '\0' + r.sha256 + '\n').join('')) !== snapshot.sourceDigest) throw new Error('Snapshot digest mismatch');
if (sha('scripts/handoff.mjs') !== prep.sourceInventory.implementation.sha256) throw new Error('Handoff source changed');
if (sha('package.json') !== prep.preimages.find((p) => p.path === 'package.json').sha256) throw new Error('Package changed');
for (const work of json(dir + '/current-before.json').workPackages) {
  if (c.workPackages.find((w) => w.id === work.id).status !== work.status) throw new Error('Work package status changed');
}
const commands = ['status', 'freeze', 'sync', 'check', 'sync-final-fixed', 'check-final-fixed'].map((name) => {
  const metaPath = dir + '/' + name + '.metadata.json';
  const meta = json(metaPath);
  if (meta.exitCode !== 0 || meta.error) throw new Error('Metadata command did not pass ' + name);
  for (const raw of meta.raw) if (sha(raw.path) !== raw.sha256) throw new Error('Metadata raw drift');
  return { ...item(metaPath), exitCode: meta.exitCode, raw: meta.raw };
});
const freeze = json(dir + '/freeze.stdout.raw.txt');
if (freeze.result !== 'passed' || freeze.ready !== false || freeze.artifacts.length !== 556) throw new Error('Freeze outcome differs');
const failedCommands = ['sync-final', 'check-final'].map((name) => {
  const metaPath = dir + '/' + name + '.metadata.json';
  const meta = json(metaPath);
  if (meta.exitCode !== 1) throw new Error('Lost wrapper usage rejection');
  for (const raw of meta.raw) if (sha(raw.path) !== raw.sha256) throw new Error('Failure raw drift');
  return { ...item(metaPath), exitCode: 1, scope: 'actual CLI correctly rejected extra wrapper phase argument before inventory;not a business failure', raw: meta.raw };
});
const adapters = ['status', 'sync', 'check', 'sync-final', 'check-final', 'sync-final-fixed', 'check-final-fixed'].map((mode) => item(dir + '/handoff-' + mode + '.adapter.json'));
for (const adapter of adapters) {
  const value = json(adapter.path);
  if (value.sourceSha256 !== prep.sourceInventory.implementation.sha256 || value.calls.some((call) => call.exitCode !== 0 || call.maxBuffer !== 67108864)) throw new Error('Adapter scope failed');
}
const checkOutput = read(dir + '/check-final-fixed.stdout.raw.txt').toString('utf8');
if (!checkOutput.includes(snapshot.sourceDigest) || !checkOutput.includes('845')) throw new Error('Check not bound to snapshot');
const peer = json(dir + '/peer-review.json');
if (peer.disposition !== 'no_new_actionable_issue_bounded_registration') throw new Error('Registration peer issue pending');
const currentRefs = ['docs/protocol-freeze/manifest.json', 'docs/progress/current.json', 'docs/progress/SESSION_LOG.md', 'docs/progress/MILESTONES.md', 'docs/progress/NEXT_TASK.md', 'docs/progress/source-snapshot.json'].map(item);
const closing = {
  at: new Date().toISOString(), sourceChanges, modifiedExisting: sourceChanges.filter((p) => oldMap.has(p)).length,
  added: sourceChanges.filter((p) => !oldMap.has(p)).length, unchangedExisting: 831,
  acceptedSources: 13, registryPatched: 6, registryNewRegistrations: 7, preservedObjectsAndLf: 543,
  totalRegistry: 556, beforeSourceCount: 839, afterSourceCount: 845, sourceDigest: snapshot.sourceDigest,
  originalClosuresAnd027Unchanged: true, allPriorWorkPackageStatusesUnchanged: true,
  allDomainFullModelAndProfessionalStatusesUnchanged: true, openItemsUnchanged: true,
  handoffSourceUnchanged: true, packageUnchanged: true, metadataCommands: '6 exit0 including final-fixed sync/check;2wrapper-extra-argument usage rejections exit1 retained;freeze ready=false',
  projectBusinessExecutions: 0, fullProtocolFrozen: false, fundsEnabled: false, milestoneCompleted: false,
};
write('closing-verification.json', closing);
const files = fs.readdirSync(__dirname).filter((name) => fs.statSync(path.join(__dirname, name)).isFile()).map((name) => item(dir + '/' + name));
const closure = {
  at: new Date().toISOString(), batch: registration.batch, dispatch: 'MANAGER-WALLET-017',
  stage: 'reviewed_candidate_registered_handoff_consistency_passed_no_business_execution',
  candidate: '0.69.0', artifacts: 556, softwareVersion: '0.0.1',
  acceptedSources: prep.pending, fixedInputs: prep.fixedInputs, registration: item(dir + '/registration.json'),
  sourceSnapshot: { count: 845, digest: snapshot.sourceDigest, sourceChanges }, currentRefs,
  metadataCommands: commands, metadataWrapperFailures: failedCommands, handoffAdapters: adapters, closing: item(dir + '/closing-verification.json'),
  peerReview: item(dir + '/peer-review.json'), toolingHistory: item(dir + '/tooling-history.json'),
  ownFiles: files,
  historicEvidenceCredit: '026author limited race/015source+selector;014domain/integration/bundles exact historical versions;0168PASS retained test snapshot plus onlyfirst expanded1PASS,same production,not9tests;027needs_changes preserved;028source correction only,projectExecutions0',
  nextActualCoreDependency: item(dir + '/next-core-dependencies.json'),
  runtimeBoundary: 'Current source remains chain uninitialized/ready503;M1.03/M2.01/M2.02 planned;local journal/Pebble/signed account validation not chain consensus or finality',
  noBusinessSourceOrTestsChangedIn017: true, projectBusinessExecutions: 0,
  notRun: ['TS/oldJS/Go/C/Hermes business checks or bundles', 'remoteCI', 'API/model/credentials/config reads', 'ADB/APK/Android/nativeCAS/real lifecycle', 'authentication/original015/F001 execution', 'funds/sign/submit/final receipt'],
  F001: 'open', original015Retried: false, professional: 'not_run', fullProtocolFrozen: false,
  fundsEnabled: false, milestoneCompleted: false, commitCreated: false, tagCreated: false, pushedOrPublished: false,
};
write('closure.json', closure);
write('handoff.json', {
  batch: registration.batch, dispatch: 'MANAGER-WALLET-017', closure: item(dir + '/closure.json'),
  status: closure.stage, candidate: '0.69.0', artifacts: 556, sourceCount: 845, sourceDigest: snapshot.sourceDigest,
  registration: '6patch+7newregistration;543preserved;13reviewed paths+manifest',
  checks: 'registry passed/readyfalse;actual unmodified handoff module sync/check passed through metadata Git inventory64MiB adapter',
  original027: 'needs_changes preserved', fixed028: 'source_correction_addressed/source only',
  next: dir + '/next-core-dependencies.json',
  softwareVersion: '0.0.1', milestoneCompleted: false, fundsEnabled: false,
});
console.log(JSON.stringify({ candidate: '0.69.0', artifacts: 556, sourceCount: 845, sourceDigest: snapshot.sourceDigest,
  registration: '6patch+7new/543preserved', sourceChanges: 14, projectBusinessExecutions: 0, handoff: 'passed', freezeReady: false }));
