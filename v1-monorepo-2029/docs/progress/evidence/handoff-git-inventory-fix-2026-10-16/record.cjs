const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '../../../..');
const dir = path.relative(root, __dirname).replaceAll('\\', '/');
const hash = (b) => crypto.createHash('sha256').update(b).digest('hex');
const read = (p) => fs.readFileSync(path.join(root, p));
const json = (p) => JSON.parse(read(p));
const write = (name, value) => fs.writeFileSync(path.join(__dirname, name), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
const prep = json(dir + '/preparation.json');
const before = read(dir + '/handoff.mjs.before').toString('utf8').replaceAll('\r\n', '\n');
const after = read('scripts/handoff.mjs').toString('utf8').replaceAll('\r\n', '\n');
const start = 'function git(args, allowFailure = false) {';
const end = 'function uniqueMap(';
const oldStart = before.indexOf(start), newStart = after.indexOf(start);
const oldEnd = before.indexOf(end, oldStart), newEnd = after.indexOf(end, newStart);
if (oldStart < 0 || newStart < 0 || oldEnd < 0 || newEnd < 0 || before.slice(0, oldStart) !== after.slice(0, newStart) || before.slice(oldEnd) !== after.slice(newEnd)) throw new Error('Source changed outside Git helper');
const check = json(dir + '/after-source-check.metadata.json');
const stdout = read(dir + '/after-source-check.stdout.raw.txt').toString('utf8');
const stderr = read(dir + '/after-source-check.stderr.raw.txt').toString('utf8');
if (check.exitCode !== 1 || check.spawnError || stdout !== '' || !stderr.includes('交接后源码/HEAD 已变化') || !stderr.endsWith('  scripts/handoff.mjs\n')) throw new Error('Unexpected source-only check result');
const listed = stderr.split('\n').filter((s) => s.startsWith('  '));
if (listed.length !== 1 || listed[0] !== '  scripts/handoff.mjs') throw new Error('Additional source drift');
const diff = spawnSync('git', ['diff', '--no-index', '--', dir + '/handoff.mjs.before', 'scripts/handoff.mjs'], { cwd: root, encoding: 'utf8', windowsHide: true });
if (diff.status !== 1 || diff.error || !diff.stdout) throw new Error('Missing exact source diff');
fs.writeFileSync(path.join(__dirname, 'handoff.mjs.diff'), diff.stdout, { flag: 'wx' });
fs.writeFileSync(path.join(__dirname, 'handoff.mjs.fixed.snapshot'), read('scripts/handoff.mjs'), { flag: 'wx' });
const pkg = json('package.json');
const aliases = Object.fromEntries(['status', 'sync', 'check'].map((mode) => {
  const alias = 'handoff:' + mode;
  if (pkg.scripts[alias] !== 'node scripts/handoff.mjs ' + mode) throw new Error('Alias changed');
  return [alias, pkg.scripts[alias]];
}));
write('npm-alias-association.json', { packageSha256: hash(read('package.json')), aliases,
  npmExecuted: false, scope: 'Aliases invoke exactly the tested standard Node implementation;no redundant npm execution/config access' });
const sourceChange = { at: new Date().toISOString(), source: 'scripts/handoff.mjs',
  beforeSha256: hash(read(dir + '/handoff.mjs.before')), afterSha256: hash(read('scripts/handoff.mjs')),
  exactLfPrefixAndSuffixOutsideGitHelperUnchanged: true,
  preserved: ['source filter/context paths/NUL splitting/sort', 'LF/binary hash and snapshot digest', 'path boundary/existence validation', 'handoff state/view validation', 'ordinary optional rev-parse nonzero can still return null'],
  changed: ['explicit64MiB maxBuffer', 'allowFailure rejects spawn error/signal/abnormal null status', 'normal success requires no error/signal and status0', 'short code/signal/status diagnostics only;no Git stdout/stderr values'],
  firstStandardCheck: { metadata: dir + '/after-source-check.metadata.json', exitCode: 1, expected: 'only handoff.mjs source drift after full Git inventory completed' },
  manifest: 'No prior handoff artifact;not a protocol artifact change. Keep0.69.0/556 and record exact tool in normal source snapshot',
  softwareVersion: pkg.version, fundsEnabled: false, milestoneCompleted: false,
};
write('source-change.json', sourceChange);
const c = json('docs/progress/current.json');
const batch = 'HANDOFF-GIT-INVENTORY-FIX-20261016';
const e = { id: 'E-' + batch, path: dir + '/source-change.json', result: 'passed',
  scope: '018最小Git helper修正：明确64MiB和error/signal/status拒绝诊断，filter/hash/path等余源保持。标准Node修后首check完成采集，仅预期handoff源漂移exit1；最终标准sync/check结果在同目录闭包，非业务/全冻结/资金验收。017适配历史不冒称默认入口通过。' };
if (c.evidence.some((r) => r.id === e.id)) throw new Error('Duplicate evidence');
c.evidence.push(e);
c.workPackages.find((w) => w.id === 'M0.04').evidence.push(e.id);
c.workPackages.find((w) => w.id === 'M0.04').note += '018仅修标准handoff Git inventory ENOBUFS选项/错误诊断；保留source规则和017适配历史，标准首check仅本脚本漂移，按适用交接同步。无业务/协议/资金能力提升，manifest0.69.0/556及软件0.0.1保持。';
c.updatedAt = new Date().toISOString();
c.session.lastLogEntry = batch;
c.session.runtimeResources = '018只读原源/管理者实际ENOBUFS失败关联、修改handoff Git helper并执行标准node scripts/handoff.mjs check/sync/check元数据。无017模块适配/预加载/环境替换；证据采集只启动标准子进程。未跑freeze矩阵/业务TS/JS/Go/C/Hermes/构建/ADB/API或原015，配置/数据不读不改。';
c.resume.step = '018已修标准handoff Git清单默认1MiB超限：明确64MiB并拒绝spawn error/signal/异常status，诊断只含code/signal/status。标准修后首check完成Git采集，只报本次scripts/handoff.mjs漂移；最终标准sync/check结果与新845源摘要见handoff-git-inventory-fix-2026-10-16闭包。017的通过仅属其临时metadata适配历史，不能追认为当时默认入口通过。candidate0.69.0/556、软件0.0.1与所有业务状态保持；下一核心依赖仍见017next-core-dependencies，F001/原015/认证/全冻结门保持，不造假provider。';
c.resume.firstActions.unshift('先读handoff-git-inventory-fix-2026-10-16/closure和source-change：018标准Node入口修复后元数据通过；017临时适配与管理者默认ENOBUFS失败原样保留。npm alias同一标准模块，无需重复跑业务。');
c.resume.requiredReads.unshift({ path: dir + '/source-change.json', focus: '018仅Git选项/失败诊断的精确前后与标准入口验证；余source规则不变，不是业务验证' });
c.collaboration.coordinatorBatch = { id: batch, dispatch: 'MANAGER-WALLET-018',
  status: 'standard_handoff_git_capture_fixed_exact_source_registered_in_handoff', evidence: dir + '/source-change.json',
  candidate: '0.69.0 unchanged', artifacts: 556, sourceCountExpected: 845,
  milestoneCompleted: false, productFundingEnabled: false };
fs.writeFileSync(path.join(root, 'docs/progress/current.json'), JSON.stringify(c, null, 2) + '\n');
fs.appendFileSync(path.join(root, 'docs/progress/SESSION_LOG.md'), `\n## 2026-10-16 · ${batch} · M0.04\n\n- MANAGER-WALLET-018关联管理者07:09:04标准check exit1与07:10:37 Git ENOBUFS/statusnull/SIGTERM/stdout1052672/stderr0（原源906f22...）；为管理者直接交付事实，本批不重跑旧源。017临时64MiB适配通过/开始前失败/phase失败与旧闭包8ccd75...全部保留，不能倒填为默认node/npm曾通过。\n- 只改scripts/handoff.mjs Git helper：显式maxBuffer64MiB；allowFailure只接纳无error/无signal/整数非零status的正常可选rev-parse失败，所有spawn错误/终止/异常状态仍拒绝；诊断仅code/signal/status。helper外LF前缀/后缀相同，原NUL清单/filter/sort/hash/path/视图和状态规则不改，超限仍明确失败不截断当完整。\n- 修后先标准node scripts/handoff.mjs check，实际exit1只列scripts/handoff.mjs一个预期源漂移，证实完整采集已通过；原raw/metadata保存，无017拦截适配/预加载/环境替换。npm三alias精确仍同一node模块，只复用此实现证据不重复执行。有限只读源审与标准sync/check真实结果见本目录closure；本批只交接元数据，未跑freeze/业务TS/JS/Go/C/Hermes/包/设备/API或旧015。\n- handoff无原manifest条目，本次不新增无关F域条目或候选发行；manifest0.69.0/556对象与package0.0.1保持，以正常source snapshot登记唯一工具delta。其他开发者845基线源/配置/数据不动，F001/专业/认证/创建导入/可信模拟/逐笔签名提交最终回执/共识同步资金与完整冻结仍未通过，无完成里程碑/commit/tag/push/发布。\n`);
console.log(JSON.stringify({ sourceOnly: sourceChange.source, prefixSuffixUnchanged: true, firstCheck: 'expected_source_drift_only', candidate: '0.69.0 unchanged' }));
