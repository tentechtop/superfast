const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = process.cwd();
const dir = 'docs/progress/evidence/native-recovery-full-2026-10-16';
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const hash = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const bind = (p) => ({ path: p, sha256: hash(p), bytes: fs.statSync(p).size });
const save = (p, v) => fs.writeFileSync(p, JSON.stringify(v, null, 2) + '\n');
const wip = read(`${dir}/handoff-wip.json`);
for (const s of wip.source) if (hash(s.path) !== s.sha256) throw Error(`source drift: ${s.path}`);
const registration = read(`${dir}/manifest-revisions.json`);
const newPaths = [...new Set([...wip.source.map((s) => s.path), ...registration.newPaths,
  '.github/workflows/android-recovery-provider.yml', 'tests/native/recovery-provider/acquire.py',
  'scripts/check-node-infra.mjs'])];
const reusedPaths = ['native/wallet-custody/recovery/recovery_provider.c',
  'native/wallet-custody/recovery/recovery_provider.h',
  'native/wallet-custody/payload/recovery_payload.c', 'native/wallet-custody/payload/recovery_payload.h',
  'native/wallet-custody/payload/profile-v1.txt', 'native/wallet-custody/payload/recovery_profile_digest.h',
  'tests/protocol/wallet-recovery-candidate/english.txt', 'tests/vectors/wallet/wallet-recovery-v0.1.json'];
const binaries = ['x86-static', 'arm64'].flatMap((abi) => ['recovery_full_test',
  'recovery_full_lifecycle_test', 'libsuperfast_recovery_provider.a', 'libnr_test_provider.a',
  'libnr_primitives.a'].map((name) => bind(`.build/native-recovery-full-2026-10-16/${abi}/${name}`)));
const runtime = read(`${dir}/execution.json`);
const lifecycle = read(`${dir}/lifecycle-execution.json`);
if ([...runtime.commands, ...lifecycle.commands].some((x) => x.exitCode !== 0)) throw Error('runtime failure');
for (const abi of ['x86-static', 'arm64']) {
  const normal = fs.readFileSync(`${dir}/production-symbols-${abi}.raw.txt`, 'utf8');
  if (/\b(?:nr_test_|nrf_test_)/.test(normal)) throw Error(`test symbols in ${abi}`);
}
const closure = {
  batch: 'NATIVE-RECOVERY-FULL-20261016', status: 'bounded_code_and_public_validation_saved',
  timestamp: new Date().toISOString(), source: newPaths.map(bind), reused: reusedPaths.map(bind), binaries,
  fixedFacts: ['.build/native-recovery-full-2026-10-16/vectors/facts.json',
    '.build/native-recovery-full-2026-10-16/vectors/full_vectors.h',
    '.build/native-recovery-full-2026-10-16/vectors/normalization.bin',
    '.build/native-recovery-full-2026-10-16/deps/NormalizationTest-15.0.0.txt'].map(bind),
  runtime, lifecycle, passed: wip.passed,
  assertions: '572653 mostly byte-by-byte comparisons/zeroing, not independent business cases',
  lifecycleScope: 'two actual post-KDF/post-public-identity CLOCK_MONOTONIC expiries plus oversize FDFA decomposition refusal; polling loop iterations are not test cases',
  review: {
    selfReview: 'owned lifetime, exact profile/index, checksum/pure NFKD, capacity before utf8proc full decompose, KDF/blinding/cleanup, final expiry and cancellation inspected',
    foundAndFixed: 'preflight each scalar into real 32-slot temporary and exact UTF8 byte budget before full decomposition; affected suite rerun after production code change',
    independentEngineering: 'not_run', professional: 'not_run', sideChannel: 'not_run',
    sideChannelLimit: 'Unicode and word-table stages do not claim constant time; no real secret permission'
  },
  initialFailure: 'prepare first rejected expected=null; corrected public-data translation, raw failure retained',
  sourceOfExpectations: 'fixed old 101 corpus + official Unicode15 NormalizationTest; no C-output backfill and no old Go/Python KDF/normalizer rerun',
  manifest: registration, notRepeated: wip.notRepeated,
  notRun: wip.notRun, softwareVersion: '0.0.1', milestoneCompleted: false,
  productCreateImportEnabled: false, productionFundingEnabled: false,
  nodeReview: 'docs/progress/evidence/node-recovery-review-2026-10-16/resource-review.json',
  nodeOwnerNextBatch: 'NODE-INFRA-ENROLLMENT-RESUME-20261016 ready_for_review; not reviewed or approved here'
};
save(`${dir}/closure.json`, closure);
save(`${dir}/handoff.json`, {
  batch: closure.batch, closure: `${dir}/closure.json`, status: closure.status,
  passed: closure.passed, runtimeScope: runtime.scope, notRun: closure.notRun,
  next: ['native CSPRNG/secret lifetime host with fixed noBackup/JNI bytes',
    'authenticate AEAD container then compare derived identity; never treat plaintext payload as authority',
    'native authenticated create/import and per-transaction signing remain gated',
    'follow newest direct user voice choice; preserve config/data; verify ADB before physical work'],
  noCommitOrMilestoneTag: true
});
console.log(JSON.stringify({ source: closure.source.length, reused: closure.reused.length, binaries: binaries.length, status: closure.status }));
