const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const crypto = require('node:crypto');
const root = path.resolve(__dirname,'../../../..');
const h = b=>crypto.createHash('sha256').update(b).digest('hex');
const latest = JSON.parse(fs.readFileSync(path.join(__dirname,'latest-validation.json')));
const execution = JSON.parse(fs.readFileSync(path.join(root,latest.validation)));
const artifacts = JSON.parse(fs.readFileSync(path.join(root,latest.artifacts)));
const result = name=>fs.readFileSync(path.join(root,execution.results.find(r=>r.name===name).stdout),'utf8');
const count = text=>({topLevel:(text.match(/^--- PASS:/gm)||[]).length,includingSubtests:(text.match(/^\s*--- PASS:/gm)||[]).length,failed:(text.match(/^\s*--- FAIL:/gm)||[]).length});
const protectedPaths = [
  'native/node-storage','superfas-node/internal/runtime','superfas-node/internal/api',
  'superfas-node/internal/protocol/accountledger','superfas-node/internal/protocol/accountjournal',
  'tests/protocol/account-execution-candidate','tests/protocol/account-signed-journal-candidate',
  'superfas-node/cmd/superfast-node/main.go','superfas-node/go.mod',
  'F:/workSpace2029/sol/solana_golang/cmd/posnode/main.go',
  'F:/workSpace2029/sol/solana_golang/internal/posnode/main.go',
  'F:/workSpace2029/sol/solana_golang/LICENSE'
];
function files(p) {const full=path.isAbsolute(p)?p:path.join(root,p);return fs.statSync(full).isDirectory()?fs.readdirSync(full).sort().flatMap(n=>files(path.join(full,n))):[full];}
function manifest(paths) {return paths.flatMap(files).sort().map(full=>{const b=fs.readFileSync(full);const rel=path.relative(root,full).replaceAll('\\','/');return {path:rel.startsWith('../')?full.replaceAll('\\','/'):rel,bytes:b.length,rawSha256:h(b)};});}
const own = ['native/node-runtime','docs/progress/collaboration/node-infra/verify.cjs','docs/progress/collaboration/node-infra/process_test.py'];
fs.writeFileSync(path.join(__dirname,'source-manifest.json'),JSON.stringify({at:new Date().toISOString(),own:manifest(own),readOnlyDependenciesAndReferences:manifest(protectedPaths),artifacts:artifacts.binaries},null,2)+'\n');
const boot=count(result('linux-boot-consumer')),host=count(result('linux-host-consumer'));
const cli=JSON.parse(result('linux-cli-process-recovery'));
const validation={schemaVersion:1,batch:'NODE-INFRA-BOOT-RECOVERY-20261015',result:'passed_scoped_linux_execution',execution:latest.validation,artifacts:latest.artifacts,commands:execution.results.length,
  allCommandExitsZero:execution.results.every(r=>r.exitCode===0),boot,host,cli:{result:cli.result,actualProcesses:cli.events.length,bootSequences:cli.events.map(e=>e.storage.bootSequence),recovery:cli.events.map(e=>e.storage.recovery),coverage:cli.coverage},
  environment:execution.env,linux:result('linux-environment').trim(),
  oldSameVersionSuites:'not_repeated',race:'not_run; host CGO_ENABLED=0 and WSL has no Go/C compiler, no toolchain installed',
  android:'not_run_by_node_role',windows:'cancelled_by_user; no Windows executable built or packaged',
  physicalPowerLoss:'not_run',diskFaults:'not_run; write-result error handling tested by private injected IO only',
  independentEngineeringReview:'pending',professionalReview:'not_run',rootCheckAndCI:'pending_coordinator_integration',
  preliminarySetup:'One preliminary Copy-Item and Python invocation incorrectly used root-relative paths from the module directory; both failed before touching files. go mod tidy completed in the intended module. Corrected python invocation generated the vector, formatting and vet completed. Preliminary host-target vet is not counted as Linux behavior evidence.',
  fullProtocolFrozen:false,milestoneCompleted:false,productionFundingEnabled:false};
fs.writeFileSync(path.join(__dirname,'validation.json'),JSON.stringify(validation,null,2)+'\n');
const run=cp.spawnSync('node',['scripts/handoff.mjs','check'],{cwd:root,encoding:'utf8'});
fs.writeFileSync(path.join(__dirname,'closing-handoff-check.stdout.raw'),run.stdout||'');
fs.writeFileSync(path.join(__dirname,'closing-handoff-check.stderr.raw'),run.stderr||'');
fs.writeFileSync(path.join(__dirname,'closing-handoff-check.json'),JSON.stringify({command:'node scripts/handoff.mjs check',exitCode:run.status,globalSyncPerformed:false,note:'Read-only observation. New candidate source drift is expected; only the wallet integration owner may sync global state.'},null,2)+'\n');
const status=JSON.parse(fs.readFileSync(path.join(__dirname,'status.json')));
Object.assign(status,{stage:'ready_for_review',updatedAt:new Date().toISOString(),validation:'docs/progress/collaboration/node-infra/validation.json',sourceManifest:'docs/progress/collaboration/node-infra/source-manifest.json',delivery:'docs/progress/collaboration/node-infra/handoff.md',result:{boot,host,actualCLIProcesses:cli.events.length,productionEntryChanged:false,readiness503:true},
  sharedFileChangeRequests:[
    {paths:['package.json','scripts/check.mjs','.github/workflows/foundation.yml'],request:'After source review, add a named Linux-only node-infra check/CI job for native/node-runtime: go vet ./..., go test ./..., go build ./cmd/superfast-node-infra, and the isolated process recovery script. Linux CI supplies actual compiler/race support; do not turn Windows delivery back on.'},
    {paths:['docs/progress/current.json','docs/progress/SESSION_LOG.md','docs/progress/source-snapshot.json','docs/progress/NEXT_TASK.md','docs/progress/MILESTONES.md'],request:'Record this limited startup/recovery candidate and actual Linux evidence, then perform coordinator-owned handoff sync/check. Keep M0.04/full freeze and stage dependencies unresolved.'}
  ]});
fs.writeFileSync(path.join(__dirname,'status.json'),JSON.stringify(status,null,2)+'\n');
console.log(JSON.stringify({boot,host,commands:validation.commands,cli:validation.cli,closingHandoffExit:run.status},null,2));
