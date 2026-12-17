const fs=require('node:fs'),path=require('node:path');
let s=fs.readFileSync(path.join(__dirname,'../init-identity-20261015/verify.cjs'),'utf8');
s=s.replaceAll('init-identity-20261015','replay-write-intent-20261015');
s=s.replace("^Test(Initialization|Halt|DurableBoot|WrongNetwork|MissingCorrupt|PrivatePaths|SessionCopies|UnknownWrite|DirectoryDrift|Replay)","^Test(ReplayWrite|ReplayCAS|ReplayUnknown|ReplayCorruption|HaltDurable|InitializationCuts)");
s=s.replaceAll('linux-process-init-recovery','linux-process-replay-write');
s=s.replace("path.join(__dirname,'process_test.py')]);","path.join(__dirname,'process_test.py'),path.join(__dirname,'operation_reference.py')]);");
s=s.replace("run('linux-vet'","run('independent-operation-reference','wsl',['-d','Ubuntu-22.04','--','python3','/mnt/'+root[0].toLowerCase()+root.slice(2).replaceAll('\\\\','/')+'/docs/progress/collaboration/node-infra/batches/replay-write-intent-20261015/operation_reference.py']);\nrun('linux-vet'");
fs.writeFileSync(path.join(__dirname,'verify.cjs'),s,{flag:'wx'});
