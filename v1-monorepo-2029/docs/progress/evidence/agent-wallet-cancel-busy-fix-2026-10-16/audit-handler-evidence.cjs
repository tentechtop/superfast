const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '../../../..');
const sha = (filename) => crypto.createHash('sha256').update(fs.readFileSync(filename)).digest('hex');
const read = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, name), 'utf8'));
const before = read('handlers-before.metadata.json');
const firstAfter = read('handlers-after.metadata.json');
const final = read('handlers-after-final.metadata.json');
const checks = [];
function check(name, filename, expected) {
  const actual = sha(filename);
  checks.push({ name, path: path.relative(root, filename).split(path.sep).join('/'), expected, actual, matches: actual === expected });
}
check('Exact test used by single before run was retained before later test edits', path.join(__dirname, 'cancel-busy.before-effect-setup-test.cjs.snapshot'), before.test.sha256);
check('Exact producer used by single before run', path.join(__dirname, 'run-handler-tests.before.cjs.snapshot'), before.producer.sha256);
check('Exact test used by first after 5/6 failure', path.join(__dirname, 'cancel-busy.after-first.test.cjs.snapshot'), firstAfter.test.sha256);
check('Exact unchanged producer also used by first after', path.join(__dirname, 'run-handler-tests.before.cjs.snapshot'), firstAfter.producer.sha256);
const firstAssociation = firstAfter.artifacts.find((entry) => entry.path.endsWith('/input-association.json'));
const firstInputs = JSON.parse(fs.readFileSync(path.join(root, firstAssociation.path), 'utf8')).inputs;
check('First after actual panel source before reentry repair', path.join(__dirname, 'AiChatPanel.after-first.tsx.snapshot'), firstInputs.find((entry) => entry.path.endsWith('/AiChatPanel.tsx')).sha256);
check('First after actual helper source before reentry repair', path.join(__dirname, 'agentWork.after-first.ts.snapshot'), firstInputs.find((entry) => entry.path.endsWith('/agentWork.ts')).sha256);
for (const entry of final.sourceSnapshots) check('Final exact source snapshot', path.join(__dirname, entry.path), entry.sha256);
for (const metadata of [before, firstAfter, final]) {
  for (const raw of metadata.raw) check('Immutable raw output', path.join(__dirname, raw.file), raw.sha256);
  for (const artifact of metadata.artifacts) check('Immutable compiled/extracted artifact', path.join(root, artifact.path), artifact.sha256);
}
const result = {
  scope: 'Hash-only audit; no test/compile/handler/native/model execution',
  allMatch: checks.every((entry) => entry.matches), checks,
  coverage: {
    before: 'One bounded test, four rows. PASS means fixed old source reproduced the busy bug; not a fix or component test.',
    firstAfter: 'Five of six assertions passed; same-ref effect reentry failed. The old late-finally item only observed the outer notification window and is not credited as proving actual delayed finally.',
    final: 'Eight tests passed: real extracted action/changeWork/settings/read handlers, public cancel/reload, busy expression and effect callbacks. Final write race additionally checks the still-true work flag and absent finish before lifecycle reentry, then records actual stale finish returning false with new owner active. Settings/read cases await real old controlled promise completion.',
    limits: 'Refs/setState, AppState/listeners and persistence promises are public fixtures. No React render, actual platform lifecycle, native CAS/config access, Android, model/API, funds, authentication/original015/F001, Go/C or old suites. Late-setter assertions cover only the instrumented busy/data/status setters.',
  },
};
fs.writeFileSync(path.join(__dirname, 'handler-evidence-audit.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
process.stdout.write(JSON.stringify({ allMatch: result.allMatch, checks: checks.length }) + '\n');
if (!result.allMatch) process.exitCode = 1;
