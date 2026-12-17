const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '../../../..');
const dir = path.relative(root, __dirname).replaceAll('\\', '/');
const read = (p) => fs.readFileSync(path.join(root, p));
const json = (p) => JSON.parse(read(p));
const hash = (b) => crypto.createHash('sha256').update(b).digest('hex');
const sha = (p) => hash(read(p));
const lf = (p) => hash(read(p).toString('utf8').replaceAll('\r\n', '\n'));
const write = (name, value) => fs.writeFileSync(path.join(__dirname, name), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
const prep = json(dir + '/preparation.json');
if (!prep.gate) throw new Error('Preparation not accepted');
for (const record of prep.fixedInputs) if (sha(record.path) !== record.sha256) throw new Error('Fixed input drift');
for (const record of prep.pending) if (sha(record.path) !== record.rawSha256) throw new Error('Source drift ' + record.path);
for (const record of prep.preimages) if (sha(record.path) !== record.sha256 || sha(record.preimage) !== record.sha256) throw new Error('Baseline drift ' + record.path);
const manifestPath = 'docs/protocol-freeze/manifest.json';
const m = json(manifestPath);
const original = JSON.parse(JSON.stringify(m));
const accepted = new Map(prep.pending.map((p) => [p.path, p]));
const revisions = [];
const preserved = [];
const seen = new Set();
for (const domain of m.domains) for (const artifact of domain.artifacts) {
  if (!accepted.has(artifact.path)) {
    if (lf(artifact.path) !== artifact.sha256) throw new Error('Unreviewed registry drift ' + artifact.path);
    preserved.push({ domain: domain.id, ...artifact });
    continue;
  }
  const before = { ...artifact };
  const version = artifact.version.split('.').map(Number);
  if (version.length !== 3 || version.some((v) => !Number.isInteger(v))) throw new Error('Unexpected version');
  version[2]++;
  artifact.version = version.join('.');
  artifact.sha256 = accepted.get(artifact.path).lfSha256;
  seen.add(artifact.path);
  revisions.push({ domain: domain.id, before, after: { ...artifact } });
}
const additions = prep.pending.filter((p) => !seen.has(p.path)).map((p) => ({
  domain: p.path.startsWith('native/node-runtime/') ? 'F7' : 'F8',
  path: p.path, version: '0.1.0', status: 'draft', sha256: p.lfSha256,
}));
if (revisions.length !== 6 || additions.length !== 7 || preserved.length !== 543) throw new Error('Registry scope differs');
for (const { domain, ...artifact } of additions) m.domains.find((d) => d.id === domain).artifacts.push(artifact);
const bounded = {
  F7: [
    { result: 'passed', report: 'docs/progress/collaboration/node-infra/batches/recovery-parent-lifetime-20261016/validation.json', scope: '026 original bounded Linux race:old96refusal failures then14PASS entries including8parent leaves/96refusals/2affected children;reused producer execution,not rerun. Parent terminal propagation is local development recovery,not finality/funds.' },
    { result: 'passed', report: 'docs/progress/evidence/recovery-parent-lifetime-integration-2026-10-16/closure.json', scope: '015 independent bounded026 source review plus exact RecoveryParentLifetime$ selector syntax/static checks only. No Go consumer or remoteCI execution by015/017;parent IO drain/fencing and production remain unaccepted.' },
  ],
  F8: [
    { result: 'passed', report: 'docs/progress/evidence/agent-wallet-actions-2026-10-16/closure.json', scope: '014 exact historical source:strict public wallet intents/action cards/task navigation;domain12 and integration10 plus static RN artifacts. AiChatPanel/agentWork subsequently repaired016;old bundles/tests retain their own hashes,not current React/native/funds acceptance.' },
    { result: 'failed', report: 'docs/progress/collaboration/node-infra/reviews/agent-wallet-actions-quality-20261016/findings.json', scope: '027 original014 independent engineering source review needs_changes/027-Q1 UI busy after cancellation. This is a source-review failure,no runtime execution. Preserved;028 addresses only fixed016 successor.' },
    { result: 'passed', report: 'docs/progress/evidence/agent-wallet-cancel-busy-fix-2026-10-16/closure.json', scope: '016 fixed source uses opaque UI busy ownership,keeps pending CAS/cache invalidation. Old4bug witnesses and first5/6failure retained;final8PASS exact snapshot plus later only expanded first1PASS,same production source,other7not rerun. AST/VM controlled refs/setState/promises and final TS/lint/twoMetroHermes only;not9newtests/React/nativeCAS/device.' },
    { result: 'passed', report: 'docs/progress/collaboration/node-infra/reviews/agent-wallet-cancel-busy-fix-quality-20261016/review-result.json', scope: '028 fixed016 source_correction_addressed,no new actionable source findings,111fixed references/14map associations. Project executions0;no professional/React/Android/nativeCAS/model/funds approval. Original027 needs_changes retained.' },
  ],
};
for (const [id, records] of Object.entries(bounded)) m.domains.find((d) => d.id === id).modelCheck.boundedChecks.push(...records);
m.candidateVersion = '0.69.0';
m.updatedAt = new Date().toISOString();
m.scope = 'All F1-F8 remain draft.017 reviewed registration only:node026 local parent-lifetime recovery and015 exact CI selector;wallet014 public intents/action cards and016 UI busy successor accepted by028 bounded source review.6artifact patches+7new registrations,543old artifacts unchanged,total556.027 original needs_changes and all failed/intermediate/source-specific tests and bundles retained.017 runs registry/handoff metadata only,no business suites/build/API/device or original015. Runtime chain remains uninitialized/ready503;P2P/HotStuff2/sync planned. F001/professional/native auth/create-import/trusted account/simulation/sign/submit/finalized receipts/fullfreeze/funds unfinished;software0.0.1,Windows canceled.';
m.checks.artifactConsistency.report = dir + '/registration.json';
const oldRegistryMap = new Map(original.domains.flatMap((d) => d.artifacts.map((a) => [a.path, JSON.stringify(a)])));
for (const domain of m.domains) for (const artifact of domain.artifacts) {
  if (!accepted.has(artifact.path) && oldRegistryMap.get(artifact.path) !== JSON.stringify(artifact)) throw new Error('Unrelated artifact modified');
}
const newCount = m.domains.flatMap((d) => d.artifacts).length;
if (newCount !== 556 || m.domains.some((d) => d.status !== 'draft')) throw new Error('Status/count changed');
const registration = {
  at: new Date().toISOString(), batch: 'REVIEWED-CANDIDATE-INTEGRATION-20261016', dispatch: 'MANAGER-WALLET-017',
  before: '0.68.0', after: '0.69.0', baseline: prep.preimages.find((p) => p.path === manifestPath),
  revisions, additions, preservedCount: 543, preservedEntries: preserved, total: newCount,
  newRegistrationsAreNotAllNewFiles: 'recovery.go existed in old source snapshot but had no manifest entry',
  boundedEvidenceAppend: bounded, fixedClosuresAndReview: prep.fixedInputs,
  acceptedSources: prep.pending,
  sourceSnapshotBefore: { count: 839, digest: prep.sourceInventory.baselineDigest },
  expectedSnapshotAfterCount: 845, expectedSnapshotDelta: '13accepted paths+manifest only,6added/8modified includingmanifest',
  gate: '028 source_correction_addressed removes pending registration gate only;original027 remains needs_changes',
  softwareVersion: prep.softwareVersion, milestoneCompleted: false, fullProtocolFrozen: false, fundsEnabled: false,
  metadataCommands: 'actual registry consistency and handoff status/sync/check outcomes recorded separately;no business tests rerun',
};
write('registration.json', registration);
fs.writeFileSync(path.join(root, manifestPath), JSON.stringify(m, null, 2) + '\n');
const c = json('docs/progress/current.json');
const evidence = [
  { id: 'E-RECOVERY-PARENT-LIFETIME-AUTHOR-20261016', result: 'passed', path: bounded.F7[0].report, scope: bounded.F7[0].scope },
  { id: 'E-AGENT-WALLET-ACTIONS-REVIEW027-20261016', result: 'failed', path: bounded.F8[1].report, scope: bounded.F8[1].scope },
  { id: 'E-AGENT-WALLET-CANCEL-BUSY-REVIEW028-20261016', result: 'passed', path: bounded.F8[3].report, scope: bounded.F8[3].scope },
  { id: 'E-REVIEWED-CANDIDATE-INTEGRATION-20261016', result: 'passed', path: dir + '/registration.json', scope: '017精确获审候选登记：13paths同源、6patch+7newregistration/543oldpreserved，candidate0.69.0/556draft。027失败历史/028有限纠正及各版本证据分别保留；本批仅元数据检查/交接，最终raw/closure见同目录，不提升业务/专业/设备/资金。' },
];
for (const item of evidence) {
  if (c.evidence.some((e) => e.id === item.id)) throw new Error('Duplicate evidence ID ' + item.id);
}
c.evidence.push(...evidence);
const wp = c.workPackages.find((w) => w.id === 'M0.04');
wp.evidence.push(...evidence.map((e) => e.id));
wp.note += '017在028固定源纠正审阅后完成014/015/016/026联合候选登记，6条目patch+7new/543保留，candidate0.69.0/556draft。027原needs_changes与所有初失败保持；8PASS+首项扩展1PASS按精确源分列，017无业务重跑。M0.04/全冻结/资金未完成。';
c.updatedAt = new Date().toISOString();
c.session.activeWorkPackage = 'M0.04';
c.session.lastLogEntry = registration.batch;
c.session.runtimeResources = '017只读固定源/哈希/JSON与精确候选登记、freeze元数据一致性及原handoff模块status/sync/check。原Git inventory默认1MiB采集失败及工具patch匹配失败保留；仅本证据wrapper使用64MiB采集，handoff源/filter/hash不改。无TS/JS业务/Go/C/Hermes/API/凭据配置/ADB/APK/设备/原015执行。';
c.summary.implemented.push('017将node026本地父终态传播、root015唯一selector、wallet014公开工具/动作卡及016取消busy修正按028有限源审统一登记，candidate0.69.0/556draft；旧027失败和精确版本运行证据保留。只元数据交接，不增加资金或节点运行能力。');
c.resume.step = '017已核13获审paths无额外漂移，candidate0.69.0/556draft（6patch/7新增登记、543保留），028只对016纠正源码给source_correction_addressed；027原needs_changes保留，014/015/016历史pending由本批联合登记承接。实际metadata/handoff结果见reviewed-candidate-integration-2026-10-16闭包。下一实际核心前置为007责任票据与006 owner/key/publish真实持有边界的受限源码接线及未知/孤儿核查，先遵守F001/原015/认证/完整冻结门；不开放创建导入/签名或造假provider。node-client仍仅runtime，真实身份/可信账户模拟/生产提交最终回执缺失。';
c.resume.firstActions = [
  '先读reviewed-candidate-integration-2026-10-16/registration、closure与next-core-dependencies：017已在028源纠正后联合登记，旧014/015/016中pending是历史。只核新真实变化再工作，不重复旧测试/bundle/设备或被拦截015。',
  ...c.resume.firstActions.filter((s) => !s.startsWith('先读agent-wallet-cancel-busy-fix-2026-10-16/') && !s.startsWith('先读recovery-parent-lifetime-integration-2026-10-16/') && !s.startsWith('先读agent-wallet-actions-2026-10-16/')),
];
c.resume.requiredReads.unshift({ path: dir + '/registration.json', focus: '0.69.0精确登记/版本及历史失败和source-specific证据，非软件release/资金能力' }, { path: dir + '/next-core-dependencies.json', focus: '真实下一核心依赖和已有源码接口；F001/认证/全冻结/最终性门保持' });
c.resume.doNotRepeat.push('017仅候选/交接元数据登记，无新业务执行。014 domain12/old12/integration10与0168PASS+首项扩展1PASS各绑定精确源；028源审projectExecutions0，不提升React/nativeCAS/设备。新版本有实际源改动才重跑受影响验证，原015拒绝不重试。');
const n = c.collaboration.nodeInfrastructureObservation;
for (const id of ['NODE-REVIEW-AGENT-WALLET-ACTIONS-QUALITY-20261016', 'NODE-REVIEW-AGENT-WALLET-CANCEL-BUSY-FIX-QUALITY-20261016']) if (!n.reviewedBatches.includes(id)) n.reviewedBatches.push(id);
n.currentOwnerStage = '028_fixed016_source_correction_addressed_registered017;027_original_needs_changes_preserved';
n.latestWalletBusyCorrectionReview = { reference: bounded.F8[3].report, disposition: 'source_correction_addressed', originalReview: '027 needs_changes retained', projectExecutions: 0, registration: dir + '/registration.json' };
c.collaboration.coordinatorBatch = { id: registration.batch, dispatch: 'MANAGER-WALLET-017', status: 'reviewed_candidate_sources_registered_metadata_handoff_records_in_evidence', evidence: dir + '/registration.json', candidate: '0.69.0', artifacts: 556, sourceCountExpected: 845, original027: 'needs_changes retained', fixed028: 'source_correction_addressed/source only', milestoneCompleted: false, productFundingEnabled: false };
fs.writeFileSync(path.join(root, 'docs/progress/current.json'), JSON.stringify(c, null, 2) + '\n');
fs.appendFileSync(path.join(root, 'docs/progress/SESSION_LOG.md'), `\n## 2026-10-16 · ${registration.batch} · M0.04\n\n- MANAGER-WALLET-017，028固定manifest d4ae02.../result79524f...与014b5af.../015e12a.../016f7e4...匹配；028 source_correction_addressed且无新可行动项，只读源纠正判断，无新增执行/专业/设备。027原needs_changes、014旧source/raw与第一修复5过1失败均原样保留，未覆盖旧闭包。\n- 原839源摘要与当前845清单比对，仅13获审路径变化（7修改/6新增），无额外/缺证；014其余7源与闭包保持，2生产源明确以016后继替代。manifest0.68.0→0.69.0draft，6既有条目patch、7newregistration（其中recovery.go为既有源首次登记）、其余543旧artifact对象与LF保留，总556；不改协议规则/业务源码/测试/Go/rootselector/AGENTS/其他开发者改动。\n- 026旧96失败/修后14PASS为作者有限Linuxrace原证据，015源审与唯一selector静态检查单列，不当remoteCI；014领域12/整合10和各bundle只归原精确源；016最终8PASS与后继首项扩展1PASS分列、不算9个新测试，AST/VM并非React/nativeCAS/设备；027failed源审与028passed有限源纠正分别登记，model/professional/not_run和open项不提升。\n- 初准备metadata Git inventory wrapper默认buffer失败，原stack摘要/初wrapper保留；子任务只读独立观察库存1,059,799字节超过1MiB。只本批证据wrapper扩大Git ls-files capture到64MiB，执行原未改handoff模块与相同filter/hash/验证；一次apply_patch因文本不匹配原子拒绝后精确修正，无全局副作用。本批metadata实际status/freeze/sync/check命令/raw/hash与最终源比较以本目录closure/closing-verification为准，不复跑TS/业务JS/Go/C/Hermes/旧套件或设备。\n- 当前runtime链仍未初始化/ready503，M1.03 P2P、M2.01 HotStuff-2、M2.02sync保持planned；本地签名账户验证/日志恢复/Pebble不代表完整交易接纳/区块验证/出块/同步/分叉修复或最终性。下一实际核心依赖见next-core-dependencies：复用既有恢复算法/codec/provider/accountstore/Pebble，先处理007责任与006 owner/key/publish受限源码前置及未知核查，F001/原015/真实认证未解，不启用写入口、不假造可信provider/HTTP接口。\n- 仅候选登记与全局交接；软件0.0.1、无完成里程碑/commit/tag/push/发行。F001/专业/Android/认证/创建导入/可信身份账户模拟/逐笔签名/节点提交最终回执/资金和全冻结保持未完成，API语音最新决定及全部配置/数据保持，Windows取消。\n`);
console.log(JSON.stringify({ candidate: m.candidateVersion, revisions: revisions.length, additions: additions.length, preserved: preserved.length, total: newCount, softwareVersion: prep.softwareVersion, milestoneCompleted: false }));
