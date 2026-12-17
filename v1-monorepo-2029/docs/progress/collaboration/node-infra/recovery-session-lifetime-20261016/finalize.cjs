// Metadata and delivery only. Does not rerun any business test.
const fs = require('fs'), path = require('path'), cp = require('child_process'), crypto = require('crypto');
const base = 'docs/progress/collaboration/node-infra/recovery-session-lifetime-20261016';
const own = 'docs/progress/collaboration/node-infra';
const sha = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const read = p => JSON.parse(fs.readFileSync(p));
const save = (p, o) => fs.writeFileSync(p, JSON.stringify(o, null, 2) + '\n');
const baseline = read(base + '/baseline.json'), execution = read(base + '/execution.json');
const staged = read(base + '/execution-source-manifest.json'), commands = read(base + '/commands.json');
const graph = read(base + '/instrumented-inputs.json');
const metadataCommands = [];
function metadata(name, program, args) {
  const row = { name, program, args, startedAt: new Date().toISOString(), cwd: process.cwd() };
  const r = cp.spawnSync(program, args, { encoding: null, timeout: 60000, maxBuffer: 8 * 1024 * 1024, windowsHide: true });
  Object.assign(row, { exitCode: r.status, error: r.error?.message ?? null, endedAt: new Date().toISOString() });
  for (const stream of ['stdout', 'stderr']) {
    row[stream] = base + '/' + name + '.' + stream + '.raw';
    fs.writeFileSync(row[stream], r[stream] ?? Buffer.alloc(0));
    row[stream + 'RawSha256'] = sha(row[stream]);
  }
  metadataCommands.push(row);
  save(base + '/final-metadata-commands.json', metadataCommands);
  return { row, stdout: (r.stdout ?? Buffer.alloc(0)).toString('utf8') };
}
const oldTools = read(baseline.toolchainDependencyManifest).toolExecutables;
const toolHash = metadata('final-tool-hashes', 'wsl.exe', ['-d', 'Ubuntu-22.04', '--exec', 'sha256sum', ...oldTools.map(r => r.path)]);
if (toolHash.row.exitCode !== 0 || toolHash.row.error) throw Error('tool metadata failed');
const toolLines = new Map(toolHash.stdout.trim().split(/\r?\n/).map(line => [line.slice(66), line.slice(0, 64)]));
for (const row of oldTools) if (toolLines.get(row.path) !== row.sha256) throw Error('tool drift ' + row.path);
save(base + '/tool-association.json', { at: new Date().toISOString(), files: oldTools, allMatchExistingLock: true, sourceLock: baseline.toolchainDependencyManifest, downloads: 0, testExecution: false });
const globalPaths = ['docs/progress/current.json', 'docs/progress/NEXT_TASK.md', 'docs/progress/SESSION_LOG.md', 'scripts/check-node-infra.mjs', 'package.json'];
const before = globalPaths.map(p => ({ path: p, rawSha256: sha(p) }));
metadata('final-handoff-status', process.execPath, ['scripts/handoff.mjs', 'status']);
metadata('final-handoff-check', process.execPath, ['scripts/handoff.mjs', 'check']);
const after = globalPaths.map(p => ({ path: p, rawSha256: sha(p) }));
save(base + '/global-read-only-observation.json', { at: new Date().toISOString(), before, after, sameDuringReadOnlyCommands: before.every((r, i) => r.rawSha256 === after[i].rawSha256), noGlobalWritesByThisBatch: true, concurrentOwner: 'wallet/global integrator', scope: 'Observation only; no handoff sync or regeneration' });

const linuxPrefix = execution.linux + '/source/';
const linuxHashes = new Map(fs.readFileSync(base + '/staged-source-hashes.stdout.raw', 'utf8').trim().split(/\r?\n/).map(line => [line.slice(66), line.slice(0, 64)]));
for (const r of staged.source) {
  if (sha(r.path) !== r.rawSha256 || sha(r.staged) !== r.rawSha256 || linuxHashes.get(linuxPrefix + r.path) !== r.rawSha256) throw Error('execution source association failed ' + r.path);
}
for (const r of baseline.node61) if (sha(r.path) !== r.rawSha256) throw Error('old runtime changed ' + r.path);
for (const r of baseline.protectedFiles) if (sha(r.path) !== r.currentRawSha256) throw Error('protected dependency changed ' + r.path);
for (const r of baseline.authorizedShared) if (sha(r.path) !== r.expectedRawSha256) throw Error('authorized dependency changed ' + r.path);
if (sha(baseline.protectedAssociationPath) !== baseline.protectedAssociationRawSha256) throw Error('old association changed');
if (sha(baseline.fixture.path) !== baseline.fixture.rawSha256) throw Error('fixture changed');
if (sha(baseline.conditionalImplementationFix) !== baseline.implementationBeforeRawSha256 || sha(base + '/recovery.go.before.snapshot') !== baseline.implementationBeforeRawSha256) throw Error('implementation changed');
if (sha(execution.consumer.path) !== execution.consumer.rawSha256) throw Error('ELF changed');
if (sha(baseline.newTest) !== execution.testSource.rawSha256) throw Error('new test changed');
if (!commands.every(r => r.exitCode === 0 && !r.error) || commands.length !== 24) throw Error('execution record mismatch');
for (const r of commands) for (const stream of ['stdout', 'stderr']) if (sha(r[stream]) !== r[stream + 'RawSha256']) throw Error('raw log drift');
const inputHashes = read(base + '/hash-inputs-command.json');
if (inputHashes.exitCode !== 0 || sha(base + '/hash-inputs.py') !== inputHashes.scriptRawSha256) throw Error('graph metadata mismatch');
const runtime = staged.source.filter(r => r.path.startsWith('native/node-runtime/')).map(({ path, bytes, rawSha256 }) => ({ path, bytes, rawSha256 }));
if (runtime.length !== 62) throw Error('runtime count');
const oldPaths = new Set(baseline.node61.map(r => r.path));
const added = runtime.filter(r => !oldPaths.has(r.path));
if (added.length !== 1 || added[0].path !== baseline.newTest) throw Error('unexpected runtime addition');
const changes = {
  at: new Date().toISOString(), dispatch: 'MANAGER-NODE-016', originalRuntimeFiles: 61, originalRuntimeModified: [], added,
  implementationChanges: [], implementationPreimage: { path: base + '/recovery.go.before.snapshot', rawSha256: baseline.implementationBeforeRawSha256 },
  protectedBaseline: { count: 35, oldBaselineRefreshed: false, unchangedAgainstOldBaseline: 34, previouslyAuthorizedJournalDelta: 1, unchangedDuringThisBatch: 35, association: baseline.protectedAssociationPath, rawSha256: baseline.protectedAssociationRawSha256 },
  fixture: baseline.fixture, stagedSourceFiles: staged.source.length, currentRuntimeFiles: runtime.length,
  sourceToWindowsStageAndLinuxStage: 'all recorded hashes equal', rootOrWalletChanges: [], publicApiChanges: [], protocolChanges: [],
};
save(base + '/changes.json', changes);
const handoffCheck = metadataCommands.find(r => r.name === 'final-handoff-check');
const validation = {
  at: new Date().toISOString(), dispatch: 'MANAGER-NODE-016', result: 'passed_bounded_consumer',
  selector: '^TestRecoverySessionCopiesSnapshotAndClose$', topLevelTests: 1, publicFixtureSubcases: 2, skipped: 0, failed: 0,
  race: { enabled: true, compiler: 'Linux Go 1.24.6', cc: 'existing Zig 0.14.1 x86_64-linux-gnu', cgoEnabled: 1, reports: 0, count: 1, timeout: '60s', evidence: 'consumer-build-info.stdout.raw; consumer-race-symbols.stdout.raw; new-lifecycle-race.stdout.raw' },
  vet: { command: 'go vet ./internal/recovery', exitCode: 0 },
  scenarios: [
    { id: 'signed-transfer-repeat-next-nonce', preSuccess: 8, isolatedReturnedCopySuccess: 1, contendingSuccess: 0, contendingClosedZero: 8, postClosedZero: 8, concurrentClosers: 5, records: 2, revision: '2' },
    { id: 'close-reopen-permanent-nonce-generation', preSuccess: 8, isolatedReturnedCopySuccess: 1, contendingSuccess: 0, contendingClosedZero: 8, postClosedZero: 8, concurrentClosers: 5, records: 3, revision: '3' },
  ],
  assertions: ['complete expected StateView and Status, including false authority flags', 'original Session and four value copies share stable Close result', 'mutated returned account slice does not pollute another copy reader', 'all snapshots after Close return ErrClosed and zero view/status', 'actual durablelog.Records count and journal bytes unchanged', 'recovery Close precedes boot Close; same root clean_restart and replay point unchanged; full state restored'],
  schedulingLimit: 'One bounded barrier schedule. All contending reads observed Close first in this run. Pre-close successes and cross-copy isolation are separately guaranteed. Not exhaustive scheduling or power-loss coverage.',
  inputs: { executionSourceFiles: staged.source.length, instrumentedGraphPackageEntries: graph.packages.length, instrumentedGraphModuleRecords: graph.modules.length, instrumentedGraphSelectedFiles: graph.files.length, note: 'Graph includes compiled existing tests; only the exact new selector executed.' },
  sourceAndExecutableAssociated: true, original61Unchanged: true, protected35AssociationPreserved: true, implementationChanged: false,
  oldSuitesRepeated: false, newDownloads: 0, backgroundProcessesAtExecutionEnd: 0,
  sharedCi: { request: base + '/ci-request.md', rootScriptChanged: false, remoteExecution: 'not_run' },
  globalHandoffCheck: { exitCode: handoffCheck.exitCode, raw: handoffCheck.stdout, note: 'Read-only current shared state; owned by wallet integrator.' },
  walletF001: { newExecution: 'not_run', closure: 'not_addressed', priorPlatformInterruption: 'retained; ordinary Go task is a separate authorized scope' },
  trust: 'unverified_development_state', finalized: false, production: false, funds: false, fullFreeze: false, professionalReview: 'not_completed', milestoneCompleted: false,
};
save(base + '/validation.json', validation);
const report = `# Recovery Session 生命周期交付

MANAGER-NODE-016。本批只新增 \`native/node-runtime/internal/recovery/session_concurrency_linux_test.go\`，补上同一个真实恢复会话及其值拷贝在 Snapshot／Close 并发中的消费者证据。现有实现未暴露缺陷，\`recovery.go\` 与原 61 文件逐字节不变。

## 已执行及实际结果

复用公开 \`recovery-v1.json\`、facts／seed／bootOpen／recoverOpen 和真实 boot、enrollment、signedjournal。两组最后状态先正常登记、关闭并重开，再使用原 Session 加四个值拷贝进行测试。

|公开状态|关闭前完整读取|跨拷贝隔离读取|竞争成功／已关闭|关闭后零值拒绝|并发 Close|真实记录数／revision|
|---|---:|---:|---:|---:|---:|---:|
|signed-transfer-repeat-next-nonce|8|1|0／8|8|5|2／2|
|close-reopen-permanent-nonce-generation|8|1|0／8|8|5|3／3|

读成功时逐字段比对完整 StateView／Status；关闭后必须 ErrClosed 且两个输出为零。一个读者改动自己返回的 Accounts，另一 Session 拷贝仍读到完整期望。Close 返回稳定，所有别名重复 Close 后仍拒绝读取。Session 没有 RecordCount 字段：释放 Session 后通过现有 durablelog.Records 核对真实记录数，并核对完整日志字节未变；按 recovery → boot 顺序关闭后，同一个根 clean_restart、记忆检查点及恢复视图不变，未产生人工 HALT 或额外记录。

真实 Linux Go1.24.6、CGO_ENABLED=1、已有 Zig0.14.1 下 \`go vet ./internal/recovery\` 与新消费者 \`-race\` 通过。仅执行 \`^TestRecoverySessionCopiesSnapshotAndClose$\`，count=1、timeout=60s：1 顶层、2 子用例，0 失败／跳过／race 报告。24 条准备与运行命令全部 exit0；原始输出见 commands.json 与 new-lifecycle-race.stdout.raw。构建时编译的旧测试不等于执行，旧六项 race、kill／拒绝矩阵及钱包测试均未重跑。

本次竞争阶段全部由 Close 先完成，竞争成功数确为 0；关闭前的 8+1 次成功及关闭后的 8 次拒绝另由屏障保证。进入信号在调用前发出，不能证明每个 goroutine 都已排入 mutex 队列。本测试覆盖一次有界调度，不代表穷尽交错或断电恢复证明。

## 可追溯输入与产物

- 公开 fixture raw SHA256：\`${baseline.fixture.rawSha256}\`。
- 新测试 raw SHA256：\`${execution.testSource.rawSha256}\`。
- 实际运行 ELF：\`${execution.consumer.path}\`，${execution.consumer.bytes} bytes，raw SHA256 \`${execution.consumer.rawSha256}\`。
- execution-source-manifest.json 关联仓库／Windows staging／Linux staging 的全部 ${staged.source.length} 文件；其中 runtime 为原 61+新增 1。三个位置哈希一致。
- instrumented-inputs.json 保存本次 \`go list -deps -test -race\` 的 ${graph.packages.length} 包记录、${graph.modules.length} 模块记录与 ${graph.files.length} 选中文件哈希。该元数据不声称所有测试已执行。
- 复用012私有 Go／Zig及离线缓存；6个工具可执行文件与原锁一致。旧缓存复制到新私有目录后使用，下载／安装数0。新目录 \`${execution.linux}\` 与 .build 产物保留；运行结束未遗留本批进程。
- 旧35保护基线仍为34未变＋1既有授权journal变更；本批35均未变，不刷新旧manifest。恢复实现前像留存且与现状相同。changes.json 保存精确关联。

## 接续与范围

仅请求集成者按 ci-request.md 把新名称加入现有 recovery-affected-tests 选择器，无需新增完整race job。本批根脚本未改、远程CI not_run。最终共享 handoff:status/check 只读结果与哈希观察另存，check exit=${handoffCheck.exitCode}；不运行 sync、不覆盖全局交接。

本批可供管理者接收测试与证据，不是完整里程碑。钱包 F001 及此前平台中断保持原状态，本批没有任何钱包复测；不替代 Android、具名专业审查、协议冻结、P2P／共识或可信链验收。状态仍为 unverified_development_state，finalized／production／funds=false。没有 Submit、签名或资金授权入口，也没有版本／提交／标签。
`;
fs.writeFileSync(base + '/report.md', report);
fs.writeFileSync(base + '/handoff.md', `# MANAGER-NODE-016 交接

状态：ready_for_review。仅新增恢复 Session 并发消费者，现有实现保持原样。Linux真实-race仅运行新选择器：1顶层＋2子用例通过；每组8次关闭前成功、1次跨拷贝隔离读取、8次关闭后ErrClosed零值；竞争阶段0成功／8已关闭，5个Close结果稳定。真实日志记录数2／3、文件字节、重开检查点和完整状态保持。

本批代码：\`${baseline.newTest}\`。原61文件、旧35关联与公开fixture均核对不变；详见 [报告](report.md)、[变更](changes.json)、[验证](validation.json)、[运行](execution.json) 和 [源码/交付清单](source-manifest.json)。ELF、原始命令与日志、工具锁和图输入均关联保存。未改recovery.go；前像保留。

集成者唯一共享修改请求见 [CI请求](ci-request.md)：只扩展已有recovery选择器。根CI未修改，远程CI未运行。钱包／手机／凭据／全局文件未写；F001及专业审查未闭合。此有界生命周期证据不提升可信链、完整冻结或里程碑状态，不推进版本或标签。原012/014等已通过检查不重复。
`);
const status = read(own + '/status.json');
Object.assign(status, { stage: 'ready_for_review', updatedAt: new Date().toISOString(), implementationChanged: false, originalRuntimeFilesUnchanged: 61, runtimeFilesNow: 62, evidence: base + '/validation.json', testCounts: { topLevel: 1, subcases: 2, failed: 0 }, race: 'passed_new_selector_only', sharedRequest: base + '/ci-request.md', walletF001: 'not_addressed_no_execution', implementationFixAllowanceUsed: false });
status.writePaths = [baseline.newTest, base + '/', own + '/status.json', own + '/handoff.md', '.build/collaboration/node-infra/recovery-session-lifetime-20261016/', execution.linux + '/'];
save(own + '/status.json', status);
fs.writeFileSync(own + '/handoff.md', `# 节点交接：Recovery Session 生命周期

MANAGER-NODE-016 已交付，ready_for_review。新增一个真实恢复会话及其值拷贝并发 Snapshot／Close 消费者；Linux CGO1 -race 仅新选择器1顶层＋2子用例通过，未改实现。原61文件与旧35关联保留。两组真实记录数2／3，关闭后拒绝、跨拷贝读取隔离、原根重开及完整状态核对通过。本次竞争读取均在Close之后，覆盖范围见报告。

本批精确路径及产物见 [状态](status.json)；完整 [交接](recovery-session-lifetime-20261016/handoff.md)、[报告](recovery-session-lifetime-20261016/report.md)、[实际验证](recovery-session-lifetime-20261016/validation.json)。仅请求集成者 [扩展现有CI选择器](recovery-session-lifetime-20261016/ci-request.md)。不改全局文件，不版本／提交／标签。

钱包F001及原015平台中断保持；本批普通Go生命周期检查不是替代复测，Android／完整冻结／专业审查／可信链前置仍未完成。Windows交付取消保持，finalized／production／funds=false。
`);
const delivery = [];
function collect(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = dir + '/' + e.name;
    if (e.isDirectory()) collect(p);
    else if (p !== base + '/source-manifest.json') delivery.push({ path: p, bytes: fs.statSync(p).size, rawSha256: sha(p) });
  }
}
collect(base);
for (const p of [own + '/status.json', own + '/handoff.md']) delivery.push({ path: p, bytes: fs.statSync(p).size, rawSha256: sha(p) });
save(base + '/source-manifest.json', { at: new Date().toISOString(), current: runtime, delivery, baseline: { path: base + '/baseline.json', rawSha256: sha(base + '/baseline.json'), old61Retained: true, old35Refreshed: false }, executionSource: { path: base + '/execution-source-manifest.json', rawSha256: sha(base + '/execution-source-manifest.json') }, instrumentedInputs: { path: base + '/instrumented-inputs.json', rawSha256: sha(base + '/instrumented-inputs.json') }, consumer: execution.consumer, noSelfHash: true });
console.log(JSON.stringify({ result: 'ready_for_review', oldRuntimeUnchanged: 61, runtime: runtime.length, delivery: delivery.length, globalCheckExit: handoffCheck.exitCode, manifestRawSha256: sha(base + '/source-manifest.json'), newTestRawSha256: sha(baseline.newTest), metadataCommands: metadataCommands.length }));
