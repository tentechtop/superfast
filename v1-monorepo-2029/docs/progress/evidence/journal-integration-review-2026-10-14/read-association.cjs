// Reviewer-only file/JSON inspection. No candidate imports or command execution.
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto');
const root = 'F:/workSpace2029/superfast';
const dirs = [
  'docs/progress/evidence/delivery-journal-adapter-2026-10-14/',
  'docs/progress/evidence/native-task-journal-2026-10-13/',
];
const hash = (b) => crypto.createHash('sha256').update(b).digest('hex');
const reports = [
  'delivery-journal-adapter-2026-10-14/validation-first.json',
  'delivery-journal-adapter-2026-10-14/cancellation-first.json',
  'delivery-journal-adapter-2026-10-14/cancellation-fixed.json',
  'delivery-journal-adapter-2026-10-14/incremental-validation.json',
  'delivery-journal-adapter-2026-10-14/coordinator-association.json',
  'native-task-journal-2026-10-13/native-validation.json',
  'native-task-journal-2026-10-13/first-association.json',
  'native-task-journal-2026-10-13/hardlink-probe-validation.json',
  'native-task-journal-2026-10-13/continuation-association.json',
];
const inspected = [],
  streams = new Map();
function walk(v) {
  if (!v || typeof v !== 'object') return;
  if (
    typeof v.path === 'string' &&
    typeof v.sha256 === 'string' &&
    dirs.some((p) => v.path.startsWith(p))
  ) {
    const b = fs.readFileSync(path.join(root, v.path)),
      got = hash(b);
    if (got !== v.sha256 || (typeof v.bytes === 'number' && b.length !== v.bytes))
      throw new Error('Evidence binding mismatch ' + v.path);
    streams.set(v.path, { path: v.path, bytes: b.length, sha256: got });
  }
  for (const x of Object.values(v)) walk(x);
}
for (const p of reports) {
  const rel = 'docs/progress/evidence/' + p,
    b = fs.readFileSync(path.join(root, rel)),
    j = JSON.parse(b.toString('utf8'));
  walk(j);
  inspected.push({
    path: rel,
    bytes: b.length,
    sha256: hash(b),
    topKeys: Object.keys(j),
    status: j.status ?? j.result ?? null,
    commands: (j.commands ?? []).map((c) => ({
      id: c.id,
      exit: c.actualExitCode,
      stdout: c.stdout?.path,
      stderr: c.stderr?.path,
    })),
    reportResults: j.result ?? j.results ?? j.counts ?? j.observed ?? null,
    resultKeys: Object.keys(j).filter((k) =>
      /result|count|observ|source|compile|snapshot|change|first|native|probe|record|flow|limit|original|revision/i.test(
        k,
      ),
    ),
  });
}
const delivery = 'docs/progress/evidence/delivery-journal-adapter-2026-10-14/';
const native = 'docs/progress/evidence/native-task-journal-2026-10-13/';
const json = (rel) => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));
const text = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const normalized = (rel) => text(rel).replace(/\r\n/g, '\n');
const asserted = [];
function same(p, h, n) {
  const b = fs.readFileSync(path.join(root, p));
  if (hash(b) !== h || (n !== undefined && b.length !== n)) throw Error('Snapshot mismatch ' + p);
  asserted.push({ path: p, bytes: b.length, sha256: hash(b) });
}
const coordinator = json(delivery + 'coordinator-association.json');
for (const b of coordinator.bindings) same(b.path, b.sha256, b.bytes);
for (const s of coordinator.snapshots) same(s.snapshot, s.sha256);
for (const name of ['cancellation-first.json', 'cancellation-fixed.json']) {
  const j = json(delivery + name);
  for (const s of j.sources) same(s.snapshot, s.sha256, s.bytes);
}
const beforeSource = normalized(delivery + 'cancel-first-0.snapshot');
const expectedTightened = beforeSource.replace(
  '(previous.stopSending && !next.stopSending)',
  '(previous.stopSending && (!next.stopSending || next.attempts !== previous.attempts))',
);
if (
  expectedTightened === beforeSource ||
  expectedTightened !== normalized('packages/wallet-ui/src/deliveryJournal.ts')
)
  throw Error('Unexpected adapter change beyond stop-counter guard');
const executorExport =
  '/** Strict owned public-data copy only; grants no signature or finality authority. */\nexport function copyDeliveryRecord(value: unknown): DeliveryRecord {\n  return parseRecord(value);\n}\n';
if (
  normalized('packages/wallet-ui/src/transactionDelivery.ts').replace(executorExport, '') !==
  normalized(delivery + 'before-1.snapshot')
)
  throw Error('Unexpected executor change beyond owned record export');
const fixed = json(delivery + 'cancellation-fixed.json'),
  first = json(delivery + 'cancellation-first.json');
if (first.actualExitCode !== 1 || fixed.actualExitCode !== 0)
  throw Error('Regression exit classification drift');
const marker = (rel, prefix) => {
  const m = text(rel)
    .split(/\r?\n/)
    .find((x) => x.startsWith(prefix));
  if (!m) throw Error('Missing marker ' + prefix);
  return JSON.parse(m.slice(prefix.length));
};
const firstNative = marker(
  native + 'actual-device-run.stdout.raw',
  'SUPERFAST_NATIVE_TASK_JOURNAL_RESULT:',
);
const probe = marker(
  native + 'probe-run.stdout.raw',
  'SUPERFAST_TASK_JOURNAL_HARDLINK_PROBE_RESULT:',
);
if (
  firstNative.result !== 'failed' ||
  firstNative.counts.cases !== 126 ||
  firstNative.counts.passed !== 120 ||
  firstNative.counts.failed !== 6
)
  throw Error('Original native classification drift');
const probeReport = json(native + 'hardlink-probe-validation.json');
if (
  JSON.stringify(probe) !== JSON.stringify(probeReport.nativeResult) ||
  probeReport.actualProbeExit !== 2
)
  throw Error('Probe actual stream differs from stored result');
if (
  probe.result !== 'blocked' ||
  probe.counts.passed !== 0 ||
  probe.counts.blocked !== 3 ||
  probe.counts.notRun !== 3 ||
  probe.cases.some(
    (c) =>
      c.link.errno !== 13 ||
      c.link.returnValue !== -1 ||
      c.guard.status !== 'not_run' ||
      c.actualHardlinkConstructed,
  )
)
  throw Error('Probe guard classification drift');
const raw = [...streams.values()].filter((s) => s.path.endsWith('.raw'));
const association = {
  format: 'superfast.journal-integration-file-association.v1',
  atUtc: new Date().toISOString(),
  sourceSnapshotsAndCurrentBindings: asserted,
  inspectedReports: inspected,
  verifiedEvidenceReferences: [...streams.values()],
  rawStreamCount: raw.length,
  preciseSourceChanges: {
    adapterOnlyStopCounterGuardTightened: true,
    executorOnlyOwnedCopyExport: true,
  },
  originalConsumer: {
    tests: 61,
    passed: 61,
    failed: 0,
    actualExit: 0,
    replayedByReviewer: false,
    compiledBindingCapture:
      'after first consumer, associated via saved matching cancellation-first snapshot; not a historical pre-run lock',
  },
  cancellationRegression: {
    firstExit: 1,
    fixedExit: 0,
    firstMessage: 'Missing expected rejection',
    replayedByReviewer: false,
  },
  originalNative: {
    result: firstNative.result,
    environment: firstNative.environment,
    counts: firstNative.counts,
    failures: firstNative.cases.filter((c) => c.status === 'failed'),
    errnoRecordedInOriginal: false,
    replayedByReviewer: false,
  },
  hardlinkProbe: {
    result: probe.result,
    environment: probe.environment,
    counts: probe.counts,
    cases: probe.cases,
    actualExit: 2,
    originalErrnoBackfilled: false,
    replayedByReviewer: false,
  },
  professionalApproval: false,
  nativeAcceptance: 'failed / hardlink guards not_run',
  productFundingEnabled: false,
  reviewerQueryCorrection:
    'An initial read-only JSON inspection used the wrong marker prefix and failed TypeError; corrected to the actual stored SUPERFAST_NATIVE_TASK_JOURNAL_RESULT. No source, evidence, test or native operation was altered.',
};
if (process.argv.includes('--save'))
  fs.writeFileSync(
    path.join(
      root,
      'docs/progress/evidence/journal-integration-review-2026-10-14/association.json',
    ),
    JSON.stringify(association, null, 2) + '\n',
    { flag: 'wx' },
  );
console.log(
  JSON.stringify(
    {
      reportCount: inspected.length,
      verifiedEvidenceReferenceCount: streams.size,
      rawStreamCount: raw.length,
      snapshotAndCurrentBindings: asserted.length,
      preciseSourceChanges: association.preciseSourceChanges,
      originalNative: association.originalNative,
      probe: association.hardlinkProbe.counts,
      saved: process.argv.includes('--save'),
    },
    null,
    2,
  ),
);
