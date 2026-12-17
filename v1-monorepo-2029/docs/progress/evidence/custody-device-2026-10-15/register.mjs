import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const dir = 'docs/progress/evidence/custody-device-2026-10-15';
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const save = (path, value, flag = 'w') => writeFileSync(path,
  JSON.stringify(value, null, 2) + '\n', { flag });
const hash = (path) => createHash('sha256').update(
  readFileSync(path, 'utf8').replaceAll('\r\n', '\n')).digest('hex');
const before = read(`${dir}/manifest-before.json`);
const manifest = read('docs/protocol-freeze/manifest.json');
assert.deepEqual(manifest, before);
assert.equal(manifest.candidateVersion, '0.54.0');
const oldArtifacts = before.domains.flatMap((domain) => domain.artifacts);
assert.equal(oldArtifacts.length, 422);
const revisedPaths = [
  'native/wallet-custody/android/src/main/java/com/superfast/walletcustody/AndroidVaultKeys.java',
  'native/wallet-custody/android/README.md',
  'tests/native/android-vault-key/README.md',
  '.github/workflows/foundation.yml',
];
const revisions = [];
for (const domain of manifest.domains) {
  for (const artifact of domain.artifacts) {
    if (revisedPaths.includes(artifact.path)) {
      const old = structuredClone(artifact);
      artifact.version = artifact.path.endsWith('foundation.yml') ? '0.3.0' : '0.2.0';
      artifact.sha256 = hash(artifact.path);
      assert.notEqual(artifact.sha256, old.sha256);
      revisions.push({ before: old, after: structuredClone(artifact) });
    } else {
      assert.equal(hash(artifact.path), artifact.sha256, artifact.path);
    }
  }
}
assert.equal(revisions.length, 4);
const additions = [
  'docs/protocol-freeze/android-vault-aead-candidate.md',
  'native/wallet-custody/android/src/main/java/com/superfast/walletcustody/VaultAeadOperation.java',
  'native/wallet-custody/android/src/main/java/com/superfast/walletcustody/AndroidVaultAead.java',
  'tests/native/android-vault-key/VaultAeadPublicTest.java',
  'tests/native/android-vault-key/WalletCustodyInstrumentation.java',
  'tests/native/android-vault-key/InstrumentationManifest.xml',
  'tests/native/android-vault-key/generate-aead-fixtures.mjs',
  'tests/native/android-vault-key/run-aead.mjs',
  '.github/workflows/android-vault-aead.yml',
  'scripts/check.mjs',
];
const f8 = manifest.domains.find((domain) => domain.id === 'F8');
for (const path of additions) {
  assert(!oldArtifacts.some((artifact) => artifact.path === path));
  f8.artifacts.push({ path, version: '0.1.0', status: 'draft', sha256: hash(path) });
}
manifest.candidateVersion = '0.55.0';
manifest.updatedAt = new Date().toISOString();
manifest.scope = 'All F1-F8 remain draft. Four explicit artifact revisions and ten new registrations,432 total;418 old objects/LF unchanged. Native one-attempt AEAD and public software Cipher tests on JDK/physical Android shell only. Real device securefalse/create-open DEVICE_LOCK_REQUIRED; APP UID instrumentation install refused. No custody/authentication/funds/fullfreeze/professional acceptance, no completed milestone/tag; Windows delivery canceled.';
const bounded = { result: 'passed', report: `${dir}/refusal.json`, scope:
  'New public synthetic one-attempt AEAD only: JDK and physical11785d69/API36 shell software Cipher14groups7663assertions each; three Node/OpenSSL references. Current Java5sources unchanged; actual device securefalse/create-open refusal. Not APP UID/Keystore authentication/native secrets/full custody or funds. Duplicate14groups in refusal continuation are not added coverage.' };
f8.modelCheck.boundedChecks.push(bounded);
manifest.checks.androidVaultAeadPrerequisite = bounded;
manifest.checks.androidVaultAeadIndependentReview = { result: 'not_run',
  report: `${dir}/source-association.json`, scope:
    'Only author self review/source association; independent engineering and professional review not_run.' };
save('docs/protocol-freeze/manifest.json', manifest);

const state = read('docs/progress/current.json');
const pack = state.workPackages.find((entry) => entry.id === 'M0.04');
assert.equal(pack.status, 'in_progress');
const evidence = [
  { id: 'E-F8-VAULT-AEAD-RUNTIME', path: `${dir}/refusal.json`, result: 'passed',
    scope: bounded.scope },
  { id: 'E-F8-CUSTODY-PHYSICAL-CAPABILITY', path: `${dir}/capability-only.json`, result: 'passed',
    scope: 'Physical11785d69/API36 currentuser0 shellUID2000 securefalse/create-open DEVICE_LOCK_REQUIRED. No keys generated; software AEAD groups explicitly skipped in final capability-only continuation. Not APP UID or authenticated custody.' },
  { id: 'E-F8-CUSTODY-APP-INSTALL', path: `${dir}/installation-failure.json`, result: 'failed',
    scope: 'Single adb install command incremental/automatic streamed both INSTALL_FAILED_USER_RESTRICTED; no further install attempt. Target APP UID capability remains not_run.' },
  { id: 'E-F8-VAULT-AEAD-REVIEW', path: `${dir}/source-association.json`, result: 'not_run',
    scope: 'Five Java runtime sources and three complete fixture outputs self-associated; independent engineering/professional review not_run. No production custody/funds approval.' },
];
for (const item of evidence) {
  assert(!state.evidence.some((entry) => entry.id === item.id));
  state.evidence.push(item); pack.evidence.push(item.id);
}
state.summary.implemented.push('2026-10-15原生VaultAeadOperation/AndroidVaultAead一次完整AAD/nonce/长度与同Cipher完成、失效和缓冲清理前置；JDK/实体11785d69 shell软件Cipher各14组通过，真实安全锁缺失create/open拒绝。AppUID测试安装被设备拒绝，原生认证/秘密创建导入/可信链资金未通过。');
const blocker = state.blockers.find((entry) => entry.id === 'B-ANDROID-CUSTODY-DEVICE');
blocker.detail += ' 2026-10-15实体11785d69/API36当前user0实际shellUID观测isDeviceSecure=false，新create/open均DEVICE_LOCK_REQUIRED。独立AppUID安装被设备拒绝，仍not_run；软件AEAD14组不替代Keystore认证。';
blocker.evidence.push('E-F8-CUSTODY-PHYSICAL-CAPABILITY', 'E-F8-CUSTODY-APP-INSTALL');
blocker.physicalDeviceUserDecision = 'not_requested_no_settings_changed';
state.blockers.push({ id: 'B-ANDROID-CUSTODY-APP-INSTALL', workPackage: 'M0.04',
  detail: '实体手机安装test-only instrumentation被INSTALL_FAILED_USER_RESTRICTED拒绝；没有再次安装。真实产品UID安全能力与认证路径not_run，shell不代替APP。',
  unblock: '用户自行处理设备对获授权测试安装的限制后，再接续真实UID验证；不改安全设置或代设PIN，继续独立原生前置。',
  evidence: ['E-F8-CUSTODY-APP-INSTALL'] });
pack.note += ' 2026-10-15 candidate0.55/432draft：4显式修订+10登记，418旧对象LF保持；真机shell锁缺失拒绝及软件AEAD14组分项通过，AppUID安装拒绝/认证秘密原生专业完整冻结未完成。';
state.session.activeWorkPackage = null;
state.session.lastLogEntry = 'F8-CUSTODY-DEVICE-20261015';
state.session.runtimeResources = '实体11785d69正常旧钱包APK保持，am start已恢复Activity；未改API/数据/PIN或产品包。仅本批public DEX/fixtures留在/data/local/tmp/superfast-vault-aead-*，无后台测试或新key。test-only instrumentation安装失败，无再次安装；未操作模拟器/admin或Windows工具链。';
state.resume.step = '已完成真机锁能力/拒绝和一次AEAD有限前置；继续原生恢复秘密provider恒定时间派生适配、固定payload/profile、受保护创建导入与密文耐久发布，复用旧向量/libsecp。AppUID测试安装拒绝及实际无安全锁保留；可信账户/模拟、提交回执和完整冻结/阶段依赖不变。';
state.resume.firstActions = state.resume.firstActions.filter((entry) => !entry.startsWith('优先补原生创建/导入/受控保管'));
state.resume.firstActions.unshift('读custody-device-2026-10-15证据；实体shell原生securefalse/create-open拒绝，AppUID安装被设备拒绝。保留用户安全锁/PIN/API配置，不重复已过14组；仅能力变化时用run-aead --mode capability定向续核。集中实现原生秘密恢复/provider、固定payload/profile和受保护创建导入/密文发布的独立前置；不把公开Go NonConst路径用于真实秘密。');
state.resume.requiredReads.unshift({ path: 'docs/progress/evidence/custody-device-2026-10-15.md',
  focus: '新原生一次AEAD/源码同源/真实锁缺失拒绝/测试安装失败，APP UID/Keystore认证秘密与专业仍未通过；不要重跑相同套件。' });
state.collaboration.coordinatorBatch = { id: 'F8-CUSTODY-DEVICE-20261015',
  status: 'completed_bounded_aead_and_physical_lock_refusal',
  evidence: 'docs/progress/evidence/custody-device-2026-10-15.md',
  milestoneCompleted: false, productFundingEnabled: false };
state.updatedAt = manifest.updatedAt;
save('docs/progress/current.json', state);
save(`${dir}/registration.json`, { candidateBefore: before.candidateVersion,
  candidate: manifest.candidateVersion, previousArtifacts: 422, artifacts: 432,
  revisions, additions, unchangedObjectsAndLFHashes: 418, milestoneCompleted: false,
  softwareVersion: read('package.json').version, professionalApproval: false,
  fundsAuthorized: false }, 'wx');
console.log(JSON.stringify({ result: 'passed', candidate: manifest.candidateVersion,
  artifacts: 432, unchanged: 418 }));
