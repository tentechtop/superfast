const fs = require('node:fs');
const crypto = require('node:crypto');
const dir = 'docs/progress/evidence/voice-system-choice-2026-10-16';
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const save = (p, v) => fs.writeFileSync(p, JSON.stringify(v, null, 2) + '\n');
const hash = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const lf = (p) => crypto.createHash('sha256').update(fs.readFileSync(p, 'utf8').replace(/\r\n?/g, '\n')).digest('hex');
const proof = read(`${dir}/provenance-correction.json`);
if (proof.originalSystemReply.event.id !== '01a13f6f-d284-7923-bb35-895e4fcc6bae' ||
    proof.laterApiDecision.event.id !== '01a13fbd-8f44-7173-a9f3-24df32e4d001') throw Error('provenance mismatch');
const oldApi = read('docs/progress/evidence/agent-api-voice-2026-10-15/closure.json');
const currentVoice = read(`${dir}/closure.json`);
for (const s of currentVoice.sources) if (hash(s.path) !== s.rawSha256) throw Error(`source drift ${s.path}`);
const manifestPath = 'docs/protocol-freeze/manifest.json';
const m = read(manifestPath);
const c = read('docs/progress/current.json');
if (m.candidateVersion !== '0.61.0' || c.session.lastLogEntry !== 'NATIVE-FULL-SYSTEM-VOICE-CLOSE-20261016') throw Error('global state drift');
const manifestBefore = structuredClone(m);
save(`${dir}/provenance-correction-manifest-before.json`, manifestBefore);
save(`${dir}/provenance-correction-current-before.json`, c);
for (const [i, s] of currentVoice.sources.entries()) {
  const dest = `${dir}/provenance-correction-before-${i}.snapshot`;
  if (fs.existsSync(dest)) throw Error('preimage exists');
  fs.copyFileSync(s.path, dest);
}
// Restore only the three exact prior API files. Old system artifacts remain preserved.
const before = read(`${dir}/before.json`);
const restored = [];
for (const p of before.slice(2, 5)) {
  const anchor = oldApi.sources.find((s) => s.path === p.path);
  if (!anchor || hash(p.snapshot) !== anchor.rawSha256) throw Error('API preimage mismatch');
  fs.copyFileSync(p.snapshot, p.path);
  restored.push({ path: p.path, sha256: hash(p.path), priorValidatedSource: anchor,
    restoredFrom: p.snapshot, recompiled: false, reason: 'exact same previously validated API implementation' });
}
const correction = '2026-10-16 来源纠正：本对话“只用于聊天，语音仍仅用系统识别”是旧异步答案01a13f6f-d284-7923-bb35-895e4fcc6bae，question call_84c7b62df48e4dc0817ff7a6c0636984，实际到达2026-10-15 20:00:55.428（北京时间），并非10月16新用户决定。之后节点直接人类消息01a13fbd-8f44-7173-a9f3-24df32e4d001于2026-10-15 21:25:50.020明确“还有会提示手机未安装语言识别服务 需要用Api”，已核对read_thread及原始事件。因此恢复这一较新的API语音方向：按住录音、松开转写为可编辑草稿，不自动发送；沿用已授权配置边界，不读取凭据或改变用户配置。来源及误判纠错见docs/progress/evidence/voice-system-choice-2026-10-16/provenance-correction.json。旧系统识别包/源码/记录完整保留，不重复打包。';
for (const p of before.slice(0, 2)) {
  let text = fs.readFileSync(p.path, 'utf8');
  text = text.replace('2026-10-16 本对话用户最新直接回复：', '历史来源误判（已由上方纠正）：2026-10-16 本对话用户最新直接回复：');
  const pos = text.indexOf('\n');
  fs.writeFileSync(p.path, text.slice(0, pos + 1) + '\n' + correction + '\n' + text.slice(pos + 1));
}
const contract = 'docs/protocol-freeze/agent-local-work-and-api-voice-candidate.md';
let text = fs.readFileSync(contract, 'utf8').replace('## 2026-10-16 当前直接用户决定', '## 2026-10-16 来源误判记录（已纠正）');
const pos = text.indexOf('\n');
fs.writeFileSync(contract, text.slice(0, pos + 1) + '\n## 2026-10-16 当前来源核对与纠错\n\n' + correction + '\n\n下方“仅系统识别”段落保留当时的误判历史，不能作为当前要求。当前代码已恢复本文件原API语音管线，精确匹配5db25b4f原批次的已验证源码；本次不重复构建、不安装、不录音或请求API。\n' + text.slice(pos + 1));
const revisions = [];
for (const p of [...restored.map((s) => s.path), contract]) {
  const entry = m.domains.flatMap((d) => d.artifacts).find((s) => s.path === p);
  const index = currentVoice.sources.findIndex((s) => s.path === p);
  const preimage = `${dir}/provenance-correction-before-${index}.snapshot`;
  if (lf(preimage) !== entry.sha256) throw Error('registry preimage mismatch');
  revisions.push({ before: { ...entry }, preimage, afterVersion: '0.2.1', afterSha256: lf(p) });
  entry.version = '0.2.1'; entry.sha256 = lf(p);
}
const changed = new Set(revisions.map((r) => r.before.path));
let preserved = 0;
for (const entry of manifestBefore.domains.flatMap((d) => d.artifacts)) {
  if (changed.has(entry.path)) continue;
  const now = m.domains.flatMap((d) => d.artifacts).find((s) => s.path === entry.path);
  if (JSON.stringify(now) !== JSON.stringify(entry)) throw Error('unrelated artifact changed');
  preserved++;
}
m.candidateVersion = '0.61.1'; m.updatedAt = new Date().toISOString();
save(manifestPath, m);
save(`${dir}/provenance-correction-manifest-revisions.json`, { before: '0.61.0', after: '0.61.1',
  revisions, preserved, total: m.domains.reduce((n, d) => n + d.artifacts.length, 0), draft: true, softwareVersion: '0.0.1' });
const apiApk = '.build/agent-api-voice-2026-10-15/wallet-agent-api-voice.apk';
if (hash(apiApk) !== '5db25b4f1163639ab873acd8f1ce7eadd1985914ccdb3fe963c0688503058ac0') throw Error('prior API APK changed');
save(`${dir}/provenance-correction-restoration.json`, {
  status: 'verified_later_api_direction_restored', proof: `${dir}/provenance-correction.json`,
  restored, currentInstructions: before.slice(0, 2).map((s) => ({ path: s.path, sha256: hash(s.path) })),
  contract: { path: contract, sha256: hash(contract) },
  priorApiApk: { path: apiApk, sha256: hash(apiApk), rebuilt: false, installed: false },
  preservedSystemApk: currentVoice.apk,
  checksReused: 'exact prior API native/TS sources and APK; no same-version compile/test/package rerun',
  deviceOrCredentialOperations: false, noFreshHumanReplyInCorrectionTurn: true,
  productOrFundsApproval: false, professionalReview: 'not_run',
});
console.log(JSON.stringify({ restored: restored.length, candidate: m.candidateVersion, preserved, packageRebuilt: false }));
