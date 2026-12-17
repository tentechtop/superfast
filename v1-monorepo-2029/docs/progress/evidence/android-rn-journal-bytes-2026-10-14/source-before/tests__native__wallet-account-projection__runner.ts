/** Focused actual Hermes consumer diagnostic; given state is unverified. */
import {
  AccountProjectionError,
  calculateDeclaredAccountProjection,
  classifyDeclaredAccount,
  type DeclaredAccount,
  type DeclaredAccountGiven,
  type DeclaredAccountParameters,
  type DeclaredAccountProjection,
  type DeclaredAccountScope,
} from '../../../packages/wallet-ui/src/accountProjection';

interface PlanFact {
  id: string;
  rawHex: string;
  scope: DeclaredAccountScope;
  sender: DeclaredAccount;
  recipient: DeclaredAccount;
  parameters: DeclaredAccountParameters;
  expected: { ok: boolean; errorCode: string | null; projection: DeclaredAccountProjection | null };
}
interface ClassFact {
  id: string;
  account: DeclaredAccount;
  minimumBalanceLEHex: string;
  expected: { ok: boolean; errorCode: string | null; class: string | null };
}
const facts = require('../../vectors/transactions/account-plan-v0.1.json') as {
  contract: string;
  candidateOnly: boolean;
  cases: PlanFact[];
  classifications: ClassFact[];
};
function bytes(value: string): Uint8Array {
  const out = new Uint8Array(value.length / 2);
  for (let index = 0; index < out.length; index++)
    out[index] = parseInt(value.slice(index * 2, index * 2 + 2), 16);
  return out;
}
function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
export interface NativeAccountProjectionDiagnosticReport {
  format: 'superfast.f8.android-hermes-account-projection-result.v1';
  meaning: 'pure candidate calculation on unverified given state; no signature or funds execution';
  result: 'passed' | 'failed';
  engine: { hermesInternalPresent: boolean; runtimeProperties: Record<string, unknown> };
  counts: {
    cases: number;
    passed: number;
    failed: number;
    assertions: number;
    planFacts: number;
    classificationFacts: number;
    successfulProjections: number;
    refusedPlans: number;
  };
  dataFlags: {
    trust: 'unverified_given_state';
    applied: false;
    signatureVerified: false;
    fundsAuthorized: false;
  };
  cases: { name: string; result: 'passed' | 'failed' }[];
  errors: { case: string; code: string }[];
}
class DiagnosticFailure extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}
/** No synthetic engine or alternate implementation may be supplied here. */
export function runNativeAccountProjectionDiagnostic(): NativeAccountProjectionDiagnosticReport {
  const runtime = (
    globalThis as unknown as {
      HermesInternal?: { getRuntimeProperties?: () => Record<string, unknown> };
    }
  ).HermesInternal;
  let runtimeProperties: Record<string, unknown> = {};
  try {
    runtimeProperties = runtime?.getRuntimeProperties?.() ?? {};
  } catch {
    /* Observational metadata never creates trust. */
  }
  const report: NativeAccountProjectionDiagnosticReport = {
    format: 'superfast.f8.android-hermes-account-projection-result.v1',
    meaning:
      'pure candidate calculation on unverified given state; no signature or funds execution',
    result: 'failed',
    engine: { hermesInternalPresent: runtime !== undefined, runtimeProperties },
    counts: {
      cases: 0,
      passed: 0,
      failed: 0,
      assertions: 0,
      planFacts: 0,
      classificationFacts: 0,
      successfulProjections: 0,
      refusedPlans: 0,
    },
    dataFlags: {
      trust: 'unverified_given_state',
      applied: false,
      signatureVerified: false,
      fundsAuthorized: false,
    },
    cases: [],
    errors: [],
  };
  function equal(actual: unknown, expected: unknown, code: string): void {
    report.counts.assertions++;
    if (actual !== expected) throw new DiagnosticFailure(code);
  }
  function completeEqual(actual: unknown, expected: unknown): void {
    equal(typeof actual, typeof expected, 'FULL_VALUE_TYPE');
    if (expected === null || typeof expected !== 'object') {
      equal(actual, expected, 'FULL_VALUE');
      return;
    }
    equal(actual !== null, true, 'FULL_OBJECT_REQUIRED');
    const actualRecord = actual as Record<string, unknown>;
    const expectedRecord = expected as Record<string, unknown>;
    equal(
      Object.keys(actualRecord).sort().join(','),
      Object.keys(expectedRecord).sort().join(','),
      'FULL_KEYS',
    );
    for (const name of Object.keys(expectedRecord))
      completeEqual(actualRecord[name], expectedRecord[name]);
  }
  function frozenTree(value: unknown): void {
    if (value === null || typeof value !== 'object') return;
    equal(Object.getPrototypeOf(value), Object.prototype, 'PLAIN_VALUE_COPY');
    equal(Object.isFrozen(value), true, 'FROZEN_VALUE');
    equal(ArrayBuffer.isView(value), false, 'NO_MUTABLE_BYTE_ALIAS');
    for (const nested of Object.values(value)) frozenTree(nested);
  }
  function fixedError(action: () => unknown, expected: string): void {
    try {
      action();
    } catch (failure) {
      equal(failure instanceof AccountProjectionError, true, 'ERROR_CLASS');
      const typed = failure as AccountProjectionError;
      equal(typed.name, 'AccountProjectionError', 'ERROR_NAME');
      equal(typed.code, expected, 'ERROR_CODE');
      equal(typed.message, expected, 'ERROR_MESSAGE');
      return;
    }
    throw new DiagnosticFailure('EXPECTED_REFUSAL');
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
  function plan(entry: PlanFact): DeclaredAccountProjection {
    return calculateDeclaredAccountProjection(
      bytes(entry.rawHex),
      {
        scope: entry.scope,
        sender: entry.sender,
        recipient: entry.recipient,
      },
      entry.parameters,
    );
  }
  check('actual-hermes-and-unchanged-fact-contract', () => {
    equal(runtime !== undefined, true, 'ACTUAL_HERMES_REQUIRED');
    equal(facts.contract, 'account-plan-candidate/0.1.0', 'FACT_CONTRACT');
    equal(facts.candidateOnly, true, 'CANDIDATE_FACTS');
    equal(facts.cases.length, 75, 'PLAN_FACTS_75');
    equal(facts.classifications.length, 16, 'CLASS_FACTS_16');
  });
  for (const original of facts.cases)
    check(`plan/${original.id}`, () => {
      report.counts.planFacts++;
      const entry = clone(original);
      const before = clone(entry);
      if (entry.expected.ok) {
        const got = plan(entry);
        completeEqual(got, entry.expected.projection);
        frozenTree(got);
        equal(got.trust, 'unverified_given_state', 'NO_TRUST');
        equal(got.applied, false, 'NO_APPLY');
        equal(got.signatureVerified, false, 'NO_SIGNATURE');
        report.counts.successfulProjections++;
      } else {
        fixedError(() => plan(entry), entry.expected.errorCode!);
        report.counts.refusedPlans++;
      }
      completeEqual(entry, before);
    });
  for (const original of facts.classifications)
    check(`classify/${original.id}`, () => {
      report.counts.classificationFacts++;
      const entry = clone(original);
      const before = clone(entry);
      if (entry.expected.ok)
        equal(
          classifyDeclaredAccount(entry.account, entry.minimumBalanceLEHex),
          entry.expected.class,
          'CLASS',
        );
      else
        fixedError(
          () => classifyDeclaredAccount(entry.account, entry.minimumBalanceLEHex),
          entry.expected.errorCode!,
        );
      completeEqual(entry, before);
    });
  const seed = facts.cases.find((entry) => entry.id === 'transfer-new-recipient')!;
  check('host-extra-trust-field-refused', () => {
    const entry = clone(seed);
    const given = {
      scope: entry.scope,
      sender: entry.sender,
      recipient: entry.recipient,
      trusted: true,
    };
    fixedError(
      () => calculateDeclaredAccountProjection(bytes(entry.rawHex), given, entry.parameters),
      'HOST_GIVEN',
    );
  });
  check('host-account-accessor-not-invoked', () => {
    const entry = clone(seed);
    const sender = Object.defineProperty({ ...entry.sender }, 'balanceLEHex', {
      enumerable: true,
      get() {
        throw new DiagnosticFailure('ACCESSOR_INVOKED');
      },
    });
    fixedError(
      () =>
        calculateDeclaredAccountProjection(
          bytes(entry.rawHex),
          {
            scope: entry.scope,
            sender,
            recipient: entry.recipient,
          },
          entry.parameters,
        ),
      'HOST_ACCOUNT',
    );
  });
  check('host-noncanonical-u64-refused', () => {
    const entry = clone(seed);
    entry.scope = { ...entry.scope, height: '0100' };
    fixedError(() => plan(entry), 'HOST_SCOPE');
  });
  check('host-fixed-width-hex-trailing-line-feed-refused', () => {
    const entry = clone(seed);
    entry.scope = { ...entry.scope, networkIDHex: entry.scope.networkIDHex.slice(0, -1) + '\n' };
    fixedError(() => plan(entry), 'HOST_SCOPE');
  });
  check('host-u64-trailing-line-separator-refused', () => {
    const entry = clone(seed);
    entry.parameters = {
      ...entry.parameters,
      transferUnits: entry.parameters.transferUnits + '\u2028',
    };
    fixedError(() => plan(entry), 'HOST_PARAMETERS');
  });
  check('classifier-minimum-format-refused', () => {
    fixedError(() => classifyDeclaredAccount(clone(seed.sender), '00'), 'HOST_MINIMUM');
  });
  check('raw-current-realm-strict-carrier-refused', () => {
    const entry = clone(seed);
    const given: DeclaredAccountGiven = {
      scope: entry.scope,
      sender: entry.sender,
      recipient: entry.recipient,
    };
    fixedError(
      () =>
        calculateDeclaredAccountProjection([] as unknown as Uint8Array, given, entry.parameters),
      'RAW_HOST_BYTES',
    );
  });
  check('projection-copy-does-not-alias-caller-records', () => {
    const entry = clone(seed);
    const raw = bytes(entry.rawHex);
    const got = calculateDeclaredAccountProjection(
      raw,
      { scope: entry.scope, sender: entry.sender, recipient: entry.recipient },
      entry.parameters,
    );
    raw.fill(0);
    (entry.sender as { balanceLEHex: string }).balanceLEHex = 'ff'.repeat(32);
    // Change the original record in place too, so aliases are observable.
    (entry.scope as { height: string }).height = '101';
    (entry.parameters as { transferUnits: string }).transferUnits = '4';
    completeEqual(got, seed.expected.projection);
    frozenTree(got);
  });
  report.result =
    report.errors.length === 0 && report.counts.passed === report.counts.cases
      ? 'passed'
      : 'failed';
  return report;
}
