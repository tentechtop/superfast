const fs=require('node:fs'),path=require('node:path');
let s=fs.readFileSync(path.join(__dirname,'../resource-fault-latch-20261016/verify.cjs'),'utf8').replaceAll('resource-fault-latch-20261016','initialization-fault-proof-20261016').replaceAll('linux-process-resource-fault','linux-process-initialization-fault');
s=s.replace(",path.join(__dirname,'resource_reference.py')",'');
s=s.split('\n').filter(l=>!l.startsWith("run('independent-resource-reference'")).join('\n');
s=s.replace('^Test(ResourceFault|TerminalFaultIndependentCodec|ReplayWriteIntentAck|ReplayWriteFaults|ReplayUnknown|ReplayAnchorEnableFailure|ReplayWriteSuccessfulAckNeedsCleanBoundaryAndHaltWins|HaltUnknownWrite|UnknownWrite|InitializationUnknown)','^Test(InitFault|InitializationCuts|InitializationUnknown|InitializationLegacy|InitializationPending|UnknownWrite|HaltUnknownWrite|ResourceFaultStartupCleanup|ResourceFaultFinishClose)');
s=s.replace('^Test(Halt|RecoveryComplete|RecoveryCatches|RecoveryRefuses|RecoveryEnrollment)','^TestRecoveryCompletePublicStatesAndRestart$');
fs.writeFileSync(path.join(__dirname,'verify.cjs'),s);
