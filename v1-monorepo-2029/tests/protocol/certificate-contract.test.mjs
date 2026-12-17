import test from 'node:test';
import assert from 'node:assert/strict';
import {
  readContract,
  validateContract,
  checkBoundSources,
} from '../../scripts/check-certificate-contract.mjs';

test('document and primary sources are consistent, with zero executed crypto cases', () => {
  const doc = readContract();
  const result = validateContract(doc);
  assert.equal(result.ready, false);
  assert.equal(result.cryptoCasesExecuted, 0);
  assert.equal(result.plannedCases, 48);
  assert.deepEqual(checkBoundSources(doc), { rawSources: 7, dependenciesLF: 5 });
});

const mutations = [
  [
    'skip PoP',
    (d) => {
      d.suite.popRequired = false;
    },
  ],
  [
    'use BASIC suite',
    (d) => {
      d.suite.scheme = 'basic';
      d.suite.signatureDST = d.suite.signatureDST.replace('POP_', 'NUL_');
    },
  ],
  [
    'reuse signature DST for PoP',
    (d) => {
      d.suite.popDST = d.suite.signatureDST;
    },
  ],
  [
    'prehash instead of full application message',
    (d) => {
      d.suite.consensusMessage = 'prepare-id';
    },
  ],
  [
    'skip subgroup',
    (d) => {
      d.suite.subgroupRequired = false;
    },
  ],
  [
    'accept identity',
    (d) => {
      d.suite.identityRejected = false;
    },
  ],
  [
    'count visible denominator',
    (d) => {
      d.policies.denominator = 'visible-set';
    },
  ],
  [
    'accept equal two thirds',
    (d) => {
      d.policies.weight = '3Y>=2W';
    },
  ],
  [
    'omit chainID isolation',
    (d) => {
      d.policies.contextFields.splice(1, 1);
    },
  ],
  [
    'skip canonical key uniqueness',
    (d) => {
      d.policies.uniqueCanonicalKeys = false;
    },
  ],
  [
    'skip stake uniqueness',
    (d) => {
      d.policies.uniqueEffectiveStake = false;
    },
  ],
  [
    'omit QC1 phase verification',
    (d) => {
      d.policies.eachQC2PhaseVerified = false;
    },
  ],
  [
    'omit prepare relation',
    (d) => {
      d.policies.commitPrepareRelationRequired = false;
    },
  ],
  [
    'finalize bare certificate',
    (d) => {
      d.policies.certificateAloneFinalizes = true;
    },
  ],
  [
    'aggregate distinct STATUS as common message',
    (d) => {
      d.policies.statusFastAggregation = true;
    },
  ],
  [
    'fallback unknown suite',
    (d) => {
      d.policies.unknownSuiteFallback = true;
    },
  ],
  [
    'approve missing dependency',
    (d) => {
      d.policies.missingDependencyCanVerify = true;
    },
  ],
  [
    'omit embedded QC1 layout',
    (d) => {
      d.layouts.kinds[1].embeddedQC1 = false;
    },
  ],
  [
    'wrong inline QC2 size',
    (d) => {
      d.layouts.kinds[1].constantBytes += 4;
    },
  ],
  [
    'fake executed case',
    (d) => {
      d.cases[0].execution = 'passed';
    },
  ],
  [
    'fake gate verification',
    (d) => {
      d.gates[0].execution = 'passed';
    },
  ],
  [
    'silently remove attack case',
    (d) => {
      d.cases.shift();
    },
  ],
  [
    'misclassify missing-PoP stage',
    (d) => {
      d.cases.find((c) => c.id === 'missing-pop').gate = 'proof';
    },
  ],
  [
    'fake library selected',
    (d) => {
      d.libraryCandidates[0].selected = true;
    },
  ],
  [
    'fake professional review',
    (d) => {
      d.reviews.professional = 'passed';
    },
  ],
  [
    'close unresolved point-vector blocker',
    (d) => {
      d.openItems[2].status = 'closed';
    },
  ],
  [
    'unknown extra acceptance override',
    (d) => {
      d.approveWithoutPoP = true;
    },
  ],
];
for (const [name, change] of mutations) {
  test(`material gate rejects ${name}`, () => {
    const doc = structuredClone(readContract());
    change(doc);
    assert.throws(() => validateContract(doc));
  });
}
