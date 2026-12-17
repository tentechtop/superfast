const fs=require('node:fs'),path=require('node:path');
const old=path.join(__dirname,'../replay-write-intent-20261015/verify.cjs');
let s=fs.readFileSync(old,'utf8').replaceAll('replay-write-intent-20261015','replay-enabled-anchor-20261015').replaceAll('operation_reference.py','anchor_reference.py').replaceAll('independent-operation-reference','independent-anchor-reference').replaceAll('linux-process-replay-write','linux-process-replay-anchor');
s=s.replace('^Test(ReplayWrite|ReplayCAS|ReplayUnknown|ReplayCorruption|HaltDurable|InitializationCuts)','^Test(ReplayAnchor|ReplayWrite|ReplayCAS|HaltDurable|InitializationCuts)');
fs.writeFileSync(path.join(__dirname,'verify.cjs'),s);
