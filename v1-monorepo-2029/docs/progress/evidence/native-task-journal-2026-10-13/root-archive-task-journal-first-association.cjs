// Reviewer file-only packet association. Never invokes build/device/candidate.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const root = 'F:/workSpace2029/superfast';
const d = 'docs/progress/evidence/native-task-journal-2026-10-13/';
const resolve = p => path.isAbsolute(p) ? p : path.join(root, p);
const read = p => fs.readFileSync(resolve(p));
const hash = b => crypto.createHash('sha256').update(b).digest('hex');
const json = p => JSON.parse(read(p).toString('utf8'));
const binding = p => {const b=read(p);return {path:p,bytes:b.length,sha256:hash(b)};};
const source = json(d+'source-review.json');
const actual = json(d+'native-validation.json');
const observation = json(d+'native-first-observation.json');
assert.equal(source.status, 'passed');
assert.equal(actual.result, 'failed');
assert.equal(actual.actualExitCode, 1);
assert.equal(actual.commands.length, 19);
assert.equal(actual.commands.filter(c=>c.actualExitCode===0).length, 18);
assert.deepEqual(actual.sourceBindings, source.bindings);
for(const b of source.bindings) assert.equal(hash(read(b.path).toString('utf8').replace(/\r\n/g,'\n')), b.sha256LF);
const raw=[];
for(const command of actual.commands) {
  for(const stream of [command.stdout, command.stderr]) {
    const b=read(stream.path);
    assert.equal(b.length,stream.bytes);
    assert.equal(hash(b),stream.rawSha256);
    raw.push(binding(stream.path));
  }
}
assert.equal(raw.length,38);
const run=actual.commands.find(c=>c.id==='device-run');
assert.equal(run.actualExitCode,1);
const marker='SUPERFAST_NATIVE_TASK_JOURNAL_RESULT:';
const lines=read(run.stdout.path).toString('utf8').split(/\r?\n/).filter(l=>l.startsWith(marker));
assert.equal(lines.length,1);
const native=JSON.parse(lines[0].slice(marker.length));
assert.deepEqual(native,observation.nativeResult);
assert.deepEqual(native.counts,{cases:126,passed:120,failed:6,wholeFailureZeroChecks:36,independentFileFacts:16});
assert.equal(native.cases.length,126);
assert.equal(new Set(native.cases.map(c=>c.id)).size,126);
assert.equal(native.cases.filter(c=>c.status==='passed').length,120);
const failures=native.cases.filter(c=>c.status==='failed');
assert.deepEqual(failures.map(c=>c.id),['public-hardlink-file-created','hardlink-file-refused','hardlink-lock-created','hardlink-lock-refused','unsafe-hardlink-pending-created','unsafe-hardlink-pending-refused']);
assert.deepEqual(native.environment,{pid:8658,uid:2000,filesystemTypeHex:'0000ef53'});
assert.deepEqual(native.observations,{twoForkProcessesRun:true,raceBusyObserved:true,sigkillAfterDurableAckRun:true,unsupportedFilesystemNegativeRun:false});
const caseMap=new Map(native.cases.map(c=>[c.id,c]));
assert.equal(caseMap.get('fork-race-observation-first-arrival').actualCode,'BUSY');
assert.equal(caseMap.get('fork-race-observation-second-arrival').actualCode,'OK');
for(const c of native.cases.filter(c=>/^(fork|kill)/.test(c.id))) assert.equal(c.status,'passed');
const corpus=json('tests/vectors/wallet/task-journal-v0.1.json');
assert.deepEqual(corpus,json(d+'reference-generate-corpus.json.snapshot'));
const header=read(actual.generatedHeader.path);
assert.equal(header.length,actual.generatedHeader.bytes);
assert.equal(hash(header),actual.generatedHeader.rawSha256);
assert.deepEqual(header,read(actual.generatedHeader.compilerPath));
const headerText=header.toString('utf8');
for(const [i,fact] of corpus.fileFacts.entries()) {
  for(const [suffix,hex] of [['id',fact.journalIDHex],['file',fact.fileHex],['payload',fact.payloadHex]]) {
    const match=headerText.match(new RegExp('static const uint8_t tj_fact_'+i+'_'+suffix+'\\[\\] = \\{([\\s\\S]*?)\\};'));
    assert(match);
    const encoded=(match[1].match(/0x[0-9a-f]{2}/g)||[]).map(s=>s.slice(2)).join('');
    assert.equal(encoded,hex);
  }
  const row=headerText.split('\n').find(l=>l.includes('"'+fact.id+'", tj_fact_'+i+'_id,'));
  assert(row);
  assert(row.includes('tj_fact_'+i+'_file, '+fact.fileHex.length/2+', tj_fact_'+i+'_payload, '+fact.payloadHex.length/2+', UINT64_C('+fact.revision+'), "'+fact.expectedCode+'"'));
  const load=caseMap.get('fixture-load-'+fact.id);
  assert.equal(load.status,'passed');
  assert.equal(load.actualCode,fact.expectedCode);
  if(fact.expectedCode==='OK'&&fact.revision==='0') assert.equal(caseMap.get('fixture-cas-fullbytes-'+fact.id).status,'passed');
}
const binaries=[];
const dependencyPaths=new Set();
for(const b of actual.binaries) {
  const elf=read(b.path);
  assert.equal(elf.length,b.bytes);assert.equal(hash(elf),b.rawSha256);
  assert.equal(elf.subarray(0,6).toString('hex'),'7f454c460201');
  assert.equal(elf.readUInt16LE(16),3);
  assert.equal(elf.readUInt16LE(18),b.abi==='x86_64'?62:183);
  const loadAlignments=[];const phoff=Number(elf.readBigUInt64LE(32)),size=elf.readUInt16LE(54),count=elf.readUInt16LE(56);
  for(let i=0;i<count;i++) {const p=phoff+i*size;if(elf.readUInt32LE(p)===1)loadAlignments.push(Number(elf.readBigUInt64LE(p+48)));}
  assert(loadAlignments.length);assert(loadAlignments.every(a=>a===16384));
  for(const input of b.buildInputs) {const got=binding(input.path);assert.equal(got.bytes,input.bytes);assert.equal(got.sha256,input.rawSha256);}
  const commands=json(d+b.abi+'-compile_commands.json.snapshot');
  assert.equal(commands.length,2);
  for(const c of commands) {assert(c.command.includes('--target='+(b.abi==='x86_64'?'x86_64':'aarch64')+'-none-linux-android24'));assert(c.command.includes('-Wall -Wextra -Werror -std=c99'));assert(c.command.includes('ndk\\27.1.12297006'));}
  const cache=read(d+b.abi+'-CMakeCache.txt.snapshot').toString('utf8');
  assert(cache.includes('ANDROID_ABI:UNINITIALIZED='+b.abi));assert(cache.includes('ANDROID_PLATFORM:UNINITIALIZED=android-24'));
  const ninja=read(d+b.abi+'-build.ninja.snapshot').toString('utf8');assert(ninja.includes('-Wl,-z,max-page-size=16384'));
  const deps=read(d+'actual-dependencies-'+b.abi+'.stdout.raw').toString('utf8');
  for(const line of deps.split(/\r?\n/)) if(/^    [A-Za-z]:[\\/]/.test(line)) dependencyPaths.add(line.trim().replace(/\\/g,'/'));
  binaries.push({...b,actualRun:b.abi==='x86_64'?'executed_failed':'not_run',originalActualRunField:b.actualRun,loadSegmentAlignments:loadAlignments});
}
const x86=binaries.find(b=>b.abi==='x86_64');
assert.equal(read(d+'actual-device-hash.stdout.raw').toString('utf8').trim().split(/\s+/)[0],x86.rawSha256);
assert.equal(read(d+'actual-device-api.stdout.raw').toString('utf8').trim(),'36');
assert.equal(read(d+'actual-device-abi.stdout.raw').toString('utf8').trim(),'x86_64');
assert.equal(read(run.stderr.path).length,0);
assert.deepEqual(read('tests/native/task-journal/task_journal_test.c'),read(d+'consumer-first-source.snapshot'));
assert.deepEqual(read('.build/task-journal-native.cjs'),read(d+'root-first-build.cjs'));
const deps=[...dependencyPaths].sort().map(binding);
const ndk='F:/DependencyLibrary/AndroidSdk/ndk/27.1.12297006/';
const tools=[ndk+'source.properties',ndk+'package.xml',ndk+'NOTICE',ndk+'toolchains/llvm/prebuilt/windows-x86_64/NOTICE',ndk+'toolchains/llvm/prebuilt/windows-x86_64/sysroot/NOTICE',ndk+'build/cmake/android.toolchain.cmake',ndk+'build/cmake/android-legacy.toolchain.cmake',ndk+'toolchains/llvm/prebuilt/windows-x86_64/bin/clang.exe','F:/DependencyLibrary/AndroidSdk/cmake/3.22.1/bin/cmake.exe','F:/DependencyLibrary/AndroidSdk/cmake/3.22.1/bin/ninja.exe',ndk+'toolchains/llvm/prebuilt/windows-x86_64/bin/llvm-readelf.exe','F:/DependencyLibrary/AndroidSdk/platform-tools/adb.exe'].map(binding);
const result={format:'superfast.f8.native-task-journal-first-association.v1',reviewedAtUtc:new Date().toISOString(),status:'passed-evidence-association',nativeAcceptance:'failed',professionalApproval:false,sourceBindings:source.bindings,
 commands:actual.commands.map(c=>({id:c.id,actualExitCode:c.actualExitCode})),raw,binaries,generatedHeader:binding(actual.generatedHeader.path),goldenHeaderFullFieldsMatched:16,firstResult:native,failures,
 existingReport:binding(d+'native-validation.json'),observation:binding(d+'native-first-observation.json'),reference:binding(d+'reference-generate.json'),sourceReview:binding(d+'source-review.json'),
 compilerDependencyFilesAtReviewTime:deps,compilerDependencyFilesCount:deps.length,toolFilesAtReviewTime:tools,
 captureLimits:['Tool/NDK/header file hashes above are observed by the reviewer now, not hashes recorded before those build commands. Ninja captured actual dependency paths; it does not by itself capture their historical file hashes.','Original x86 actualRun=not_run is helper initialization left unchanged after the actual device-run exit1 assertion aborted. The raw marker and command prove executed_failed.','First packet has foreground-before only; no foreground-after or unchanged assertion was reached.','Original hardlink errno/cause is absent; only public setup failure and absent-path OK are actually observed. Future separate probe does not retroactively supply original errno.'],
 permissions:{fundsAuthorized:false,authenticated:false,financialPayloadValidated:false,powerLossRun:false,realAppUIDRun:false,oldSuiteReplay:false,reviewerDeviceRun:false,reviewerCandidateExecution:false},helper:binding('.build/task-journal-first-association.cjs')};
fs.writeFileSync(resolve('.build/task-journal-first-associated.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:result.status,nativeAcceptance:result.nativeAcceptance,commands:19,rawStreams:raw.length,headerFacts:16,cases:native.counts,dependencyFiles:deps.length,sourceStable:true}));
