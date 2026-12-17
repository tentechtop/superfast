// File-only static review artifact writer. No candidate imports or test runs.
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto');
const root = 'F:/workSpace2029/superfast',
  dir = 'docs/progress/evidence/account-journal-2026-10-14/';
const read = (p) => fs.readFileSync(path.join(root, p));
const hash = (b) => crypto.createHash('sha256').update(b).digest('hex');
const normalized = (p) => read(p).toString('utf8').replace(/\r\n/g, '\n');
const bind = (p) => {
  const b = read(p);
  return {
    path: p,
    bytes: b.length,
    rawSha256: hash(b),
    sha256LF: hash(Buffer.from(b.toString('utf8').replace(/\r\n/g, '\n'))),
  };
};
const json = (p) => JSON.parse(read(p));
const start = json(dir + 'start.json');
const protectedBindings = start.protectedBindings.map((b) => {
  const actual = bind(b.path);
  if (actual.rawSha256 !== b.sha256) throw Error('Protected source drift ' + b.path);
  return actual;
});
const sources = [
  'docs/protocol-freeze/account-journal-candidate.md',
  'superfas-node/internal/protocol/accountjournal/codec.go',
  'superfas-node/internal/protocol/accountjournal/journal.go',
  'superfas-node/internal/protocol/accountjournal/README.md',
  'superfas-node/internal/protocol/accountjournal/journal_linux_test.go',
  'superfas-node/internal/protocol/accountjournal/poison_boundary_test.go',
  'tests/vectors/transactions/account_journal_reference.py',
  'tests/vectors/transactions/account-journal-v0.1.json',
];
const sourceBindings = sources.map(bind),
  f = json(sources[7]);
const writtenInputs = f.sourceInputs.map((b) => {
  const bytes = fs.readFileSync(b.path);
  if (bytes.length !== b.bytes || hash(bytes) !== b.sha256)
    throw Error('Written reference input drift ' + b.path);
  return { path: b.path, bytes: b.bytes, rawSha256: b.sha256 };
});
const prior = normalized(dir + 'source-before-limit-hardening.snapshot');
const revised = prior
  .replace('case errors.Is(err, durablelog.ErrLimits):', 'case err == durablelog.ErrLimits:')
  .replace('if !errors.Is(err, durablelog.ErrLimits) {', 'if err != durablelog.ErrLimits {');
if (
  revised === prior ||
  revised !== normalized('superfas-node/internal/protocol/accountjournal/journal.go')
)
  throw Error('Unexpected source hardening change');
const checks = [
  'Bootstrap validates and owns the complete given state through the old store, then hashes SFACTBT1/version/namespace, all network/rules/height, all six parameters, fee total, count and every address-sorted Account field. Explicit never-opened records differ from absent addresses. Header uses the complete network and this bootstrap ID.',
  'Context and parameters remain fixed for this file lifetime; no public rule/height mutation, external Store/Prepared/Log, network callback or signing path exists. Bootstrap fingerprint does not authenticate state or resist simultaneous initial-state/log replacement.',
  'Submit checks shared closed/poison state and bounded syntax before owning all unsigned bytes. RawID is exactly SHA256(raw), expressly not signed/protocol transaction ID. Duplicate submit is refused before shadow or append; equal hash requires equal complete bytes.',
  'A fresh private shadow accountledger validates the entire Plan and Commit, cumulative fees, nonce/generation/account cap and all live receipt facts before IO. Its revision 1 is checked and separately replaced by the wrapper sequence. Scope/parameters remain fixed.',
  'New-layer next account snapshot, immutable history map, raw frame and private entry/receipt data are allocated before Append. After a successful real Append only the one state pointer is published and a prepared opaque wrapper returned; no post-IO ledger Commit or receipt parsing occurs.',
  'Only exact durablelog.ErrLimits is treated as known pre-write resource refusal. Any other Append guard/stat/write/sync or unknown error poisons the core and returns zero Receipt. The mixed resource+IO static issue was corrected in both classification and poison branches before any suite execution.',
  'Store copies share the private mutex/state/closed/poison. Snapshot/LookupRaw/Submit refuse poisoned or closed state and return zero values; Close marks shared closed before delegating. Prior real live Receipt may still return its historic ACK fact, never a current safe-state or funds permission.',
  'Open strictly decodes every complete app payload version/length/raw and checks payload revision against outer sequence and order. Every raw is revalidated against prior reconstituted account state; duplicate and illegal raw reject the entire Open and close its handle. No prefix state, tail repair, truncation or permission fix is published.',
  'Receipt has private construction and is created only by successful live Submit. Replay history cannot manufacture one. State/Submission/Replay views copy arrays/accounts/raw and fix unverified trust, distinct meanings, local sync fact and false signature/finality/funds flags.',
  'Codec directly implements the 310+70N bootstrap and 22+raw append payload. ReadFrame rejects short/long/unknown/trailing/declared-length mismatch and complete raw syntax errors before interpreting ledger semantics.',
  'Independent Python encoding and SHA256 use written byte contracts; the fixed prior Python ledger/Plan model handles only new scenarios. Generation never reads new Go source or new Go expectations. Saved facts contain 2 scenarios, 8 accepted step/alternative facts, 21 bootstrap variants, 14 replay refusals and 5 literal anchors.',
  'The external Linux consumer compares complete file bytes, all account/state/receipt/replay fields and fixed flags, verifies mismatched bootstrap refusal and no repair, duplicate invariance, budgets, ownership, copied-wrapper competition, real permission guard poisoning and an ACK-observed child SIGKILL reopen.',
  'The new reviewer-authored single poison_boundary test uses a private scripted error seam solely for ErrLimits+ErrIO refusal/zero receipt and shared poison. It has no real file, fsync, successful durable ACK or actual disk-fault injection; it was authored/formatted but not executed by the reviewer.',
  'All thirteen explicitly protected old source/document/fact files still match the root start bindings. Existing node main/API remain unchanged and scoped cmd/runtime import search found no accountjournal use. No old suite, build or device operation was run by the reviewer.',
  'Known HALT, antirollback, trusted initial/history state, consensus/finality, production commit/root/all-rights supply, signature and funds approval are explicitly unfinished. Linux fsync/process death coverage cannot imply physical power loss or Android/iOS acceptance.',
];
const finding = {
  id: 'ACJ-SOURCE-001',
  status: 'closed_before_runtime',
  meaning:
    'Broad errors.Is(ErrLimits) could exempt a mixed/unknown ErrLimits+ErrIO Append error from poisoning and conceal it as LOG_LIMIT. Both new branches now use exact equality; this was a static private-seam/future-error defense, not an observed disk failure. No unexecuted initial regression is represented as a runtime failure.',
  beforeSource: bind(dir + 'source-before-limit-hardening.snapshot'),
  afterSource: sourceBindings[2],
};
const report = {
  format: 'superfast.f3.account-journal-independent-source-review.v1',
  version: '0.1.0',
  atUtc: new Date().toISOString(),
  reviewer: '/root/account_plan_review',
  status: 'passed_scoped_static_review',
  professionalApproval: false,
  independentReviewScope:
    'Implementation authored by account_plan_code; Python/fact/external consumer authored by account_plan_reference. Reviewer independently reviewed these; reviewer authored the explicitly authorized one private error-boundary test, which is not independently approved by its own author.',
  scope:
    'Static complete new implementation/contract/consumer/reference review and exact saved source/input bindings. No compilation, candidate/model execution, functional suite, device or protected/global source edit by reviewer. Actual new Linux root execution and separate evidence review are pending.',
  findings: [finding],
  unresolvedFindings: [],
  checkedProperties: checks,
  sourceBindings,
  protectedBindings,
  writtenReferenceInputs: writtenInputs,
  testSourceNotes: {
    externalBehaviorTopLevels: 7,
    externalEmptyChildHelperTopLevels: 1,
    reviewerPrivateErrorBoundaryTopLevels: 1,
    fixtureLoaderLimit:
      'Current fixed/hash-bound corpus is canonical. The initial external fixture loader does not reject trailing second JSON or extra scope/parameter map keys; these are suggested optional source-only hardenings, not accepted raw/log parser behavior or a discovered defect in current facts. Root decides before formal execution.',
    signatureAndFileFactSource:
      'Synthetic public unsigned/account state only; no user secret or authenticated balance',
  },
  actualExecutionStatus: 'not_run_by_reviewer; root actual Linux run pending at source review time',
  fundsAuthorized: false,
  milestoneCompleted: false,
  remaining: [
    'Full protocol/professional/funds acceptance, trustworthy history/HALT/antirollback and final receipt are unfinished.',
    'This review does not approve IO fault injection, all crash cuts, physical power loss, Android/iOS, race detector or production journal integration.',
    'Preallocation is limited to accountjournal; protected durablelog retains its existing post-Sync Record/records allocations and runtime/OOM limitations.',
  ],
};
fs.writeFileSync(
  path.join(root, dir + 'source-review.json'),
  JSON.stringify(report, null, 2) + '\n',
  { flag: 'wx' },
);
const md =
  '# 开发账户事务日志独立源码审查\n\n静态范围审查通过，未解决源码发现为零；`professionalApproval=false`。当前完整实现与独立资料/外部消费者由其他作者完成；审查者仅另写了获授权的一个私有 mixed-error 负向测试，不自称对此测试提供独立批准。\n\n' +
  '核对了全部 bootstrap 字段与排序/namespace、完整 owned raw、固定 context、shadow 与本层预分配、成功后一次发布、重复不再次记账、严格逐序列重放、bad tail 不修复、复制包装共享 mutex/关闭/poison，以及 live Receipt 和 replay 的分离。所有真实签名、最终性和资金标记仍 false。完整绑定与逐项结论见 [source-review.json](source-review.json)。\n\n' +
  '已在首套运行前关闭一个静态发现：只有 exact ErrLimits 才豁免 poison，mixed ErrLimits+ErrIO 必须归 LOG_IO 并停止成功读写。旧源十三条绑定仍匹配。没有声称初次反例已运行或发生真实磁盘故障。\n\n' +
  '独立固定资料为两情景、八步骤/竞争事实、二十一初态变体、十四重放拒绝及五字面锚点。外部消费者准备了七个行为顶层及一个空 child helper；另有一个 reviewer-authored scripted error seam。此时 root 实际新 Linux 验证与工程证据审查尚待，不预填通过。\n\n' +
  '当前语料有精确 hash 固定；fixture loader 对第二份尾随 JSON 和 map 额外键的可选加严已报 root，不能据本审查泛称任意 future fixture schema 严格拒绝。真实 raw/log 解析器的拒绝边界与此分开。\n\n' +
  'known HALT、可信历史/antirollback、全权益状态根、设备签名、生产提交/最终性、资金、专业与 Android/iOS 等门槛继续未完成。本层预分配不覆盖旧依赖内部同步后分配或进程级 OOM；SIGKILL 重开也不能证明掉电安全。\n';
fs.writeFileSync(path.join(root, dir + 'source-review.md'), md, { flag: 'wx' });
console.log(
  JSON.stringify(
    {
      status: report.status,
      sourceBindings: sourceBindings.map((x) => ({ path: x.path, sha256LF: x.sha256LF })),
      protectedCount: protectedBindings.length,
      professionalApproval: false,
    },
    null,
    2,
  ),
);
