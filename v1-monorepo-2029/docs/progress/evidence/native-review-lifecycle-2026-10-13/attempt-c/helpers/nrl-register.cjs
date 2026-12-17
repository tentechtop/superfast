const fs = require('node:fs');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const dir = 'docs/progress/evidence/native-review-lifecycle-2026-10-13';
const read = p => JSON.parse(fs.readFileSync(p));
const write = (p, j) => fs.writeFileSync(p, JSON.stringify(j, null, 2) + '\n');
const sha = p => crypto.createHash('sha256').update(fs.readFileSync(p, 'utf8').replace(/\r\n?/g, '\n')).digest('hex');
const now = new Date().toISOString();
const review = read(`${dir}/engineering-review.json`);
const native = read(`${dir}/attempt-c/continuation/native-run.json`);
assert.equal(review.result, 'passed');
assert.equal(native.result, 'passed');
const m = read('docs/protocol-freeze/manifest.json');
const old = read('.build/nrl-old-manifest.json');
assert.deepEqual(m.domains.flatMap(d => d.artifacts), old.domains.flatMap(d => d.artifacts));
const artifacts = [
  'docs/protocol-freeze/native-account-review-lifecycle.md',
  'packages/wallet-ui/src/accountReviewLifecycle.ts',
  'packages/wallet-ui/src/accountReviewNative.ts',
  'tests/wallet-account-review-lifecycle.test.cjs',
  'tests/native/wallet-account-review-lifecycle/runner.ts',
  'tests/native/wallet-account-review-lifecycle/index.js',
];
const f8 = m.domains.find(d => d.id === 'F8');
for (const path of artifacts) {
  assert(!m.domains.some(d => d.artifacts.some(a => a.path === path)), path);
  f8.artifacts.push({ path, version: '0.1.0', status: 'draft', sha256: sha(path) });
}
const checks = [
  { result: 'passed', report: `${dir}/attempt-c/final-validation.json`, scope: 'Only shared read-only lifecycle controller/fixed RN factory: five actual exit0 commands, RN-Babel Node65/65. No prior codec/crypto/business suite replay or funds.' },
  { result: 'passed', report: `${dir}/attempt-c/continuation/native-run.json`, scope: 'Actual Android16/API36/x86_64/Hermes98 same PID5614 native monotonic expiry/AppState/notification blur-focus/touch dispose and postdispose no revival:117assertions/13events/0errors. Main host locator failure preserved and continued without process restart. No trusted state, signing or submission.' },
  { result: 'passed', report: `${dir}/engineering-review.json`, scope: 'Coordinator source/raw/APK/maps/installed bytes/PID/failure association review; prior cross-author core hashes unchanged, diagnostic revisions self-reviewed. Not independent diagnostic or professional/full-protocol approval.' },
];
f8.modelCheck.boundedChecks.push(...checks);
m.candidateVersion = '0.30.0';
m.updatedAt = now;
m.scope = 'All F1-F8 domains remain draft. Six new read-only F8 RN lifecycle artifacts reuse existing declaration review and direct native clock. Node65/65 and actual Android16 x86_64 Hermes TTL/AppState/blur-focus/touch dispose pass within recorded scope; failures and same-PID continuation preserved. Old222 artifact objects/hashes unchanged. Actual human account-sequence direction A is recorded in ADR0005; historical unselected materials remain historical. No trusted ledger, device secrets/signing, full protocol/professional/funds acceptance. Windows delivery cancelled.';
m.checks.artifactConsistency = { result: 'passed', report: 'docs/progress/evidence/native-review-lifecycle-2026-10-13.md' };
m.checks.nativeAccountReviewLifecycle = checks[1];
m.checks.accountSequenceDirectionDecision = { result: 'passed', report: 'docs/progress/evidence/account-sequence-choices-2026-10-13/user-decision.json', scope: 'Actual human direction A only. No complete executable wire/CREATE/fees/production suite or professional/funds approval.' };
write('docs/protocol-freeze/manifest.json', m);
const state = read('docs/progress/current.json');
const evidence = [
  { id: 'E-F8-NRL-NODE', result: 'passed', path: 'docs/progress/evidence/native-review-lifecycle-2026-10-13.md', source: `${dir}/attempt-c/final-validation.json`, scope: 'New lifecycle consumer/fixed RN factory only; five actual commands exit0, RN-Babel Node65/65, shared/product/runner types. No old codec/crypto replay.' },
  { id: 'E-F8-NRL-BUILD', result: 'passed', path: `${dir}/attempt-c/native-build.json`, scope: 'Six actual build/package commands exit0; independent AppId/HBC98/seven source maps/current bindings/product config preserved. Not native execution by build alone.' },
  { id: 'E-F8-NRL-NATIVE', result: 'passed', path: `${dir}/attempt-c/continuation/native-run.json`, source: `${dir}/attempt-c/continuation/native-result.json`, scope: 'Actual Android16x86_64 Hermes native clock/AppState/notification focus/touch dispose/postdispose samePID5614;117assertions/13events/0errors.45 ADB commands including one explicitly expected absent-package exit1. No signing/ledger/funds.' },
  { id: 'E-F8-NRL-REVIEW', result: 'passed', path: `${dir}/engineering-review.json`, scope: 'Coordinator checked218rawstreams/current16bindings/maps/installedAPK/PID andold222 preservation. Existing cross-author core review reused only with exact hashes; revised diagnostic self-reviewed, professionalfalse.' },
  { id: 'E-F8-NRL-INITIAL-FAILURE', result: 'failed', path: `${dir}/native-run.json`, scope: 'Real startup active had revoked TTL probe; diagnostic wrong expiry error expectation, fixed with distinct event revocation and fresh TTL. Original source/APK/report preserved.' },
  { id: 'E-F8-NRL-DEFERRED-FAILURE', result: 'failed', path: `${dir}/attempt-b/native-run.json`, scope: 'Deferred startup active/focus diagnostic observations confused new handle timing; fixed synchronous observer after controller, strict EXPIRED required. Original source/APK/report preserved.' },
  { id: 'E-F8-NRL-HIERARCHY-FAILURE', result: 'failed', path: `${dir}/attempt-c/native-run.json`, scope: 'Host locator captured SystemUI during notification collapse animation, refused missing target button. SamePID continuation waited for actual visible diagnostic and completed touch/disposal. Failure preserved.' },
];
for (const e of evidence) {
  assert(!state.evidence.some(existing => existing.id === e.id), e.id);
  state.evidence.push(e);
}
state.updatedAt = now;
state.session.lastLogEntry = 'F8-NATIVE-REVIEW-LIFECYCLE-20261013';
state.session.runtimeResources = 'superfast-m0-preview/emulator-5554保留，独立lifecyclediagnostic/c/b包和失败证据保留；最终c PID5614控制器已由实际触摸dispose、诊断final/passed。无共享构建任务、无实体手机操作、无资金或节点写入口；未观察到node-ledger交付。';
state.summary.implemented.push('F8共享RN原生声明核对生命周期：固定AppState/Androidblur-focus/JSI单调TTL/清理销毁；Node65/65，实际Android16x86_64Hermes同PID117断言/13真实事件/0错误，三失败修复保留；无可信状态/设备签名资金。');
state.summary.implemented = state.summary.implemented.map(s => s.includes('双对话协作计划和文件所有权已保存') ? '双对话协作文件所有权保持：本对话钱包/Android/全局集成，新对话隔离节点账户状态；钱包生命周期分项已完成，节点专属交付尚未观察到，生产依赖不变。' : s);
const wp = state.workPackages.find(w => w.id === 'M0.04');
wp.evidence.push(...evidence.map(e => e.id));
wp.note = 'candidate0.30/228draft：用户方向A已确认；共享原生生命周期Node65/65和Android16Hermes实际117断言/13事件通过，三失败和同PID接续保留。完整冻结/专业、安全、真实链/账户/设备签名/资金未完成；M0.04 in_progress/not_release_ready，节点交付未观察到。';
for (const id of ['B-MOBILE', 'B-FREEZE']) {
  const blocker = state.blockers.find(b => b.id === id);
  blocker.detail += ' F8-NRL共享核对真实Android16x86_64/Hermes原生时钟/AppState/通知栏焦点/触摸销毁和返回不复活分项通过；无可信账户或设备资金签名，完整平台/协议/专业仍未闭合。';
  blocker.evidence.push('E-F8-NRL-NODE', 'E-F8-NRL-NATIVE', 'E-F8-NRL-REVIEW');
}
state.resume.step = '按协作计划先读取node-ledger专属status/handoff和源码；完成交付审查及受影响集成，再集中可信账户状态/模拟上下文、共同永久序列与完整签入字段。节点未交付时继续独立规则前置，不重复已通过的同版本生命周期诊断。';
state.resume.reason = '本对话的钱包原生生命周期有限批次已完成，节点交付尚未观察到。后续复用现有模块，保持双对话文件所有权、完整冻结/安全/专业与M1→M3资金前置。';
state.resume.firstActions[1] = '读取docs/progress/collaboration/node-ledger/status.json/handoff.md（存在时）；核对其独立store/Plan复用/原子提交、nonce代际和真实失败证据，协调者才登记或修改共享接口。当前尚未观察到交付，不代写其状态或接生产入口。';
state.resume.requiredReads = state.resume.requiredReads.map(r => r.path === 'docs/protocol-freeze/native-account-review-lifecycle.md' ? { ...r, focus: '已验证的共享固定RN时钟/AppState/TTL/dispose只读适配；实际结果看native-review-lifecycle证据，不重复同版本检查' } : r);
state.resume.requiredReads.splice(2, 0, { path: 'docs/progress/evidence/native-review-lifecycle-2026-10-13.md', focus: 'Node65/65、真实Android同PID117断言/13事件、三失败修复与同进程接续；源码/APK/maps/安装字节/日志及资金未完成边界' });
state.resume.doNotRepeat.push('不重跑这版本已通过的生命周期Node/Android诊断；只有新改动、失败或未解决问题才扩大验证。诊断数据不接产品首页或签名流程。');
state.collaboration.additionalConversation.status = 'delivery_not_observed';
state.collaboration.additionalConversation.lastCheckedAtUtc = now;
state.collaboration.coordinatorBatch = { id: 'F8-NATIVE-REVIEW-LIFECYCLE-20261013', status: 'completed_bounded_batch', evidence: 'docs/progress/evidence/native-review-lifecycle-2026-10-13.md', milestoneCompleted: false, productFundingEnabled: false };
write('docs/progress/current.json', state);
const entry = `\n## 2026-10-13 · F8-NATIVE-REVIEW-LIFECYCLE-20261013 · M0.04\n\n- 用户要求按协作计划维持并完成任务；本对话完成共享原生核对生命周期有限批次。两个APP共享固定RN factory，只读review/inspect/invalidate/dispose，无可信状态、签名或资金入口。模块核心与旧codec/review/authorization原字节不变。\n- 新RN-Babel Node65/65，五个实际命令exit0：共享/产品/runner类型及格式和行为；最终独立Android构建六个实际命令exit0，七份源码maps/HBC98/APK/产品配置同源。既有其他作者核心审查按相同哈希引用；诊断两处修订由协调者自查与实际执行，不冒充独立或专业批准。\n- 实际Android16/API36/x86_64/Hermes samePID5614：原生单调TTL明确EXPIRED、Home前后台、通知栏blur/focus、实际按钮触摸dispose及再次前后台不复活；117断言/13事件/12阶段记录/0错误。installedAPK等于构建APK；root查看触摸前及final/passed截图。45个实际ADB命令（一条未安装独立包pm path预期exit1，其余0）。\n- 保留三失败：初启动active撤销被诊断错当TTL；deferred active/focus观察混淆；最后主机locator抓到通知栏动画中的SystemUI。前两只修新runner，第三在同PID继续剩余按钮/销毁步骤，无重启或跳过。218原始流/16源码绑定/maps/安装字节/PID关联复核通过，详见docs/progress/evidence/native-review-lifecycle-2026-10-13.md及engineering-review.json。\n- 六新F8draft登记candidate0.30/228，旧222artifact对象及LF摘要保留；未观察到node-ledger专属status/handoff，不代写其文件或虚构集成。下一步读取实际交付并集中账户/模拟/共同序列/完整签入接口，缺交付时独立规则前置继续。\n- HEAD b700eac9ef5d79be8cd49340fe6ef2711cebe108/其他dirty保留；完整M0/F1–F8、安全/专业/ARM/iOS/设备签名/真实链资金仍未完成，不修改软件版本或创建完成tag，Windows取消。收尾format/freeze和handoff:sync/check实际结果保存closing.json，不扩大为业务批准。\n`;
fs.appendFileSync('docs/progress/SESSION_LOG.md', entry);
console.log(JSON.stringify({ candidateVersion: m.candidateVersion, artifactCount: m.domains.flatMap(d => d.artifacts).length, newEvidence: evidence.length, milestoneCompleted: false }));
