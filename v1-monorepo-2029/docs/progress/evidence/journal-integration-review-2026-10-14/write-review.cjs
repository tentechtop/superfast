// File-only review artifact writer; no imports of wallet/native candidates.
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto');
const root = 'F:/workSpace2029/superfast',
  out = 'docs/progress/evidence/journal-integration-review-2026-10-14/';
const hash = (b) => crypto.createHash('sha256').update(b).digest('hex');
const read = (p) => fs.readFileSync(path.join(root, p));
const json = (p) => JSON.parse(read(p).toString('utf8'));
const bind = (p) => {
  const b = read(p);
  return {
    path: p,
    bytes: b.length,
    rawSha256: hash(b),
    sha256LF: hash(Buffer.from(b.toString('utf8').replace(/\r\n/g, '\n'))),
  };
};
const d = 'docs/progress/evidence/delivery-journal-adapter-2026-10-14/',
  n = 'docs/progress/evidence/native-task-journal-2026-10-13/';
const associated = json(out + 'association.json');
const sources = [
  'packages/wallet-ui/src/deliveryJournal.ts',
  'packages/wallet-ui/src/transactionDelivery.ts',
  'packages/wallet-ui/src/index.ts',
  'tsconfig.shared.json',
  'tests/wallet-delivery-journal.test.cjs',
  'tests/wallet-delivery-journal-cancellation.test.cjs',
  'docs/protocol-freeze/delivery-journal-adapter-candidate.md',
  'docs/protocol-freeze/transaction-delivery-candidate.md',
  'docs/protocol-freeze/native-task-journal-candidate.md',
  'native/wallet-task-journal/task_journal.c',
  'native/wallet-task-journal/task_journal.h',
  'tests/native/task-journal/hardlink_probe.c',
];
const reports = [
  d + 'validation-first.json',
  d + 'cancellation-first.json',
  d + 'cancellation-fixed.json',
  d + 'incremental-validation.json',
  d + 'coordinator-association.json',
  n + 'native-validation.json',
  n + 'first-association.json',
  n + 'hardlink-probe-validation.json',
  n + 'continuation-association.json',
  'docs/progress/evidence/delivery-journal-adapter-2026-10-14.md',
  'docs/progress/evidence/native-task-journal-2026-10-13.md',
  out + 'association.json',
];
const p = json(n + 'hardlink-probe-validation.json'),
  v = json(n + 'native-validation.json');
const binaryBindings = [...v.binaries, p.binary, p.reusedCoreLibrary].map((b) => {
  const target = path.isAbsolute(b.path) ? b.path : path.join(root, b.path),
    data = fs.readFileSync(target),
    wanted = b.sha256 ?? b.rawSha256;
  if (hash(data) !== wanted || data.length !== b.bytes)
    throw Error('Actual binary/archive binding drift ' + b.path);
  return {
    path: b.path,
    bytes: data.length,
    rawSha256: hash(data),
    kind: b === p.reusedCoreLibrary ? 'reused x86_64 archive' : 'captured Android ELF',
  };
});
const properties = [
  'deliveryJournal reuses copyDeliveryRecord / parseRecord for the full fixed record, complete envelope structure and receipt/network shape. It copies all data, binds taskID/stepID to frozen constructor identity, and compares native and payload revisions; no boolean authenticates a signature, simulation or finality.',
  'Journal ID is fixed lowercase nonzero 16-byte hex and the trusted native port receives only that fixed identity. Exact own-data packet records reject unknown, inherited, accessor or non-plain shapes without evaluating getters. The final C file header separately checks all journal ID bytes.',
  'Canonical ASCII JSON is re-created from the owned fixed schema and must exactly equal stored payload. This rejects duplicate keys, alternate field order/numeric spellings/escapes, trailing whitespace, excess payload and inconsistent revisions; no CRC or serialization success grants funds authority.',
  'Call-entry ownership makes pending writes independent of later caller mutation. Captured port functions retain their original this. The adapter queue is serial and capped at 16 pending operations; it does not claim to bound native IO suspension.',
  'Every CAS first reads and checks the complete old task record and expected native revision. The real port must then atomically compare that same revision; scripted CAS competition covers the adapter response, while actual JNI/POSIX integration and cross-process cancellation remain absent.',
  'Creating a record accepts only signed_durable, zero attempts and no receipt/proof. Existing envelope/txID cannot be replaced, attempts cannot regress or skip and can increase only with broadcast_unknown intent. A persisted stop cannot clear or increase attempts.',
  'Terminal status, attempt count and full receipt/proof cannot be replaced; only an irreversible stop flag update may remain. The executor still independently rechecks signatures and terminal evidence on reopen through trusted host obligations.',
  'After entering the native CAS, any failure, malformed ACK or non-durable/mismatched full revision/payload ACK stops the instance. Subsequent queued operations stop; recovery needs a newly constructed adapter which reads the persisted original bytes. Read-only validation/conflict refusals before CAS do not falsely claim an unknown write.',
  'Current C core takes a new open-file-description nonblocking flock per operation, validates directory/file UID/mode/type/link and inode relations, then checks complete record and expected revision under the same lock. Caller data is owned before filesystem operations.',
  'C publish writes the full pending header/payload, fsyncs and closes it, renames and fsyncs the directory; only completion including lock release/close may return durable. Failed outputs are zero. CRC is accidental-corruption detection and pending is not a committed record.',
  'Hardlink probe captures errno immediately after linkat, checks actual source/target stat identity/nlink before invoking a guard, and returns blocked with guard not_run when no real fixture exists. It never infers an earlier errno or turns an absent target into a tested hardlink refusal.',
  'Nine saved reports, 78 original stdout/stderr streams and 22 current/source-snapshot records matched their captured hashes. The precise adapter source change is only the stopped-attempt-count guard; transactionDelivery is byte-identical to the saved prior source after removing its sole owned-copy export.',
  'Recorded 61/61 adapter checks, the real 1-failure cancellation regression and its corrected 1-pass replay are distinct evidence. The first compiled-file hash was captured after that first run; saved matching snapshots establish association, not a reconstructed pre-run lock. No old 61/67/126 suite was rerun by this reviewer.',
  'Original Android x86_64 output remains failed (126 total, 120 pass, 6 fail). The new probe remains blocked (three actual EACCES, no created hardlink, three guards not_run). Shell UID 2000 and shared 0xef53 do not prove APP UID/noBackup or ext4 specifically; ARM64 was built but not executed.',
];
const remaining = [
  'Actual JNI/RN native port, APP UID/noBackup directory, production task history and Android product journal integration are not implemented or accepted.',
  'The original complete native suite remains failed; all three real-hardlink refusal guards remain not_run. IO fault injection, every crash cut point, real power loss, anti-rollback, encryption and malicious same-UID isolation remain outside acceptance.',
  'Source/file-association review does not approve wallet secret custody, per-transaction native authentication/signing, trusted account/simulation, node submission, finality/real receipt or funds execution.',
  'Full protocol freeze, named professional approval, iOS and production financial acceptance remain unfinished; software version / milestone completion / release are not granted by this report.',
];
const result = {
  format: 'superfast.f8.journal-integration-independent-engineering-review.v1',
  version: '0.1.0',
  atUtc: new Date().toISOString(),
  reviewer: '/root/account_plan_review',
  status: 'passed_scoped_engineering_review',
  independentReview: true,
  professionalApproval: false,
  scope:
    'Static review of current shared adapter, its copied validator integration, explicit native host contract and native core/probe source; independent association of stored historical reports/snapshots/raw streams. Reviewer did not compile, execute any candidate or old suite, operate a device, update global progress/manifest or edit implementation/node-owner files.',
  findings: [],
  unresolvedFindings: [],
  checkedProperties: properties,
  sourceBindings: sources.map(bind),
  evidenceBindings: reports.map(bind),
  binaryBindings,
  fileAssociation: {
    path: out + 'association.json',
    verifiedOriginalStreams: 78,
    currentAndSnapshotBindings: 22,
    reportsInspected: 9,
  },
  preservedResults: {
    adapter61: 'passed at original source; not replayed',
    cancellationFirst: 'failed / actual exit 1 / Missing expected rejection',
    cancellationFixed: 'passed / actual exit 0 / one new regression',
    originalNative: 'failed / 126 total / 120 passed / 6 failed',
    hardlinkProbe: 'blocked / exit 2 / 3 EACCES / 3 guard not_run / 0 passed',
    oldErrnoBackfilled: false,
    oldNativeInitialization:
      'Original binary.actualRun not_run initialization is retained; actual command/marker evidence separately proves x86_64 executed_failed',
    historicalEngineering:
      'Earlier source reviews / first-association retain their original scope. Coordinator reports are association by author, not independent or professional approval.',
  },
  nativeAcceptance: 'failed; hardlink guards not_run',
  productJournalConnected: false,
  fundsAuthorized: false,
  milestoneCompleted: false,
  reviewerOperations: {
    compile: false,
    functionalTests: false,
    oldSuiteReplay: false,
    candidateExecution: false,
    deviceOperation: false,
    implementationEdit: false,
  },
  remaining,
  reviewerCorrection: associated.reviewerQueryCorrection,
};
fs.writeFileSync(path.join(root, out + 'review.json'), JSON.stringify(result, null, 2) + '\n', {
  flag: 'wx',
});
const md =
  '# 任务日志接线独立工程审查\n\n' +
  '审查者 `/root/account_plan_review`，范围内静态源码与保存证据关联通过；没有未解决源码发现。`professionalApproval=false`，不批准产品任务日志或资金功能。\n\n' +
  '当前源码、记录契约、共享原校验器和 C 原生义务的逐项核对，以及精确 LF/raw 绑定见 [review.json](review.json)；原始流、快照和失败关联见 [association.json](association.json)。本审查没有编译、运行新旧功能或操作设备，也没有修改源码、节点负责人文件、全局交接或 manifest。\n\n' +
  '已确认完整记录/任务/原生修订绑定，CAS 前读与随后原生原子比较的职责区分，停止后次数不能增加，终态证据不可替换，以及不完整耐久 ACK 后实例停止。保存报告的 78 份实际 stdout/stderr 与 22 个当前/快照绑定一致；当前停止修订只加严一个条件，旧执行器只增加自有数据复制导出。\n\n' +
  '首次 61/61 结果只覆盖修订前适配器；新增取消回归真实失败一次（exit 1 / Missing expected rejection），加严后只运行这一新回归并通过。旧 61、67、126 均未由审查者重跑；首次编译哈希为执行后观察，不补称历史执行前锁定。\n\n' +
  '原 C 全套仍为 **failed：126 项、120 通过、6 失败**。新 probe 的三次 linkat 实测 EACCES，目标不存在，因此 **三个 guard 为 not_run、0 passed**。这不是旧失败 errno 的测量，不证明 SELinux 原因，不证明候选接受真实硬链接。双 ABI 构建与 ARM64 未运行、shell UID 与 APP UID、共享 0xef53 与 ext4 均分别保留。\n\n' +
  '实际 APP UID/noBackup、JNI/RN、可构造硬链接的平台、IO 故障/全部崩溃切点/掉电、产品接线、真实签名与可信回执、完整冻结和具名专业批准仍未完成。里程碑、软件发布及真实资金权限均未批准。\n';
fs.writeFileSync(path.join(root, out + 'review.md'), md, { flag: 'wx' });
console.log(
  JSON.stringify(
    {
      status: result.status,
      sourceBindings: result.sourceBindings.length,
      evidenceBindings: result.evidenceBindings.length,
      binaryBindings: binaryBindings.length,
      professionalApproval: false,
      nativeAcceptance: result.nativeAcceptance,
    },
    null,
    2,
  ),
);
