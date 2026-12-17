import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { analyzeWindow, WindowAnalysisError, MODEL_VERSION } from './window.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const fixturePath =
  process.env.SUPERFAST_PACEMAKER_WINDOW_VECTORS ??
  path.join(root, 'tests/vectors/consensus/pacemaker-window-v0.1.json');
const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
assert.equal(fixture.format, 'superfast.f1.pacemaker-window-vectors.v1');
assert.equal(fixture.version, MODEL_VERSION);
assert.equal(MODEL_VERSION, '0.1.0');
assert.equal(fixture.cases.length, 18);
assert.equal(new Set(fixture.cases.map((row) => row.id)).size, 18);
const byID = new Map(fixture.cases.map((row) => [row.id, row]));
const seed = () => structuredClone(byID.get('common-b-equals-delta-late-decide').input);
const plain = (value) => JSON.parse(JSON.stringify(value));

function frozen(value) {
  if (value === null || typeof value !== 'object') return;
  assert.equal(Object.isFrozen(value), true);
  for (const child of Object.values(value)) frozen(child);
}
function exactFixedError(operation, expectedCode) {
  assert.throws(operation, (error) => {
    assert(error instanceof WindowAnalysisError);
    assert.equal(error.code, expectedCode);
    assert.equal(error.message, `pacemaker-window: ${expectedCode}`);
    return true;
  });
}

test('18 independent fixed inputs compare every report field or premise refusal', async (t) => {
  for (const row of fixture.cases) {
    await t.test(row.id, () => {
      const input = structuredClone(row.input);
      const before = structuredClone(input);
      if (row.expected.ok) {
        const report = analyzeWindow(input);
        assert.equal(row.expected.errorCode, null);
        assert.deepEqual(plain(report), row.expected.report);
        frozen(report);
      } else {
        assert.equal(row.expected.report, null);
        exactFixedError(() => analyzeWindow(input), row.expected.errorCode);
      }
      assert.deepEqual(input, before);
    });
  }
});

test('QC2 can fit while DECIDE upper bound exceeds an early local deadline', () => {
  const report = analyzeWindow(seed());
  assert.equal(report.leader.slowGate, '201');
  assert.equal(report.leader.timeoutDuration, '603');
  assert.equal(report.leader.qc2UpperBound, '601');
  assert.equal(report.leader.qc2BeforeDeadline, true);
  assert.equal(report.events.find((event) => event.name === 'STATUS_RETURN_BOUND').atOffset, '200');
  assert.equal(report.events.find((event) => event.name === 'DECIDE_RETURN_BOUND').atOffset, '701');
  assert.equal(report.responsive.find((member) => member.id === 'n3').deadline, '603');
  assert.equal(
    report.responsive.find((member) => member.id === 'n3').decideCouldArriveAtOrAfterDeadline,
    true,
  );
  assert.equal(report.window.timingSufficient, true);
  assert.equal(report.window.decideRequiredBeforeTimeout, false);
  assert.equal(report.window.lateProofsRejectedByAnalysis, false);
  // This is an upper-bound witness, not an executed vote/expiry/DECIDE trace.
  assert.equal(report.limits.validFinalProofMayBeAcceptedAfterExit, true);
  assert.equal(report.window.authenticationVerified, false);
  assert.equal(report.window.protocolLivenessProved, false);
});

test('offline weight and timely-quorum facts do not imply all-lock coverage or liveness', () => {
  const report = analyzeWindow(
    structuredClone(byID.get('responsive-quorum-with-offline-honest-denominator').input),
  );
  assert.deepEqual(plain(report.weights), {
    total: '10',
    byzantine: '1',
    responsiveHonest: '7',
    offlineHonest: '2',
    strictFaultBound: true,
    strictResponsiveQuorum: true,
    allHonestResponsive: false,
  });
  assert.equal(report.window.timingSufficient, true);
  assert.equal(report.limits.allHonestLockReportsGuaranteed, false);
  assert.equal(report.limits.hiddenQCAbsenceProved, false);
  const uneven = analyzeWindow(
    structuredClone(
      byID.get('low-weight-local-expiry-quorum-remains-strong-window-insufficient').input,
    ),
  );
  assert.equal(uneven.timelyWeights.vote2Weight, '7');
  assert.equal(uneven.timelyWeights.vote2StrictQuorum, true);
  assert.equal(uneven.window.allResponsiveVote2Timely, false);
  assert.equal(uneven.window.timingSufficient, false);
  assert.equal(uneven.limits.insufficientBoundIsProtocolFailure, false);
  const disclosed = analyzeWindow(
    structuredClone(byID.get('late-hidden-qc-and-recovery-not-certified-or-credited').input),
  );
  assert.equal(disclosed.weights.responsiveHonest, '7');
  assert.equal(disclosed.disclosures[1].source, 'offline_honest');
  for (const record of disclosed.disclosures) {
    assert.equal(record.creditedToResponsiveWeight, false);
    assert.equal(record.certificateVerified, false);
    assert.equal(record.effectOnSafe1Analysed, false);
  }
});

test('report data is detached, recursively frozen and independent of member order', () => {
  const input = seed();
  const report = analyzeWindow(input);
  const before = plain(report);
  input.members[0].weight = '999';
  input.leader.budget = '999';
  input.stages.tcEntry.persist = '999';
  input.responsiveLocals[0].entryOffset = '-999';
  assert.deepEqual(plain(report), before);
  assert.throws(() => {
    report.responsive[0].budget = '999';
  }, TypeError);
  const reordered = seed();
  reordered.members.reverse();
  reordered.responsiveHonest.reverse();
  reordered.responsiveLocals.reverse();
  assert.deepEqual(plain(analyzeWindow(reordered)), before);
  const nullPrototype = Object.assign(Object.create(null), seed());
  assert.deepEqual(plain(analyzeWindow(nullPrototype)), before);
});

test('host guards refuse malformed data without reading an accessor or leaking values', () => {
  const top = seed();
  top.approved = true;
  exactFixedError(() => analyzeWindow(top), 'HOST_SHAPE');
  const duplicate = seed();
  duplicate.responsiveHonest.push(duplicate.responsiveHonest[0]);
  exactFixedError(() => analyzeWindow(duplicate), 'DUPLICATE_SUBSET');
  const overlap = seed();
  overlap.responsiveHonest.push('n4');
  exactFixedError(() => analyzeWindow(overlap), 'BYZANTINE_RESPONSIVE');
  const premise = seed();
  premise.premises.voteSafety = true;
  exactFixedError(() => analyzeWindow(premise), 'PREMISE');
  let getterReads = 0;
  const accessor = seed();
  Object.defineProperty(accessor.leader, 'budget', {
    enumerable: true,
    get() {
      getterReads++;
      return '100';
    },
  });
  exactFixedError(() => analyzeWindow(accessor), 'HOST_SHAPE');
  assert.equal(getterReads, 0);
  for (const value of [100, 100n, '+100', '0100', '-0', '1e2']) {
    const invalid = seed();
    invalid.leader.budget = value;
    exactFixedError(() => analyzeWindow(invalid), 'INTEGER');
  }
});
