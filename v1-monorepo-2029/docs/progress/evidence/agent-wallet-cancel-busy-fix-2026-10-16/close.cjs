const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '../../../..');
const dir = path.relative(root, __dirname).replaceAll('\\', '/');
const batch = 'AGENT-WALLET-CANCEL-BUSY-FIX-20261016';
const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(path.join(root, p))).digest('hex');
const item = (p) => ({ path: p, sha256: sha(p) });
const lf = (p) => crypto.createHash('sha256').update(fs.readFileSync(path.join(root, p), 'utf8').replaceAll('\r\n', '\n')).digest('hex');
const write = (p, value) => fs.writeFileSync(path.join(root, p), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
if (fs.existsSync(path.join(__dirname, 'closure.json'))) throw new Error('Already closed');
const prep = read(dir + '/preimages.json');
for (const record of prep.records)
  if (sha(dir + '/' + record.preimage) !== record.sha256) throw new Error('Preimage drift ' + record.preimage);
for (const record of [prep.priorClosure, ...prep.review])
  if (sha(record.path) !== record.sha256) throw new Error('Old evidence drift ' + record.path);
for (const [current, old] of [
  ['docs/protocol-freeze/manifest.json', dir + '/manifest-before.json'],
  ['docs/progress/source-snapshot.json', dir + '/source-snapshot-before.json'],
]) if (sha(current) !== sha(old)) throw new Error('Premature registration ' + current);
const changed = ['AiChatPanel.tsx', 'agentWork.ts'].map((n) => 'packages/wallet-ui/src/' + n);
const finalChecks = ['typecheck', 'changed-lint', 'wallet-Metro', 'wallet-Hermes', 'admin-Metro', 'admin-Hermes'];
for (const name of finalChecks) {
  const data = read(dir + '/' + name + '.final.metadata.json');
  if (data.exitCode !== 0 || !data.sourceUnchanged || sha(data.raw) !== data.rawSha256)
    throw new Error('Final check failed/drift ' + name);
  for (const record of data.sourcesAfter)
    if (sha(record.path) !== record.sha256) throw new Error('Final source drift ' + name);
}
const before = read(dir + '/handlers-before.metadata.json');
const first = read(dir + '/handlers-after.metadata.json');
const final = read(dir + '/handlers-after-final.metadata.json');
const followup = read(dir + '/handlers-followup-final.metadata.json');
if (before.exitCode !== 0 || first.exitCode !== 1 || final.exitCode !== 0 || followup.exitCode !== 0)
  throw new Error('Unexpected test history');
for (const metadata of [before, first, final, followup]) {
  for (const record of metadata.artifacts)
    if (sha(record.path) !== record.sha256) throw new Error('Test artifact drift ' + record.path);
  for (const record of metadata.raw)
    if (sha(dir + '/' + record.file) !== record.sha256) throw new Error('Test raw drift ' + record.file);
}
if (sha(followup.test.path) !== followup.test.sha256) throw new Error('Followup final test drift');
for (const record of final.sourceSnapshots)
  if (sha(dir + '/' + record.path) !== record.sha256) throw new Error('Eight-pass test snapshot drift');
const associationPath = followup.artifacts.find((r) => r.path.endsWith('/input-association.json')).path;
const association = read(associationPath);
for (const source of changed) {
  const record = association.inputs.find((r) => r.path === source);
  if (!record || sha(source) !== record.sha256) throw new Error('Final test input missing/drift ' + source);
}
const old014 = read(prep.priorClosure.path);
for (const record of old014.sources.filter((r) => !changed.includes(r.path)))
  if (sha(record.path) !== record.sha256) throw new Error('Unowned014 change ' + record.path);
const sources = [...changed, followup.test.path].map((p) => ({ ...item(p), lfSha256: lf(p) }));
for (const p of changed) {
  const name = path.basename(p);
  fs.copyFileSync(path.join(root, p), path.join(__dirname, name + '.fixed.snapshot'), fs.constants.COPYFILE_EXCL);
  const result = spawnSync('git', ['diff', '--no-index', '--', path.join(__dirname, name + '.before'), path.join(root, p)],
    { encoding: 'utf8', windowsHide: true });
  if (result.status !== 1) throw new Error('Missing source diff ' + p);
  fs.writeFileSync(path.join(__dirname, name + '.diff'), result.stdout, { flag: 'wx' });
}
const productSources = old014.sources.filter((r) => !r.path.startsWith('tests/')).map((r) => r.path);
const bundleArtifacts = [];
const sourceMapBindings = [];
for (const product of ['wallet', 'admin']) {
  const prefix = '.build/agent-wallet-cancel-busy-fix-2026-10-16.final/' + product;
  for (const name of ['index.android.bundle', 'index.android.bundle.map', 'index.android.hbc'])
    bundleArtifacts.push(item(prefix + '/' + name));
  const map = read(prefix + '/index.android.bundle.map');
  const matched = productSources.map((source) => {
    const indices = map.sources.flatMap((p, i) => p.replaceAll('\\', '/').endsWith(source) ? [i] : []);
    if (indices.length !== 1 || map.sourcesContent[indices[0]].replaceAll('\r\n', '\n') !== fs.readFileSync(path.join(root, source), 'utf8').replaceAll('\r\n', '\n'))
      throw new Error('Source map mismatch ' + product + ' ' + source);
    return { ...item(source), index: indices[0] };
  });
  sourceMapBindings.push({ product, matched });
}
const priorPendingPath = 'docs/progress/evidence/recovery-parent-lifetime-integration-2026-10-16/pending-registration.json';
const priorPending = read(priorPendingPath);
const pending = priorPending.pending.map((record) => {
  if (!changed.includes(record.path) && sha(record.path) !== record.rawSha256)
    throw new Error('Pending external drift ' + record.path);
  return changed.includes(record.path)
    ? { path: record.path, rawSha256: sha(record.path), lfSha256: lf(record.path), origin: 'wallet014_repaired016' }
    : record;
});
pending.push({ path: followup.test.path, rawSha256: sha(followup.test.path), lfSha256: lf(followup.test.path), origin: 'wallet016_new_production_handler_tests' });
const manifest = read(dir + '/manifest-before.json');
const snapshot = read(dir + '/source-snapshot-before.json');
write(dir + '/pending-registration.json', {
  prior: item(priorPendingPath), pending,
  gate: '027 original014 needs_changes retained;016 fixed-source independent review required before combined registration',
  manifestUnchanged: { candidate: manifest.candidateVersion, artifacts: manifest.domains.flatMap((d) => d.artifacts).length },
  snapshotUnchanged: { count: snapshot.entries.length, digest: snapshot.sourceDigest },
  noSyncOrRegistryRefresh: true,
});
const rawFinal = fs.readFileSync(path.join(__dirname, 'handlers-after-final.stdout.raw.txt'), 'utf8');
const tests = Number(rawFinal.match(/(?:#|ℹ) tests (\d+)/)?.[1]);
const pass = Number(rawFinal.match(/(?:#|ℹ) pass (\d+)/)?.[1]);
const fail = Number(rawFinal.match(/(?:#|ℹ) fail (\d+)/)?.[1]);
if (!tests || pass !== tests || fail !== 0) throw new Error('Final test summary missing');
const followupRaw = fs.readFileSync(path.join(__dirname, 'handlers-followup-final.stdout.raw.txt'), 'utf8');
const followupPass = Number(followupRaw.match(/(?:#|ℹ) pass (\d+)/)?.[1]);
const followupFail = Number(followupRaw.match(/(?:#|ℹ) fail (\d+)/)?.[1]);
if (followupPass !== 1 || followupFail !== 0) throw new Error('Targeted followup summary missing');
const evidenceFiles = fs.readdirSync(__dirname).filter((n) => fs.statSync(path.join(__dirname, n)).isFile()).map((n) => item(dir + '/' + n));
const closure = {
  at: new Date().toISOString(), batch, dispatch: 'MANAGER-WALLET-016',
  stage: 'ui_busy_ownership_fixed_targeted_js_static_passed_independent_review_pending',
  sources, original014Closure: prep.priorClosure, original027Review: prep.review,
  productionChange: 'UI waiting has an opaque owner;five storage entry points begin/finish their own owner;stop cancels UI waiting but not native CAS/workWriteBusy;finish ignores stale owner;setup reconciles state even if unmounted cleanup skipped setter;result epoch checks retained',
  ownershipAndFunds: 'Public task/UI state only;existing CAS fence unchanged,no new financial authority or storage contract',
  history: {
    old027: { metadata: item(dir + '/handlers-before.metadata.json'), disposition: 'four expected bug witnesses;exit0 means old stuck-busy reproduced,not repaired acceptance' },
    firstRepair: { metadata: item(dir + '/handlers-after.metadata.json'), disposition: '6 tests/5pass/1fail;actual same-ref effect cleanup/setup residual busy;source/test snapshots retained' },
    final: { metadata: item(dir + '/handlers-after-final.metadata.json'), tests, pass, fail },
    followup: { metadata: item(dir + '/handlers-followup-final.metadata.json'), pass: 1, scope: 'Only expanded first test:actual subsequent changeWork CAS uses reread revision23 and accepts24;seven unchanged tests not rerun;prior8-pass snapshot retained' },
    initialStatic: 'earlier source had passing TS/lint/two Metro+Hermes;retained as intermediate evidence only,final checks rerun after proven lifecycle defect repair',
  },
  finalChecks: finalChecks.map((n) => item(dir + '/' + n + '.final.metadata.json')),
  bundleArtifacts, sourceMapBindings, evidenceFiles,
  review: { internal: dir + '/peer-review.json', independentFixed016: 'pending manager followup;original027 needs_changes is not overwritten', professional: 'not_run' },
  executionBoundary: 'AST-extracted production handlers/public busy,cancel,reload and lifecycle callbacks with actual shared helpers and controlled refs/setState/public Promise fixtures;not React renderer/AppState events/native CAS/device',
  notRun: ['old domain12/old unaffected business suites', 'Go/C/original015', 'real model/API/credential access', 'ADB/APK/device/React rendering/native storage/funds', 'remote CI/Windows delivery'],
  pendingRegistration: item(dir + '/pending-registration.json'), globalManifestAndSnapshotUnchanged: true,
  handoffSync: 'deferred until fixed016 independent review', handoffCheck: 'not repeated;014 known stale generated-view exit1 retained,not claimed passed',
  F001: 'open', original015Retried: false, B_SEC: 'open', fullProtocolFrozen: false,
  fundsEnabled: false, softwareVersion: read('package.json').version, milestoneCompleted: false,
};
const c = read('docs/progress/current.json');
const evidenceId = 'E-' + batch;
if (c.evidence.some((entry) => entry.id === evidenceId)) throw new Error('Duplicate closing evidence');
write(dir + '/closure.json', closure);
write(dir + '/handoff.json', {
  batch, dispatch: 'MANAGER-WALLET-016', closure: item(dir + '/closure.json'), status: closure.stage,
  oldReview: '027-Q1 / needs_changes preserved', fixedReview: 'required independent source review pending',
  validation: { targetedPublicHandlerTests: { tests, pass, fail, laterExpandedFirstTestPass: 1, otherSevenNotRerun: true }, static: 'TS/lint/both Metro+Hermes final passed;7 product sources in each map' },
  registration: 'wallet014+wallet016+node026+rootselector pending;no global manifest/snapshot/sync',
  next: 'Manager obtains bounded independent review of exact016 sources and recorded first failure/final repair;only accepted exact delta may enter combined registration. Do not repeat old suites/device or blocked015.',
  fundsEnabled: false, milestoneCompleted: false,
});
c.evidence.push({ id: evidenceId, path: dir + '/closure.json', result: 'passed', scope: '016定向JS生产控制流'+tests+'项通过，后续仅首项扩展复核实际下一CAS使用新revision通过，其他7项未重复；最终两端静态编译通过。旧027四反例/第一修复5过1失败原记录保留。非React/设备/原生CAS验收；修后独立源审与统一登记仍pending。' });
const wp = c.workPackages.find((entry) => entry.id === 'M0.04');
wp.evidence.push(evidenceId);
wp.note += '016修027-Q1 UI忙碌归属，保留CAS栅栏/未知ACK重读；生产控制流定向JS和最终TS/lint/两端静态编译通过，第一次修复effect重入失败已真实保存后修正。修后独立审阅/全局登记待办，不提升钱包资金/专业/全冻结。';
c.updatedAt = new Date().toISOString();
c.session.lastLogEntry = batch;
c.session.runtimeResources = '016仅公开AST/VM生产handler/helper受控Promise测试、TS/lint和wallet/admin Metro/Hermes静态编译。旧027反例1次，第一修复5/6失败、最终8PASS及首项后续CAS扩展定向1PASS（其余7未重复）记录保存；没有真实API/配置读取/ADB/APK/设备/native/Go/C/原015。原014/015/027与manifest/snapshot保留，统一登记/handoff sync-check等待修后独立review。';
c.resume.step = '016已修取消任务保存后UI busy归属，真实CAS/writeBusy保留至落定；同页读取新revision并实际下一CAS使用它与旧owner保护定向通过，effect cleanup/setup首轮残留反例已修。8项通过后仅首项扩展定向1PASS、其余7项未重复；TS/lint/两端静态编译绑定最终生产源。027旧needs_changes保留，先审精确016修后源/失败/最终证据，再统一登记wallet014/node026/rootselector/016；现在不sync刷新旧摘要。';
c.resume.firstActions.unshift('先读agent-wallet-cancel-busy-fix-2026-10-16/closure、peer-review和pending-registration：027原needs_changes不改，016已保存原四反例、第一修复5/6失败与最终修复。需要管理者独立审精确固定源，未批准前manifest/snapshot/sync继续pending，不复跑旧领域/Go/原015/设备。');
c.resume.requiredReads.unshift({ path: dir + '/closure.json', focus: '016新旧busy owner接线、实际生产JS动态范围/失败和最终source map绑定；非React/设备/native CAS' }, { path: dir + '/pending-registration.json', focus: '014+016 wallet/026Go/rootselector联合待登记，精确源与独立审阅门' });
c.collaboration.coordinatorBatch = { id: batch, dispatch: 'MANAGER-WALLET-016', status: closure.stage,
  evidence: dir + '/closure.json', originalReview: '027 needs_changes retained', fixedReview: 'independent pending',
  milestoneCompleted: false, productFundingEnabled: false, handoffSync: 'deferred_fixed016_independent_review' };
c.collaboration.nodeInfrastructureObservation.currentOwnerStage = '027_completed_needs_changes;016_repair_delivered_pending_independent_review';
fs.writeFileSync(path.join(root, 'docs/progress/current.json'), JSON.stringify(c, null, 2) + '\n');
fs.appendFileSync(path.join(root, 'docs/progress/SESSION_LOG.md'), `\n## 2026-10-16 · ${batch} · M0.04\n\n- MANAGER-WALLET-016固定014 closure b5afcf...与027正式needs_changes/Q1，先存两源/全局前像；旧源AST生产函数、公开cancel/busy/reload与真实CAS helper单次有界反例：动作cancel/resume×resolve/reject四项busy仍true而fence已落定/cache为空。exit0仅表示预期旧bug被观察，非修复通过；测试/runner源像与完整raw保留。\n- 仅AiChatPanel/agentWork加独立UI owner，五个storage入口同步begin/finally按身份finish，stopOperation释放UI等待并保留真实workWriteBusy/CAS fence，未知ACK清cache直至真实重读。旧结果/导航epoch检查保留，storage同步active guard防同帧夺占；无资金权限或新journal。\n- 首次修复动态6项5PASS/1FAIL，同refs effect cleanup在mounted=false跳过setState，重新setup且writepending留下busy=true；原失败/raw/源/测试快照保留。cancel即使owner为空也重同步false，仍由mounted门控；最终新生产控制流${tests}PASS。迟到Promise通知窗口与真正旧finally覆盖按测试实据分别表述。\n- 最终TS/lint、wallet/admin Metro+Hermes均exit0，两个map各7产品源精确绑定；第一修复已过静态记录保留为中间源，不混最终。AST/VM实际生产函数与helper使用受控refs/setState/AppState及公开Promise fixture，没有React渲染/真实生命周期事件/Android native CAS/真实API/用户配置读取；旧domain/无影响业务/Go/C/原015未复跑。\n- 内部只读源审与夹具审查用于补证，非管理者后续独立固定源批准。027原needs_changes不覆盖；manifest0.68.0/549draft与旧839snapshot精确保持，wallet014+016/node026/rootselector联合登记继续pending，不sync或重复已知过期handoff检查掩盖未审源。\n- 软件0.0.1，本批非完整里程碑，无commit/tag/push/发行；B-SEC/F001/原015拒绝/专业/完整冻结/创建导入/原生签名/可信模拟/提交/真实回执和资金保持未完成。下一由管理者审016固定交付后再决定联合登记。\n`);
console.log(JSON.stringify({ stage: closure.stage, tests, pass, fail, sourceMapAssociations: sourceMapBindings.reduce((sum, value) => sum + value.matched.length, 0), registration: 'pending', globalSnapshotManifest: 'unchanged' }));
