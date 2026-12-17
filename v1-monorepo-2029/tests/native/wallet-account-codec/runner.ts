/** Native-only diagnostic of unsigned syntax. No account, signing or RPC access. */
import type {
  AccountIntentLimits,
  UnverifiedAccountIntent,
} from '../../../packages/wallet-ui/src/accountIntent';
type CodecModule = typeof import('../../../packages/wallet-ui/src/accountIntent');

const wire = require('../../vectors/transactions/account-wire-v0.1.json') as WireFixture;
const host = require('../../vectors/transactions/wallet-account-host-v0.1.json') as HostFixture;
type RecordValue = Record<string, unknown>;
type Fields = Record<string, string | number>;
interface WireFixture {
  format: string;
  version: string;
  contract: RecordValue;
  statements: { id: string; fields: Fields; rawHex: string }[];
  decodeCases: {
    id: string;
    inputHex: string;
    limits: AccountIntentLimits;
    expectedCode: string | null;
    expected: Fields | null;
  }[];
  encodeCases: {
    id: string;
    fields: Fields;
    limits: AccountIntentLimits;
    expectedCode: string | null;
    expectedHex: string | null;
  }[];
}
interface HostCase {
  id: string;
  input: unknown;
  limits?: unknown;
  expectedCode: string | null;
  expectedHex?: string | null;
  expectedFields?: unknown;
  expectedDecimal?: string | null;
}
interface HostFixture {
  format: string;
  version: string;
  contract: RecordValue;
  literalIntegerAnchors: RecordValue[];
  encodeCases: HostCase[];
  decodeCases: HostCase[];
  amountCases: HostCase[];
}

export interface NativeCodecDiagnosticReport {
  format: 'superfast.f8.android-hermes-codec-result.v1';
  meaning: 'unsigned codec diagnostic only; no wallet, signing, funds or submission';
  result: 'passed' | 'failed';
  fixtureVersions: { wire: string; host: string };
  engine: {
    hermesInternalPresent: boolean;
    runtimePropertiesAvailable: boolean;
    runtimeProperties: Record<string, string | number | boolean | null>;
    runtimeFeatures: Record<string, boolean>;
  };
  counts: {
    cases: number;
    passed: number;
    failed: number;
    assertions: number;
    fixtureCases: number;
    prefixChecks: number;
    byGroup: Record<string, { cases: number; passed: number; failed: number }>;
  };
  featureCases: {
    name: string;
    status: 'passed' | 'failed' | 'not_supported';
    reason?: string;
  }[];
  errors: { case: string; code: string }[];
}

const byteNames = [
  'networkID',
  'chainIDLE',
  'genesisHash',
  'rulesDigest',
  'sender',
  'maxFeeLE',
  'maxUnitFeeLE',
  'recipient',
  'amountLE',
] as const;
const u64Names = [
  'generation',
  'nonce',
  'validFromHeight',
  'validThroughHeight',
  'resourceLimit',
] as const;
const intentNames = [
  'version',
  'kind',
  'networkID',
  'chainIDLE',
  'genesisHash',
  'rulesDigest',
  'sender',
  'generation',
  'nonce',
  'validFromHeight',
  'validThroughHeight',
  'maxFeeLE',
  'resourceLimit',
  'maxUnitFeeLE',
  'recipient',
  'amountLE',
] as const;
const maximumU64 = '18446744073709551615';
const maximumU256 =
  '115792089237316195423570985008687907853269984665640564039457584007913129639935';
const power255 = '57896044618658097711785492504343953926634992332820282019728792003956564819968';

class DiagnosticFailure extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

/** Call once from the isolated diagnostic entry, on the actual native JS engine. */
export function runNativeAccountCodecDiagnostic(): NativeCodecDiagnosticReport {
  const report: NativeCodecDiagnosticReport = {
    format: 'superfast.f8.android-hermes-codec-result.v1',
    meaning: 'unsigned codec diagnostic only; no wallet, signing, funds or submission',
    result: 'failed',
    fixtureVersions: { wire: wire.version, host: host.version },
    engine: {
      hermesInternalPresent: false,
      runtimePropertiesAvailable: false,
      runtimeProperties: {},
      runtimeFeatures: {},
    },
    counts: {
      cases: 0,
      passed: 0,
      failed: 0,
      assertions: 0,
      fixtureCases: 0,
      prefixChecks: 0,
      byGroup: {},
    },
    featureCases: [],
    errors: [],
  };
  const globals = globalThis as unknown as RecordValue;
  let codecErrorClass: CodecModule['AccountIntentError'] | undefined;

  function ensure(condition: boolean, code: string): void {
    report.counts.assertions++;
    if (!condition) throw new DiagnosticFailure(code);
  }
  function equal(actual: unknown, expected: unknown, code: string): void {
    ensure(actual === expected, code);
  }
  function deepEqual(actual: unknown, expected: unknown, code: string): void {
    if (actual instanceof Uint8Array || expected instanceof Uint8Array) {
      ensure(actual instanceof Uint8Array && expected instanceof Uint8Array, code);
      const a = actual as Uint8Array;
      const b = expected as Uint8Array;
      equal(a.length, b.length, code);
      for (let i = 0; i < a.length; i++) equal(a[i], b[i], code);
      return;
    }
    if (Array.isArray(actual) || Array.isArray(expected)) {
      ensure(Array.isArray(actual) && Array.isArray(expected), code);
      const a = actual as unknown[];
      const b = expected as unknown[];
      equal(a.length, b.length, code);
      for (let i = 0; i < a.length; i++) deepEqual(a[i], b[i], code);
      return;
    }
    if (
      actual !== null &&
      expected !== null &&
      typeof actual === 'object' &&
      typeof expected === 'object'
    ) {
      const a = actual as RecordValue;
      const b = expected as RecordValue;
      deepEqual(Object.keys(a).sort(), Object.keys(b).sort(), code);
      for (const key of Object.keys(b)) deepEqual(a[key], b[key], code);
      return;
    }
    equal(actual, expected, code);
  }
  function bytes(value: string): Uint8Array {
    ensure(
      typeof value === 'string' && value.length % 2 === 0 && !/[^0-9a-f]/.test(value),
      'FIXTURE_HEX',
    );
    const output = new Uint8Array(value.length / 2);
    for (let i = 0; i < output.length; i++) output[i] = parseInt(value.slice(i * 2, i * 2 + 2), 16);
    return output;
  }
  function hex(value: Uint8Array): string {
    let result = '';
    for (let i = 0; i < value.length; i++) result += value[i]!.toString(16).padStart(2, '0');
    return result;
  }
  function oldIntent(fields: Fields): UnverifiedAccountIntent {
    const expectedNames = intentNames.map((name) =>
      (byteNames as readonly string[]).includes(name) ? `${name}Hex` : name,
    );
    deepEqual(Object.keys(fields).sort(), expectedNames.sort(), 'FIXTURE_FIELDS');
    const result: RecordValue = { version: fields.version, kind: fields.kind };
    for (const name of byteNames) {
      const value = fields[`${name}Hex`];
      ensure(typeof value === 'string', 'FIXTURE_FIELD_TYPE');
      const decoded = bytes(value as string);
      equal(decoded.length, name === 'sender' || name === 'recipient' ? 20 : 32, 'FIXTURE_WIDTH');
      result[name] = decoded;
    }
    for (const name of u64Names) {
      ensure(typeof fields[name] === 'string', 'FIXTURE_U64_TYPE');
      result[name] = fields[name];
    }
    return result as unknown as UnverifiedAccountIntent;
  }
  function materialize(value: unknown): unknown {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return value;
    const record = value as RecordValue;
    if (
      Object.keys(record).length === 1 &&
      typeof record.bytesHex === 'string' &&
      record.bytesHex.length % 2 === 0 &&
      !/[^0-9a-f]/.test(record.bytesHex)
    )
      return bytes(record.bytesHex);
    const output: RecordValue = {};
    for (const key of Object.keys(record)) output[key] = materialize(record[key]);
    return output;
  }
  function intentEqual(actual: UnverifiedAccountIntent, expected: UnverifiedAccountIntent): void {
    deepEqual(Object.keys(actual).sort(), [...intentNames].sort(), 'DECODE_FIELD_SET');
    for (const name of intentNames) deepEqual(actual[name], expected[name], 'DECODE_FIELD_VALUE');
  }
  function error(action: () => unknown, expected: string): void {
    let caught: unknown;
    let threw = false;
    try {
      action();
    } catch (value) {
      caught = value;
      threw = true;
    }
    ensure(threw, 'EXPECTED_REJECTION');
    ensure(codecErrorClass !== undefined && caught instanceof codecErrorClass, 'ERROR_CLASS');
    const actual = caught as { code: string; message: string };
    equal(actual.code, expected, 'ERROR_CODE');
    equal(actual.message, expected, 'ERROR_MESSAGE');
  }
  function check(group: string, name: string, action: () => void, fixture = false): boolean {
    const counts = report.counts.byGroup[group] || { cases: 0, passed: 0, failed: 0 };
    report.counts.byGroup[group] = counts;
    counts.cases++;
    report.counts.cases++;
    if (fixture) report.counts.fixtureCases++;
    try {
      action();
      counts.passed++;
      report.counts.passed++;
      return true;
    } catch (value) {
      counts.failed++;
      report.counts.failed++;
      // Never include thrown exception text or caller values.
      report.errors.push({
        case: `${group}/${name}`,
        code: value instanceof DiagnosticFailure ? value.code : 'UNEXPECTED_EXCEPTION',
      });
      return false;
    }
  }
  function unsupported(name: string, reason: string): void {
    report.featureCases.push({ name, status: 'not_supported', reason });
  }
  function feature(name: string, action: () => void): void {
    const passed = check('feature', name, action);
    report.featureCases.push({ name, status: passed ? 'passed' : 'failed' });
  }
  function uniqueIDs(cases: { id: string }[]): void {
    const seen = new Set<string>();
    for (const value of cases) {
      ensure(
        typeof value.id === 'string' && value.id.length > 0 && !seen.has(value.id),
        'FIXTURE_CASE_ID',
      );
      seen.add(value.id);
    }
  }

  try {
    const engineOK = check('engine', 'actual-hermes', () => {
      const hermes = globals.HermesInternal;
      report.engine.hermesInternalPresent = hermes !== null && typeof hermes === 'object';
      ensure(report.engine.hermesInternalPresent, 'HERMES_REQUIRED');
      const runtime = (hermes as RecordValue).getRuntimeProperties;
      ensure(typeof runtime === 'function', 'HERMES_RUNTIME_PROPERTIES_REQUIRED');
      const properties = (runtime as () => unknown).call(hermes);
      ensure(
        properties !== null && typeof properties === 'object' && !Array.isArray(properties),
        'HERMES_RUNTIME_PROPERTIES',
      );
      report.engine.runtimePropertiesAvailable = true;
      for (const key of Object.keys(properties as object)) {
        const value = (properties as RecordValue)[key];
        if (value === null || typeof value === 'boolean' || typeof value === 'number') {
          report.engine.runtimeProperties[key] = value;
        } else if (typeof value === 'string' && value.length <= 160) {
          report.engine.runtimeProperties[key] = value;
        }
      }
      ensure(
        Object.keys(report.engine.runtimeProperties).length > 0,
        'HERMES_RUNTIME_PROPERTIES_EMPTY',
      );
      const typedPrototype = Object.getPrototypeOf(Uint8Array.prototype) as object;
      report.engine.runtimeFeatures = {
        typedArrayLengthGetter:
          typeof Object.getOwnPropertyDescriptor(typedPrototype, 'length')?.get === 'function',
        typedArrayBufferGetter:
          typeof Object.getOwnPropertyDescriptor(typedPrototype, 'buffer')?.get === 'function',
        arrayBufferLengthGetter:
          typeof Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get ===
          'function',
        objectHasOwn: typeof Object.hasOwn === 'function',
        symbol: typeof globals.Symbol === 'function',
        proxy: typeof globals.Proxy === 'function',
        bigInt: typeof globals.BigInt === 'function',
        sharedArrayBuffer: typeof globals.SharedArrayBuffer === 'function',
        resizableArrayBufferGetter:
          typeof Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'resizable')?.get ===
          'function',
        structuredClone: typeof globals.structuredClone === 'function',
        nativeGlobalBufferFrom:
          (typeof globals.Buffer === 'function' ||
            (globals.Buffer !== null && typeof globals.Buffer === 'object')) &&
          typeof (globals.Buffer as RecordValue).from === 'function',
      };
    });
    if (!engineOK) return report;
    // Load the unchanged shared codec only after recording the actual engine.
    // Unsupported module intrinsics cause a recorded native failure, never a polyfill.
    const codecHolder: { value?: CodecModule } = {};
    const codecOK = check('engine', 'unchanged-shared-codec-load', () => {
      const candidate = require('../../../packages/wallet-ui/src/accountIntent') as CodecModule;
      for (const name of [
        'AccountIntentError',
        'defaultAccountIntentLimits',
        'decodeAccountIntent',
        'encodeAccountIntent',
        'formatNativeAmountLE',
      ] as const) {
        ensure(typeof candidate[name] === 'function', 'CODEC_EXPORT');
      }
      codecHolder.value = candidate;
    });
    if (!codecOK || codecHolder.value === undefined) return report;
    const loadedCodec = codecHolder.value;
    codecErrorClass = loadedCodec.AccountIntentError;
    const {
      defaultAccountIntentLimits,
      decodeAccountIntent,
      encodeAccountIntent,
      formatNativeAmountLE,
    } = loadedCodec;

    const metadataOK = check('metadata', 'pinned-independent-facts', () => {
      deepEqual(
        Object.keys(wire).sort(),
        ['format', 'version', 'contract', 'statements', 'decodeCases', 'encodeCases'].sort(),
        'WIRE_METADATA_KEYS',
      );
      equal(wire.format, 'superfast.f2f3.account-wire-vectors.v1', 'WIRE_FORMAT');
      equal(wire.version, '0.1.0', 'WIRE_VERSION');
      deepEqual(
        wire.contract,
        {
          domain: 'SFTXPRE1',
          version: 1,
          purpose: 1,
          entry: 1,
          headerBytes: 13,
          commonBytes: 265,
          recipientEnd: 285,
          nativeTransferKind: 0,
          nativeTransferBytes: 317,
          closeAccountKind: 1,
          closeAccountBytes: 285,
          hardMaxBytes: 317,
          closeHostAmountMustBeZero: true,
          zeroFieldsAndReverseHeightsAreSyntax: true,
          encodeErrorOrder: ['LIMIT_CONFIG', 'VERSION', 'KIND', 'LIMIT_OUTPUT', 'UNUSED_AMOUNT'],
          decodeErrorOrder: [
            'LIMIT_CONFIG',
            'LIMIT_INPUT',
            'HEADER_TRUNCATED',
            'DOMAIN',
            'VERSION',
            'PURPOSE',
            'ENTRY',
            'KIND',
            'BODY_TRUNCATED',
            'TRAILING',
          ],
          meaning:
            'unverified native account statement only; no signature, transaction ID, acceptance, fee or balance execution',
        },
        'WIRE_CONTRACT',
      );
      equal(wire.statements.length, 4, 'WIRE_STATEMENT_COUNT');
      equal(wire.decodeCases.length, 63, 'WIRE_DECODE_COUNT');
      equal(wire.encodeCases.length, 24, 'WIRE_ENCODE_COUNT');
      for (const family of [wire.statements, wire.decodeCases, wire.encodeCases]) uniqueIDs(family);
      deepEqual(
        Object.keys(host).sort(),
        [
          'format',
          'version',
          'contract',
          'literalIntegerAnchors',
          'encodeCases',
          'decodeCases',
          'amountCases',
        ].sort(),
        'HOST_METADATA_KEYS',
      );
      equal(host.format, 'superfast.f8.wallet-account-host-vectors.v1', 'HOST_FORMAT');
      equal(host.version, '0.1.0', 'HOST_VERSION');
      deepEqual(
        host.contract,
        {
          intentFields: intentNames,
          byteWidths: {
            networkID: 32,
            chainIDLE: 32,
            genesisHash: 32,
            rulesDigest: 32,
            sender: 20,
            maxFeeLE: 32,
            maxUnitFeeLE: 32,
            recipient: 20,
            amountLE: 32,
          },
          u64Fields: u64Names,
          limitsFields: ['maxInputBytes', 'maxOutputBytes'],
          hardMaxBytes: 317,
          carrierNotation:
            'exact canonical lowercase bytesHex wrapper; other JSON values remain ordinary JS values',
          nativeJSHostProbes:
            'not modeled: descriptors, getters, proxies, realms, typed-array slots, SAB/resizable/detached backing',
          meaning:
            'unsigned candidate syntax only; no signature, hash, authorization, funds or account state',
        },
        'HOST_CONTRACT',
      );
      deepEqual(
        host.literalIntegerAnchors,
        [
          { label: 'u64_max_le', decimal: maximumU64, littleEndianHex: 'ffffffffffffffff' },
          { label: 'u256_max_le', decimal: maximumU256, littleEndianHex: 'ff'.repeat(32) },
          { label: 'u256_2pow255_le', decimal: power255, littleEndianHex: '00'.repeat(31) + '80' },
        ],
        'HOST_LITERAL_ANCHORS',
      );
      equal(host.encodeCases.length, 107, 'HOST_ENCODE_COUNT');
      equal(host.decodeCases.length, 30, 'HOST_DECODE_COUNT');
      equal(host.amountCases.length, 23, 'HOST_AMOUNT_COUNT');
      equal(
        [...host.encodeCases, ...host.decodeCases, ...host.amountCases].filter(
          (value) => value.expectedCode === null,
        ).length,
        29,
        'HOST_SUCCESS_COUNT',
      );
      for (const family of [host.encodeCases, host.decodeCases, host.amountCases])
        uniqueIDs(family);
    });
    if (!metadataOK) return report;

    for (const value of wire.statements)
      check(
        'wire-statement',
        value.id,
        () => {
          const input = oldIntent(value.fields);
          intentEqual(
            decodeAccountIntent(bytes(value.rawHex), defaultAccountIntentLimits()),
            input,
          );
          equal(
            hex(encodeAccountIntent(input, defaultAccountIntentLimits())),
            value.rawHex,
            'ENCODE_COMPLETE_BYTES',
          );
        },
        true,
      );
    for (const value of wire.decodeCases)
      check(
        'wire-decode',
        value.id,
        () => {
          const action = () => decodeAccountIntent(bytes(value.inputHex), value.limits);
          if (value.expectedCode !== null) error(action, value.expectedCode);
          else {
            ensure(value.expected !== null, 'FIXTURE_DECODE_EXPECTED');
            intentEqual(action(), oldIntent(value.expected as Fields));
            equal(
              hex(encodeAccountIntent(action(), defaultAccountIntentLimits())),
              value.inputHex,
              'DECODE_COMPLETE_BYTES',
            );
          }
        },
        true,
      );
    for (const value of wire.encodeCases)
      check(
        'wire-encode',
        value.id,
        () => {
          const input = oldIntent(value.fields);
          const action = () => encodeAccountIntent(input, value.limits);
          if (value.expectedCode !== null) error(action, value.expectedCode);
          else {
            equal(hex(action()), value.expectedHex, 'ENCODE_COMPLETE_BYTES');
            intentEqual(decodeAccountIntent(action(), defaultAccountIntentLimits()), input);
          }
        },
        true,
      );
    for (const [family, cases] of [
      ['encode', host.encodeCases],
      ['decode', host.decodeCases],
      ['amount', host.amountCases],
    ] as const)
      for (const value of cases)
        check(
          `host-${family}`,
          value.id,
          () => {
            const input = materialize(value.input);
            const budget = materialize(value.limits) as AccountIntentLimits;
            const action =
              family === 'encode'
                ? () => encodeAccountIntent(input as UnverifiedAccountIntent, budget)
                : family === 'decode'
                  ? () => decodeAccountIntent(input as Uint8Array, budget)
                  : () => formatNativeAmountLE(input as Uint8Array);
            if (value.expectedCode !== null) error(action, value.expectedCode);
            else {
              const actual = action();
              if (family === 'encode') {
                equal(hex(actual as Uint8Array), value.expectedHex, 'HOST_ENCODE_COMPLETE_BYTES');
                intentEqual(
                  decodeAccountIntent(actual as Uint8Array, defaultAccountIntentLimits()),
                  input as UnverifiedAccountIntent,
                );
              } else if (family === 'decode') {
                intentEqual(
                  actual as UnverifiedAccountIntent,
                  materialize(value.expectedFields) as UnverifiedAccountIntent,
                );
                equal(
                  hex(
                    encodeAccountIntent(
                      actual as UnverifiedAccountIntent,
                      defaultAccountIntentLimits(),
                    ),
                  ),
                  hex(input as Uint8Array),
                  'HOST_DECODE_COMPLETE_BYTES',
                );
              } else equal(actual, value.expectedDecimal, 'HOST_AMOUNT_DECIMAL');
            }
          },
          true,
        );

    const baseline = wire.statements.find((value) => value.id === 'wide-transfer');
    if (
      !check('metadata', 'runtime-baseline', () =>
        ensure(baseline !== undefined, 'FIXTURE_BASELINE'),
      )
    )
      return report;
    const base = baseline!;
    const valid = () => oldIntent(base.fields);
    const rawValid = () => bytes(base.rawHex);
    const budget = () => defaultAccountIntentLimits();
    let callerGetterCalls = 0;
    const callerGetter = () => {
      callerGetterCalls++;
      throw new Error();
    };
    function rejectCarrier(value: unknown): void {
      error(() => decodeAccountIntent(value as Uint8Array, budget()), 'HOST_BYTES');
      error(() => formatNativeAmountLE(value as Uint8Array), 'HOST_BYTES');
      error(
        () => encodeAccountIntent({ ...valid(), networkID: value as Uint8Array }, budget()),
        'HOST_INTENT',
      );
    }

    for (const [name, build] of [
      ['inherited-intent', () => Object.create(valid())],
      ['extra-intent', () => ({ ...valid(), extra: 0 })],
      ['symbol-intent', () => ({ ...valid(), [Symbol('extra')]: 0 })],
      [
        'accessor-intent',
        () => Object.defineProperty(valid(), 'nonce', { enumerable: true, get: callerGetter }),
      ],
      [
        'nonenumerable-intent',
        () => Object.defineProperty(valid(), 'nonce', { enumerable: false, value: '1' }),
      ],
    ] as const)
      feature(name, () =>
        error(
          () => encodeAccountIntent(build() as UnverifiedAccountIntent, budget()),
          'HOST_INTENT',
        ),
      );
    for (const [name, build] of [
      ['inherited-limits', () => Object.create(budget())],
      ['extra-limits', () => ({ ...budget(), extra: 0 })],
      ['symbol-limits', () => ({ ...budget(), [Symbol('extra')]: 0 })],
      [
        'accessor-limits',
        () =>
          Object.defineProperty(budget(), 'maxInputBytes', { enumerable: true, get: callerGetter }),
      ],
    ] as const)
      feature(name, () =>
        error(
          () => decodeAccountIntent(rawValid(), build() as AccountIntentLimits),
          'LIMIT_CONFIG',
        ),
      );
    feature('null-prototype-data-records', () => {
      equal(
        hex(
          encodeAccountIntent(
            Object.assign(Object.create(null), valid()),
            Object.assign(Object.create(null), budget()),
          ),
        ),
        base.rawHex,
        'NULL_PROTOTYPE_BYTES',
      );
    });

    if (typeof globals.Proxy === 'function') {
      feature('throwing-intent-proxy', () =>
        error(
          () =>
            encodeAccountIntent(
              new Proxy(valid(), {
                ownKeys() {
                  throw new Error();
                },
              }),
              budget(),
            ),
          'HOST_INTENT',
        ),
      );
      feature('throwing-limits-proxy', () =>
        error(
          () =>
            decodeAccountIntent(
              rawValid(),
              new Proxy(budget(), {
                getOwnPropertyDescriptor() {
                  throw new Error();
                },
              }),
            ),
          'LIMIT_CONFIG',
        ),
      );
      feature('typed-array-proxy', () =>
        rejectCarrier(new Proxy(new Uint8Array(32), { get: callerGetter })),
      );
    } else
      for (const name of ['throwing-intent-proxy', 'throwing-limits-proxy', 'typed-array-proxy'])
        unsupported(name, 'Proxy_unavailable');

    // Probe only an existing native global; never load or polyfill a Node Buffer.
    const nativeBuffer = globals.Buffer;
    const nativeBufferFrom =
      typeof nativeBuffer === 'function' ||
      (nativeBuffer !== null && typeof nativeBuffer === 'object')
        ? (nativeBuffer as RecordValue).from
        : undefined;
    if (typeof nativeBufferFrom !== 'function')
      unsupported('native-global-buffer-carrier', 'native_Buffer_from_unavailable');
    else {
      let carrier: unknown;
      let constructed = false;
      try {
        carrier = (nativeBufferFrom as (value: Uint8Array) => unknown).call(
          nativeBuffer,
          new Uint8Array(32),
        );
        constructed = true;
      } catch {
        /* Support detection only. */
      }
      if (!constructed)
        unsupported('native-global-buffer-carrier', 'native_Buffer_constructor_rejected');
      else feature('native-global-buffer-carrier', () => rejectCarrier(carrier));
    }

    class OtherBytes extends Uint8Array {}
    for (const [name, build] of [
      ['ordinary-array-carrier', () => Array(32).fill(0)],
      ['data-view-carrier', () => new DataView(new ArrayBuffer(32))],
      ['typed-array-subclass', () => new OtherBytes(32)],
      ['spoofed-typed-array-prototype', () => Object.create(Uint8Array.prototype)],
      [
        'typed-array-own-length-getter',
        () => Object.defineProperty(new Uint8Array(32), 'length', { get: callerGetter }),
      ],
      [
        'typed-array-own-buffer-getter',
        () => Object.defineProperty(new Uint8Array(32), 'buffer', { get: callerGetter }),
      ],
      ['typed-array-own-extra', () => Object.assign(new Uint8Array(32), { extra: 0 })],
      ['typed-array-own-symbol', () => Object.assign(new Uint8Array(32), { [Symbol('extra')]: 0 })],
    ] as const)
      feature(name, () => rejectCarrier(build()));
    feature('backing-buffer-prototype', () => {
      const backing = new ArrayBuffer(32);
      Object.setPrototypeOf(backing, Object.create(ArrayBuffer.prototype));
      rejectCarrier(new Uint8Array(backing));
    });
    feature('resource-before-own-index-enumeration', () => {
      error(
        () => decodeAccountIntent(Object.assign(new Uint8Array(318), { extra: 0 }), budget()),
        'LIMIT_INPUT',
      );
      error(
        () => decodeAccountIntent(Object.assign(rawValid(), { extra: 0 }), budget()),
        'HOST_BYTES',
      );
    });
    feature('ordinary-empty-view', () =>
      error(() => decodeAccountIntent(new Uint8Array(0), budget()), 'TRUNCATED'),
    );
    const ownSetDescriptor = Object.getOwnPropertyDescriptor(Uint8Array.prototype, 'set');
    const inheritedSetOwner = Object.getPrototypeOf(Uint8Array.prototype) as object;
    const setDescriptor =
      ownSetDescriptor ?? Object.getOwnPropertyDescriptor(inheritedSetOwner, 'set');
    if (
      setDescriptor?.writable !== true ||
      typeof setDescriptor.value !== 'function' ||
      (ownSetDescriptor === undefined && !Object.isExtensible(Uint8Array.prototype))
    ) {
      unsupported('captured-typed-array-set-intrinsic', 'prototype_set_override_unavailable');
    } else
      feature('captured-typed-array-set-intrinsic', () => {
        let calls = 0;
        const replacement = function () {
          calls++;
          throw new Error();
        };
        try {
          Object.defineProperty(
            Uint8Array.prototype,
            'set',
            ownSetDescriptor === undefined
              ? { value: replacement, writable: true, enumerable: false, configurable: true }
              : { ...ownSetDescriptor, value: replacement },
          );
          equal(Uint8Array.prototype.set, replacement, 'CAPTURED_SET_OVERRIDE');
          equal(hex(encodeAccountIntent(valid(), budget())), base.rawHex, 'CAPTURED_SET_BYTES');
          intentEqual(decodeAccountIntent(rawValid(), budget()), valid());
          equal(calls, 0, 'CAPTURED_SET_NOT_USED');
        } finally {
          if (ownSetDescriptor === undefined) {
            ensure(
              Reflect.deleteProperty(Uint8Array.prototype, 'set'),
              'CAPTURED_SET_RESTORE_DELETE',
            );
            equal(
              Object.getOwnPropertyDescriptor(Uint8Array.prototype, 'set'),
              undefined,
              'CAPTURED_SET_RESTORE_TOPOLOGY',
            );
          } else {
            Object.defineProperty(Uint8Array.prototype, 'set', ownSetDescriptor);
            deepEqual(
              Object.getOwnPropertyDescriptor(Uint8Array.prototype, 'set'),
              ownSetDescriptor,
              'CAPTURED_SET_RESTORE_DESCRIPTOR',
            );
          }
        }
      });

    const shared = globals.SharedArrayBuffer;
    if (typeof shared === 'function') {
      let backing: ArrayBufferLike | undefined;
      try {
        backing = new (shared as new (size: number) => ArrayBufferLike)(32);
      } catch {
        /* Support detection only. */
      }
      if (backing === undefined) unsupported('shared-array-buffer', 'constructor_rejected');
      else {
        const supported = backing;
        feature('shared-array-buffer', () => rejectCarrier(new Uint8Array(supported)));
      }
    } else unsupported('shared-array-buffer', 'SharedArrayBuffer_unavailable');
    const resizable = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'resizable')?.get;
    if (resizable === undefined)
      unsupported('resizable-array-buffer', 'resizable_slot_unavailable');
    else {
      let backing: ArrayBuffer | undefined;
      try {
        const Constructor = ArrayBuffer as unknown as new (
          size: number,
          options: { maxByteLength: number },
        ) => ArrayBuffer;
        const candidate = new Constructor(32, { maxByteLength: 64 });
        if (resizable.call(candidate) === true) backing = candidate;
      } catch {
        /* Support detection only. */
      }
      if (backing === undefined)
        unsupported('resizable-array-buffer', 'resizable_constructor_unavailable');
      else {
        const supported = backing;
        feature('resizable-array-buffer', () => rejectCarrier(new Uint8Array(supported)));
      }
    }
    const clone = globals.structuredClone;
    if (typeof clone !== 'function')
      unsupported('detached-array-buffer', 'transfer_api_unavailable');
    else {
      const backing = new ArrayBuffer(32);
      const carrier = new Uint8Array(backing);
      let detached = false;
      try {
        (clone as (value: unknown, options: { transfer: ArrayBuffer[] }) => unknown)(backing, {
          transfer: [backing],
        });
        if (backing.byteLength === 0) {
          try {
            new Uint8Array(backing, 0, 0);
          } catch {
            detached = true;
          }
        }
      } catch {
        /* Support detection only. */
      }
      if (!detached) unsupported('detached-array-buffer', 'array_buffer_transfer_unavailable');
      else
        feature('detached-array-buffer', () => {
          rejectCarrier(carrier);
          error(() => decodeAccountIntent(new Uint8Array(0), budget()), 'TRUNCATED');
        });
    }
    unsupported('cross-realm-typed-array', 'isolated_realm_api_unavailable_in_native_harness');

    const bigInteger = globals.BigInt;
    if (typeof bigInteger === 'function') {
      const one = (bigInteger as (decimal: string) => unknown)('1');
      const zero = (bigInteger as (decimal: string) => unknown)('0');
      for (const name of u64Names)
        feature(`bigint-${name}`, () =>
          error(
            () =>
              encodeAccountIntent({ ...valid(), [name]: one } as UnverifiedAccountIntent, budget()),
            'HOST_INTENT',
          ),
        );
      feature('bigint-version', () =>
        error(
          () =>
            encodeAccountIntent({ ...valid(), version: one } as UnverifiedAccountIntent, budget()),
          'HOST_INTENT',
        ),
      );
      feature('bigint-kind', () =>
        error(
          () =>
            encodeAccountIntent({ ...valid(), kind: zero } as UnverifiedAccountIntent, budget()),
          'HOST_INTENT',
        ),
      );
      feature('bigint-limit', () =>
        error(
          () =>
            decodeAccountIntent(rawValid(), {
              maxInputBytes: one,
              maxOutputBytes: 317,
            } as AccountIntentLimits),
          'LIMIT_CONFIG',
        ),
      );
    } else
      for (const name of [
        ...u64Names.map((name) => `bigint-${name}`),
        'bigint-version',
        'bigint-kind',
        'bigint-limit',
      ])
        unsupported(name, 'BigInt_unavailable');
    for (const [name, action] of [
      ['nonfinite-version', () => encodeAccountIntent({ ...valid(), version: NaN }, budget())],
      ['nonfinite-kind', () => encodeAccountIntent({ ...valid(), kind: Infinity }, budget())],
    ] as const)
      feature(name, () => error(action, 'HOST_INTENT'));
    for (const value of [NaN, Infinity])
      feature(Number.isNaN(value) ? 'NaN-limit' : 'Infinity-limit', () =>
        error(
          () => decodeAccountIntent(rawValid(), { maxInputBytes: value, maxOutputBytes: 317 }),
          'LIMIT_CONFIG',
        ),
      );
    feature('caller-getters-not-executed', () =>
      equal(callerGetterCalls, 0, 'CALLER_GETTER_EXECUTED'),
    );

    for (const value of wire.statements)
      check('ownership', value.id, () => {
        const raw = bytes(value.rawHex);
        const padded = new Uint8Array(raw.length + 10);
        padded.set(raw, 5);
        const view = padded.subarray(5, raw.length + 5);
        const decoded = decodeAccountIntent(view, budget());
        padded.fill(255);
        intentEqual(decoded, oldIntent(value.fields));
        const encoded = encodeAccountIntent(decoded, budget());
        for (const name of byteNames) decoded[name].fill(255);
        equal(hex(encoded), value.rawHex, 'ENCODE_OUTPUT_OWNERSHIP');
        encoded.fill(255);
        equal(
          hex(encodeAccountIntent(oldIntent(value.fields), budget())),
          value.rawHex,
          'FRESH_ENCODE_OWNERSHIP',
        );
      });
    check('ownership', 'formatter-subarray', () => {
      const input = new Uint8Array(40);
      input[4] = 1;
      equal(formatNativeAmountLE(input.subarray(4, 36)), '1', 'FORMATTER_SUBARRAY');
    });
    check('prefixes', 'all-proper-prefixes', () => {
      for (const value of wire.statements) {
        const input = bytes(value.rawHex);
        for (let length = 0; length < input.length; length++) {
          report.counts.prefixChecks++;
          error(() => decodeAccountIntent(input.subarray(0, length), budget()), 'TRUNCATED');
        }
      }
      equal(report.counts.prefixChecks, 1204, 'PROPER_PREFIX_COUNT');
    });
    check('exact-integers', 'maximum-u64-all-fields', () => {
      const input = valid();
      const mutable = { ...input };
      for (const name of u64Names) mutable[name] = maximumU64;
      const raw = encodeAccountIntent(mutable, budget());
      intentEqual(decodeAccountIntent(raw, budget()), mutable);
      for (const offset of [161, 169, 177, 185, 225])
        equal(hex(raw.subarray(offset, offset + 8)), 'ffffffffffffffff', 'U64_LITERAL_BYTES');
    });
    for (const name of u64Names)
      for (const invalid of ['00', '+1', ' 1', '1.0', '18446744073709551616'])
        check(
          'exact-integers',
          `${name}-${invalid === '00' ? 'leading-zero' : invalid === '+1' ? 'sign' : invalid === ' 1' ? 'space' : invalid === '1.0' ? 'fraction' : 'overflow'}`,
          () => {
            error(
              () => encodeAccountIntent({ ...valid(), [name]: invalid }, budget()),
              'HOST_INTENT',
            );
          },
        );
    check('exact-integers', 'full-width-amount-literals', () => {
      equal(formatNativeAmountLE(bytes('ff'.repeat(32))), maximumU256, 'U256_MAX_DECIMAL');
      equal(formatNativeAmountLE(bytes('00'.repeat(31) + '80')), power255, 'U256_HIGH_BIT_DECIMAL');
      equal(formatNativeAmountLE(new Uint8Array(32)), '0', 'U256_ZERO_DECIMAL');
    });
    check('accounting', 'complete-fixture-and-case-counts', () => {
      equal(report.counts.fixtureCases, 251, 'TOTAL_FIXTURE_CASES');
      equal(report.counts.prefixChecks, 1204, 'TOTAL_PREFIX_CHECKS');
      equal(
        report.counts.passed + report.counts.failed + 1,
        report.counts.cases,
        'TOTAL_CASE_ACCOUNTING',
      );
    });
    report.result = report.counts.failed === 0 ? 'passed' : 'failed';
    return report;
  } catch {
    check('harness', 'unexpected-control-failure', () => {
      throw new DiagnosticFailure('HARNESS_CONTROL_FAILURE');
    });
    return report;
  }
}
