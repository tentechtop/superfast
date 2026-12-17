const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const crypto = require('node:crypto');
const root = process.cwd();
const dir = path.join(root, 'docs/progress/evidence/native-signature-provider-2026-10-13');
const exe = 'C:/Users/hcg/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe';
const argv = ['-B', 'tests/vectors/wallet/native_signature_provider_reference.py',
  '--library-root', '.build/f2-core-py-ecc', '--generate', '--output', path.join(dir, 'reference-generate.json')];
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const bind = file => { const bytes = fs.readFileSync(file); return {path:file, bytes:bytes.length, sha256:sha(bytes)}; };
const sources = ['tests/vectors/wallet/native_signature_provider_reference.py',
  'docs/protocol-freeze/native-signature-provider-candidate.md',
  'tests/vectors/transactions/signed-account-execution-v0.1.json',
  'tests/vectors/transactions/account_proof_reference.py'].map(file=>path.join(root,file));
const before = sources.map(bind);
const startedAt = new Date().toISOString();
const run = cp.spawnSync(exe, argv, {cwd:root, windowsHide:true, timeout:180000, maxBuffer:32*1024*1024});
const endedAt = new Date().toISOString();
const stdout = run.stdout || Buffer.alloc(0), stderr = run.stderr || Buffer.alloc(0);
fs.writeFileSync(path.join(dir, 'reference-generate.stdout.raw'), stdout, {flag:'wx'});
fs.writeFileSync(path.join(dir, 'reference-generate.stderr.raw'), stderr, {flag:'wx'});
const after = sources.map(bind);
const report = {format:'superfast.f8.native-signature-provider-reference-command.v1', executable:exe,
  args:argv, cwd:root, startedAt, endedAt, actualExitCode:run.status, signal:run.signal,
  error:run.error ? String(run.error) : null, stdoutBytes:stdout.length, stdoutSha256:sha(stdout),
  stderrBytes:stderr.length, stderrSha256:sha(stderr), sourceBindingsBefore:before, sourceBindingsAfter:after,
  sourceStable:JSON.stringify(before)===JSON.stringify(after), runnerBinding:bind(__filename)};
fs.writeFileSync(path.join(dir, 'reference-generate-command.json'), JSON.stringify(report,null,2)+'\n', {flag:'wx'});
process.stdout.write(stdout);
process.stderr.write(stderr);
process.stdout.write(JSON.stringify({actualExitCode:run.status, sourceStable:report.sourceStable})+'\n');
process.exit(run.status===0 && report.sourceStable ? 0 : 1);
