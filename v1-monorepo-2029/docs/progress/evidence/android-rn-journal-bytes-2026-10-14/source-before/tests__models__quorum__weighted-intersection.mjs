import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Independent arithmetic model, not a node QC verifier or cryptographic implementation.
const strict = (weight, total) => 3n * weight > 2n * total;
const relaxed = (weight, total) => 3n * weight >= 2n * total;
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const started = performance.now();
let instances = 0;
let pairs = 0;
let honestIntersections = 0;
let secondPhaseChecks = 0;
let splits = 0;

function weightOf(mask, weights) {
  return weights.reduce((sum, weight, index) => sum + (mask & (1 << index) ? weight : 0n), 0n);
}
function check(weights) {
  const total = weights.reduce((sum, weight) => sum + weight, 0n);
  const subsets = Array.from({ length: 1 << weights.length }, (_, mask) => ({
    mask,
    weight: weightOf(mask, weights),
  }));
  const quorums = subsets.filter((set) => strict(set.weight, total));
  const faults = subsets.filter((set) => 3n * set.weight < total);
  instances++;
  for (let index = 0; index < quorums.length; index++) {
    const first = quorums[index];
    for (const second of quorums.slice(index)) {
      const intersection = first.mask & second.mask;
      const shared = weightOf(intersection, weights);
      assert.ok(3n * shared > total, 'Strict weighted quorum intersection must exceed W/3');
      pairs++;
      for (const faulty of faults) {
        const honest = weightOf(intersection & ~faulty.mask, weights);
        assert.ok(honest > 0n, 'Quorum intersection contains honest weight');
        honestIntersections++;
      }
    }
    for (const faulty of faults) {
      const honestLockers = first.mask & ~faulty.mask;
      assert.ok(3n * weightOf(honestLockers, weights) > total, 'QC2 honest weight must exceed W/3');
      for (const later of quorums) {
        assert.ok(
          weightOf(honestLockers & later.mask, weights) > 0n,
          'Any later quorum intersects QC2 honest signers',
        );
        secondPhaseChecks++;
      }
    }
  }
  // Splitting an amount changes identities, never the total stake counted for a selection.
  for (let index = 0; index < weights.length; index++) {
    for (let left = 1n; left < weights[index]; left++) {
      const pieces = weights.toSpliced(index, 1, left, weights[index] - left);
      const splitTotal = pieces.reduce((sum, weight) => sum + weight, 0n);
      assert.equal(splitTotal, total);
      for (const set of subsets) {
        let splitMask = 0;
        for (let oldIndex = 0; oldIndex < weights.length; oldIndex++) {
          if (!(set.mask & (1 << oldIndex))) continue;
          if (oldIndex < index) splitMask |= 1 << oldIndex;
          else if (oldIndex === index) splitMask |= (1 << index) | (1 << (index + 1));
          else splitMask |= 1 << (oldIndex + 1);
        }
        assert.equal(weightOf(splitMask, pieces), set.weight);
        assert.equal(strict(weightOf(splitMask, pieces), splitTotal), strict(set.weight, total));
        splits++;
      }
    }
  }
}
function enumerate(weights, remaining) {
  if (!remaining) return check(weights);
  for (let weight = 1n; weight <= 4n; weight++) enumerate([...weights, weight], remaining - 1);
}
for (let nodes = 1; nodes <= 5; nodes++) enumerate([], nodes);

const c04 = [2n, 2n, 1n, 1n];
const equality = weightOf(0b0011, c04);
assert.equal(strict(equality, 6n), false);
assert.equal(strict(weightOf(0b0111, c04), 6n), true);
assert.equal(relaxed(equality, 6n), true); // Detects protocol I04 violation, not a fork proof.
const c02 = [4n, 3n, 2n, 1n];
assert.equal(strict(weightOf(0b0011, c02), 10n), true); // Two identities suffice.
assert.equal(strict(weightOf(0b1110, c02), 10n), false); // Three identities do not suffice.
const repeated = [0, 0, 0];
const raw = repeated.reduce((sum, index) => sum + c04[index], 0n);
const unique = [...new Set(repeated)].reduce((sum, index) => sum + c04[index], 0n);
assert.equal(strict(raw, 6n), true);
assert.equal(strict(unique, 6n), false);

// Exercise exact products above uint64; this is not a choice of production integer width.
const huge = 2n ** 128n;
assert.equal(strict(2n * huge, 3n * huge), false);
assert.equal(strict(2n * huge + 1n, 3n * huge), true);

const sourcePaths = [
  'tests/models/quorum/weighted-intersection.mjs',
  'docs/protocol-freeze/weighted-quorum-argument.md',
];
const artifacts = sourcePaths.map((path) => ({
  path,
  sha256: createHash('sha256')
    .update(readFileSync(resolve(root, path), 'utf8').replaceAll('\r\n', '\n'))
    .digest('hex'),
}));
console.log(
  JSON.stringify(
    {
      result: 'passed',
      tool: 'Node.js independent BigInt enumeration',
      version: process.version,
      command: 'node tests/models/quorum/weighted-intersection.mjs',
      recordedAt: new Date().toISOString(),
      elapsedMs: performance.now() - started,
      artifacts,
      scope:
        'Arithmetic intersection lemmas only; every weight vector of 1..5 identities with each weight 1..4',
      completeWithinBounds: true,
      instances,
      quorumPairs: pairs,
      honestIntersections,
      secondPhaseChecks,
      conservedSplitSelections: splits,
      mutationsDetected: [
        'at_least_two_thirds: C04 equality',
        'identity_count: C02 majority',
        'repeat_weight: C04 repeated signer',
      ],
      exclusions: [
        'Full cross-view consensus safety',
        'Pacemaker/liveness',
        'Persistence/recovery',
        'Validator-set handoff/long-range trust',
        'Cryptography/encoding',
        'Professional review',
      ],
    },
    null,
    2,
  ),
);
