const fs = require('node:fs');
const crypto = require('node:crypto');
const dir = 'docs/progress/evidence/voice-system-choice-2026-10-16';
const files = [
  'C:/Users/hcg/.codex/sessions/2026/10/15/rollout-2026-10-15T19-21-54-01a13f4c-176f-7152-b95d-2e78c43219cb.jsonl',
  'C:/Users/hcg/.codex/sessions/2026/10/15/rollout-2026-10-15T19-49-07-01a13f65-045e-7c52-8b21-c46469c0deb6.jsonl',
];
const question = 'call_84c7b62df48e4dc0817ff7a6c0636984';
const api = '还有会提示手机未安装语言识别服务 需要用Api';
const matches = [];
for (const file of files) {
  let lineNumber = 0;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    lineNumber++;
    if (!line) continue;
    const r = JSON.parse(line), p = r.payload;
    if (!p) continue;
    let text;
    if (r.type === 'event_msg' && p.type === 'user_message') text = p.message;
    else if (r.type === 'response_item' && p.role === 'user')
      text = (p.content ?? []).filter((c) => c.type === 'input_text' || c.type === 'text').map((c) => c.text).join('\n');
    if (typeof text !== 'string') continue;
    const normalized = text.trim();
    const isReply = normalized.startsWith('<send_user_message_question_reply>') && normalized.includes(question);
    if (!isReply && normalized !== api) continue;
    if (/sk-[A-Za-z0-9_-]{8,}/.test(text)) throw Error('unexpected credential in selected event; refusing persistence');
    matches.push({ sourceFile: file, lineNumber, timestamp: r.timestamp,
      recordType: r.type, payloadType: p.type ?? null, role: p.role ?? null,
      payloadId: p.id ?? null, text, rawEventSha256: crypto.createHash('sha256').update(line).digest('hex') });
  }
}
fs.writeFileSync(`${dir}/provenance-raw-events.json`, JSON.stringify({
  queriedAt: new Date().toISOString(), scope: 'exact selected user events only; no full rollout or credentials copied',
  matches,
}, null, 2) + '\n');
console.log(JSON.stringify(matches.map(({ sourceFile, lineNumber, timestamp, recordType, payloadType, payloadId, text }) =>
  ({ sourceFile, lineNumber, timestamp, recordType, payloadType, payloadId, text }))));
