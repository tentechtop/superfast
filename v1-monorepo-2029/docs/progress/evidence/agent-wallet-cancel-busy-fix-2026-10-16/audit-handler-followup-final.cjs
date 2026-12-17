const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const babel = require('@babel/core');
const traverse = require('@babel/traverse').default;
const root = path.resolve(__dirname, '../../../..');
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const fileHash = (file) => sha(fs.readFileSync(file));
const read = (file) => JSON.parse(fs.readFileSync(path.join(__dirname, file), 'utf8'));
const previous = read('handlers-after-final.metadata.json');
const followup = read('handlers-followup-final.metadata.json');
const oldText = fs.readFileSync(path.join(__dirname, 'cancel-busy.after-final.test.cjs.snapshot'), 'utf8');
const newText = fs.readFileSync(path.join(__dirname, 'cancel-busy.followup-final.test.cjs.snapshot'), 'utf8');
const name = 'actual action handlers and public cancel release UI busy while preserving the pending CAS fence, then reload same page';
function tests(text) {
  const found = new Map();
  const ast = babel.parseSync(text, { babelrc: false, configFile: false });
  traverse(ast, { CallExpression(nodePath) {
    const node = nodePath.node;
    if (node.callee.type === 'Identifier' && node.callee.name === 'test' && node.arguments[0]?.type === 'StringLiteral')
      found.set(node.arguments[0].value, text.slice(node.start, node.end));
  } });
  return found;
}
const oldCases = tests(oldText), newCases = tests(newText);
const unchanged = [...oldCases].filter(([title]) => title !== name && !title.startsWith('027-Q1')).map(([title, text]) => ({
  title, oldSha256: sha(text), currentSha256: sha(newCases.get(title)), matches: text === newCases.get(title),
}));
const outsideFirstTestUnchanged = oldText.replace(oldCases.get(name), '') === newText.replace(newCases.get(name), '');
const sourceSame = followup.sources.map((source) => {
  const oldSnapshot = previous.sourceSnapshots.find((entry) => entry.path === (source.path.endsWith('/agentWork.ts') ? 'agentWork.after-final.ts.snapshot' : 'AiChatPanel.after-final.tsx.snapshot'));
  return { path: source.path, priorFinalSha256: oldSnapshot.sha256, followupSha256: source.sha256, matches: oldSnapshot.sha256 === source.sha256 };
});
const checked = [];
for (const entry of followup.snapshots) checked.push({ path: entry.path, matches: fileHash(path.join(__dirname, entry.path)) === entry.sha256 });
for (const entry of followup.raw) checked.push({ path: entry.file, matches: fileHash(path.join(__dirname, entry.file)) === entry.sha256 });
for (const entry of followup.artifacts) checked.push({ path: entry.path, matches: fileHash(path.join(root, entry.path)) === entry.sha256 });
const rows = fs.readFileSync(path.join(__dirname, 'handlers-followup-final.stdout.raw.txt'), 'utf8').split(/\r?\n/).filter((line) => line.startsWith('{"handler"')).map((line) => JSON.parse(line));
const allMatch = unchanged.length === 7 && unchanged.every((entry) => entry.matches) && outsideFirstTestUnchanged
  && sourceSame.every((entry) => entry.matches) && checked.every((entry) => entry.matches)
  && rows.length === 4 && rows.every((row) => row.followupExpected === 23 && row.followupRevision === 24)
  && followup.exitCode === 0;
const result = {
  scope: 'Independent hash/AST/text audit only, no test/compile/handler execution', allMatch,
  outsideUpdatedFirstTestBytesUnchanged: outsideFirstTestUnchanged,
  unchangedOtherSeven: unchanged, productionSameAsPriorEightPass: sourceSame, checked,
  observedFollowupRows: rows,
  immutablePriorAudit: { file: 'handler-evidence-audit.json', sha256: fileHash(path.join(__dirname, 'handler-evidence-audit.json')) },
  credit: 'Original fixed test snapshot had eight passing tests. Current test changes only the first case and passed in a one-test filtered run. Other seven were not rerun. Two production files are identical in both runs; controlled promises are not native CAS or React/Android execution.',
};
fs.writeFileSync(path.join(__dirname, 'handler-followup-final-audit.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
process.stdout.write(JSON.stringify({ allMatch, unchangedOtherSeven: unchanged.length, followupRows: rows.length }) + '\n');
if (!allMatch) process.exitCode = 1;
