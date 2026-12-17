const fs = require('node:fs');
const crypto = require('node:crypto');
const dir = 'docs/progress/evidence/voice-system-choice-2026-10-16';
const paths = [
  'AGENTS.md', 'superfast-wallet/AGENTS.md',
  'native/ai-access/android/src/main/java/com/superfast/aiaccess/WalletSpeechModule.kt',
  'packages/wallet-ui/src/VoiceHold.tsx', 'packages/wallet-ui/src/VoiceSettings.tsx',
  'docs/protocol-freeze/agent-local-work-and-api-voice-candidate.md',
];
const manifest = JSON.parse(fs.readFileSync('docs/protocol-freeze/manifest.json', 'utf8'));
fs.writeFileSync(`${dir}/manifest-before.json`, JSON.stringify(manifest, null, 2) + '\n');
const before = paths.map((path, i) => {
  const bytes = fs.readFileSync(path);
  const snapshot = `${dir}/before-${i}.snapshot`;
  if (fs.existsSync(snapshot)) throw Error('preimage exists');
  fs.writeFileSync(snapshot, bytes);
  return { path, snapshot, sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
});
fs.writeFileSync(`${dir}/before.json`, JSON.stringify(before, null, 2) + '\n');
const decision = '2026-10-16 本对话用户最新直接回复：“只用于聊天，语音仍仅用系统识别”。此回复覆盖下文跨对话转交的API语音决定。当前按住说话仅调用系统SpeechRecognizer，OpenAI key只用于聊天；不复用聊天凭据转写、不显示API语音配置。已有配置数据保留，缺少系统识别服务如实提示并等待安装可用服务，松开只生成可编辑草稿，不自动发送。历史API实现及验证保留为被替代记录，不作为当前入口。';
for (const p of paths.slice(0, 2)) {
  const old = fs.readFileSync(p, 'utf8');
  const pos = old.indexOf('\n');
  fs.writeFileSync(p, old.slice(0, pos + 1) + '\n' + decision + '\n' + old.slice(pos + 1));
}
const target = paths[2];
const old = fs.readFileSync('docs/progress/evidence/agent-api-voice-2026-10-15/WalletSpeechModule.system-only.snapshot', 'utf8');
let speech = old.replace('id < 1 ||', '!id.isFinite() || id < 1 ||')
  .replace('text.isNullOrBlank() || text.length > 8000', 'text.isNullOrBlank()')
  .replace('private var closed = false', '@Volatile private var closed = false')
  .replace('private fun finish(session: Session, code: String?, text: String?) {',
    'private fun finish(session: Session, requestedCode: String?, text: String?) {')
  .replace('if (current !== session) return\n    current = null',
    'if (current !== session) return\n    val code = if (requestedCode == null && (closed || context.lifecycleState != LifecycleState.RESUMED)) "CANCELLED" else requestedCode\n    current = null')
  .replace('override fun invalidate() { main.post { closed = true;', 'override fun invalidate() { closed = true; main.post {');
// The preserved source may use CRLF. Normalize before exact source edits.
if (!speech.includes('val code = if (requestedCode')) {
  speech = speech.replace('if (current !== session) return\r\n    current = null',
    'if (current !== session) return\r\n    val code = if (requestedCode == null && (closed || context.lifecycleState != LifecycleState.RESUMED)) "CANCELLED" else requestedCode\r\n    current = null');
}
if (speech.includes('8000') || !speech.includes('val code = if (requestedCode') || !speech.includes('!id.isFinite()')) throw Error('system source edit failed');
fs.writeFileSync(target, speech);
const contract = paths[5];
const historical = fs.readFileSync(contract, 'utf8');
const pos = historical.indexOf('\n');
fs.writeFileSync(contract, historical.slice(0, pos + 1) + '\n## 2026-10-16 当前直接用户决定\n\n' + decision + '\n\n系统识别不读SpeechConfig或聊天vault，不创建音频文件或App音频HTTP请求。保留权限、单手势/取消/超时/后台和迟到结果拒绝；完整识别文字不新增固定长度拒收。语音服务页仅检查实际系统服务并显示可展开帮助。系统服务自身是否联网、支持中文或离线由其实现决定，不承诺离线。下文API语音段落描述历史批次，已由本节替代；Agent记忆/任务/搜索及其配置保持。\n' + historical.slice(pos + 1));
fs.writeFileSync(`${dir}/user-decision.json`, JSON.stringify({
  source: 'latest direct human reply in this conversation, 2026-10-16',
  answer: '只用于聊天，语音仍仅用系统识别',
  supersedes: '2026-10-15 cross-thread API voice decision',
  keyValueStoredHere: false, chatConfigMutation: false, voiceConfigDeletion: false,
  runtime: 'system SpeechRecognizer only; no App transcription API fallback',
}, null, 2) + '\n');
console.log('preimages saved; direct decision and system native source applied');
