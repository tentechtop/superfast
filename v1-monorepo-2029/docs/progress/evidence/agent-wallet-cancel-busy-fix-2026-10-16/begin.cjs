const fs = require('node:fs');
const currentPath = 'docs/progress/current.json';
const c = JSON.parse(fs.readFileSync(currentPath, 'utf8'));
const dir = 'docs/progress/evidence/agent-wallet-cancel-busy-fix-2026-10-16';
if (c.collaboration.coordinatorBatch.id === 'AGENT-WALLET-CANCEL-BUSY-FIX-20261016')
  throw new Error('Already started');
c.updatedAt = new Date().toISOString();
c.session.activeWorkPackage = 'M0.04';
c.session.runtimeResources = '016公开JS/UI busy所有权修复，保留027原needs_changes与014/015证据；只新定向受控Promise生产控制流测试、TS/lint/两端静态bundle。无API/配置读取/ADB/APK/native/Go/原015执行。登记与handoff sync/check按本批约定等待修后独立审阅，不刷新manifest或源码摘要。';
c.resume.step = '016已锁定027-Q1固定旧源和014 closure，正在修复取消任务保存后的UI busy归属；原生CAS fence/workWriteBusy保持直到落定，未知ACK必须真实重读。原014 needs_changes与本次新修复待独立审阅，全局统一登记继续pending。';
c.collaboration.coordinatorBatch = {
  id: 'AGENT-WALLET-CANCEL-BUSY-FIX-20261016', dispatch: 'MANAGER-WALLET-016',
  status: 'in_progress_targeted_ui_busy_ownership_repair', evidence: dir + '/preimages.json',
  priorReview: '027 needs_changes / 027-Q1 P2 retained', milestoneCompleted: false,
  productFundingEnabled: false, handoffSync: 'deferred_fixed016_independent_review',
};
fs.writeFileSync(currentPath, JSON.stringify(c, null, 2) + '\n');
console.log('016 current resume set; no manifest/snapshot/generated view changes');
