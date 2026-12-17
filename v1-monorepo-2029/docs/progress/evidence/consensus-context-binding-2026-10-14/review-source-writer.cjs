// Independent static-review recording and raw-binding association only.
// This script does not load implementation code or execute models/tests.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const root = 'F:/workSpace2029/superfast';
const dir = 'docs/progress/evidence/consensus-context-binding-2026-10-14';
const abs = p => path.isAbsolute(p) ? p : path.join(root, p);
const read = p => fs.readFileSync(abs(p));
const json = p => JSON.parse(read(p).toString('utf8'));
const hash = b => crypto.createHash('sha256').update(b).digest('hex');
const binding = p => { const b = read(p); return {path:p,bytes:b.length,rawSha256:hash(b)}; };
const lf = p => hash(read(p).toString('utf8').replace(/\r\n/g, '\n'));
function diff(a,b,p='$') {
  if (Object.is(a,b)) return [];
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return [{path:p,before:a,after:b}];
  const keys = new Set([...Object.keys(a),...Object.keys(b)]);
  return [...keys].flatMap(k=>diff(a[k],b[k],Array.isArray(a)?`${p}[${k}]`:`${p}.${k}`));
}
function checkBinding(b) {
  const actual=binding(b.path);
  if (Object.hasOwn(b,'bytes')) assert.equal(actual.bytes,b.bytes,b.path+' bytes');
  assert.equal(actual.rawSha256,b.rawSha256||b.sha256,b.path+' raw digest');
  return actual;
}
const start=json(dir+'/start.json');
const first=json(dir+'/validation-first.json');
const sourcePaths=[...start.revisedPaths,...first.newPaths];
assert.equal(sourcePaths.length,16);
assert.equal(new Set(sourcePaths).size,16);
const sourceBindings=sourcePaths.map(binding);
const revised=new Set(start.revisedPaths);
const protectedBindings=start.protectedArtifacts.filter(b=>!revised.has(b.path)).map(checkBinding);
assert.equal(protectedBindings.length,342);
const priorRevisionBindings=start.revisedPaths.map((p,i)=>{
  const snapshot=dir+`/prior-revision-${i}.snapshot`;
  const b=binding(snapshot), old=start.protectedArtifacts.find(x=>x.path===p);
  assert.equal(b.rawSha256,old.rawSha256,p+' original snapshot');
  return {sourcePath:p,...b};
});
const certificate=json('docs/protocol-freeze/certificate-validation-contract.json');
const originalCertificate=json(dir+'/prior-revision-7.snapshot');
const certificateParsedDelta=diff(originalCertificate,certificate);
assert.deepEqual(certificateParsedDelta.map(x=>x.path).sort(),['$.dependencyBindings[0].sha256','$.dependencyBindings[1].sha256']);
assert.equal(certificate.version,'0.1.0');
for(const b of certificate.dependencyBindings) assert.equal(lf(b.path),b.sha256,'certificate '+b.path);
const inventory=json('docs/protocol-freeze/encoding-and-identity.inventory.json');
const inventoryParsedDelta=diff(json(dir+'/prior-revision-5.snapshot'),inventory);
assert.deepEqual(inventoryParsedDelta.map(x=>x.path).sort(),['$.openItems[0].detail','$.scope','$.sources[0].sha256','$.sources[2].sha256','$.version'].sort());
assert.equal(inventory.version,'0.1.1');
assert.equal(inventory.openItems.find(x=>x.id==='CI-01').status,'open');
for(const b of inventory.sources) assert.equal(lf(b.path),b.sha256,'inventory '+b.path);
const firstCertificate=json(dir+'/pre-execution-7.snapshot');
const firstInventory=json(dir+'/pre-execution-5.snapshot');
const affectedCertificateDelta=diff(firstCertificate,certificate);
const affectedInventoryDelta=diff(firstInventory,inventory);
assert.deepEqual(affectedCertificateDelta.map(x=>x.path),['$.dependencyBindings[0].sha256']);
assert.deepEqual(affectedInventoryDelta.map(x=>x.path),['$.sources[0].sha256']);
assert.equal(first.result,'failed');
assert.deepEqual(first.commands.map(x=>x.actualExitCode),[0,0,0,1]);
assert.equal(first.commands[3].id,'rebound-certificate-material');
assert.match(read(first.commands[3].stderr.path).toString('utf8'),/caf75fd0101a2189a5667fe57301a152c1f0522ad18acbd099f243cbd0cf414f/);
assert.match(read(first.commands[3].stderr.path).toString('utf8'),/c885b4781567e3021e7ac6246cb1fac45e7460004e7cb94cd785fb0e1ddd0d85/);
const corpus=json('tests/vectors/encoding/context-binding-v0.1.json');
const reference=json(dir+'/reference-generation.json');
assert.deepEqual(reference.counts,{cases:61,completePositiveProjections:5,refusals:56,literalAssertions:8});
assert.equal(corpus.cases.length,61);
assert.equal(corpus.cases.filter(x=>x.expected.ok).length,5);
assert.deepEqual(corpus,json(dir+'/generated-corpus-original.snapshot'));
assert.equal(binding('tests/vectors/encoding/context-binding-v0.1.json').rawSha256,'68e2d108e7e8104a021e99060db146a393137002010e86662757dd29d92c3bed');
reference.bindings.forEach(checkBinding);
const checks=[
  {id:'current-f1-seven-field-origin',finding:'Current state-machine/model v0.1.2 explicitly carry networkID, full LE256 chainID, genesisHash, height, rulesDigest, setDigest and parentHash. The given tuple must eventually originate from authenticated genesis/finalized history; equality here does not establish that origin.'},
  {id:'historical-model-provenance',finding:'Handoff/recovery/catalog/inventory/integration distinguish the current seven-field correction from historical six-field abstract models. No default chainID migration or retrospective encoding/crypto/model coverage upgrade; CI-01 remains open for all message families, authenticated history and concrete composition.'},
  {id:'unchanged-certificate-material',finding:'Parsed certificate delta consists only of F1 digest and the independently observed stale protocol-v1 dependency digest. Material-layout version remains 0.1.0. All BLS suite/DST/point requirements, layouts, policies, case facts, curve-source and other dependencies are unchanged.'},
  {id:'dependency-failure-preserved',finding:'The first root material gate stopped with exit 1 before Go execution. Protocol-v1 is outside the 350 freeze artifacts; its LF digest matches the prebatch 538-entry handoff source observation, but no prebatch raw digest was separately observed. The repair changes only its existing digest in the certificate JSON and inventory; report timestamps do not claim this source-review file existed before the gate.'},
  {id:'whole-context-and-high-chainid',finding:'Whole Go struct equality covers all seven fixed-width fields and all 256 chainID bits. Independently written fixed facts include each context field for each phase, PREPARE-only COMMIT context changes, zero syntax and maximum-u64 values.'},
  {id:'decode-budget-and-completeness',finding:'Input length greater than old MaxBytes=283 invokes the strict old decoder refusal before copying; bounded inputs are owned copies, then old complete fixed-size/domain/format/phase/trailing checks. No prefix acceptance, truncation, fallback or new format.'},
  {id:'commit-error-order-and-link',finding:'COMMIT decode precedes accompanying PREPARE decode, then both contexts must equal expected before old MatchCommit compares exact view/block/PREPARE proposition ID. Decode/expected/link/ID errors return entire zero handles, never partial projections.'},
  {id:'private-immutable-binding',finding:'Successful handles hold only private fixed arrays/value structs and old IDs. Caller inputs are not retained; Snapshot allocates independent raw-byte slices and returns typed arrays/values by copy. Handle copies share immutable private data. Concurrent writes to caller inputs are excluded by contract.'},
  {id:'projection-has-no-authority',finding:'Five-field PREPARE/EXIT and eight-field COMMIT projections contain complete raw bytes, typed values, IDs, Meaning and unverified_given_context Trust. Snapshot boolean only signals data existence; zero handles yield zero projection/false. No signer, membership, verified token, quorum, vote, finality or funds capability.'},
  {id:'existing-phase-id-only',finding:'Only old contextwire/contextid imports supply strict decode and full canonical SHA256 proposition IDs. COMMIT identity links the complete PREPARE ID; no new hash/suite/domain/BLS wire change or live entry point.'},
  {id:'independent-reference-and-consumer',finding:'Python source reads written layouts and old fixed 10 context/4 ID facts, not new Go, old tests or crypto implementations. It independently records 61 complete projection/refusal facts and 8 literal checks. New consumer requires exact map fields, rejects unknown fields/trailing JSON with EOF, canonical hex/u64 and full UseNumber comparison; failure zero values, detached snapshots and ordinary 32-per-phase consumers are exercised only by root later.'},
  {id:'linux-only-ci-configuration',finding:'New workflow selects Ubuntu, readonly/off toolchain settings and only new package vet/test. Root local YAML structure observation is not a remote CI run. Existing workflow and protected sources are unchanged; Windows build/packaging/toolchain installation is not resumed.'}
].map(c=>({...c,status:'reviewed_no_blocking_finding'}));
const report={
  id:'F1-F2-CONTEXT-BINDING-20261014',workPackage:'M0.04',reviewedAtUtc:new Date().toISOString(),
  status:'passed_scoped_static_review',reviewerRole:'Independent AI engineering reviewer; not implementation or positive-consumer author',
  reviewChronology:'Initial static source conclusions were messaged to root before the first material gate. This immutable JSON was saved after that gate and after the narrow dependency repair. It does not certify behavior or predate its own file creation.',
  method:'Read-only source/schema/document review plus raw hashes and parsed-JSON association. No implementation imported, no models/suites/generation/compiler/behavior invoked by reviewer.',
  sourceBindings,priorRevisionBindings,
  protectedBindings:{start:binding(dir+'/start.json'),registeredBaselineCount:350,revisedCount:8,unchangedCount:342,rawListDigest:hash(JSON.stringify(protectedBindings)),allRawChecked:true},
  semanticRevision:{currentF1Version:'0.1.2',inventoryVersion:'0.1.1',certificateMaterialLayoutVersion:'0.1.0',certificateParsedDelta,inventoryParsedDelta,affectedCertificateDelta,affectedInventoryDelta},
  firstMaterialObservation:{validation:binding(dir+'/validation-first.json'),commandId:first.commands[3].id,actualExitCode:1,stderr:checkBinding(first.commands[3].stderr),goBehaviorReached:false,protocolSourceCurrentRaw:binding('docs/protocol-v1.md'),protocolSourceIn350FreezeArtifacts:false,protocolBeforeBatchRawObserved:false,protocolNormalizedPriorObservation:'prebatch 538-entry handoff source observation; root preserved stale-dependency-fix.json',repairRecord:binding(dir+'/stale-dependency-fix.json'),initialRepairHelper:binding(dir+'/dependency-fix-first-helper.snapshot'),repairHelperFirstObservedExit:1,repairHelperCorrectedObservedExit:0,repairHelperObservations:'root tool chunks f1d907 / 038f4d, not separate saved raw command streams'},
  fixedReferenceAssociation:{generation:binding(dir+'/reference-generation.json'),corpus:binding('tests/vectors/encoding/context-binding-v0.1.json'),originalCorpus:binding(dir+'/generated-corpus-original.snapshot'),counts:reference.counts,sourceInputs:corpus.sourceInputs.map(checkBinding),referenceSourceReadNewImplementation:false},
  checks,unresolvedFindings:[],professionalApproval:false,
  contextAuthenticated:false,membershipVerified:false,signatureVerified:false,quorumVerified:false,finalityVerified:false,fundsAuthorized:false,votingAuthorized:false,
  productionEntryConnected:false,wholeCI01Closed:false,oldModelsUpgraded:false,oldSuitesExecuted:false,reviewerBehaviorTestsExecuted:false,
  remaining:'F1/F2 remain draft; full authenticated historical context, all messages/TC/QC, effective-set weighting, model/crypto/transport composition, native durable signing, live consensus and wallet funds require separate implementation/evidence/professional gates.'
};
fs.writeFileSync(abs(dir+'/source-review.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
fs.writeFileSync(abs(dir+'/review-source-writer.cjs'),read('.build/cxb-independent-source-review.cjs'),{flag:'wx'});
console.log(JSON.stringify({status:report.status,report:binding(dir+'/source-review.json'),sourceBindings:sourceBindings.length,protected:342,checks:checks.length,behaviorExecuted:false}));
