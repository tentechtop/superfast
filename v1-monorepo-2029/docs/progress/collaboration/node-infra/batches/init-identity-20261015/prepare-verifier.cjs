// Preserve the prior runner; create a new per-batch consumer once.
const fs=require('node:fs'),path=require('node:path');
let s=fs.readFileSync(path.join(__dirname,'../known-halt-20261015/verify.cjs'),'utf8');
s=s.replaceAll('known-halt-20261015','init-identity-20261015');
s=s.replace("^Test(Halt|DurableBoot|SessionCopies|UnknownWrite|Replay)","^Test(Initialization|Halt|DurableBoot|WrongNetwork|MissingCorrupt|PrivatePaths|SessionCopies|UnknownWrite|DirectoryDrift|Replay)");
s=s.replace("^TestRecoveryHost","^Test");
s=s.replaceAll('linux-process-halt-recovery','linux-process-init-recovery');
fs.writeFileSync(path.join(__dirname,'verify.cjs'),s,{flag:'wx'});
