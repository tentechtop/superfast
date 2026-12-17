const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const parent = path.join(root, 'tmp');
fs.mkdirSync(parent, { recursive: true });
const fixture = fs.mkdtempSync(path.join(parent, 'superfast-runtime-'));
fs.writeFileSync(path.join(fixture, 'fixture-owner'), 'superfast-runtime-v1');
let input = JSON.stringify({ password: crypto.randomBytes(32).toString('base64'), nextPassword: crypto.randomBytes(32).toString('base64') });
fs.writeFileSync(path.join(fixture, 'fixture-input.json'), input, { mode: 0o600, flag: 'wx' });
const report = { result: 'RUNNING', phases: [], fixtureRemoved: false, guiInteractionTested: false };
async function launch(phase) {
  const output = path.join(fixture, 'public-result.json');
  if (fs.existsSync(output)) fs.unlinkSync(output);
  const env = { ...process.env, SUPERFAST_RUNTIME_FIXTURE: fixture, SUPERFAST_RUNTIME_PHASE: phase };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(path.join(root, 'node_modules/electron/dist/electron.exe'), [path.join(__dirname, 'superfast-runtime-smoke.cjs')], { cwd: root, env, windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] });
  child.stdin.end();
  const timer = setTimeout(() => child.kill(), 140000);
  const exitCode = await new Promise(resolve => { child.once('exit', resolve); child.once('error', () => resolve(-1)); });
  clearTimeout(timer);
  const result = fs.existsSync(output) ? JSON.parse(fs.readFileSync(output)) : { result: 'FAIL', failedStage: 'Process ended without a report' };
  delete result.fixtureDirectory;
  report.phases.push({ phase, exitCode, ...result });
  assert.equal(exitCode, 0);
  assert.equal(result.result, 'PASS');
}
(async () => {
  try { await launch('create'); await launch('restore'); report.result = 'PASS'; }
  catch { report.result = 'FAIL'; process.exitCode = 1; }
  finally {
    input = '';
    assert(fixture.startsWith(parent + path.sep + 'superfast-runtime-'));
    fs.rmSync(fixture, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    report.fixtureRemoved = !fs.existsSync(fixture);
    fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
    fs.writeFileSync(path.join(root, 'docs/superfast-runtime-verification.json'), JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify(report, null, 2));
  }
})();
