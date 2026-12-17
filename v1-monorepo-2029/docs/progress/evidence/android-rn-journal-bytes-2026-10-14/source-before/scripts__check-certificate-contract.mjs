import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const contractPath = 'docs/protocol-freeze/certificate-validation-contract.json';
const gates = [
  'structure',
  'context-history',
  'members',
  'keys-pop',
  'weight',
  'proof',
  'relation',
  'final-proof',
];
const context = [
  'networkID',
  'chainID',
  'genesisHash',
  'height',
  'rulesDigest',
  'setDigest',
  'parentHash',
];
const requiredCases = [
  'unknown-suite',
  'unknown-version',
  'truncated-object',
  'trailing-bytes',
  'bitmap-padding',
  'wrong-set-width',
  'public-key-length',
  'public-key-noncanonical',
  'public-key-identity',
  'public-key-off-curve',
  'public-key-off-subgroup',
  'signature-length',
  'signature-identity',
  'signature-off-subgroup',
  'aggregate-key-identity',
  'missing-pop',
  'wrong-pop-domain',
  'signature-used-as-pop',
  'rogue-key-without-pop',
  'duplicate-canonical-key',
  'duplicate-effective-stake',
  'empty-signers',
  'exact-two-thirds',
  'visible-only-denominator',
  'cross-network',
  'cross-chain-id',
  'cross-genesis',
  'cross-height',
  'cross-rules',
  'cross-set',
  'cross-parent',
  'wrong-phase',
  'preimage-id-substitution',
  'wrong-prepare-id',
  'different-prepare-view',
  'different-prepare-block',
  'unverified-embedded-qc1',
  'status-fast-aggregate',
  'bare-qc2-finalize',
  'tc-finalize',
  'missing-trusted-set',
  'missing-parent-proof',
  'missing-block-execution',
  'missing-durable-commit',
  'incomplete-fragments',
  'qc1-complete-valid-proof',
  'qc2-different-valid-signer-subsets',
  'tc-valid-exit-only',
];

function keys(value, names, label) {
  assert(value && typeof value === 'object' && !Array.isArray(value), label);
  assert.deepEqual(Object.keys(value).sort(), [...names].sort(), `${label} exact fields`);
}
function ids(rows, expected, label) {
  assert(Array.isArray(rows), label);
  assert.equal(rows.length, expected.length, `${label} count`);
  assert.deepEqual(rows.map((x) => x.id).sort(), [...expected].sort(), `${label} exact unique IDs`);
}

// This checks a draft document's consistency. It does not execute its cases,
// decode points, verify signatures, authenticate sets, or grant approval.
export function validateContract(doc) {
  keys(
    doc,
    [
      'format',
      'version',
      'status',
      'scope',
      'suite',
      'layouts',
      'policies',
      'gates',
      'cases',
      'libraryCandidates',
      'openItems',
      'reviews',
      'sources',
      'dependencyBindings',
    ],
    'contract',
  );
  assert.equal(doc.format, 'superfast.f2.certificate-validation-contract.v1');
  assert.equal(doc.version, '0.1.0');
  assert.equal(doc.status, 'draft');
  assert(typeof doc.scope === 'string' && doc.scope.includes('no cryptographic verification'));
  assert.deepEqual(doc.suite, {
    curve: 'BLS12-381',
    variant: 'minimal-pubkey-size',
    scheme: 'proof-of-possession',
    publicKeyGroup: 'G1',
    signatureGroup: 'G2',
    publicKeyBytes: 48,
    signatureBytes: 96,
    popBytes: 96,
    signatureDST: 'BLS_SIG_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_',
    popDST: 'BLS_POP_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_',
    consensusMessage: 'full-canonical-preimage-bytes',
    popMessage: 'canonical-public-key-bytes',
    popRequired: true,
    canonicalPointsRequired: true,
    subgroupRequired: true,
    identityRejected: true,
    keyGeneration: 'not_defined',
    librarySelection: 'not_selected',
  });
  const h = 8 + 2 + 1 + 2;
  assert.deepEqual(doc.layouts, {
    magicHex: Buffer.from('SFCCER01', 'ascii').toString('hex'),
    formatVersion: 1,
    suiteTag: 1,
    headerBytes: h,
    bitmapLengthBasis: 'entire-authenticated-historical-set',
    bitmapPrefix: 'u32LE-byte-length',
    kinds: [
      {
        id: 'QC1',
        tag: 1,
        preimage: 'PREPARE',
        preimageBytes: 251,
        constantBytes: h + 251 + 4 + 96,
        bitmapCopies: 1,
        embeddedQC1: false,
      },
      {
        id: 'QC2',
        tag: 2,
        preimage: 'COMMIT',
        preimageBytes: 283,
        constantBytes: h + 283 + 4 + 96 + h + 251 + 4 + 96,
        bitmapCopies: 2,
        embeddedQC1: true,
      },
      {
        id: 'TC',
        tag: 3,
        preimage: 'EXIT',
        preimageBytes: 219,
        constantBytes: h + 219 + 4 + 96,
        bitmapCopies: 1,
        embeddedQC1: false,
      },
    ],
    wireImplementation: 'not_run',
    byteVectors: 'not_run',
  });
  assert.deepEqual(doc.policies, {
    contextFields: context,
    weight: '3Y>2W',
    denominator: 'entire-effective-set-including-offline',
    uniqueMembers: true,
    uniqueCanonicalKeys: true,
    uniqueEffectiveStake: true,
    authenticatedHistoryRequired: true,
    eachQC2PhaseVerified: true,
    commitPrepareRelationRequired: true,
    statusFastAggregation: false,
    certificateAloneFinalizes: false,
    unknownSuiteFallback: false,
    missingDependencyCanVerify: false,
  });
  ids(doc.gates, gates, 'gates');
  assert.deepEqual(
    doc.gates.map((g) => g.id),
    gates,
    'validation order',
  );
  for (const g of doc.gates) {
    keys(g, ['id', 'execution'], 'gate');
    assert.equal(g.execution, 'not_run');
  }
  ids(doc.cases, requiredCases, 'planned cases');
  for (const c of doc.cases) {
    keys(c, ['id', 'gate', 'expected', 'execution'], 'case');
    assert(gates.includes(c.gate));
    const expectedGate =
      requiredCases.slice(0, 6).includes(c.id) || c.id === 'incomplete-fragments'
        ? 'structure'
        : c.id.startsWith('cross-') || c.id === 'missing-trusted-set'
          ? 'context-history'
          : [
                'public-key-length',
                'public-key-noncanonical',
                'public-key-identity',
                'public-key-off-curve',
                'public-key-off-subgroup',
                'aggregate-key-identity',
                'missing-pop',
                'wrong-pop-domain',
                'signature-used-as-pop',
                'rogue-key-without-pop',
              ].includes(c.id)
            ? 'keys-pop'
            : ['duplicate-canonical-key', 'duplicate-effective-stake'].includes(c.id)
              ? 'members'
              : ['empty-signers', 'exact-two-thirds', 'visible-only-denominator'].includes(c.id)
                ? 'weight'
                : [
                      'wrong-prepare-id',
                      'different-prepare-view',
                      'different-prepare-block',
                      'unverified-embedded-qc1',
                      'qc2-different-valid-signer-subsets',
                    ].includes(c.id)
                  ? 'relation'
                  : [
                        'bare-qc2-finalize',
                        'tc-finalize',
                        'missing-parent-proof',
                        'missing-block-execution',
                        'missing-durable-commit',
                      ].includes(c.id)
                    ? 'final-proof'
                    : 'proof';
    assert.equal(c.gate, expectedGate);
    assert.equal(c.execution, 'not_run', 'described case is not an actual result');
    const expected =
      (c.id.startsWith('missing-') && c.id !== 'missing-pop') || c.id === 'incomplete-fragments'
        ? 'dependency_required'
        : [
              'qc1-complete-valid-proof',
              'qc2-different-valid-signer-subsets',
              'tc-valid-exit-only',
            ].includes(c.id)
          ? 'qualified-certificate-only'
          : 'reject';
    assert.equal(c.expected, expected);
  }
  assert.deepEqual(doc.libraryCandidates, [
    {
      id: 'circl',
      version: 'v1.6.1',
      sourceIds: ['circl-bls', 'circl-mod'],
      assessment: 'basic-only-api-not-pop',
      selected: false,
      execution: 'not_run',
    },
    {
      id: 'gnark-crypto',
      version: 'v0.19.2',
      sourceIds: ['gnark-hash', 'gnark-pairing', 'gnark-mod'],
      assessment: 'primitives-need-validated-pop-wrapper',
      selected: false,
      execution: 'not_run',
    },
    {
      id: 'blst',
      version: 'v0.3.16',
      sourceIds: ['blst-go'],
      assessment: 'cgo-binding-needs-native-evaluation',
      selected: false,
      execution: 'not_run',
    },
  ]);
  ids(
    doc.openItems,
    [
      'KG-01-keygen-salt-storage',
      'CP-01-library-wrapper-native',
      'CP-02-canonical-point-key-id-vectors',
      'CP-03-historical-set-stake-proof',
      'CP-04-wire-and-fragment-path',
      'CP-05-complete-decide-f1-composition',
      'CP-06-independent-engineering',
      'CP-07-professional-cryptography',
    ],
    'open items',
  );
  for (const i of doc.openItems) {
    keys(i, ['id', 'blocking', 'status'], 'open item');
    assert.equal(i.blocking, true);
    assert.equal(i.status, 'open');
  }
  assert.deepEqual(doc.reviews, { independentEngineering: 'not_run', professional: 'not_run' });
  ids(
    doc.sources,
    ['bls07', 'circl-bls', 'circl-mod', 'gnark-hash', 'gnark-pairing', 'gnark-mod', 'blst-go'],
    'primary sources',
  );
  for (const s of doc.sources) {
    keys(s, ['id', 'url', 'path', 'mode', 'sha256'], 'source');
    assert.equal(s.mode, 'raw');
    assert(/^https:\/\/(?:www\.ietf\.org|raw\.githubusercontent\.com)\//.test(s.url));
    assert(/^docs\/progress\/evidence\/(?:f2-bls|f2-catalog)-2026-10-12\/[^/]+$/.test(s.path));
    assert(/^[a-f0-9]{64}$/.test(s.sha256));
  }
  assert.equal(doc.dependencyBindings.length, 5);
  assert.deepEqual(
    doc.dependencyBindings.map((b) => b.path),
    [
      'docs/protocol-v1.md',
      'docs/protocol-freeze/consensus-state-machine.md',
      'superfas-node/internal/protocol/contextwire/context.go',
      'superfas-node/internal/protocol/contextid/id.go',
      'superfas-node/internal/protocol/quorumbitmap/bitmap.go',
    ],
  );
  for (const b of doc.dependencyBindings) {
    keys(b, ['path', 'mode', 'sha256'], 'dependency');
    assert.equal(b.mode, 'sha256-utf8-LF');
    assert(/^[a-f0-9]{64}$/.test(b.sha256));
  }
  return {
    result: 'passed',
    scope: 'draft-material-consistency-only',
    ready: false,
    cryptoCasesExecuted: 0,
    plannedCases: doc.cases.length,
    gatesNotRun: doc.gates.length,
    blockingOpenItems: doc.openItems.length,
    independentReview: 'not_run',
    professionalReview: 'not_run',
  };
}

export function readContract() {
  return JSON.parse(readFileSync(resolve(root, contractPath), 'utf8'));
}
export function checkBoundSources(doc) {
  for (const b of [...doc.sources, ...doc.dependencyBindings]) {
    const raw = readFileSync(resolve(root, b.path));
    const data = b.mode === 'raw' ? raw : Buffer.from(raw.toString('utf8').replace(/\r\n?/g, '\n'));
    assert.equal(createHash('sha256').update(data).digest('hex'), b.sha256, b.path);
  }
  const byID = Object.fromEntries(
    doc.sources.map((s) => [s.id, readFileSync(resolve(root, s.path), 'utf8')]),
  );
  assert(byID.bls07.includes(doc.suite.signatureDST) && byID.bls07.includes(doc.suite.popDST));
  assert(
    byID['circl-bls'].includes('only the BASIC mode') && byID['circl-bls'].includes('SSWU_RO_NUL_'),
  );
  assert(
    byID['gnark-hash'].includes('func HashToG2(msg, dst []byte)') &&
      byID['gnark-hash'].includes('Unsuitable as a random oracle'),
  );
  assert(
    byID['gnark-pairing'].includes("doesn't check that the inputs are in the correct subgroup"),
  );
  assert(byID['gnark-pairing'].includes('P[k].IsInfinity() || Q[k].IsInfinity()'));
  assert(byID['blst-go'].includes('import "C"') && byID['blst-go'].includes('#cgo'));
  return { rawSources: doc.sources.length, dependenciesLF: doc.dependencyBindings.length };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.some((a) => a !== '--require-verified') || args.length > 1) {
    console.error('Usage: node scripts/check-certificate-contract.mjs [--require-verified]');
    process.exitCode = 2;
  } else {
    try {
      const doc = readContract(),
        result = validateContract(doc);
      result.sources = checkBoundSources(doc);
      console.log(JSON.stringify(result, null, 2));
      if (args.includes('--require-verified')) process.exitCode = result.ready ? 0 : 1;
    } catch (e) {
      console.error(e.message);
      process.exitCode = 1;
    }
  }
}
