const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

// Evidence and pending-state collection only. It does not execute a consumer,
// refresh the global snapshot/manifest, or turn a candidate into a milestone.
const root = path.resolve(__dirname, '../../../..');
const modulePath = 'tests/protocol/consensus-core-candidate';
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const read = p => fs.readFileSync(path.join(root, p));
const describe = p => ({ path: p, bytes: read(p).length, sha256: sha(read(p)) });
const save = (name, value) => fs.writeFileSync(path.join(__dirname, name), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
const phase = process.argv[2];
if (!/^new-[0-9]{2}$/.test(phase ?? '')) throw new Error('Specify successful unique phase');
const runtime = JSON.parse(fs.readFileSync(path.join(__dirname, 'runtime-' + phase + '-result.json'), 'utf8'));
if (runtime.status !== 'new_consumer_passed') throw new Error('No successful new consumer');
const raw = fs.readFileSync(path.join(__dirname, 'runtime-' + phase + '-execute.stdout.raw'), 'utf8');
const top = [...raw.matchAll(/^--- PASS: (Test\S+)/gm)].map(m => m[1]);
const subs = [...raw.matchAll(/^\s+--- PASS: (Test\S+)/gm)].map(m => m[1]);
if (top.length === 0 || /(?:WARNING: DATA RACE|--- FAIL:|^FAIL$)/m.test(raw)) throw new Error('Failed or absent execution');
const files = [];
function walk(p) {
  for (const e of fs.readdirSync(path.join(root, p), { withFileTypes: true })) {
    if (e.isSymbolicLink()) throw new Error('Unexpected symlink');
    const next = p + '/' + e.name;
    if (e.isDirectory()) walk(next); else if (e.isFile()) files.push(describe(next));
  }
}
walk(modulePath); files.sort((a,b) => a.path.localeCompare(b.path));
const staged = JSON.parse(fs.readFileSync(path.join(__dirname, 'runtime-' + phase + '-source-manifest.json'), 'utf8'));
for (const f of files) {
  const old = staged.find(s => s.path === f.path);
  if (!old || old.sha256 !== f.sha256) throw new Error('New source changed after execution: ' + f.path);
}
const sourceText = read(modulePath + '/kernel_external_test.go').toString('utf8');
const sequenceIDs = [...new Set([...sourceText.matchAll(/factState\(t, f, "([^"]+)"/g)].map(m => m[1]))];
const facts = JSON.parse(read(modulePath + '/testdata/safety-facts.json'));
const prep = JSON.parse(fs.readFileSync(path.join(__dirname, 'preparation.json'), 'utf8'));
const inputs = prep.inputs.map(f => ({...f, actualSha256: sha(read(f.path)), unchanged: sha(read(f.path)) === f.sha256}));
if (inputs.some(f => !f.unchanged)) throw new Error('Fixed source input drift');
const preserve = prep.copies.filter(f => /(?:source-snapshot|manifest)\.json$/.test(f.path)).map(f => ({...f, actualSha256: sha(read(f.path)), unchanged: sha(read(f.path)) === f.sha256}));
if (preserve.some(f => !f.unchanged)) throw new Error('Global fixed registration changed');
const fixedDir = path.join(__dirname, 'source');
fs.mkdirSync(fixedDir);
for (const f of files) {
  const target = path.join(fixedDir, f.path.slice(modulePath.length + 1));
  fs.mkdirSync(path.dirname(target), {recursive: true});
  fs.copyFileSync(path.join(root, f.path), target, fs.constants.COPYFILE_EXCL);
}
save('source-manifest.json', { format: 'superfast.consensus-core.source.v1', files, inputs, preservedGlobal: preserve });
save('execution-association.json', {
  phase, runtimeResult: describe(path.relative(root,path.join(__dirname,'runtime-'+phase+'-result.json')).split(path.sep).join('/')),
  commands: runtime.commands.map(c => ({name:c.name,exitCode:c.exitCode,signal:c.signal,spawnError:c.spawnError,metadata:'runtime-'+phase+'-'+c.name+'.metadata.json'})),
  topLevelPasses:top.length, subcasePasses:subs.length, topLevelTests:top, subcases:subs,
  raceReports:0, raceMeaning:'No race detector report in this one new Linux test process; not a proof of all schedules',
  independentSafe1Cases:facts.safe1Cases.length,
  safe1Mapping:'Five independent expectedAccept values; equal-view conflicting valid justify also has separately asserted HALT/evidence behavior',
  independentSequenceFacts: { available:facts.sequenceCases.length, selectedStateMappings:sequenceIDs.length, ids:sequenceIDs,
    checkedFields:['mode','view','floor','exitedBelow','lock view/block'],
    notClaimed:'The table is not a generic full event interpreter. ACK/action/canonical-byte/copy properties have separate explicit assertions. Unmapped late-final initialization and every unused table field are not reported as executed facts.',
    unmapped:facts.sequenceCases.filter(f=>!sequenceIDs.includes(f.id)).map(f=>f.id)},
  runtimeFixtureMeaning:'Real public BLS proofs under a given unverified member set; assumed structural full-state test ACK; no key/signature generation or physical positive full-state store',
  legacyStoreMeaning:'Actual Linux safetylog file and state compared before/after unsupported adapter rejection; no AppendIntent',
  oldConsumersExecuted:0, downloads:0, installs:0, productionConsensus:false, finality:false, funds:false
});
console.log(JSON.stringify({phase,newSourceFiles:files.length,top:top.length,subcases:subs.length,sequenceMappings:sequenceIDs.length,preservedGlobal:preserve.every(f=>f.unchanged)}));
