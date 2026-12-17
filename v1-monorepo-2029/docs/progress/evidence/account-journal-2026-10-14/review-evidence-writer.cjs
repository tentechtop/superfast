// Saved-file / public-fact inspection only. No candidate imports or execution.
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto');
const root = 'F:/workSpace2029/superfast',
  dir = 'docs/progress/evidence/account-journal-2026-10-14/';
const resolve = (p) => (path.isAbsolute(p) ? p : path.join(root, p));
const read = (p) => fs.readFileSync(resolve(p));
const hash = (b) => crypto.createHash('sha256').update(b).digest('hex');
const json = (p) => JSON.parse(read(p));
const bind = (p) => {
  const b = read(p);
  return { path: p, bytes: b.length, rawSha256: hash(b) };
};
const requireFact = (ok, why) => {
  if (!ok) throw Error(why);
};
const start = json(dir + 'start.json'),
  first = json(dir + 'native-first.json'),
  linux = json(dir + 'linux-validation.json');
const gen = json(dir + 'reference-generation.json'),
  cmd = json(dir + 'reference-command.json');
const corpus = json('tests/vectors/transactions/account-journal-v0.1.json');
const source = json(dir + 'source-review.json');
const streams = [];
for (const report of [first, linux])
  for (const c of report.commands) {
    for (const key of ['stdout', 'stderr']) {
      const b = bind(c[key].path);
      requireFact(
        b.bytes === c[key].bytes && b.rawSha256 === c[key].sha256,
        'Raw stream drift ' + b.path,
      );
      streams.push(b);
    }
  }
for (const key of ['stdout', 'stderr']) {
  const b = bind(cmd[key].path);
  requireFact(
    b.bytes === cmd[key].bytes && b.rawSha256 === cmd[key].sha256,
    'Reference stream drift',
  );
  streams.push(b);
}
const firstNow = bind(dir + 'native-validation.json'),
  firstCopy = bind(dir + 'native-first.json');
requireFact(
  firstNow.rawSha256 === firstCopy.rawSha256,
  'First failure not preserved as exact copy',
);
requireFact(
  first.commands.length === 8 &&
    first.commands.slice(0, 7).every((c) => c.actualExitCode === 0) &&
    first.commands[7].actualExitCode === 4294967295,
  'First command exit classification',
);
const firstFail = read(first.commands[7].stdout.path).toString('utf16le');
requireFact(
  firstFail.includes('WSL_E_DISTRO_NOT_FOUND'),
  'Missing actual original UTF16 failure code',
);
requireFact(!first.commands.some((c) => c.id === 'consumer'), 'First helper did execute tests');
requireFact(
  linux.commands.length === 8 && linux.commands.every((c) => c.actualExitCode === 0),
  'Linux resume exits',
);
requireFact(
  linux.distribution === 'Ubuntu-22.04' && !linux.recompiled && !linux.oldSuitesReplayed,
  'Resume changed scope',
);
const binary = bind(first.binary.path);
requireFact(
  binary.rawSha256 === first.binary.sha256 &&
    binary.bytes === first.binary.bytes &&
    binary.rawSha256 === linux.reusedFirstBuild.binary.sha256 &&
    binary.rawSha256 === linux.remoteELFHash,
  'ELF source/remote/reuse drift',
);
const elf = read(first.binary.path);
requireFact(
  elf.subarray(0, 4).equals(Buffer.from([127, 69, 76, 70])) &&
    elf[4] === 2 &&
    elf[5] === 1 &&
    elf.readUInt16LE(18) === 62 &&
    elf.readUInt16LE(16) === 2,
  'Actual ELF header',
);
requireFact(
  read(dir + 'resume-elf-hash.stdout.raw')
    .toString('utf8')
    .startsWith(binary.rawSha256 + ' '),
  'Actual Linux ELF hash stream',
);
const passed = read(dir + 'resume-consumer.stdout.raw').toString('utf8');
const passCount = (passed.match(/^\s*--- PASS:/gm) || []).length;
const topCount = (passed.match(/^--- PASS:/gm) || []).length;
requireFact(
  passCount === 53 &&
    topCount === 9 &&
    !/--- (FAIL|SKIP):/.test(passed) &&
    /\nPASS\s*$/.test(passed),
  'Actual new consumer pass counts',
);
requireFact(
  passed.includes(
    'real child pid 40: durable Submit returned -> parent observed ACK -> SIGKILL -> exact state/bytes reopen; physical power loss not tested',
  ),
  'Actual child recovery statement',
);
requireFact(
  linux.actualUID === '0' &&
    linux.actualFilesystemMagic === 'ef53' &&
    passed.includes('filesystem type 0xef53'),
  'Actual UID/filesystem observations',
);
requireFact(
  cmd.actualExitCode === 0 && gen.mode === 'generate-once-and-check' && gen.status === 'passed',
  'Reference once-generation actual result',
);
const emitted = JSON.parse(read(cmd.stdout.path));
requireFact(
  emitted.corpusSha256 === hash(read('tests/vectors/transactions/account-journal-v0.1.json')),
  'Reference corpus emitted hash',
);
for (const b of gen.bindings) {
  const a = bind(b.path);
  requireFact(a.bytes === b.bytes && a.rawSha256 === b.sha256, 'Reference binding drift ' + b.path);
}
for (const b of [cmd.wrapper, cmd.sourceSnapshot]) {
  const a = bind(b.path);
  requireFact(a.bytes === b.bytes && a.rawSha256 === b.sha256, 'Reference snapshot/wrapper drift');
}
requireFact(
  hash(read(dir + 'reference-source.py.snapshot')) ===
    hash(read('tests/vectors/transactions/account_journal_reference.py')),
  'Original reference source snapshot drift',
);
requireFact(
  hash(read(dir + 'reference-corpus.json.snapshot')) ===
    hash(read('tests/vectors/transactions/account-journal-v0.1.json')),
  'Original fixed corpus snapshot drift',
);
const currentSource = [];
for (const b of first.sourceBindingsBefore) {
  const a = bind(b.path);
  requireFact(
    a.bytes === b.bytes && a.rawSha256 === b.sha256,
    'Current new source drift ' + b.path,
  );
  currentSource.push(a);
}
requireFact(
  JSON.stringify(first.sourceBindingsBefore) === JSON.stringify(first.sourceBindingsAfter) &&
    JSON.stringify(first.sourceBindingsAfter) === JSON.stringify(linux.sourceBindingsAfter),
  'Before/after new source binding divergence',
);
for (let i = 0; i < first.sourceBindingsBefore.length; i++)
  requireFact(
    hash(read(dir + `native-source-${i}.snapshot`)) === first.sourceBindingsBefore[i].sha256,
    'Native pre-execution snapshot divergence',
  );
const protectedNow = [];
for (const b of start.protectedBindings) {
  const a = bind(b.path);
  requireFact(a.rawSha256 === b.sha256, 'Protected source drift ' + b.path);
  protectedNow.push(a);
}
requireFact(
  first.providerBindingsBefore.length === 1410 &&
    JSON.stringify(first.providerBindingsBefore) === JSON.stringify(linux.providerBindingsAfter),
  'Provider before/after array drift',
);
let providerBytes = 0;
for (const b of first.providerBindingsBefore) {
  const actual = read(b.path);
  requireFact(
    actual.length === b.bytes && hash(actual) === b.sha256,
    'Observed provider file drift ' + b.path,
  );
  providerBytes += actual.length;
}
requireFact(
  JSON.stringify(first.toolBindingsBefore) === JSON.stringify(linux.toolBindingsAfter),
  'Tool before/after array drift',
);
for (const b of first.toolBindingsBefore) {
  const actual = read(b.path);
  requireFact(
    actual.length === b.bytes && hash(actual) === b.sha256,
    'Raw tool binding drift ' + b.path,
  );
}
const fixed = (h, n) => {
  requireFact(typeof h === 'string' && /^(?:[0-9a-f]{2})*$/.test(h), 'Noncanonical hex');
  const b = Buffer.from(h, 'hex');
  requireFact(n === undefined || b.length === n, 'Width');
  return b;
};
const number = (s, n = 8) => {
  requireFact(typeof s === 'string' && /^(0|[1-9][0-9]*)$/.test(s), 'Noncanonical integer');
  let v = BigInt(s);
  requireFact(v < 1n << BigInt(n * 8), 'Integer width');
  const b = Buffer.alloc(n);
  for (let i = 0; i < n; i++) {
    b[i] = Number(v & 255n);
    v >>= 8n;
  }
  return b;
};
function boot(g, ns) {
  const s = g.scope,
    p = g.parameters,
    accounts = [...g.accounts].sort((a, b) => a.addressHex.localeCompare(b.addressHex));
  return Buffer.concat([
    Buffer.from('SFACTBT1'),
    number('1', 2),
    fixed(ns, 32),
    ...['networkIDHex', 'chainIDLEHex', 'genesisHashHex', 'rulesDigestHex'].map((k) =>
      fixed(s[k], 32),
    ),
    number(s.height),
    fixed(p.minimumBalanceLEHex, 32),
    ...['maxValidSpan', 'maxTxUnits', 'transferUnits', 'closeUnits'].map((k) => number(p[k])),
    fixed(p.unitPriceLEHex, 32),
    fixed(g.feeTotalLEHex, 32),
    number(String(accounts.length), 4),
    ...accounts.map((a) =>
      Buffer.concat([
        fixed(a.addressHex, 20),
        Buffer.from([a.category, a.presence]),
        fixed(a.balanceLEHex, 32),
        number(a.nextNonce),
        number(a.generation),
      ]),
    ),
  ]);
}
const header = (g, bid) =>
  Buffer.concat([
    Buffer.from('SFDLOG01'),
    number('1', 2),
    ...['networkIDHex', 'chainIDLEHex', 'genesisHashHex'].map((k) => fixed(g.scope[k], 32)),
    fixed(bid, 32),
  ]);
function view(v, raw, revision, meaning) {
  requireFact(
    v.rawHex === raw.toString('hex') && v.rawIDHex === hash(raw) && v.revision === String(revision),
    'Complete raw/ID/revision binding',
  );
  requireFact(
    v.meaning === meaning &&
      v.trust === 'unverified_development_state' &&
      v.localDurable === true &&
      v.signatureVerified === false &&
      v.finalized === false &&
      v.fundsAuthorized === false,
    'View trust/capability',
  );
}
let accepted = 0;
function step(tc, h, prior, sequence) {
  const raw = fixed(tc.rawHex),
    r = BigInt(tc.state.revision);
  requireFact(
    (raw.length === 317 || raw.length === 285) && raw.subarray(0, 8).toString() === 'SFTXPRE1',
    'Complete accepted raw',
  );
  requireFact(r === BigInt(sequence), 'Strict state revision');
  const payload = Buffer.concat([
    Buffer.from('SFACAPP1'),
    number('1', 2),
    number(String(sequence)),
    number(String(raw.length), 4),
    raw,
  ]);
  requireFact(payload.equals(fixed(tc.payloadHex)), 'Exact append payload');
  const body = Buffer.concat([
    Buffer.from('SFDREC01'),
    number('1', 2),
    number(String(sequence)),
    fixed(prior, 32),
    number(String(payload.length), 4),
    payload,
  ]);
  const digest = hash(body),
    frame = Buffer.concat([number(String(body.length + 32), 4), body, fixed(digest, 32)]);
  requireFact(
    digest === tc.digestHex && frame.equals(fixed(tc.frameHex)),
    'Exact frame/header/domain/hash',
  );
  view(tc.submission, raw, sequence, 'development_append_receipt');
  view(tc.replay, raw, sequence, 'development_replay_view');
  requireFact(
    JSON.stringify(tc.submission.senderAfter) === JSON.stringify(tc.replay.senderAfter) &&
      JSON.stringify(tc.submission.recipientAfter) === JSON.stringify(tc.replay.recipientAfter) &&
      tc.submission.feeDebitLEHex === tc.replay.feeDebitLEHex &&
      tc.submission.feeTotalLEHex === tc.state.feeTotalLEHex,
    'Complete submission/replay account and fee consistency',
  );
  for (const k of ['signatureVerified', 'finalized', 'fundsAuthorized'])
    requireFact(tc.state[k] === false, 'State authority flag');
  requireFact(
    tc.state.meaning === 'development_journal_state' &&
      tc.state.trust === 'unverified_development_state' &&
      tc.state.localDurable === true,
    'State meaning/trust',
  );
  accepted++;
  return { frame, digest };
}
for (const row of corpus.scenarios) {
  const b = boot(row.initial, row.namespaceHex),
    bid = hash(b),
    h = header(row.initial, bid);
  requireFact(
    b.length === 310 + 70 * row.initial.accounts.length &&
      b.equals(fixed(row.bootstrapHex)) &&
      bid === row.bootstrapIDHex &&
      h.equals(fixed(row.headerHex)),
    'Scenario bootstrap/header',
  );
  let prev = hash(h),
    file = h;
  for (let i = 0; i < row.steps.length; i++) {
    const v = step(row.steps[i], h, prev, i + 1);
    prev = v.digest;
    file = Buffer.concat([file, v.frame]);
    requireFact(file.equals(fixed(row.steps[i].fileHex)), 'Complete multi-step file');
  }
}
for (const row of corpus.bootstrapCases) {
  const b = boot(row.initial, row.namespaceHex);
  requireFact(
    b.equals(fixed(row.bootstrapHex)) &&
      hash(b) === row.bootstrapIDHex &&
      header(row.initial, row.bootstrapIDHex).equals(fixed(row.headerHex)),
    'Bootstrap variant complete bytes',
  );
}
const competition = corpus.competition,
  h = header(competition.initial, competition.bootstrapIDHex);
requireFact(
  boot(competition.initial, competition.namespaceHex).equals(fixed(competition.bootstrapHex)),
  'Competition initial',
);
for (const row of competition.alternatives) {
  const v = step(row, h, hash(h), 1);
  requireFact(Buffer.concat([h, v.frame]).equals(fixed(row.fileHex)), 'Full competing file');
}
requireFact(
  accepted === 8 && corpus.bootstrapCases.length === 21 && corpus.replayCases.length === 14,
  'Public fact counts',
);
const replayPass = corpus.replayCases.every((x) =>
  passed.includes('--- PASS: TestIndependentReplayRefusalsPreserveRealFiles/' + x.id + ' '),
);
requireFact(replayPass, 'Actual independent replay cases missing');
const sourceTest = read(
  'superfas-node/internal/protocol/accountjournal/journal_linux_test.go',
).toString('utf8');
requireFact(
  sourceTest.includes('reflect.DeepEqual(actual, wantState') &&
    sourceTest.includes('reflect.DeepEqual(v, wantView') &&
    sourceTest.includes('unchanged(t, path, fixed(t, step.FileHex'),
  'Consumer full data comparators',
);
const evidencePaths = [
  'start.json',
  'native-validation.json',
  'native-first.json',
  'linux-validation.json',
  'reference-generation.json',
  'reference-command.json',
  'reference-source.py.snapshot',
  'reference-corpus.json.snapshot',
  'contract-before-reference.snapshot',
  'contract-before-format.snapshot',
  'contract-formatted.snapshot',
  'contract-author-overlap.snapshot',
  'source-before-limit-hardening.snapshot',
  'consumer-before-fixture-hardening.snapshot',
  'source-review.json',
  'source-review.md',
  'review-fixture-addendum.json',
];
const report = {
  format: 'superfast.f3.account-journal-independent-engineering-evidence-review.v1',
  version: '0.1.0',
  atUtc: new Date().toISOString(),
  reviewer: '/root/account_plan_review',
  status: 'passed_scoped_evidence_association',
  professionalApproval: false,
  scope:
    'Read-only association of saved command/process streams, current and pre-execution source snapshots, exclusive independent Python/fact snapshots, raw ELF and Linux result; public JSON byte/hash arithmetic only. Reviewer did not execute the model, tests, candidate, build, WSL or any device operation. Reviewer-authored one scripted negative is disclosed and is not an independently approved real-disk failure test.',
  findings: [],
  unresolvedFindings: [],
  sourceBindings: currentSource,
  protectedBindings: protectedNow,
  evidenceBindings: evidencePaths.map((p) => bind(dir + p)),
  rawStreams: streams,
  binary,
  initialHostFailure: {
    command: 'linux-private-directory',
    wrongDistribution: 'Ubuntu',
    actualExit: 4294967295,
    code: 'WSL_E_DISTRO_NOT_FOUND',
    originalUTF16LERawPreserved: true,
    successfulPreparationCommands: 7,
    consumerExecuted: false,
    reclassifiedAsSourceFailure: false,
  },
  actualLinux: {
    distribution: linux.distribution,
    kernel: linux.actualKernel,
    uid: linux.actualUID,
    filesystemMagic: linux.actualFilesystemMagic,
    filesystemClaim: 'observed 0xef53 family; does not uniquely prove ext4',
    commands: 8,
    allExitZero: true,
    recompiled: false,
    rawELFHash: binary.rawSha256,
    passed: 53,
    failed: 0,
    skipped: 0,
    topLevelIncludingEmptyHelper: 9,
    emptyChildHelper: 1,
    behaviorTopLevel: 8,
    realFileBehaviorTopLevel: 7,
    privateScriptedNegative: 1,
    actualSIGKILLChildPID: 40,
    physicalPowerLoss: false,
  },
  independentFacts: {
    actualGenerationCount: 1,
    actualCommandExit: 0,
    acceptedFullRawFacts: 8,
    completeBootstrapVariants: 21,
    replayRefusalsObservedInActualOutput: 14,
    literalAnchorsDeclaredAndRead: 5,
    fullByteHashAssemblyInspected: true,
    fullStateReceiptComparisons:
      'All fields compared by the independently authored external consumer; complete comparator source and actual output read. This reviewer did not rerun a ledger or regenerate expected state.',
  },
  provenanceLimits: {
    selectedMetadataProviderFiles: 1410,
    providerFileBytes: providerBytes,
    beforeAfterAndCurrentRawHashesMatched: true,
    toolFiles: 3,
    providerMeaning:
      'File observation selected from go list metadata, including old/stdlib TestGoFiles and example files; not a claim every listed file was an actual compiler input or old suite was executed.',
    binaryHashMeaning:
      'Only raw sha256 used. sha256LF fields on ELF/tools are irrelevant metadata, never interpreted as binary identity.',
  },
  gates: {
    oldSuitesReplayed: false,
    productionEntryAccepted: false,
    signatureVerified: false,
    finalized: false,
    fundsAuthorized: false,
    professionalApproval: false,
    fullProtocolFrozen: false,
    milestoneCompleted: false,
  },
  remaining: [
    'Actual disk IO fault injection, all crash cuts and physical power-loss durability are not_run; the mixed error case is scripted and the permission guard is a real rejection.',
    'Race instrumentation, Android/iOS, known HALT/antirollback/monotonic anchors, hostile same UID or clone/fencing, trusted historical/account state, signatures/finality/real funds and named professional review remain unfinished.',
    'Old durablelog retains its existing Sync-after allocation/runtime limits; local development journal results do not prove full chain or wallet acceptance.',
  ],
};
fs.writeFileSync(resolve(dir + 'engineering-review.json'), JSON.stringify(report, null, 2) + '\n', {
  flag: 'wx',
});
const md =
  '# 开发账户事务日志独立工程证据审查\n\n保存证据关联通过，未解决发现为零；`professionalApproval=false`。实际命令由 root 执行，本审查只读文件、核对 hash 与公开资料字节/完整比较源码，没有重跑模型、新旧测试、编译或设备/WSL 操作。\n\n' +
  '首 helper 的七项准备/检查成功后因发行版名称 Ubuntu 不存在失败，UTF-16LE 原始错误及两份原报告仍保存。没有首套账户测试失败。正确 Ubuntu-22.04 下八命令 exit 0，复用同一 5534697 字节 Linux ELF（SHA256 ' +
  binary.rawSha256 +
  '），没有重编或旧套件/数学重跑。\n\n' +
  '实际输出 53 PASS、0 FAIL、0 SKIP。九个顶层中一个为空 child helper；八个行为顶层为七个真实文件行为与一个私有 scripted mixed-error 负向。child pid40 的已返回 ACK→SIGKILL→完整文件与状态重开有实际输出；root UID0 与 0xef53 家族均明确记录，不能改称手机 APP UID 或独特 ext4/掉电证明。\n\n' +
  '一次独立 Python 资料、八完整 raw/append frame/file 字节、二十一 bootstrap 变体与十四实际重放拒绝关联已核对；全 State/Submission/Replay 字段由独立消费者完整比较并在实际输出通过。新九源码、执行前快照及旧十三保护项一致。1410 provider 是选择元数据的文件观察（含旧及标准库测试资料），不泛称实际全部编译输入或重跑旧测试。二进制仅使用原始 SHA256。\n\n' +
  '详见 [engineering-review.json](engineering-review.json)，包含实际双流、源码/事实/ELF绑定与首失败。签名、可信历史、共识最终性、资金、生产 API、完整冻结、professional、race/全 IO cuts/物理掉电/Android/iOS 仍未批准，不产生完成里程碑或发行权限。\n';
fs.writeFileSync(resolve(dir + 'engineering-review.md'), md, { flag: 'wx' });
console.log(
  JSON.stringify(
    {
      status: report.status,
      rawStreams: streams.length,
      sourceBindings: currentSource.length,
      protectedBindings: protectedNow.length,
      accepted,
      providerFiles: 1410,
      binary,
      professionalApproval: false,
    },
    null,
    2,
  ),
);
