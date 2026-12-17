// Independent file-only review capture. Does not import/execute candidate code.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const root = 'F:/workSpace2029/superfast';
const dir = 'docs/progress/evidence/native-task-journal-2026-10-13';
const paths = [
  'docs/protocol-freeze/native-task-journal-candidate.md',
  'native/wallet-task-journal/task_journal.h',
  'native/wallet-task-journal/task_journal.c',
  'native/wallet-task-journal/CMakeLists.txt',
  'native/wallet-task-journal/README.md',
  'tests/native/task-journal/task_journal_test.c',
  'tests/native/task-journal/README.md',
  'tests/native/task-journal/fixtures.cjs',
  'tests/vectors/wallet/task_journal_reference.py',
  'tests/vectors/wallet/task-journal-v0.1.json',
];
const resolve = p => path.isAbsolute(p) ? p : path.join(root, p);
const read = p => fs.readFileSync(resolve(p));
const json = p => JSON.parse(read(p).toString('utf8'));
const hash = raw => crypto.createHash('sha256').update(raw).digest('hex');
const binding = p => {
  const raw = read(p);
  return { path: p, bytes: raw.length, sha256: hash(raw), sha256LF: hash(raw.toString('utf8').replace(/\r\n/g, '\n')) };
};
const before = paths.map(binding);
for (const [p, expected] of [
  [paths[1], 'b361715e50573d09fb0bf4ed84a3a21c6aece21db5335f4d2e1a5f5fa0dc8a51'],
  [paths[2], '320f65adc3cce83c8a855959cfc47df5b5c3ee113b31c1ac9ea5af5d00f4fafa'],
  [paths[3], 'f82580bfa80446b83410bc04324ec7f95c9373553a870c4cfc0cf3f355717da5'],
  [paths[5], 'e3b7f1636c12c2bb053d2d15e71855bbc131fb91558df9258ce7dc672b034e49'],
]) assert.equal(hash(read(p)), expected);
const reference = json(dir + '/reference-generate.json');
const command = json(dir + '/reference-generate-command.json');
const format = json(dir + '/scoped-format.json');
const corpus = json(paths[9]);
assert.equal(reference.result, 'passed');
assert.deepEqual(reference.counts, { fullFileFacts: 16, positive: 4, refused: 12, literalAssertions: 5 });
assert.equal(command.actualExitCode, 0);
assert.equal(command.sourceStable, true);
assert.deepEqual(command.sourceBindingsBefore, command.sourceBindingsAfter);
for (const stream of [command.stdout, command.stderr]) {
  const raw = read(stream.path);
  assert.equal(raw.length, stream.bytes);
  assert.equal(hash(raw), stream.sha256);
}
assert.deepEqual(read(paths[8]), read(dir + '/reference-generate-source.py.snapshot'));
assert.deepEqual(corpus, json(dir + '/reference-generate-corpus.json.snapshot'));
assert.equal(corpus.fileFacts.length, 16);
assert.equal(corpus.fileFacts.filter(f => f.expectedCode === 'OK').length, 4);
assert.equal(new Set(corpus.fileFacts.map(f => f.id)).size, 16);
assert.equal(format.actualExitCode, 0);
assert.equal(format.wholeFactsParsedEqual, true);
for (let i = 0; i < format.before.length; i++) {
  assert.equal(hash(read(format.before[i].snapshot)), format.before[i].sha256);
  assert.equal(hash(read(format.after[i].path)), format.after[i].sha256);
  assert.equal(format.before[i].sha256, format.after[i].sha256);
}
assert.deepEqual(before, paths.map(binding));
const result = {
  format: 'superfast.f8.native-task-journal-source-review.v1',
  status: 'passed',
  reviewedAtUtc: new Date().toISOString(),
  reviewer: '/root/native_review_lifecycle_review',
  professionalApproval: false,
  scope: 'Independent static review of ten finalized candidate sources and bounded association of existing reference/format evidence; no native execution by reviewer.',
  bindings: before,
  sourceStable: true,
  unresolvedFindings: [],
  findings: [
    { id: 'TJ-LOCK', status: 'passed-source', detail: 'Every operation opens a fresh lock open-file description, validates own-UID regular single-link exact-0600 inode, uses LOCK_EX|LOCK_NB and keeps the lock leaf persistent. Lock inode plus directory are fsynced under the acquired lock even for an existing inode. Advisory-lock and external same-UID/FD mutation limits remain explicit.' },
    { id: 'TJ-FILE', status: 'passed-source', detail: 'The live directory is checked for own UID, directory type, exact0700 and selected filesystem magic. Existing leaves receive pre-open nofollow metadata checks, NONBLOCK/CLOEXEC/NOFOLLOW open, then fstat identity/type/mode/UID/nlink checks. The shared 0xef53 family cannot distinguish ext4; current policy says ext2/3/4 family or F2FS.' },
    { id: 'TJ-CAS', status: 'passed-source', detail: 'Bounded ID/payload are owned before IO; complete current bytes and CRC are checked before presence/revision CAS. Safe-integer maximum refuses increment. Conflict does not alter the record or clean pending. A valid expected revision is ignored only for expected absence, as explicitly documented.' },
    { id: 'TJ-PUBLISH', status: 'passed-source', detail: 'Only the fixed same-ID safe pending leaf is removed after CAS succeeds. New O_EXCL pending gets full header/payload, file fsync and checked close, same-directory renameat, directory fsync, then checked unlock/close. Only complete success fills durable=1 output. Normal errors clear the whole supplied output; ambiguous post-rename failures require reopening. Missing load is zero; present load is durable=0.' },
    { id: 'TJ-CONSUMER', status: 'passed-source', detail: 'Independent full-file vectors compare complete produced bytes and complete loaded payload/revision. Two fork children call the core using fresh lock descriptions; actual BUSY and CONFLICT remain distinct. One winner and its whole final payload are required. A separate child exposes its actual durable revision1 ACK before SIGKILL; parent checks signal9 and closes/reopens its directory descriptor.' },
    { id: 'TJ-CAPACITY', status: 'passed-source', detail: 'Static normal successful-path estimate is 126 reported cases against a 128-entry array. This estimate is not an actual native count. Overflow increments failure count rather than silently reporting success.' },
    { id: 'TJ-FACTS', status: 'passed-source', detail: 'The Python source uses struct/zlib and synthetic public payloads; it does not read candidate C/Go or old outputs. The C-header serializer transcribes stored golden bytes without recalculating CRC; zero-length backing arrays preserve actual carrier length. No financial schema, cryptographic authenticity or freshness is inferred.' },
  ],
  existingActualEvidence: {
    referenceCommand: { path: dir + '/reference-generate-command.json', ...binding(dir + '/reference-generate-command.json'), actualExitCode: 0 },
    referenceReport: binding(dir + '/reference-generate.json'),
    referenceCounts: reference.counts,
    rawStreamsChecked: [binding(dir + '/reference-generate.stdout.raw'), binding(dir + '/reference-generate.stderr.raw')],
    referenceHistoricContractBinding: command.sourceBindingsBefore.find(b => b.path.replace(/\\/g, '/').endsWith('/native-task-journal-candidate.md')),
    referenceCurrentContractDiff: 'The recorded reference command used the earlier contract bytes. Current filesystem-family wording is clarified; file layout, CRC and facts remain unchanged. No claim that the current document hash was present during that command.',
    currentCorpusEqualsReferenceSnapshotParsed: true,
    scopedFormat: binding(dir + '/scoped-format.json'),
    scopedFormatExitCode: 0,
    scopedFormatChangedSources: [],
    wholeFactsParsedEqual: true,
    authorNativeCompileAndRuntime: 'not_run at this source-review point',
  },
  reviewExecution: {
    fileReadsHashingAndJSONAssociationOnly: true,
    executedCandidateOrReferenceFunctions: false,
    cCompile: false, pythonReplay: false, goReplay: false, oldSuiteReplay: false,
    adb: false, device: false, build: false,
    helper: binding('.build/task-journal-source-review.cjs'),
  },
  primaryDocumentation: [
    { url: 'https://man7.org/linux/man-pages/man2/flock.2.html', supports: 'flock open-file-description association, independent opens and advisory/nonblocking scope' },
    { url: 'https://man7.org/linux/man-pages/man2/fsync.2.html', supports: 'file synchronization does not replace directory-entry synchronization' },
    { url: 'https://man7.org/linux/man-pages/man2/open.2.html', supports: 'open-file descriptions and NOFOLLOW/CLOEXEC/NONBLOCK limits, including ordinary disk IO latency' },
  ],
  limitations: [
    'No C configure/build/runtime, Android binary/device/ARM runtime or actual 126-case result is certified by this static report.',
    'CRC is accidental-corruption detection, not authentication, freshness, anti-rollback or authority. Payload is opaque and may contain only non-secret already-signed/public task data; DeliveryRecord JSON/revision bridge enforcement remains unfinished.',
    'The nonblocking lock does not bound regular-file IO/fsync latency. Locks are advisory; malicious pointers, unstable/overlapping buffers, root, external same-UID lock deletion/writes and mutable caller directory FD are outside the contract.',
    'The two-fork start gate does not force critical-section overlap; actual BUSY observation requires future raw evidence. The SIGKILL scenario covers only the durable-ACK-complete cut, not every write/rename/IO failure, reboot or power loss.',
    'Foreign-owner negative, IO injection, all crash cuts, APP UID/noBackup/backup exclusion, production bridge/network/finality integration, iOS and full mobile/storage matrix remain not_run or unfinished.',
    'No funds authorization, real wallet secret custody, signing, RPC, accepted chain receipt, full protocol freeze, professional approval, completed wallet/chain or software release follows from this bounded review.',
  ],
  productionAccepted: false, fundsAuthorized: false, trustedFinancialReceipt: false,
};
assert.deepEqual(before, paths.map(binding));
const md = [
  '# 原生任务日志候选：独立源码审查', '',
  '状态：`passed`，仅限本批十个定版来源的静态工程范围。专业批准、资金授权与生产接线均为 `false`。', '',
  '检查了独立锁描述符、稳定 lockfile、UID/权限/类型/链接检查、完整读取与 CRC、版本 CAS、输入副本、pending 清理及写入／文件同步／rename／目录同步／锁释放的返回顺序。正常失败清零完整输出，成功 CAS 才返回本地耐久 ACK，读取不重新发放 ACK。未发现本范围源码阻断。', '',
  '独立 consumer 使用真实 fork 和 ACK 后 SIGKILL 流程，不把继承锁描述符当作竞争。成功路径静态推算 126 个 case，小于 128 容量；本报告没有执行这些 case，实际计数、BUSY 观察与重开结果待原生证据。', '',
  '关联了已保存的 Python 一次生成／自核对退出 0：16 个完整文件事实，4 成功、12 拒绝、5 字面断言。当前完整 JSON 与原始快照解析相同，统一格式命令退出 0 且改动列表为空。原 Python 命令绑定较早合同；当前 ext2/3/4 共享 magic 的表述澄清单列，不伪称当时执行的是新文档，也没有重跑算法。', '',
  '锁的 [open-file-description 与 advisory 范围](https://man7.org/linux/man-pages/man2/flock.2.html)、[目录同步要求](https://man7.org/linux/man-pages/man2/fsync.2.html) 与 [open 标志和磁盘 IO 限制](https://man7.org/linux/man-pages/man2/open.2.html) 已与实现核对。`0xef53` 不能独立证明 ext4。', '',
  'CRC 不证明真实性或新鲜性；payload 尚未接金融 JSON/revision 桥。掉电、全部崩溃切点、IO 注入、foreign UID 负例、APP 私有目录/noBackup、iOS、生产 RPC/最终性和秘密保管仍未完成。审查者未编译、执行 C/Python/Go/旧套件或操作设备。', '',
  '精确十来源 raw/LF SHA-256、历史证据关联与限制见同目录 `source-review.json`。', '',
].join('\n');
fs.writeFileSync(resolve(dir + '/source-review.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
fs.writeFileSync(resolve(dir + '/source-review.md'), md, { flag: 'wx' });
console.log(JSON.stringify({ status: result.status, sourceStable: true, bindings: before.length, professionalApproval: false, files: [dir + '/source-review.json', dir + '/source-review.md'] }));
