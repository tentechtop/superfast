const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '../../../..');
const currentPath = path.join(root, 'docs/progress/current.json');
const bytes = fs.readFileSync(currentPath);
fs.writeFileSync(path.join(__dirname, 'current-before-focus-fix.json'), bytes, { flag: 'wx' });
const c = JSON.parse(bytes);
const corrections = [];
const replacements = new Map([
  ['docs/progress/evidence/agent-wallet-cancel-busy-fix-2026-10-16/pending-registration.json', '016历史待登记矩阵，已由028源纠正和017联合登记承接；原文件保留当时状态，当前登记以017为准'],
  ['docs/progress/evidence/recovery-parent-lifetime-integration-2026-10-16/pending-registration.json', '015当时027尚无结论的历史矩阵；028纠正后已在017统一登记2Go/rootselector/wallet，原前像不改'],
  ['docs/progress/evidence/agent-wallet-actions-2026-10-16/closure.json', '014原公开工具/动作卡/精确版本证据与写栅栏；其历史登记延后已由017承接，两生产源以016精确后继为准'],
  ['docs/progress/evidence/agent-wallet-actions-2026-10-16/pending-registration.json', '014历史5既有+4新wallet矩阵及026当时待审记录；028/017后当前登记已完成，不覆盖历史源/hash'],
]);
for (const record of c.resume.requiredReads) if (replacements.has(record.path)) {
  corrections.push({ path: record.path, before: record.focus, after: replacements.get(record.path) });
  record.focus = replacements.get(record.path);
}
if (corrections.length !== 4) throw new Error('Unexpected resume entries');
c.updatedAt = new Date().toISOString();
fs.writeFileSync(currentPath, JSON.stringify(c, null, 2) + '\n');
fs.appendFileSync(path.join(root, 'docs/progress/SESSION_LOG.md'), '\n- 017有限只读登记复核确认6/7/543、领域完整model/professional/open状态均保留；发现当前resume.requiredReads仍称联合待登记。仅将4条focus标为历史矩阵已由017登记，旧闭包/原scope不改；因此仅以独立final记录重新生成/核对交接视图，freeze/业务与原source摘要不重复验证。\n');
fs.writeFileSync(path.join(__dirname, 'current-focus-correction.json'), JSON.stringify({
  reason: 'Bounded read-only review found one stale current pending instruction;four related current focus labels clarified together',
  beforeSha256: crypto.createHash('sha256').update(bytes).digest('hex'), corrections,
  statusChanged: false, historicalEvidenceChanged: false, rerunRequired: 'handoff sync/check generated views only;no freeze or business checks repeated',
}, null, 2) + '\n', { flag: 'wx' });
console.log('4 current focus labels clarified;historical evidence and all statuses retained');
