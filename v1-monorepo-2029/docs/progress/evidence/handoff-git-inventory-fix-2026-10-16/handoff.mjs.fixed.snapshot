import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const statePath = 'docs/progress/current.json';
const snapshotPath = 'docs/progress/source-snapshot.json';
const views = ['docs/progress/MILESTONES.md', 'docs/progress/NEXT_TASK.md'];
const statuses = new Set(['planned', 'in_progress', 'blocked', 'completed']);
const results = new Set(['passed', 'failed', 'not_run', 'interrupted']);
const statusLabels = {
  planned: '未开始',
  in_progress: '进行中',
  blocked: '阻断',
  completed: '已完成适用验收',
};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function file(path) {
  assert(typeof path === 'string' && path.length > 0, '文件路径缺失');
  assert(!isAbsolute(path) && !path.includes('\\'), `只能用仓库相对路径: ${path}`);
  const absolute = resolve(root, path);
  const inside = relative(root, absolute);
  assert(inside !== '' && !inside.startsWith('..') && !isAbsolute(inside), `越界路径: ${path}`);
  return absolute;
}
function existing(path) {
  const absolute = file(path);
  assert(existsSync(absolute) && statSync(absolute).isFile(), `引用文件不存在: ${path}`);
  return absolute;
}
function read(path) {
  return readFileSync(existing(path), 'utf8');
}
function sha(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}
function sourceHash(bytes) {
  const decoded = bytes.toString('utf8');
  const isText = !bytes.includes(0) && Buffer.from(decoded, 'utf8').equals(bytes);
  return sha(isText ? decoded.replaceAll('\r\n', '\n') : bytes);
}
function git(args, allowFailure = false) {
  const result = spawnSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (
    allowFailure &&
    !result.error &&
    result.signal === null &&
    Number.isInteger(result.status) &&
    result.status !== 0
  )
    return null;
  assert(
    !result.error && result.signal === null && result.status === 0,
    `Git 状态读取失败，不能生成可信源码清单 (error=${result.error?.code ?? 'none'}, signal=${result.signal ?? 'none'}, exit=${result.status ?? 'null'})`,
  );
  return result.stdout;
}
function uniqueMap(items, label, allowEmpty = false) {
  assert(Array.isArray(items) && (allowEmpty || items.length > 0), `${label} 不能为空`);
  const map = new Map();
  for (const item of items) {
    assert(item && typeof item.id === 'string' && !map.has(item.id), `${label} ID 缺失/重复`);
    map.set(item.id, item);
  }
  return map;
}
function stringList(items, label, allowEmpty = false) {
  assert(Array.isArray(items) && (allowEmpty || items.length > 0), `${label} 缺失`);
  assert(
    items.every((item) => typeof item === 'string' && item.trim()),
    `${label} 含空值`,
  );
  assert(new Set(items).size === items.length, `${label} 重复`);
}
function milestoneStatus(state, id) {
  const packages = state.workPackages.filter((item) => item.milestone === id);
  if (packages.every((item) => item.status === 'completed')) return 'completed';
  if (packages.every((item) => item.status === 'planned')) return 'planned';
  if (packages.some((item) => item.status === 'in_progress')) return 'in_progress';
  if (packages.some((item) => item.status === 'blocked')) return 'blocked';
  return 'in_progress';
}
function validate(state) {
  assert(state.schemaVersion === 1 && state.planVersion === 1, '未知状态/计划版本');
  assert(
    typeof state.updatedAt === 'string' && Number.isFinite(Date.parse(state.updatedAt)),
    '时间无效',
  );
  const milestones = uniqueMap(state.milestones, '里程碑');
  const packages = uniqueMap(state.workPackages, '工作包');
  const evidence = uniqueMap(state.evidence, '证据');
  const plan = read('docs/development-plan.md');
  for (const item of milestones.values()) {
    assert(/^M\d+$/.test(item.id) && item.title, `里程碑无效: ${item.id}`);
    assert(
      state.workPackages.some((task) => task.milestone === item.id),
      `空里程碑: ${item.id}`,
    );
  }
  for (const item of evidence.values()) {
    assert(results.has(item.result) && item.scope, `证据状态/范围缺失: ${item.id}`);
    existing(item.path);
    if (item.source) existing(item.source);
  }
  for (const item of packages.values()) {
    assert(/^M\d+\.\d{2}$/.test(item.id), `工作包 ID 无效: ${item.id}`);
    assert(
      milestones.has(item.milestone) && item.id.startsWith(`${item.milestone}.`),
      '里程碑归属错误',
    );
    assert(item.title && statuses.has(item.status), `工作包状态/名称无效: ${item.id}`);
    assert(plan.includes(`### ${item.id}：`), `工作包不在实施计划中: ${item.id}`);
    stringList(item.dependsOn, `${item.id} 依赖`, true);
    stringList(item.evidence, `${item.id} 证据`, true);
    for (const id of item.dependsOn)
      assert(packages.has(id) && id !== item.id, `无效依赖: ${item.id} -> ${id}`);
    for (const id of item.evidence) assert(evidence.has(id), `未知证据: ${id}`);
    if (item.status !== 'planned') {
      assert(
        item.dependsOn.every((id) => packages.get(id).status === 'completed'),
        `未完成依赖却已推进: ${item.id}`,
      );
    }
    if (item.status === 'completed') {
      assert(
        item.evidence.length > 0 &&
          item.evidence.every((id) => evidence.get(id).result === 'passed'),
        `已完成包缺通过证据: ${item.id}`,
      );
    }
    if (item.status === 'blocked') {
      assert(
        state.blockers.some((entry) => entry.workPackage === item.id),
        `阻断包缺解除说明: ${item.id}`,
      );
    }
  }
  const visiting = new Set();
  const visited = new Set();
  function visit(id) {
    assert(!visiting.has(id), `工作包依赖有环: ${id}`);
    if (visited.has(id)) return;
    visiting.add(id);
    for (const dependency of packages.get(id).dependsOn) visit(dependency);
    visiting.delete(id);
    visited.add(id);
  }
  for (const id of packages.keys()) visit(id);
  const blockers = uniqueMap(state.blockers, '阻断项', true);
  for (const item of blockers.values()) {
    assert(
      packages.has(item.workPackage) && item.detail && item.unblock,
      `阻断信息无效: ${item.id}`,
    );
    assert(packages.get(item.workPackage).status !== 'completed', `已完成包仍有阻断: ${item.id}`);
    stringList(item.evidence, `${item.id} 证据`);
    for (const id of item.evidence) assert(evidence.has(id), `未知阻断证据: ${id}`);
  }
  const stage = state.milestones.find(
    (item) => milestoneStatus(state, item.id) !== 'completed',
  )?.id;
  assert(state.summary.stage === (stage ?? 'complete'), '当前阶段与工作包不一致');
  assert(
    ['not_release_ready', 'release_candidate', 'released'].includes(state.summary.deliveryStatus),
    '发行状态无效',
  );
  if (state.summary.deliveryStatus === 'released') {
    assert(!stage && state.blockers.length === 0, '里程碑未完成/有阻断却标发行就绪');
  }
  if (state.summary.deliveryStatus === 'release_candidate') {
    assert(
      state.workPackages.every((item) => item.id === 'M9.05' || item.status === 'completed') &&
        state.blockers.length === 0,
      '候选发行仍有未验收前置或阻断',
    );
  }
  stringList(state.summary.implemented, '已实现');
  stringList(state.summary.notImplemented, '未实现', true);
  const active = state.session.activeWorkPackage;
  assert(active === null || packages.get(active)?.status === 'in_progress', '活动工作包不是进行中');
  assert(
    state.session.runtimeResources &&
      read('docs/progress/SESSION_LOG.md').includes(state.session.lastLogEntry),
    '会话日志/运行资源记录缺失',
  );
  const next = packages.get(state.resume.nextWorkPackage);
  if (stage) {
    assert(next && next.status !== 'completed', '下一工作包无效或已经完成');
    assert(
      next.dependsOn.every((id) => packages.get(id).status === 'completed'),
      '下一任务尚有未完成前置条件',
    );
  } else {
    assert(state.resume.nextWorkPackage === null && active === null, '全部完成后下一/活动包应为空');
  }
  assert(state.resume.step && state.resume.reason, '恢复步骤/原因缺失');
  for (const key of ['firstActions', 'batchAcceptance', 'doNotRepeat'])
    stringList(state.resume[key], key);
  assert(
    Array.isArray(state.resume.requiredReads) && state.resume.requiredReads.length > 0,
    '必读列表缺失',
  );
  for (const item of state.resume.requiredReads) {
    existing(item.path);
    assert(item.focus, '必读文件缺阅读范围');
  }
  stringList(state.resume.plannedOutputs, '预期产物');
  for (const path of state.resume.plannedOutputs) file(path);
  for (const path of [
    'AGENTS.md',
    'AI_HANDOFF.md',
    'docs/module-map.md',
    'docs/progress/SESSION_TEMPLATE.md',
  ])
    existing(path);
  return packages;
}

function sourceEntries() {
  const paths = [
    ...new Set(
      git(['ls-files', '--cached', '--others', '--exclude-standard', '-z'])
        .split('\0')
        .filter(Boolean),
    ),
  ];
  const contextPaths = new Set([
    'AI_HANDOFF.md',
    'docs/development-plan.md',
    'docs/milestone-versioning.md',
    'docs/module-map.md',
    'docs/protocol-v1.md',
    'docs/engineering-standards.md',
    'docs/consensus-baseline.md',
    'docs/execution-baseline.md',
    'docs/p2p-baseline.md',
    'docs/sol-reuse-review.md',
    'docs/wallet-agent-design.md',
    'docs/node-panel-design.md',
    'docs/studio-design-direction.md',
    'docs/button-material-design.md',
    'superfast-wallet/DESIGN.md',
    'superfast-admin/DESIGN.md',
  ]);
  return paths
    .filter((path) => {
      if (contextPaths.has(path) || path.startsWith('docs/protocol-freeze/')) return true;
      if (/^(docs|node_modules|\.build|\.runtime|work)\//.test(path)) return false;
      if (/(^|\/)(design|\.gradle|Pods|DerivedData|build|Generated Files)\//.test(path))
        return false;
      if (/\.md$/i.test(path) && !/(^|\/)AGENTS\.md$/.test(path)) return false;
      return true;
    })
    .sort()
    .map((path) => ({
      path,
      sha256: existsSync(file(path)) ? sourceHash(readFileSync(file(path))) : 'deleted',
    }));
}
function sourceDigest(entries) {
  return sha(entries.map((item) => `${item.path}\0${item.sha256}\n`).join(''));
}
function captureSnapshot() {
  const entries = sourceEntries();
  assert(
    entries.every((item) => item.sha256 !== 'deleted'),
    '有已跟踪文件缺失，先核对删除再生成快照',
  );
  return {
    schemaVersion: 1,
    hashMode: 'valid UTF-8 text uses LF; binary uses exact bytes',
    capturedAt: new Date().toISOString(),
    purpose: '当前工程与关键规范观察快照，不是测试或发行批准；历史证据保留原版本。',
    gitHead: git(['rev-parse', '--verify', 'HEAD'], true)?.trim() ?? null,
    dirty: git(['status', '--porcelain']).trim().length > 0,
    sourceDigest: sourceDigest(entries),
    entries,
  };
}
function verifySnapshot() {
  const snapshot = JSON.parse(read(snapshotPath));
  assert(
    snapshot.schemaVersion === 1 &&
      snapshot.hashMode === 'valid UTF-8 text uses LF; binary uses exact bytes' &&
      Array.isArray(snapshot.entries),
    '未知源码快照',
  );
  assert(sourceDigest(snapshot.entries) === snapshot.sourceDigest, '快照本身摘要错误');
  const current = sourceEntries();
  const oldMap = new Map(snapshot.entries.map((item) => [item.path, item.sha256]));
  const newMap = new Map(current.map((item) => [item.path, item.sha256]));
  const changes = [...new Set([...oldMap.keys(), ...newMap.keys()])]
    .sort()
    .filter((path) => oldMap.get(path) !== newMap.get(path));
  const currentHead = git(['rev-parse', '--verify', 'HEAD'], true)?.trim() ?? null;
  assert(
    changes.length === 0,
    `交接后源码/HEAD 已变化；核对状态和受影响证据再 sync。变化路径:\n${changes.map((path) => `  ${path}`).join('\n') || '  Git HEAD'}`,
  );
  if (snapshot.gitHead !== currentHead)
    console.log(
      'Git HEAD 与快照捕获时不同；源码内容未漂移。捕获 HEAD 是观察值，不要求包含快照的提交引用自身。',
    );
  return snapshot;
}
function md(value) {
  return String(value).replaceAll('|', '\\|').replaceAll('\r', '').replaceAll('\n', ' ');
}
function render(state) {
  const packageMap = new Map(state.workPackages.map((item) => [item.id, item]));
  const next = packageMap.get(state.resume.nextWorkPackage);
  const common = '> 从 current.json 自动生成；不要手改。交接检查不证明业务正确性。\n\n';
  const board = [
    '# Superfast 里程碑看板\n\n',
    common,
    `状态更新时间：${state.updatedAt}。当前：**${state.summary.stage}**；发行状态：${state.summary.deliveryStatus}。\n\n`,
    '| 里程碑 | 目标 | 状态 | 已验收工作包 |\n| --- | --- | --- | --- |\n',
    ...state.milestones.map((item) => {
      const group = state.workPackages.filter((task) => task.milestone === item.id);
      return `| ${item.id} | ${md(item.title)} | ${statusLabels[milestoneStatus(state, item.id)]} | ${group.filter((task) => task.status === 'completed').length}/${group.length} |\n`;
    }),
    '\n数量是工作包计数，不是完成百分比或安全评分。M0.01 是窄范围运行基座，不表示 M0 整体通过。\n\n',
    '## 工作包\n\n| ID | 内容 | 状态 | 依赖 | 证据 ID |\n| --- | --- | --- | --- | --- |\n',
    ...state.workPackages.map(
      (item) =>
        `| ${item.id} | ${md(item.title)} | ${statusLabels[item.status]} | ${item.dependsOn.join(', ') || '无'} | ${item.evidence.join(', ') || '未验收'} |\n`,
    ),
    '\n## 尚未解除的门槛\n\n',
    ...state.blockers.map(
      (item) =>
        `- **${item.id} / ${item.workPackage}**：${md(item.detail)} 解除：${md(item.unblock)}\n`,
    ),
    '\n## 证据定位\n\n',
    ...state.evidence.map(
      (item) => `- ${item.id} · ${item.result} · [记录](../../${item.path})：${md(item.scope)}\n`,
    ),
    '\n范围和接受条件见 [完整计划](../development-plan.md)，当前恢复步骤见 [NEXT_TASK](NEXT_TASK.md)。\n',
  ].join('');
  const task = [
    '# 下一任务与恢复点\n\n',
    common,
    `状态更新时间：${state.updatedAt}；当前阶段 **${state.summary.stage}**。\n\n`,
    `活动工作包：${state.session.activeWorkPackage ?? '无（本批已收尾）'}。下一项：**${next ? `${next.id} ${md(next.title)}` : '全部计划工作包已验收'}**。\n\n`,
    `恢复步骤：${md(state.resume.step)}\n\n选择原因：${md(state.resume.reason)}\n\n`,
    '## 当前确实有什么\n\n',
    ...state.summary.implemented.map((item) => `- ${md(item)}\n`),
    '\n## 尚未实现/通过\n\n',
    ...state.summary.notImplemented.map((item) => `- ${md(item)}\n`),
    '\n## 第一批操作\n\n',
    ...state.resume.firstActions.map((item, i) => `${i + 1}. ${md(item)}\n`),
    '\n## 只先读这些\n\n',
    ...state.resume.requiredReads.map(
      (item) => `- [${item.path}](../../${item.path})：${md(item.focus)}\n`,
    ),
    '\n根 AGENTS/AI_HANDOFF 已先读；需要定位用 [模块地图](../module-map.md)，此步不要求阅读全仓代码。\n\n',
    '## 待创建的产物（不是已完成文件）\n\n',
    ...state.resume.plannedOutputs.map((item) => `- \`${item}\`\n`),
    '\n## 本批接受条件\n\n',
    ...state.resume.batchAcceptance.map((item) => `- ${md(item)}\n`),
    '\n## 不要重复/越界\n\n',
    ...state.resume.doNotRepeat.map((item) => `- ${md(item)}\n`),
    '\n## 保留的阻断\n\n',
    ...state.blockers.map((item) => `- ${item.id}：${md(item.detail)}\n`),
    `\n运行资源记录：${md(state.session.runtimeResources)}\n\n`,
    `最后日志条目：${state.session.lastLogEntry}，见 [SESSION_LOG](SESSION_LOG.md)。按 [模板](SESSION_TEMPLATE.md) 追加验证、恢复点及下一动作；更新 current.json 后 sync/check。\n`,
  ].join('');
  return [board, task];
}

try {
  const command = process.argv[2] ?? 'status';
  assert(
    process.argv.length <= 3 && ['status', 'check', 'sync'].includes(command),
    '用法: node scripts/handoff.mjs status|check|sync',
  );
  const state = JSON.parse(read(statePath));
  const packages = validate(state);
  if (command === 'status') {
    console.log(
      `当前 ${state.summary.stage}；发行 ${state.summary.deliveryStatus}；活动 ${state.session.activeWorkPackage ?? '无'}`,
    );
    console.log(
      `下一 ${state.resume.nextWorkPackage ?? '无'}: ${packages.get(state.resume.nextWorkPackage)?.title ?? '全部计划工作包已验收'}`,
    );
    console.log(state.resume.step);
    for (const item of state.blockers) console.log(`${item.id}: ${item.detail}`);
    console.log(
      '接手: AGENTS.md -> AI_HANDOFF.md -> docs/progress/NEXT_TASK.md；先执行 handoff:check。',
    );
  } else if (command === 'sync') {
    const generated = render(state);
    for (let i = 0; i < views.length; i++) writeFileSync(file(views[i]), generated[i], 'utf8');
    const snapshot = captureSnapshot();
    writeFileSync(file(snapshotPath), `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
    console.log(
      `交接视图已生成，源码 ${snapshot.entries.length} 文件，SHA256 ${snapshot.sourceDigest}。未运行业务测试。`,
    );
  } else {
    const generated = render(state);
    for (let i = 0; i < views.length; i++)
      assert(
        read(views[i]).replaceAll('\r\n', '\n') === generated[i],
        `生成视图过期: ${views[i]}，先核对状态再 sync`,
      );
    const snapshot = verifySnapshot();
    console.log(
      `交接一致性通过: ${state.milestones.length} 里程碑/${packages.size} 工作包；${snapshot.entries.length} 源文件未漂移。`,
    );
    console.log(`源摘要 ${snapshot.sourceDigest}；业务/平台/安全状态没有自动提升。`);
  }
} catch (error) {
  console.error(`交接检查失败: ${error instanceof Error ? error.message : '未知错误'}`);
  process.exitCode = 1;
}
