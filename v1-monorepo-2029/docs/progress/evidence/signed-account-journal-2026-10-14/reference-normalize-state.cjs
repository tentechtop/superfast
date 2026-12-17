const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = 'F:/workSpace2029/superfast';
const evidence = path.join(root, 'docs/progress/evidence/signed-account-journal-2026-10-14');
const corpusPath = path.join(root, 'tests/vectors/transactions/signed-journal-v0.1.json');
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const bind = file => { const bytes = fs.readFileSync(file); return { path: file, bytes: bytes.length, sha256: sha(bytes) }; };
const reportPath = path.join(evidence, 'reference-affected-normalization.json');
if (fs.existsSync(reportPath)) throw new Error('Exclusive correction already exists');
const before = fs.readFileSync(corpusPath);
if (sha(before) !== 'edd1a4d5383f1bd2480ab1b6ced54b2f96d8c3c2e9a80f98f94455295048d0d4') throw new Error('Unexpected original corpus');
const original = JSON.parse(before);
const corrected = JSON.parse(before);
const row = corrected.bootstrapCases.find(row => row.id === 'same-state-different-order');
if (!row) throw new Error('Affected public row missing');
const prior = structuredClone(row.initialState.accounts);
row.initialState.accounts.sort((left, right) => left.addressHex.localeCompare(right.addressHex, 'en'));
const rollback = structuredClone(corrected);
rollback.bootstrapCases.find(row => row.id === 'same-state-different-order').initialState.accounts = prior;
if (JSON.stringify(rollback) !== JSON.stringify(original)) throw new Error('Unexpected correction outside public sorted state view');
const after = Buffer.from(JSON.stringify(corrected, null, 2) + '\n');
fs.writeFileSync(corpusPath, after);
fs.writeFileSync(path.join(evidence, 'reference-corrected-corpus.json.snapshot'), after, { flag: 'wx' });
fs.copyFileSync(path.join(root, 'tests/vectors/transactions/signed_journal_reference.py'), path.join(evidence, 'reference-corrected-source.py.snapshot'), fs.constants.COPYFILE_EXCL);
const report = {
  format: 'superfast.f3.signed-journal-reference-affected-normalization.v1',
  atUtc: new Date().toISOString(),
  reason: 'Pre-suite static inspection: StateView must be address-sorted even when the equivalent bootstrap input is reversed.',
  affectedPath: 'bootstrapCases[same-state-different-order].initialState.accounts',
  change: 'Only the two complete public account records in this state view were reordered by address; the caller initial input intentionally remains reversed.',
  originalCorpus: { path: corpusPath, bytes: before.length, sha256: sha(before) },
  currentCorpus: bind(corpusPath),
  originalSourceSnapshot: bind(path.join(evidence, 'reference-source.py.snapshot')),
  correctedSource: bind(path.join(root, 'tests/vectors/transactions/signed_journal_reference.py')),
  originalGenerationReportPreserved: true,
  originalStreamsPreserved: true,
  otherParsedFactsDeepEqual: true,
  envelopesProofIDsSignaturesBootstrapDomainsFrameBytesAndTransitionFactsChanged: false,
  pythonOrGoExecutedAgain: false,
  correctionHelper: bind(__filename)
};
fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
process.stdout.write(JSON.stringify({ status: 'corrected-affected-sorted-view-only', corpusSha256: report.currentCorpus.sha256 }) + '\n');
