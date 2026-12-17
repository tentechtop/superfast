/** Actual Hermes test of the new composition; no trusted state or signing. */
import { createNativeAccountProjectionReviewController } from '../../../packages/wallet-ui/src/accountProjectionReviewNative';
import { AccountProjectionReviewError } from '../../../packages/wallet-ui/src/accountProjectionReview';
import { defaultAuthorizationLimits } from '../../../packages/wallet-ui/src/authorization';

type Fact = {
  id: string;
  rawHex: string;
  scope: ReviewInput['given']['scope'];
  sender: ReviewInput['given']['sender'];
  recipient: ReviewInput['given']['recipient'];
  parameters: ReviewInput['parameters'];
  expected: { ok: boolean; errorCode: string | null; projection: Record<string, unknown> | null };
};
const facts = require('../../vectors/transactions/account-plan-v0.1.json') as {
  contract: string;
  cases: Fact[];
};
type Controller = ReturnType<typeof createNativeAccountProjectionReviewController>;
type ReviewInput = Parameters<Controller['review']>[0];
function bytes(value: string): Uint8Array {
  const out = new Uint8Array(value.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(value.slice(i * 2, i * 2 + 2), 16);
  return out;
}
function hex(value: Uint8Array): string {
  let out = '';
  for (const b of value) out += b.toString(16).padStart(2, '0');
  return out;
}
function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}
function u64(value: string): Uint8Array {
  const out = new Uint8Array(8);
  let current = value;
  for (let i = 0; i < 8; i++) {
    let quotient = '',
      remainder = 0;
    for (const ch of current) {
      const n = remainder * 10 + ch.charCodeAt(0) - 48;
      const digit = Math.floor(n / 256);
      if (quotient.length || digit) quotient += String(digit);
      remainder = n % 256;
    }
    out[i] = remainder;
    current = quotient || '0';
  }
  if (current !== '0') throw new Error('REFERENCE_U64_WIDTH');
  return out;
}
function decimalLE(value: Uint8Array): string {
  let decimal = '0';
  for (let i = value.length - 1; i >= 0; i--) {
    let carry = value[i]!,
      out = '';
    for (let d = decimal.length - 1; d >= 0; d--) {
      const n = (decimal.charCodeAt(d) - 48) * 256 + carry;
      out = String(n % 10) + out;
      carry = Math.floor(n / 10);
    }
    while (carry) {
      out = String(carry % 10) + out;
      carry = Math.floor(carry / 10);
    }
    decimal = out;
  }
  return decimal;
}
function details(b: Uint8Array): Record<string, unknown> {
  const h = (s: number, e: number) => hex(b.subarray(s, e)),
    d = (s: number, e: number) => decimalLE(b.subarray(s, e));
  return {
    version: b[8]! + 256 * b[9]!,
    kind: b[12],
    networkIDHex: h(13, 45),
    chainIDLEHex: h(45, 77),
    genesisHashHex: h(77, 109),
    rulesDigestHex: h(109, 141),
    senderHex: h(141, 161),
    generation: d(161, 169),
    nonce: d(169, 177),
    validFromHeight: d(177, 185),
    validThroughHeight: d(185, 193),
    maxFeeUnits: d(193, 225),
    resourceLimit: d(225, 233),
    maxUnitFeeUnits: d(233, 265),
    recipientHex: h(265, 285),
    amountUnits: b[12] === 0 ? d(285, 317) : null,
    amountMode: b[12] === 0 ? 'declared' : 'all_releasable',
  };
}
function encode592(p: Record<string, unknown>): Uint8Array {
  const scope = p.scope as Record<string, string>,
    params = p.parameters as Record<string, string>,
    out: Uint8Array[] = [];
  for (const n of ['networkIDHex', 'chainIDLEHex', 'genesisHashHex', 'rulesDigestHex'])
    out.push(bytes(scope[n]!));
  out.push(u64(scope.height!), bytes(params.minimumBalanceLEHex!));
  for (const n of ['maxValidSpan', 'maxTxUnits', 'transferUnits', 'closeUnits'])
    out.push(u64(params[n]!));
  out.push(bytes(params.unitPriceLEHex!));
  for (const n of ['senderBefore', 'senderAfter', 'recipientBefore', 'recipientAfter']) {
    const a = p[n] as Record<string, string | number>;
    out.push(
      bytes(a.addressHex as string),
      Uint8Array.from([a.category as number, a.presence as number]),
      bytes(a.balanceLEHex as string),
      u64(a.nextNonce as string),
      u64(a.generation as string),
    );
  }
  const classes: Record<string, number> = { nonexistent: 0, active: 1, closed: 2, insufficient: 3 };
  out.push(
    Uint8Array.from(
      ['senderClassBefore', 'senderClassAfter', 'recipientClassBefore', 'recipientClassAfter'].map(
        (n) => classes[p[n] as string]!,
      ),
    ),
    u64(p.unitsCharged as string),
    bytes(p.feeDebitLEHex as string),
    bytes(p.transferredLEHex as string),
    new Uint8Array(4),
  );
  const result = concat(out);
  if (result.length !== 592) throw new Error('REFERENCE_592_WIDTH');
  return result;
}
function carrier(domain: string, v: ReviewInput, p: Record<string, unknown> | null): Uint8Array {
  const header = new Uint8Array(14);
  for (let i = 0; i < 8; i++) header[i] = domain.charCodeAt(i);
  header[8] = 1;
  let size = v.unsignedBytes.length;
  for (let i = 10; i < 14; i++) {
    header[i] = size % 256;
    size = Math.floor(size / 256);
  }
  return concat([header, v.unsignedBytes, v.sourceID, ...(p === null ? [] : [encode592(p)])]);
}
function input(e: Fact, ttl = 30_000): ReviewInput {
  const own = JSON.parse(JSON.stringify(e)) as Fact;
  return {
    unsignedBytes: bytes(own.rawHex),
    given: { scope: own.scope, sender: own.sender, recipient: own.recipient },
    parameters: own.parameters,
    sourceID: Uint8Array.from({ length: 32 }, (_, i) => 255 - i),
    revision: 3,
    validForMs: ttl,
  } as ReviewInput;
}
function expectedError(e: Fact): string {
  if (e.id === 'order-parameters-before-raw') return 'RAW_TRUNCATED';
  return e.expected.errorCode!.startsWith('RAW_')
    ? e.expected.errorCode!
    : `PLAN_${e.expected.errorCode}`;
}
export interface NativeProjectionReviewReport {
  format: 'superfast.f8.android-hermes-account-projection-review-result.v1';
  result: 'passed' | 'failed';
  meaning: string;
  engine: {
    hermesInternalPresent: boolean;
    nativePerformanceNowPresent: boolean;
    runtimeProperties: Record<string, unknown>;
  };
  counts: {
    cases: number;
    passed: number;
    failed: number;
    assertions: number;
    planFacts: number;
    projectionSuccesses: number;
    planRefusals: number;
  };
  flags: {
    trust: 'unverified_given_state';
    simulation: 'not_provided';
    signing: 'unavailable';
    applied: false;
    signatureVerified: false;
    fundsAuthorized: false;
  };
  clockSamples: number[];
  successfulCaseNamesOmitted: true;
  errors: { case: string; code: string }[];
  appStateCoverage: 'fixed native adapter used; manual background and blur/focus not exercised in this run';
}
class DiagnosticFailure extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}
export async function runNativeAccountProjectionReviewDiagnostic(): Promise<NativeProjectionReviewReport> {
  const runtime = globalThis as unknown as {
    nativePerformanceNow?: () => number;
    HermesInternal?: { getRuntimeProperties?: () => Record<string, unknown> };
  };
  let runtimeProperties: Record<string, unknown> = {};
  try {
    runtimeProperties = runtime.HermesInternal?.getRuntimeProperties?.() ?? {};
  } catch {
    /* Observational only. */
  }
  const report: NativeProjectionReviewReport = {
    format: 'superfast.f8.android-hermes-account-projection-review-result.v1',
    result: 'failed',
    meaning:
      'new complete projection review composition only; given state is unverified and funds authorization unavailable',
    engine: {
      hermesInternalPresent: runtime.HermesInternal !== undefined,
      nativePerformanceNowPresent: typeof runtime.nativePerformanceNow === 'function',
      runtimeProperties,
    },
    counts: {
      cases: 0,
      passed: 0,
      failed: 0,
      assertions: 0,
      planFacts: 0,
      projectionSuccesses: 0,
      planRefusals: 0,
    },
    flags: {
      trust: 'unverified_given_state',
      simulation: 'not_provided',
      signing: 'unavailable',
      applied: false,
      signatureVerified: false,
      fundsAuthorized: false,
    },
    clockSamples: [],
    successfulCaseNamesOmitted: true,
    errors: [],
    appStateCoverage:
      'fixed native adapter used; manual background and blur/focus not exercised in this run',
  };
  const equal = (a: unknown, b: unknown, code: string) => {
    report.counts.assertions++;
    if (a !== b) throw new DiagnosticFailure(code);
  };
  function complete(a: unknown, b: unknown): void {
    equal(typeof a, typeof b, 'FULL_TYPE');
    if (b === null || typeof b !== 'object') {
      equal(a, b, 'FULL_VALUE');
      return;
    }
    equal(a !== null, true, 'FULL_OBJECT');
    const actual = a as Record<string, unknown>,
      expected = b as Record<string, unknown>;
    equal(
      Object.keys(actual).sort().join(','),
      Object.keys(expected).sort().join(','),
      'FULL_KEYS',
    );
    for (const n of Object.keys(expected)) complete(actual[n], expected[n]);
  }
  function fixedError(action: () => unknown, codes: string[]): void {
    try {
      action();
    } catch (e) {
      equal(e instanceof AccountProjectionReviewError, true, 'ERROR_CLASS');
      const typed = e as AccountProjectionReviewError;
      equal(codes.includes(typed.code), true, 'ERROR_CODE');
      equal(typed.message, typed.code, 'ERROR_MESSAGE');
      return;
    }
    throw new DiagnosticFailure('EXPECTED_REFUSAL');
  }
  async function check(name: string, action: () => void | Promise<void>): Promise<void> {
    report.counts.cases++;
    try {
      await action();
      report.counts.passed++;
    } catch (e) {
      report.counts.failed++;
      report.errors.push({
        case: name,
        code: e instanceof DiagnosticFailure ? e.code : 'UNEXPECTED_DIAGNOSTIC_ERROR',
      });
    }
  }
  await check('actual-hermes-and-native-hook', () => {
    equal(report.engine.hermesInternalPresent, true, 'ACTUAL_HERMES');
    equal(report.engine.nativePerformanceNowPresent, true, 'ACTUAL_NATIVE_CLOCK');
    equal(facts.contract, 'account-plan-candidate/0.1.0', 'FACT_CONTRACT');
    equal(facts.cases.length, 75, 'FACT_COUNT');
  });
  for (const e of facts.cases)
    await check(`composition/${e.id}`, () => {
      report.counts.planFacts++;
      const c = createNativeAccountProjectionReviewController(defaultAuthorizationLimits());
      try {
        const v = input(e);
        if (!e.expected.ok) {
          fixedError(() => c.review(v), [expectedError(e)]);
          report.counts.planRefusals++;
          return;
        }
        const got = c.inspect(c.review(v));
        complete(got.projection, e.expected.projection);
        complete(got.details, details(v.unsignedBytes));
        for (const [name, domain] of [
          ['displayBindingBytes', 'SFPVIEW1'],
          ['accountBindingBytes', 'SFPACCT1'],
          ['calculationBindingBytes', 'SFPCALC1'],
        ] as const) {
          equal(hex(got[name]), hex(carrier(domain, v, e.expected.projection)), 'FULL_CARRIER');
          equal(got[name].length, v.unsignedBytes.length + 638, 'FULL_CARRIER_SIZE');
        }
        equal(
          hex(got.simulationBindingBytes),
          hex(carrier('SFDNSIM1', v, null)),
          'UNPROVIDED_SIMULATION',
        );
        equal(got.trust, 'unverified_given_state', 'NO_TRUST');
        equal(got.simulation, 'not_provided', 'NO_SIMULATION');
        equal(got.signing, 'unavailable', 'NO_SIGNING');
        equal(Object.isFrozen(got.projection), true, 'FROZEN_PROJECTION');
        report.counts.projectionSuccesses++;
      } finally {
        c.dispose();
      }
    });
  const seed = facts.cases.find((e) => e.id === 'transfer-new-recipient')!;
  await check('binding-budget-refuses-full-result', () => {
    const c = createNativeAccountProjectionReviewController({
      ...defaultAuthorizationLimits(),
      maxAccountContextBytes: 954,
    });
    try {
      fixedError(() => c.review(input(seed)), ['BINDING_LIMIT']);
    } finally {
      c.dispose();
    }
  });
  // Let queued startup events run before owning a new TTL handle. Any later
  // event still fails the precise expiry check; arbitrary invalidation is not TTL.
  await new Promise<void>((resolve) => setTimeout(resolve, 120));
  await check('actual-native-monotonic-expiry-and-new-review', async () => {
    const c = createNativeAccountProjectionReviewController(defaultAuthorizationLimits());
    try {
      report.clockSamples.push(runtime.nativePerformanceNow!());
      const handle = c.review(input(seed, 700)),
        before = c.inspect(handle);
      await new Promise<void>((resolve) => setTimeout(resolve, 1100));
      const now = runtime.nativePerformanceNow!();
      report.clockSamples.push(now);
      equal(now >= before.expiresAtMs, true, 'REAL_NATIVE_EXPIRY');
      fixedError(() => c.inspect(handle), ['NATIVE_DECL_AUTH_EXPIRED']);
      const next = c.inspect(c.review(input(seed)));
      equal(next.signing, 'unavailable', 'NEW_REVIEW_NO_SIGNING');
    } finally {
      c.dispose();
    }
  });
  report.result =
    report.counts.failed === 0 && report.counts.passed === report.counts.cases
      ? 'passed'
      : 'failed';
  return report;
}
