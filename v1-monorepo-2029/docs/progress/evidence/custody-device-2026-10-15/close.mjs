import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, copyFileSync, appendFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const dir = 'docs/progress/evidence/custody-device-2026-10-15';
const commands = [];
const save = (path, value) => writeFileSync(path, JSON.stringify(value, null, 2) + '\n');
function run(command, args, expected = 0) {
  const result = spawnSync(command, args, { encoding: 'utf8', windowsHide: true,
    maxBuffer: 8 * 1024 * 1024, timeout: 60000 });
  commands.push({ command, args, status: result.status, stdout: result.stdout,
    stderr: result.stderr, expectedExit: expected });
  save(`${dir}/closing-commands.json`, commands);
  assert.equal(result.status, expected, `${command} ${args.join(' ')}`);
  return result.stdout;
}
const failedInstall = JSON.parse(readFileSync(`${dir}/installation-failure.json`));
failedInstall.observedOutputTranscription = failedInstall.output;
delete failedInstall.output;
failedInstall.outputIsTranscription = true;
save(`${dir}/installation-failure.json`, failedInstall);

run('node', ['--check', 'tests/native/android-vault-key/run-aead.mjs']);
run('node', ['--check', 'tests/native/android-vault-key/generate-aead-fixtures.mjs']);
run('node', ['--check', 'scripts/check.mjs']);
// The registry check already passed; only the still-blocked negative gate runs here.
const ready = JSON.parse(run('node', ['scripts/check-protocol-freeze.mjs', '--require-frozen'], 1));
assert.equal(ready.ready, false);
const adb = 'F:/DependencyLibrary/AndroidSdk/platform-tools/adb.exe';
assert.equal(run(adb, ['-s', '11785d69', 'get-state']).trim(), 'device');
const pathOutput = run(adb, ['-s', '11785d69', 'shell', 'pm', 'path', 'com.superfastwallet.preview']).trim();
assert(pathOutput.startsWith('package:'));
const apkPath = pathOutput.slice('package:'.length);
assert(/^\/data\/app\/[a-zA-Z0-9_~.=/+-]+\/base\.apk$/u.test(apkPath));
const actualApkHash = run(adb, ['-s', '11785d69', 'shell', 'sha256sum', apkPath]).split(/\s/u)[0];
const previous = JSON.parse(readFileSync('docs/progress/evidence/agent-wallet-home-2026-10-15/closure.json'));
assert.equal(actualApkHash, previous.apkSha256);
const uid = run(adb, ['-s', '11785d69', 'shell', 'cmd', 'package', 'list', 'packages', '-U', 'com.superfastwallet.preview']);
assert(uid.includes('uid:10209'));
const testInstalled = run(adb, ['-s', '11785d69', 'shell', 'pm', 'list', 'packages', 'com.superfastwallet.custodytest']);
assert.equal(testInstalled.trim(), '');
const activities = run(adb, ['-s', '11785d69', 'shell', 'dumpsys', 'activity', 'activities']);
const foreground = activities.split(/\r?\n/u).find((line) => line.includes('topResumedActivity='));
assert(foreground?.includes('com.superfastwallet.preview/com.superfastwallet.MainActivity'));
copyFileSync('docs/progress/source-snapshot.json', `${dir}/source-snapshot-before.json`);

const summary = { at: new Date().toISOString(), result: 'passed_scoped_with_open_gates',
  registryConsistency: { result: 'passed', artifacts: 432, ready: false,
    scope: 'Actual earlier freeze:check output; not rerun here' },
  freezeReady: { result: 'failed_expected', pending: ready.pending.length },
  installedWallet: { uid: 10209, sha256: actualApkHash, unchanged: true, foreground },
  testPackageInstalled: false, jdkAndAndroidSoftwareAeadGroups: 14,
  assertionsPerEnvironment: 7663, deviceSecure: false, appUidSecurityValidation: 'not_run',
  nativeAuthentication: 'not_run', independentEngineeringReview: 'not_run',
  professionalReview: 'not_run', remoteCI: 'not_run', fundsAuthorized: false,
  milestoneCompleted: false, softwareVersion: '0.0.1' };
save(`${dir}/closing.json`, summary);
const state = JSON.parse(readFileSync('docs/progress/current.json'));
state.updatedAt = summary.at;
save('docs/progress/current.json', state);
appendFileSync('docs/progress/SESSION_LOG.md', `\n## 2026-10-15 · F8-CUSTODY-DEVICE-20261015 · M0.04\n\n` +
  `任务/范围：接替钱包、Android真机与最终集成；按ADR0006/保管契约完成当前设备能力和原生一次AEAD必要前置。HEAD仍b700eac9ef5d79be8cd49340fe6ef2711cebe108，保留其他dirty。\n\n` +
  `- 实际完成：VaultAeadOperation/AndroidVaultAead与PreparedOperation.bind一次固定输入、165AAD/nonce/长度、真实同Cipher完成、取消/截止/时钟回退和失败清理；无JS/资金入口。\n` +
  `- 修改：native/wallet-custody/android、tests/native/android-vault-key、新AEAD契约/CI、根check及foundation Java前置、module-map/manifest/交接。详见evidence/custody-device-2026-10-15.md及registration.json。\n` +
  `- 验证：JDK与实体11785d69/API36 shell软件Cipher各14组/7663断言，新Node/OpenSSL三完整输出；新五份Java当前与实际执行来源相同。refusal续核默认重复14组不增加覆盖，runner已修为--mode capability，最终只续核能力/拒绝。\n` +
  `- 真机：user0/UID2000 Keyguard securefalse，create/open固定DEVICE_LOCK_REQUIRED；没有生成key/设置PIN。第一次instrumentation测试安装遭INSTALL_FAILED_USER_RESTRICTED，单命令内incremental及自动streamed都失败，未再次安装；AppUID/Keystore认证正路径not_run。\n` +
  `- 源码自评/关联及适用语法/格式通过，独立工程/专业审查和远程CI未运行。freeze:check432通过、readyfalse；freeze:ready按未闭合门槛退出1。4显式版本修订+10登记，418旧对象/LF保持，candidate0.55draft，软件仍0.0.1。\n` +
  `- 原产品APK摘要与上一批完全一致、UID10209/正常钱包Activity前台，test包实际不存在；未改API配置/数据/安全锁，未操作模拟器/admin/节点或Windows工具链。public DEX/fixtures留在本批手机tmp目录，无后台测试进程。\n` +
  `- 未完成：恒定时间原生秘密恢复provider、固定payload/profile、受保护创建导入/备份、密文耐久发布、认证生命周期/逐笔签入、可信账户模拟、节点提交最终回执与完整冻结。未完成里程碑，无提交/tag/推送。\n` +
  `- 恢复：从本批证据和新AEAD契约继续原生恢复/密文必要前置；复用旧恢复向量及libsecp，不使用公开Go NonConst处理真实秘密。认证正路径等设备具备安全锁及可安装获授权测试后由用户本人完成；不降低要求或重复催设置。收尾handoff:sync/check结果保存closing-handoff.json。\n`);
console.log(JSON.stringify(summary));
