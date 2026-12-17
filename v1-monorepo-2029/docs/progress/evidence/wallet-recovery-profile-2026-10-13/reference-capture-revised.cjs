/** Reproducible command/raw capture; inputs are fixed public recovery fixtures. */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const dir = 'docs/progress/evidence/wallet-recovery-profile-2026-10-13';
const python = 'C:/Users/hcg/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe';
const script = 'tests/vectors/wallet/wallet_recovery_reference.py';
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const own = [script, 'docs/protocol-freeze/wallet-recovery-profile-candidate.md', 'tests/vectors/wallet/official-bip39-english-v0.1.json', 'tests/protocol/wallet-recovery-candidate/english.txt', 'tests/vectors/transactions/account_proof_reference.py'];
const bindings = own.map(path => ({path,rawSha256:hash(fs.readFileSync(path)),bytes:fs.statSync(path).size}));
for (const [mode, extra] of [['generate', ['--generate']], ['verify', []]]) {
  const startedAt = new Date().toISOString();
  const args = ['-B',script,...extra];
  const processResult = spawnSync(python,args,{cwd:process.cwd(),encoding:null,windowsHide:true,timeout:120000,maxBuffer:2000000});
  const report = {format:'superfast.f8.wallet-recovery-reference-command.v1',mode,command:[python,...args],startedAt,finishedAt:new Date().toISOString(),actualExitCode:processResult.status,error:processResult.error?.message??null,sourceBindings:bindings,helper:{path:__filename,rawSha256:hash(fs.readFileSync(__filename))}};
  for(const stream of ['stdout','stderr']){const raw=processResult[stream]??Buffer.alloc(0);const path=`${dir}/reference-revised-${mode}.${stream}.raw`;fs.writeFileSync(path,raw,{flag:'wx'});report[stream]={path,bytes:raw.length,rawSha256:hash(raw)};}
  try { report.result=JSON.parse(processResult.stdout?.toString()??''); } catch { report.result=null; }
  report.sourceStable=bindings.every(binding=>hash(fs.readFileSync(binding.path))===binding.rawSha256);
  fs.writeFileSync(`${dir}/reference-revised-${mode}.json`,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify({mode,actualExitCode:report.actualExitCode,result:report.result?.result,counts:report.result?.counts,sourceStable:report.sourceStable}));
  assert.equal(processResult.error,undefined);
  assert.equal(processResult.status,0);
  assert.equal(report.result?.result,'passed');
  assert(report.sourceStable);
}
