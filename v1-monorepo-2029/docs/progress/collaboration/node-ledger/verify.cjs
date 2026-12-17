const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), assert = require('node:assert/strict'), { spawnSync } = require('node:child_process');
const root = process.cwd(), dir = 'docs/progress/collaboration/node-ledger', own = '.build/collaboration/node-ledger';
const hash = b => crypto.createHash('sha256').update(b).digest('hex');
const lf = p => hash(fs.readFileSync(p, 'utf8').replace(/\r\n?/g, '\n'));
fs.mkdirSync(own, { recursive: true });
const sources = [
  'superfas-node/internal/protocol/accountledger/store.go',
  'superfas-node/internal/protocol/accountledger/store_test.go',
  'superfas-node/internal/protocol/accountledger/vectors_test.go',
  'superfas-node/internal/protocol/accountledger/README.md',
  'tests/vectors/transactions/account-ledger-v0.1.json',
  'tests/vectors/transactions/account_ledger_reference.py',
  'docs/protocol-freeze/account-ledger-candidate.md',
];
const dependencies = [
  'superfas-node/go.mod', 'superfas-node/internal/protocol/accountplan/plan.go',
  'superfas-node/internal/protocol/accountwire/wire.go', 'superfas-node/internal/protocol/keyidentity/identity.go',
  'tests/vectors/transactions/account_plan_reference.py', 'docs/collaboration-plan.md',
];
const bindings = sources.map(p => ({ path: p, sha256LF: lf(p), rawSha256: hash(fs.readFileSync(p)), bytes: fs.statSync(p).size }));
const r = { format: 'superfast.f3.account-ledger-validation.v1', startedAt: new Date().toISOString(), result: 'failed', scope: 'Only new isolated accountledger store/consumer tests/vectors; production entry, shared packages, dependencies and global state unchanged by this batch.', sourceBindings: bindings, dependencyBindings: dependencies.map(p => ({ path: p, sha256LF: lf(p) })), commands: [] };
function run(id, executable, args, cwd = root, env = {}, expected = [0]) {
  const startedAt = new Date().toISOString();
  const p = spawnSync(executable, args, { cwd, env: { ...process.env, ...env }, windowsHide: true, encoding: null, timeout: 90000, maxBuffer: 9000000 });
  const c = { id, command: [executable, ...args], cwd, explicitEnvironment: env, startedAt, finishedAt: new Date().toISOString(), actualExitCode: p.status, signal: p.signal, error: p.error?.message ?? null, expectedExitCodes: expected };
  for (const key of ['stdout','stderr']) { const b = p[key] ?? Buffer.alloc(0); const target = `${dir}/validation-${id}.${key}.raw`; fs.writeFileSync(target, b, { flag:'wx' }); c[key] = { path:target,bytes:b.length,rawSha256:hash(b) }; }
  r.commands.push(c); assert(!p.error,id); assert(expected.includes(p.status),`${id}: exit ${p.status}`); return p.stdout.toString();
}
try {
  assert.equal(run('gofmt','F:/DependencyLibrary/golang/bin/gofmt.exe',['-l',...sources.filter(p=>p.endsWith('.go'))]).trim(),'');
  r.goVersion = run('go-version','F:/DependencyLibrary/golang/bin/go.exe',['version']).trim();
  const events = run('go-test','F:/DependencyLibrary/golang/bin/go.exe',['test','-json','-count=1','./internal/protocol/accountledger'],path.join(root,'superfas-node'),{GOTOOLCHAIN:'local'}).trim().split(/\r?\n/).map(l=>JSON.parse(l));
  r.goTests = { passed: events.filter(e=>e.Action==='pass'&&e.Test).length, failed: events.filter(e=>e.Action==='fail').length, topLevel: events.filter(e=>e.Action==='pass'&&e.Test&&!e.Test.includes('/')).length, packagePassed: events.some(e=>e.Action==='pass'&&!e.Test) };
  assert(r.goTests.packagePassed&&r.goTests.failed===0);
  run('go-vet','F:/DependencyLibrary/golang/bin/go.exe',['vet','./internal/protocol/accountledger'],path.join(root,'superfas-node'),{GOTOOLCHAIN:'local'});
  r.python = JSON.parse(run('python-facts','C:/Users/hcg/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe',['-B','tests/vectors/transactions/account_ledger_reference.py']));
  assert.equal(r.python.stateFacts,43);
  const elf = path.join(root,own,'accountledger-linux-amd64.test');
  run('linux-compile','F:/DependencyLibrary/golang/bin/go.exe',['test','-c','-o',elf,'./internal/protocol/accountledger'],path.join(root,'superfas-node'),{GOTOOLCHAIN:'local',GOOS:'linux',GOARCH:'amd64',CGO_ENABLED:'0'});
  r.linuxBinary = { path:elf,bytes:fs.statSync(elf).size,rawSha256:hash(fs.readFileSync(elf)) };
  const linuxCommand = 'cd /mnt/f/workSpace2029/superfast/superfas-node/internal/protocol/accountledger && /mnt/f/workSpace2029/superfast/.build/collaboration/node-ledger/accountledger-linux-amd64.test -test.v';
  const linuxOutput = run('linux-run','C:/Windows/system32/wsl.exe',['-e','sh','-lc',linuxCommand]);
  assert(linuxOutput.trim().endsWith('PASS'));
  r.linuxTests = { passed: (linuxOutput.match(/--- PASS:/g) ?? []).length, failed: (linuxOutput.match(/--- FAIL:/g) ?? []).length };
  run('race-prerequisites','C:/Windows/system32/wsl.exe',['-e','sh','-lc','command -v go; command -v gcc; uname -m']);
  r.race = { result:'not_run',reason:'Host CGO is disabled/no gcc; WSL has neither Go nor C compiler. Ordinary concurrency tests actually executed on Windows and Linux; no race detector claim or toolchain installation.' };
  run('handoff-status',process.execPath,['scripts/handoff.mjs','status']);
  run('handoff-check',process.execPath,['scripts/handoff.mjs','check'],root,{},[0,1]);
  r.sourceStable = bindings.every(s=>lf(s.path)===s.sha256LF); assert(r.sourceStable);
  r.result='passed';r.actualExitCode=0;
} catch(e) { r.error=e.stack;r.actualExitCode=1; }
r.finishedAt=new Date().toISOString();
fs.writeFileSync(`${dir}/validation.json`,JSON.stringify(r,null,2)+'\n',{flag:'wx'});
fs.writeFileSync(`${dir}/source-manifest.json`,JSON.stringify({format:'superfast.f3.account-ledger-source-manifest.v1',sources:bindings,readonlyDependencies:r.dependencyBindings},null,2)+'\n',{flag:'wx'});
fs.copyFileSync(__filename,`${dir}/verify.cjs`,fs.constants.COPYFILE_EXCL);
console.log(JSON.stringify({result:r.result,tests:r.goTests,linux:r.linuxTests,python:r.python,race:r.race,commands:r.commands.map(c=>({id:c.id,exit:c.actualExitCode})),sourceStable:r.sourceStable,error:r.error??null}));process.exitCode=r.actualExitCode;
