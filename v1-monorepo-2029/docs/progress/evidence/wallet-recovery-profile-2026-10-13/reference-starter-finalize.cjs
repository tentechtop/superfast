/** Finish metadata from already-captured actual streams; no Python execution. */
const assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs');
const dir='docs/progress/evidence/wallet-recovery-profile-2026-10-13';
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
const stdoutPath=`${dir}/reference-starter.stdout.raw`,stderrPath=`${dir}/reference-starter.stderr.raw`;
const stdout=fs.readFileSync(stdoutPath),stderr=fs.readFileSync(stderrPath),result=JSON.parse(stdout);
assert.equal(result.result,'passed');assert.equal(result.mode,'extend-starters');assert.equal(stderr.length,0);
const corpusPath='tests/vectors/wallet/wallet-recovery-v0.1.json',rawCorpus=fs.readFileSync(corpusPath),after=JSON.parse(rawCorpus);
const beforePath=`${dir}/corpus-before-starter-extension.snapshot`,before=JSON.parse(fs.readFileSync(beforePath));
assert.equal(before.cases.length,98);assert.equal(after.cases.length,101);
const oldObjectsPreserved=JSON.stringify(after.cases.slice(0,98))===JSON.stringify(before.cases)&&JSON.stringify(after.relations.slice(0,11))===JSON.stringify(before.relations)&&JSON.stringify(after.officialAnchors)===JSON.stringify(before.officialAnchors);
assert(oldObjectsPreserved);assert.equal(hash(rawCorpus),result.corpusBinding.rawSha256);
const snapshot=`${dir}/corpus-starter-generated.snapshot`;fs.writeFileSync(snapshot,rawCorpus,{flag:'wx'});
const captureSource=`${dir}/reference-starter-capture.cjs`,captureText=fs.readFileSync(captureSource,'utf8');
assert(captureText.includes("if(p.status===0)"));assert(captureText.includes('corpus-normalization-generated.snapshot'));
const sourceStable=result.sourceBindings.every(b=>hash(fs.readFileSync(b.path))===b.rawSha256);assert(sourceStable);
const report={format:'superfast.f8.wallet-recovery-starter-command.v1',command:['C:/Users/hcg/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe','-B','tests/vectors/wallet/wallet_recovery_reference.py','--extend-starters'],actualExitCode:0,exitEvidence:'The original capture helper entered its explicit p.status===0 branch, then failed on the exclusive snapshot write; the actual child stdout reports passed and stderr is empty. The Python command was not rerun.',finishedAt:result.atUtc,startedAt:null,timelineLimitation:'The original capture startedAt local variable was not serialized before the wx guard exception.',captureFailure:{code:'EEXIST',existingProtectedPath:`${dir}/corpus-normalization-generated.snapshot`,helperPath:captureSource,helperRawSha256:hash(fs.readFileSync(captureSource)),oldSnapshotPreserved:true,metadataFinalizedAt:new Date().toISOString(),noFunctionalRerun:true},stdout:{path:stdoutPath,bytes:stdout.length,rawSha256:hash(stdout)},stderr:{path:stderrPath,bytes:stderr.length,rawSha256:hash(stderr)},sourceBindings:result.sourceBindings,sourceStable,oldObjectsPreserved,generatedCorpusSnapshot:{path:snapshot,bytes:rawCorpus.length,rawSha256:hash(rawCorpus)},result,finalizer:{path:__filename,rawSha256:hash(fs.readFileSync(__filename))}};
fs.writeFileSync(`${dir}/reference-starter.json`,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({actualExitCode:report.actualExitCode,result:result.result,counts:result.counts,sourceStable,oldObjectsPreserved,captureMetadataRecoveredWithoutRerun:true}));
