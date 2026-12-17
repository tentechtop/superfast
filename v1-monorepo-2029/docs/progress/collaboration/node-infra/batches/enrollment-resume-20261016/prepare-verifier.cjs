const fs=require('node:fs'),path=require('node:path');
let s=fs.readFileSync(path.join(__dirname,'../resource-fault-latch-20261016/verify.cjs'),'utf8').replaceAll('resource-fault-latch-20261016','enrollment-resume-20261016').replaceAll('resource_reference.py','enrollment_reference.py').replaceAll('independent-resource-reference','independent-enrollment-reference').replaceAll('linux-process-resource-fault','linux-process-enrollment');
s=s.replace('^Test(ResourceFault|TerminalFaultIndependentCodec|ReplayWriteIntentAck|ReplayWriteFaults|ReplayUnknown|ReplayAnchorEnableFailure|ReplayWriteSuccessfulAckNeedsCleanBoundaryAndHaltWins|HaltUnknownWrite|UnknownWrite|InitializationUnknown)','^Test(Enrollment|ResourceFaultIndependentV2Codec|TerminalFaultIndependentCodec|ReplayWriteSuccessfulAckNeedsCleanBoundaryAndHaltWins)');
s=s.replace('^Test(Halt|RecoveryComplete|RecoveryCatches|RecoveryRefuses|RecoveryEnrollment)','^Test(Enrollment|Halt|RecoveryComplete|RecoveryCatches|RecoveryRefuses|RecoveryEnrollment)');
s=s.replace("linux+'/boot.test',linux]);","linux+'/boot.test',linux,mount(path.join(moduleDir,'testdata/recovery-v1.json'))]);");
fs.writeFileSync(path.join(__dirname,'verify.cjs'),s);
