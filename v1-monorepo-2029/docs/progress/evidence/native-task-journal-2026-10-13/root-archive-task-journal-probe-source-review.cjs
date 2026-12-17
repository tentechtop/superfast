// File-only supplemental review; does not execute/link the candidate or probe.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root='F:/workSpace2029/superfast',d='docs/progress/evidence/native-task-journal-2026-10-13/';
const pth=p=>path.join(root,p),read=p=>fs.readFileSync(pth(p)),hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const binding=p=>{const b=read(p);return {path:p,bytes:b.length,sha256:hash(b),sha256LF:hash(b.toString('utf8').replace(/\r\n/g,'\n'))};};
const paths=['tests/native/task-journal/hardlink_probe.c','tests/native/task-journal/hardlink-probe.README.md','native/wallet-task-journal/task_journal.h','native/wallet-task-journal/task_journal.c','native/wallet-task-journal/README.md','docs/protocol-freeze/native-task-journal-candidate.md'];
const bindings=paths.map(binding),original=JSON.parse(read(d+'source-review.json'));
assert.equal(bindings[0].sha256,'a34d9023c88de595539eda09a25487f225cec7b90bfc55b90f716e454a19a64e');
for(const b of bindings.slice(2))assert.deepEqual(b,original.bindings.find(x=>x.path===b.path));
const first=JSON.parse(read(d+'native-validation.json'));
assert.equal(first.actualExitCode,1);assert.equal(first.commands.find(c=>c.id==='device-run').actualExitCode,1);
const archive='.build/task-journal-1791900776059/build-x86_64/libsuperfast_task_journal.a';
const result={format:'superfast.f8.native-task-journal-probe-source-review.v1',status:'passed',reviewedAtUtc:new Date().toISOString(),reviewer:'/root/native_review_lifecycle_review',professionalApproval:false,
scope:'Static review of two new public hardlink probe sources and four unchanged candidate references; not repair/replay of the original failed native run.',bindings,sourceStable:true,unresolvedFindings:[],
newSources:paths.slice(0,2),readonlyReferences:paths.slice(2),unchangedPriorSourceReview:binding(d+'source-review.json'),existingArchiveObservedAtReviewTime:binding(archive),
findings:[{id:'PROBE-ERRNO',status:'passed-source',detail:'linkat return and numeric errno are captured immediately before other syscalls; output uses a fixed token whitelist with numeric errno, no strerror/path/payload, and does not infer the original cause.'},
{id:'PROBE-PRECONDITION',status:'passed-source',detail:'Only successful actual link creation with live own-UID regular0600 source/target, same dev/inode and nlink>1 can run load/CAS. Unconstructable target remains blocked; guard actualCode/wholeOutputZero are null and status not_run.'},
{id:'PROBE-VERDICT',status:'passed-source',detail:'Real constructed record/lock/pending guard requires FILE_POLICY and complete zero output. exit0 is three passed guards, exit1 a failed real guard, exit2 blocked setup. Source/root setup diagnostics remain separate. It never converts missing-load OK to a hardlink pass.'},
{id:'PROBE-SCOPE',status:'passed-source',detail:'Fresh synthetic public namespace only; prior126 consumer, independent16 vectors and core are unchanged. Root will link the existing archive; reviewer does not compile, execute, use ADB, recreate old tests or change APP/SELinux/PIN.'}],
historicalResult:{report:binding(d+'native-validation.json'),commands:19,nativeCases:126,passed:120,failed:6,originalErrnoCaptured:false,originalExactCause:'unknown; future fresh probe does not retrospectively establish it'},
runtime:{newProbeCompile:'not_run at this source-review point',newProbeDevice:'not_run at this source-review point'},
limits:['Public shell UID fixture diagnostics, not APP private-directory validation.','Unsupported IO, foreign owner, all crash cuts, real power loss and production JSON/revision bridge remain unfinished.','No proof of wallet secrets, signatures, authenticity, finality, funds or professional approval.'],
reviewerExecution:{fileOnly:true,candidateExecution:false,build:false,adb:false,oldSuiteReplay:false,helper:binding('.build/task-journal-probe-source-review.cjs')}};
assert.deepEqual(bindings,paths.map(binding));
fs.writeFileSync(pth(d+'probe-source-review.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});
fs.writeFileSync(pth(d+'probe-source-review.md'),'# 硬链接探针：独立源码补审\n\n状态 `passed`，仅限两新探针来源与四个未改核心／合同引用，专业批准为 `false`。\n\n检查了即时 errno、实际 UID/模式/regular/nlink/dev/inode 前置条件，以及三种输出：真实 guard 通过、真实 guard 失败、无法构造而 blocked/not_run。未构造的路径不会调用 load/CAS 伪报通过；没有发现源码阻断。\n\n原 126 case 中 120 成功、6 失败保留，原 errno／精确原因未知。新 PID／新目录的探针结果不能倒填原原因。core、旧 consumer、16 数学事实和旧 archive 不重编或重跑。后续实际构建／设备仍由根协调者执行。\n\n本补审未执行 C、设备或任何旧套件；不批准 APP 私有目录、秘密保管、资金或生产接线。精确六来源 raw/LF 绑定见 `probe-source-review.json`。\n',{flag:'wx'});
console.log(JSON.stringify({status:'passed',bindings:bindings.length,newSources:2,professionalApproval:false}));
