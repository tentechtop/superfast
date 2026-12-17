/** Focused native diagnostic of the new declaration consumer, never funds. */
type ReviewModule = typeof import('../../../packages/wallet-ui/src/accountReview');
type AuthorizationModule = typeof import('../../../packages/wallet-ui/src/authorization');
interface Statement {
  id: string;
  rawHex: string;
  fields: Record<string, string | number>;
}
const wire = require('../../vectors/transactions/account-wire-v0.1.json') as {
  format: string;
  statements: Statement[];
};
const scopeBytes = ['networkID', 'chainIDLE', 'genesisHash', 'rulesDigest', 'sender'] as const;
const detailNames = [
  'version',
  'kind',
  'networkIDHex',
  'chainIDLEHex',
  'genesisHashHex',
  'rulesDigestHex',
  'senderHex',
  'generation',
  'nonce',
  'validFromHeight',
  'validThroughHeight',
  'maxFeeUnits',
  'resourceLimit',
  'maxUnitFeeUnits',
  'recipientHex',
  'amountUnits',
  'amountMode',
];
// Literal independent integer facts computed in Node with BigInt from the old
// public raw vector, then fixed here. Native expectations never call the codec.
const integerFacts: Record<
  string,
  { maxFeeUnits: string; maxUnitFeeUnits: string; amountUnits: string | null }
> = {
  'zero-transfer': { maxFeeUnits: '0', maxUnitFeeUnits: '0', amountUnits: '0' },
  'wide-transfer': {
    maxFeeUnits: '54023843187723163964018401279409054186120801749163281153135129167287487866270',
    maxUnitFeeUnits:
      '68100528545985132819432913182426015532988912319386269426830509644869117134013',
    amountUnits: '96253899262509070530261936988459938226725143885149856332561334692498706596603',
  },
  'close-target': {
    maxFeeUnits: '115792089237316195423570985008687907853269984665640564039457584007913129639935',
    maxUnitFeeUnits: '1',
    amountUnits: null,
  },
  'reverse-close': { maxFeeUnits: '0', maxUnitFeeUnits: '0', amountUnits: null },
};
const domainHex = {
  displayBindingBytes: '5346445649455731',
  accountBindingBytes: '5346444143435431',
  simulationBindingBytes: '5346444e53494d31',
} as const;
function bytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let index = 0; index < out.length; index++)
    out[index] = parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  return out;
}
function hex(value: Uint8Array): string {
  let out = '';
  for (let index = 0; index < value.length; index++)
    out += value[index]!.toString(16).padStart(2, '0');
  return out;
}
function input(statement: Statement) {
  const f = statement.fields;
  return {
    unsignedBytes: bytes(statement.rawHex),
    expectation: {
      networkID: bytes(f.networkIDHex as string),
      chainIDLE: bytes(f.chainIDLEHex as string),
      genesisHash: bytes(f.genesisHashHex as string),
      rulesDigest: bytes(f.rulesDigestHex as string),
      sender: bytes(f.senderHex as string),
      generation: f.generation as string,
      nonce: f.nonce as string,
    },
    sourceID: Uint8Array.from({ length: 32 }, (_, index) => 255 - index),
    revision: 1,
    expiresAtMs: 1_500,
  };
}
export interface NativeAccountReviewDiagnosticReport {
  format: 'superfast.f8.android-hermes-account-review-result.v1';
  meaning: 'unverified declaration review diagnostic only; no signing, funds or submission';
  result: 'passed' | 'failed';
  engine: { hermesInternalPresent: boolean; runtimeProperties: Record<string, unknown> };
  counts: { cases: number; passed: number; failed: number; assertions: number; rawFacts: number };
  cases: { name: string; result: 'passed' | 'failed' }[];
  errors: { case: string; code: string }[];
}
class DiagnosticFailure extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}
/** Modules may be supplied only by the offline Node harness, not product UI. */
export function runNativeAccountReviewDiagnostic(
  suppliedReview?: ReviewModule,
  suppliedAuthorization?: AuthorizationModule,
): NativeAccountReviewDiagnosticReport {
  const runtime = (
    globalThis as unknown as {
      HermesInternal?: { getRuntimeProperties?: () => Record<string, unknown> };
    }
  ).HermesInternal;
  let runtimeProperties: Record<string, unknown> = {};
  try {
    runtimeProperties = runtime?.getRuntimeProperties?.() ?? {};
  } catch {
    /* Properties are observational only. */
  }
  const report: NativeAccountReviewDiagnosticReport = {
    format: 'superfast.f8.android-hermes-account-review-result.v1',
    meaning: 'unverified declaration review diagnostic only; no signing, funds or submission',
    result: 'failed',
    engine: { hermesInternalPresent: runtime !== undefined, runtimeProperties },
    counts: { cases: 0, passed: 0, failed: 0, assertions: 0, rawFacts: 0 },
    cases: [],
    errors: [],
  };
  function equal(actual: unknown, expected: unknown, code: string): void {
    report.counts.assertions++;
    if (actual !== expected) throw new DiagnosticFailure(code);
  }
  function check(name: string, action: () => void): void {
    report.counts.cases++;
    try {
      action();
      report.counts.passed++;
      report.cases.push({ name, result: 'passed' });
    } catch (failure) {
      report.counts.failed++;
      report.cases.push({ name, result: 'failed' });
      report.errors.push({
        case: name,
        code: failure instanceof DiagnosticFailure ? failure.code : 'UNEXPECTED_DIAGNOSTIC_ERROR',
      });
    }
  }
  try {
    const review =
      suppliedReview ?? (require('../../../packages/wallet-ui/src/accountReview') as ReviewModule);
    const authorization =
      suppliedAuthorization ??
      (require('../../../packages/wallet-ui/src/authorization') as AuthorizationModule);
    function error(action: () => unknown, codes: string | string[]): void {
      const accepted = typeof codes === 'string' ? [codes] : codes;
      try {
        action();
      } catch (failure) {
        equal(failure instanceof review.AccountDeclarationReviewError, true, 'ERROR_CLASS');
        const typed = failure as InstanceType<ReviewModule['AccountDeclarationReviewError']>;
        equal(accepted.includes(typed.code), true, 'ERROR_CODE');
        equal(typed.message, typed.code, 'FIXED_ERROR_MESSAGE');
        return;
      }
      throw new DiagnosticFailure('EXPECTED_REFUSAL');
    }
    function harness() {
      let time = 1_000;
      const session = review.createAccountDeclarationReviewSession(
        authorization.defaultAuthorizationLimits(),
        () => time,
      );
      session.setForeground(true);
      return {
        session,
        setTime(value: number) {
          time = value;
        },
      };
    }
    function dead(
      session: ReturnType<ReviewModule['createAccountDeclarationReviewSession']>,
      handle: unknown,
    ): void {
      error(
        () => session.inspect(handle as Parameters<typeof session.inspect>[0]),
        ['AUTH_INVALID_REVIEW', 'REVIEW_INVALIDATED'],
      );
    }
    const wide = wire.statements.find((statement) => statement.id === 'wide-transfer')!;
    check('runtime-and-vector-contract', () => {
      equal(runtime !== undefined, true, 'NATIVE_HERMES_REQUIRED');
      equal(wire.format, 'superfast.f2f3.account-wire-vectors.v1', 'RAW_FORMAT');
      equal(wire.statements.length, 4, 'RAW_COUNT');
    });
    for (const statement of wire.statements)
      check(`complete-details-and-carriers/${statement.id}`, () => {
        report.counts.rawFacts++;
        const value = input(statement);
        const h = harness();
        const got = h.session.inspect(h.session.review(value));
        equal(
          Object.keys(got.details).sort().join(','),
          [...detailNames].sort().join(','),
          'COMPLETE_DETAILS_KEYS',
        );
        const f = statement.fields;
        const expected: Record<string, unknown> = {
          version: f.version,
          kind: f.kind,
          networkIDHex: f.networkIDHex,
          chainIDLEHex: f.chainIDLEHex,
          genesisHashHex: f.genesisHashHex,
          rulesDigestHex: f.rulesDigestHex,
          senderHex: f.senderHex,
          generation: f.generation,
          nonce: f.nonce,
          validFromHeight: f.validFromHeight,
          validThroughHeight: f.validThroughHeight,
          resourceLimit: f.resourceLimit,
          recipientHex: f.recipientHex,
          ...integerFacts[statement.id],
          amountMode: f.kind === 0 ? 'declared' : 'all_releasable',
        };
        for (const name of detailNames)
          equal(
            (got.details as unknown as Record<string, unknown>)[name],
            expected[name],
            `DETAIL_${name}`,
          );
        equal(Object.isFrozen(got.details), true, 'FROZEN_DETAILS');
        equal(hex(got.unsignedBytes), statement.rawHex, 'EXACT_RAW');
        equal(hex(got.sourceID), hex(value.sourceID), 'EXACT_SOURCE');
        for (const name of Object.keys(domainHex) as (keyof typeof domainHex)[]) {
          const expectedHex =
            domainHex[name] +
            '0100' +
            (f.kind === 0 ? '3d010000' : '1d010000') +
            statement.rawHex +
            hex(value.sourceID);
          equal(hex(got[name]), expectedHex, `COMPLETE_${name}`);
          equal(got[name].length, value.unsignedBytes.length + 46, 'CARRIER_LENGTH');
        }
        equal(got.trust, 'unverified_declaration', 'TRUST_FLAG');
        equal(got.simulation, 'not_provided', 'SIMULATION_FLAG');
        equal(got.signing, 'unavailable', 'SIGNING_FLAG');
      });
    check('opaque-no-funds-capability', () => {
      const h = harness();
      const handle = h.session.review(input(wide));
      equal(
        Reflect.ownKeys(h.session).sort().join(','),
        'inspect,invalidate,review,setForeground',
        'ONLY_FOUR_METHODS',
      );
      equal(Object.isFrozen(h.session), true, 'FROZEN_SESSION');
      equal(Reflect.ownKeys(handle).length, 0, 'OPAQUE_HANDLE');
      equal(Object.isFrozen(handle), true, 'FROZEN_HANDLE');
      for (const name of ['confirm', 'consume', 'sign', 'submit', 'permit', 'prepared']) {
        equal((h.session as unknown as Record<string, unknown>)[name], undefined, 'NO_CAPABILITY');
        equal(
          (h.session.inspect(handle) as unknown as Record<string, unknown>)[name],
          undefined,
          'NO_SNAPSHOT_CAPABILITY',
        );
      }
      dead(harness().session, handle);
      dead(h.session, {});
    });
    check('seven-expectation-mismatches-retire-review', () => {
      const h = harness();
      for (const name of [...scopeBytes, 'generation', 'nonce'] as const) {
        const before = h.session.review(input(wide));
        const value = input(wide);
        if (name === 'generation' || name === 'nonce') value.expectation[name] = '1';
        else value.expectation[name][0] = value.expectation[name][0]! ^ 1;
        error(() => h.session.review(value), 'SCOPE_MISMATCH');
        dead(h.session, before);
      }
    });
    check('source-revision-and-raw-replacement', () => {
      const h = harness();
      const before = h.session.review(input(wide));
      const first = h.session.inspect(before);
      const value = input(wide);
      value.sourceID[0] = value.sourceID[0]! ^ 1;
      value.revision = 2;
      value.unsignedBytes[265] = value.unsignedBytes[265]! ^ 1;
      const second = h.session.review(value);
      dead(h.session, before);
      const got = h.session.inspect(second);
      equal(got.revision, 2, 'NEW_REVISION');
      equal(got.details.recipientHex === first.details.recipientHex, false, 'RAW_DRIVES_RECIPIENT');
      for (const name of Object.keys(domainHex) as (keyof typeof domainHex)[])
        equal(hex(got[name]) === hex(first[name]), false, 'RAW_SOURCE_BINDING_CHANGED');
    });
    check('caller-and-inspect-snapshot-ownership', () => {
      const h = harness();
      const value = input(wide);
      const expectedSource = hex(value.sourceID);
      const handle = h.session.review(value);
      const before = h.session.inspect(handle);
      value.unsignedBytes.fill(0);
      value.sourceID.fill(0);
      value.expectation.sender.fill(0);
      for (const name of [
        'unsignedBytes',
        'sourceID',
        'displayBindingBytes',
        'accountBindingBytes',
        'simulationBindingBytes',
      ] as const)
        before[name].fill(0);
      const after = h.session.inspect(handle);
      equal(hex(after.unsignedBytes), wide.rawHex, 'RETAINED_RAW');
      equal(hex(after.sourceID), expectedSource, 'RETAINED_SOURCE');
      equal(after.details.senderHex, wide.fields.senderHex, 'RETAINED_DETAILS');
      equal(
        after.details.amountUnits,
        integerFacts['wide-transfer']!.amountUnits,
        'RETAINED_PRECISE_AMOUNT',
      );
    });
    check('malformed-new-review-and-budget-clear-old', () => {
      const h = harness();
      const before = h.session.review(input(wide));
      const value = input(wide);
      value.unsignedBytes = new Uint8Array(318);
      value.expectation = null as unknown as typeof value.expectation;
      error(() => h.session.review(value), 'RAW_LIMIT_INPUT');
      dead(h.session, before);
      const next = h.session.review(input(wide));
      const bad = input(wide);
      bad.unsignedBytes[0] = bad.unsignedBytes[0]! ^ 1;
      error(() => h.session.review(bad), 'RAW_DOMAIN');
      dead(h.session, next);
    });
    check('descriptor-getters-and-caught-host-errors', () => {
      const h = harness();
      let getters = 0;
      const value = input(wide);
      Object.defineProperty(value, 'unsignedBytes', {
        enumerable: true,
        get() {
          getters++;
          throw new Error('PRIVATE_CALLER_TEXT');
        },
      });
      error(() => h.session.review(value), 'HOST_INPUT');
      equal(getters, 0, 'CALLER_GETTER_NOT_EXECUTED');
      const source = input(wide);
      Object.defineProperty(source.sourceID, 'privateTag', { value: 'not-a-carrier' });
      error(() => h.session.review(source), 'HOST_SOURCE');
      error(
        () =>
          h.session.review(
            new Proxy(input(wide), {
              ownKeys() {
                throw new Error('PRIVATE_CALLER_TEXT');
              },
            }),
          ),
        'HOST_INPUT',
      );
    });
    check('lifecycle-expiry-and-clock-rollback', () => {
      const h = harness();
      for (const reason of [
        'preparation-changed',
        'account-changed',
        'network-changed',
        'cancelled',
        'background',
        'reset',
      ] as const) {
        const before = h.session.review(input(wide));
        h.session.invalidate(reason);
        h.session.setForeground(true);
        dead(h.session, before);
      }
      const before = h.session.review(input(wide));
      h.session.setForeground(false);
      h.session.setForeground(true);
      dead(h.session, before);
      const expired = h.session.review(input(wide));
      h.setTime(1_500);
      error(() => h.session.inspect(expired), 'AUTH_EXPIRED');
      dead(h.session, expired);
      const rollback = harness();
      const prior = rollback.session.review(input(wide));
      rollback.setTime(999);
      error(() => rollback.session.inspect(prior), 'AUTH_CLOCK_ROLLBACK');
      rollback.setTime(1_001);
      error(() => rollback.session.review(input(wide)), 'AUTH_INVALID_CLOCK');
    });
    check('input-trap-nested-review-cannot-revive', () => {
      const h = harness();
      const before = h.session.review(input(wide));
      let invoked = false;
      const trapped = new Proxy(input(wide), {
        getOwnPropertyDescriptor(target, name) {
          if (!invoked) {
            invoked = true;
            error(() => h.session.review(input(wide)), 'REENTRANT');
          }
          return Reflect.getOwnPropertyDescriptor(target, name);
        },
      });
      error(() => h.session.review(trapped), 'REVIEW_INVALIDATED');
      equal(invoked, true, 'INPUT_TRAP_EXECUTED');
      dead(h.session, before);
    });
    check('clock-caught-nested-inspect-cannot-revive', () => {
      let session: ReturnType<ReviewModule['createAccountDeclarationReviewSession']>;
      let previous: Parameters<typeof session.inspect>[0];
      let trigger = false;
      let nested = false;
      session = review.createAccountDeclarationReviewSession(
        authorization.defaultAuthorizationLimits(),
        () => {
          if (trigger) {
            trigger = false;
            nested = true;
            error(() => session.inspect(previous), 'REENTRANT');
          }
          return 1_000;
        },
      );
      session.setForeground(true);
      previous = session.review(input(wide));
      trigger = true;
      error(() => session.inspect(previous), ['REVIEW_INVALIDATED', 'AUTH_INVALID_REVIEW']);
      equal(nested, true, 'CLOCK_NESTED_EXECUTED');
      dead(session, previous);
    });
    equal(report.counts.rawFacts, 4, 'FOUR_COMPLETE_RAW_FACTS');
    report.result = report.counts.failed === 0 ? 'passed' : 'failed';
  } catch {
    check('unexpected-harness-control-failure', () => {
      throw new DiagnosticFailure('HARNESS_CONTROL_FAILURE');
    });
  }
  return report;
}
