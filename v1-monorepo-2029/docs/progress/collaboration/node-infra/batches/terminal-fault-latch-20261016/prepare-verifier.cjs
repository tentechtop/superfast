const fs=require('node:fs'),path=require('node:path');
let s=fs.readFileSync(path.join(__dirname,'../replay-enabled-anchor-20261015/verify.cjs'),'utf8').replaceAll('replay-enabled-anchor-20261015','terminal-fault-latch-20261016').replaceAll('anchor_reference.py','fault_reference.py').replaceAll('independent-anchor-reference','independent-fault-reference').replaceAll('linux-process-replay-anchor','linux-process-terminal-fault');
s=s.replace('^Test(ReplayAnchor|ReplayWrite|ReplayCAS|HaltDurable|InitializationCuts)','^Test(TerminalFault|UnknownWrite|DurableBootLifecycle|SessionCopies|DirectoryDrift|Halt|InitializationCuts|InitializationUnknown|ReplayWriteSuccessfulAckNeedsCleanBoundaryAndHaltWins|ReplayAnchorBaselineChainCloseAndHalt)');
s=s.replace("linux,mount(path.join(moduleDir,'testdata/recovery-v1.json'))","linux");
fs.writeFileSync(path.join(__dirname,'verify.cjs'),s);
