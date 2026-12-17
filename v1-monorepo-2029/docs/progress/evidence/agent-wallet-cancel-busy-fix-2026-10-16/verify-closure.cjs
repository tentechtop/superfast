const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const babel = require('@babel/core');
const root = path.resolve(__dirname, '../../../..');
const dir = path.relative(root, __dirname).replaceAll('\\', '/');
const hash = (p) => crypto.createHash('sha256').update(fs.readFileSync(path.join(root, p))).digest('hex');
const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const closure = read(dir + '/closure.json');
const records = [...closure.sources, closure.original014Closure, ...closure.original027Review,
  ...closure.finalChecks, ...closure.bundleArtifacts, ...closure.evidenceFiles,
  closure.pendingRegistration, ...closure.sourceMapBindings.flatMap((p) => p.matched)];
const mismatches = records.filter((r) => hash(r.path) !== r.sha256);
const handoff = read(dir + '/handoff.json');
if (hash(handoff.closure.path) !== handoff.closure.sha256) throw new Error('Handoff closure mismatch');
function fence(source) {
  source = source.replaceAll('\r\n', '\n');
  const ast = babel.parseSync(source, { filename: 'agentWork.ts', babelrc: false, configFile: false, parserOpts: { plugins: ['typescript'] } });
  const fn = ast.program.body.find((n) => n.type === 'ExportNamedDeclaration' && n.declaration?.id?.name === 'createAgentWorkWriteFence').declaration;
  return source.slice(fn.start, fn.end);
}
const fenceUnchanged = fence(fs.readFileSync(path.join(__dirname, 'agentWork.ts.before'), 'utf8')) ===
  fence(fs.readFileSync(path.join(root, 'packages/wallet-ui/src/agentWork.ts'), 'utf8'));
const manifestUnchanged = hash('docs/protocol-freeze/manifest.json') === hash(dir + '/manifest-before.json');
const snapshotUnchanged = hash('docs/progress/source-snapshot.json') === hash(dir + '/source-snapshot-before.json');
const current = read('docs/progress/current.json');
const log = fs.readFileSync(path.join(root, 'docs/progress/SESSION_LOG.md'), 'utf8');
const peer = read(dir + '/peer-review.json');
const sourceReviewExact = peer.sources.every((r) => hash(r.path) === r.sha256);
const oldAudit = read(dir + '/handler-evidence-audit.json');
const followupAudit = read(dir + '/handler-followup-final-audit.json');
const result = {
  at: new Date().toISOString(), scope: 'Hash/source-identity and closing-state checks only; no business/compile/native/device execution',
  recordedRefs: records.length, mismatches, nativeCasFenceFunctionUnchanged: fenceUnchanged,
  manifestUnchanged, snapshotUnchanged, sourceReviewExact,
  currentResumeMatches: current.session.lastLogEntry === closure.batch && current.collaboration.coordinatorBatch.fixedReview === 'independent pending',
  logSaved: log.includes('## 2026-10-16 · ' + closure.batch),
  oldHandlerAudit: oldAudit.allMatch, followupAudit: followupAudit.allMatch,
  independentReview: 'pending', sourceMapBindings: 14,
  handoffSyncCheck: 'deferred per016;known014stale generated-view failure retained', fundsEnabled: false, milestoneCompleted: false,
};
const passed = mismatches.length === 0 && fenceUnchanged && manifestUnchanged && snapshotUnchanged && sourceReviewExact &&
  result.currentResumeMatches && result.logSaved && result.oldHandlerAudit && result.followupAudit;
fs.writeFileSync(path.join(__dirname, 'closing-verification.json'), JSON.stringify({ ...result, passed }, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ recordedRefs: records.length, mismatches: mismatches.length, fenceUnchanged, passed, registration: 'pending' }));
if (!passed) process.exitCode = 1;
