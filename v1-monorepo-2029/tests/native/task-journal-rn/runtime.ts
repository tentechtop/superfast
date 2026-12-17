/** Actual RN/Hermes public namespace consumer; no alternate module or IO stub. */
import { NativeModules, Platform } from 'react-native';
import { createAndroidDeliveryJournal } from '../../../packages/wallet-ui/src/deliveryJournalAndroid';
import { DeliveryJournalError } from '../../../packages/wallet-ui/src/deliveryJournal';
import type { DeliveryRecord } from '../../../packages/wallet-ui/src/transactionDelivery';

const fixtureDocument = require('../../vectors/transactions/account-proof-v0.1.json') as {
  fixtures: { id: string; envelopeHex: string; candidateTxIDHex: string }[];
};
const fixedTransfer = fixtureDocument.fixtures.find((row) => row.id === 'wide-transfer');
const PREFIX = 'SUPERFAST_PUBLIC_RN_JOURNAL:';
const PACKET_KEYS = ['present', 'revision', 'payload', 'durable', 'errorCode'] as const;
const UNCERTAIN = new Set([
  'IO',
  'MEMORY',
  'INTERNAL',
  'WRITE_UNKNOWN',
  'STOPPED',
  'INVALIDATED',
  'NATIVE_LIBRARY',
]);
const FIXED_ERRORS = new Set([
  'INVALID_ID',
  'INVALID_RECORD',
  'CONFLICT',
  'REVISION_LIMIT',
  'UNAVAILABLE',
  'WRITE_UNKNOWN',
  'STOPPED',
  'QUEUE_FULL',
  'EXPECTED',
  'JOURNAL_ID',
  'PAYLOAD_ASCII',
  'PAYLOAD_LENGTH',
  'IO',
  'MEMORY',
  'INTERNAL',
  'INVALIDATED',
  'NATIVE_LIBRARY',
  'CONTEXT',
  'DIRECTORY_POLICY',
  'UNSUPPORTED_FS',
  'FILE_POLICY',
  'BUSY',
  'REVISION_EXHAUSTED',
  'NULL',
  'LIMIT_INPUT',
  'TRUNCATED',
  'MAGIC',
  'VERSION',
  'RESERVED',
  'REVISION',
  'TRAILING',
  'CRC',
  'THREAD',
]);
interface NativeModule {
  protocolVersion: unknown;
  loadBytes(id: readonly unknown[] | null): Promise<unknown>;
  compareAndSwapBytes(
    id: readonly unknown[] | null,
    revision: number | null,
    payload: readonly unknown[] | null,
  ): Promise<unknown>;
  readonly load?: unknown;
  readonly compareAndSwap?: unknown;
}
interface Packet {
  present: boolean;
  revision: number | null;
  payload: string | null;
  durable: boolean;
  errorCode: string | null;
}
interface Case {
  id: string;
  result: 'passed' | 'failed';
  actual?: unknown;
  errorCode?: string;
}
type InvalidInputPosition =
  | 'invalid_id'
  | 'expected_fraction'
  | 'expected_negative_zero'
  | 'payload_nul'
  | 'invalid_namespace_read'
  | 'id_trailing_zero'
  | 'id_string_byte'
  | 'id_null'
  | 'id_null_byte'
  | 'id_negative_byte'
  | 'id_256_byte'
  | 'id_boolean_byte'
  | 'id_fractional_byte'
  | 'id_nan_byte'
  | 'id_infinite_byte'
  | 'id_negative_zero_byte'
  | 'payload_null'
  | 'payload_empty'
  | 'payload_over_budget'
  | 'payload_string_byte'
  | 'payload_null_byte'
  | 'payload_negative_byte'
  | 'payload_fractional_byte'
  | 'payload_nan_byte'
  | 'payload_infinite_byte'
  | 'payload_255_byte';
interface InvalidInputObservation {
  position: InvalidInputPosition;
  entered: true;
  packet?: Packet;
  originalCASFailureCode?: string;
}
class RuntimeFailure extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}
function check(condition: unknown, code: string): asserts condition {
  if (!condition) throw new RuntimeFailure(code);
}
function errorCode(error: unknown): string {
  if (error instanceof RuntimeFailure || error instanceof DeliveryJournalError) return error.code;
  try {
    const descriptor =
      typeof error === 'object' && error !== null
        ? Object.getOwnPropertyDescriptor(error, 'code')
        : undefined;
    if (
      descriptor &&
      'value' in descriptor &&
      typeof descriptor.value === 'string' &&
      FIXED_ERRORS.has(descriptor.value)
    )
      return descriptor.value;
  } catch {
    /* No platform text/cause/stack is included in evidence. */
  }
  return 'UNEXPECTED_RUNTIME_ERROR';
}
function packet(value: unknown): Packet {
  check(typeof value === 'object' && value !== null, 'NATIVE_PACKET_OBJECT');
  const prototype = Object.getPrototypeOf(value);
  check(prototype === Object.prototype || prototype === null, 'NATIVE_PACKET_PROTOTYPE');
  const keys = Reflect.ownKeys(value);
  check(
    keys.length === 5 &&
      keys.every(
        (key) =>
          typeof key === 'string' && PACKET_KEYS.includes(key as (typeof PACKET_KEYS)[number]),
      ),
    'NATIVE_PACKET_KEYS',
  );
  const out: Record<string, unknown> = Object.create(null);
  for (const key of PACKET_KEYS) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    check(descriptor && 'value' in descriptor, 'NATIVE_PACKET_ACCESSOR');
    out[key] = descriptor.value;
  }
  check(
    typeof out.present === 'boolean' && typeof out.durable === 'boolean',
    'NATIVE_PACKET_BOOLS',
  );
  check(
    out.revision === null ||
      (Number.isSafeInteger(out.revision) &&
        (out.revision as number) >= 0 &&
        !Object.is(out.revision, -0)),
    'NATIVE_PACKET_REVISION',
  );
  check(
    out.payload === null ||
      (typeof out.payload === 'string' &&
        out.payload.length > 0 &&
        out.payload.length <= 140000 &&
        !/[^\x20-\x7e]/.test(out.payload)),
    'NATIVE_PACKET_PAYLOAD',
  );
  check(
    out.errorCode === null ||
      (typeof out.errorCode === 'string' && FIXED_ERRORS.has(out.errorCode)),
    'NATIVE_PACKET_ERROR',
  );
  return out as unknown as Packet;
}
function missing(p: Packet): void {
  check(p.errorCode === null, p.errorCode ?? 'NATIVE_ERROR');
  check(
    p.errorCode === null &&
      p.present === false &&
      p.revision === null &&
      p.payload === null &&
      p.durable === false,
    'NAMESPACE_NOT_FRESH',
  );
}
function zero(p: Packet, expected: string): void {
  check(
    p.errorCode === expected &&
      !p.present &&
      p.revision === null &&
      p.payload === null &&
      !p.durable,
    'NATIVE_FAILURE_ZERO',
  );
}
function full(p: Packet, revision: number, payload: string, durable: boolean): void {
  check(p.errorCode === null, p.errorCode ?? 'NATIVE_ERROR');
  check(
    p.errorCode === null &&
      p.present &&
      p.revision === revision &&
      p.payload === payload &&
      p.durable === durable,
    'NATIVE_COMPLETE_RECORD_MISMATCH',
  );
}
function canonical(r: DeliveryRecord): string {
  return JSON.stringify({
    version: r.version,
    revision: r.revision,
    taskID: r.taskID,
    stepID: r.stepID,
    envelopeHex: r.envelopeHex,
    txID: r.txID,
    status: r.status,
    attempts: r.attempts,
    stopSending: r.stopSending,
    receiptProofHex: r.receiptProofHex,
    receipt: r.receipt,
  });
}
function record(runID: string, revision: 0 | 1 | 2): DeliveryRecord {
  check(
    fixedTransfer &&
      fixedTransfer.envelopeHex.length === 796 &&
      fixedTransfer.candidateTxIDHex.length === 64,
    'PUBLIC_FIXTURE_MISSING',
  );
  return {
    version: 1,
    revision,
    taskID: `PUBLIC_RN_${runID}`,
    stepID: 'signed-step',
    envelopeHex: fixedTransfer.envelopeHex,
    txID: fixedTransfer.candidateTxIDHex,
    status: revision === 0 ? 'signed_durable' : 'broadcast_unknown',
    attempts: revision,
    stopSending: false,
    receiptProofHex: null,
    receipt: null,
  };
}
function verifyRecord(value: unknown, expected: DeliveryRecord): DeliveryRecord {
  check(
    typeof value === 'object' && value !== null && Object.isFrozen(value),
    'SHARED_COMPLETE_IMMUTABLE_RECORD',
  );
  check(JSON.stringify(value) === canonical(expected), 'SHARED_RECORD_CANONICAL_MISMATCH');
  return value as DeliveryRecord;
}
function derive(runID: string, tag: number): string {
  const tail = (parseInt(runID.slice(30), 16) ^ tag).toString(16).padStart(2, '0');
  const id = runID.slice(0, 30) + tail;
  check(id !== '0'.repeat(32), 'PUBLIC_NAMESPACE_ZERO');
  return id;
}
function ownedIDBytes(id: string): readonly number[] {
  check(id.length === 32 && /^[0-9a-f]{32}$/.test(id), 'PUBLIC_ID_SHAPE');
  const bytes: number[] = [];
  for (let offset = 0; offset < 32; offset += 2)
    bytes.push(parseInt(id.slice(offset, offset + 2), 16));
  return Object.freeze(bytes);
}
function ownedASCIIBytes(value: string): readonly number[] {
  check(
    value.length > 0 && value.length <= 140000 && !/[^\x20-\x7e]/.test(value),
    'PUBLIC_PAYLOAD_SHAPE',
  );
  const bytes: number[] = [];
  for (let offset = 0; offset < value.length; offset++) bytes.push(value.charCodeAt(offset));
  return Object.freeze(bytes);
}
function engine(): {
  hermesInternalPresent: boolean;
  runtimeProperties: Record<string, string | number | boolean>;
  platform: string;
} {
  const runtime = globalThis as unknown as {
    HermesInternal?: { getRuntimeProperties?: () => Record<string, unknown> };
  };
  const properties: Record<string, string | number | boolean> = {};
  try {
    const raw = runtime.HermesInternal?.getRuntimeProperties?.() ?? {};
    for (const key of ['OSS Release Version', 'Build', 'GC', 'Bytecode Version']) {
      const value = raw[key];
      if (
        (typeof value === 'string' && value.length <= 96 && !/[^\x20-\x7e]/.test(value)) ||
        (typeof value === 'number' && Number.isFinite(value)) ||
        typeof value === 'boolean'
      )
        properties[key] = value;
    }
  } catch {
    /* Optional fixed runtime metadata is not an authorization input. */
  }
  return {
    hermesInternalPresent: runtime.HermesInternal !== undefined && runtime.HermesInternal !== null,
    runtimeProperties: properties,
    platform: Platform.OS,
  };
}

/** Default/non-test links do nothing. Only a root-chosen public fresh namespace runs. */
export async function runPublicJournalRuntime(
  product: 'wallet' | 'admin',
  uri: string | null,
): Promise<void> {
  if (product !== 'wallet' && product !== 'admin') return;
  if (typeof uri !== 'string') return;
  const match =
    /^superfast-journal-public:\/\/run\/([0-9a-f]{32})\?phase=(create|reopen|inputs)$/.exec(uri);
  if (!match || match[0] !== uri) return;
  const runID = match[1],
    phase = match[2];
  if (
    typeof runID !== 'string' ||
    runID === '0'.repeat(32) ||
    (phase !== 'create' && phase !== 'reopen' && phase !== 'inputs')
  )
    return;
  const cases: Case[] = [];
  const invalidInputDiagnostics: {
    position: InvalidInputPosition | null;
    observations: InvalidInputObservation[];
    failureCode?: string;
  } = { position: null, observations: [] };
  const report: Record<string, unknown> = {
    format: 'superfast.f8.android-rn-journal-runtime.v1',
    product,
    phase,
    runID,
    result: 'failed',
    engine: engine(),
    cases,
    invalidInputDiagnostics,
    scope: {
      publicSyntheticOnly: true,
      nativePayloadOpaque: true,
      nativeFinancialValidation: false,
      trustedStateVerified: false,
      signingAuthorized: false,
      finalityVerified: false,
      fundsAuthorized: false,
      processRestartRequiresExternalEvidence: true,
      physicalPowerLossTested: false,
    },
  };
  let native: NativeModule | undefined,
    nativeLoad: NativeModule['loadBytes'] | undefined,
    nativeCAS: NativeModule['compareAndSwapBytes'] | undefined;
  let fatal = false;
  let nativeUnsafe = false;
  let reportID: string | undefined;
  function enterInvalidInput(position: InvalidInputPosition): InvalidInputObservation {
    const observation: InvalidInputObservation = { position, entered: true };
    invalidInputDiagnostics.position = position;
    invalidInputDiagnostics.observations.push(observation);
    return observation;
  }
  async function loadBytes(
    id: readonly unknown[] | null,
    observation?: InvalidInputObservation,
  ): Promise<Packet> {
    check(native && nativeLoad, 'NATIVE_MODULE_UNAVAILABLE');
    const p = packet(await nativeLoad.call(native, id));
    if (observation) observation.packet = { ...p };
    if (p.errorCode !== null && UNCERTAIN.has(p.errorCode)) {
      fatal = true;
      nativeUnsafe = true;
      throw new RuntimeFailure(p.errorCode);
    }
    return p;
  }
  async function load(id: string, observation?: InvalidInputObservation): Promise<Packet> {
    return loadBytes(ownedIDBytes(id), observation);
  }
  async function cas(
    id: string,
    expected: number | null,
    payload: string,
    observation?: InvalidInputObservation,
  ): Promise<Packet> {
    return casBytes(ownedIDBytes(id), expected, ownedASCIIBytes(payload), payload, observation);
  }
  async function casBytes(
    id: readonly unknown[] | null,
    expected: number | null,
    payload: readonly unknown[] | null,
    expectedACKPayload: string | null,
    observation?: InvalidInputObservation,
  ): Promise<Packet> {
    check(native && nativeCAS, 'NATIVE_MODULE_UNAVAILABLE');
    try {
      const p = packet(await nativeCAS.call(native, id, expected, payload));
      // Capture a validated public packet before full ACK association checks.
      // Diagnostics never change an uncertain write into a retryable result.
      if (observation) observation.packet = { ...p };
      if (p.errorCode !== null && UNCERTAIN.has(p.errorCode)) {
        fatal = true;
        nativeUnsafe = true;
        throw new RuntimeFailure(p.errorCode);
      }
      if (p.errorCode === null) {
        check(expectedACKPayload !== null, 'NATIVE_INVALID_INPUT_ACK');
        full(p, expected === null ? 0 : expected + 1, expectedACKPayload, true);
      }
      return p;
    } catch (error) {
      if (observation)
        observation.originalCASFailureCode =
          error instanceof RuntimeFailure ? error.code : 'UNEXPECTED_RUNTIME_ERROR';
      fatal = true;
      nativeUnsafe = true;
      throw new RuntimeFailure(
        UNCERTAIN.has(errorCode(error)) ? errorCode(error) : 'WRITE_UNKNOWN',
      );
    }
  }
  async function event(
    id: string,
    action: () => Promise<unknown>,
    stopOnFailure = false,
  ): Promise<void> {
    if (fatal) return;
    try {
      cases.push({ id, result: 'passed', actual: await action() });
    } catch (error) {
      const code = errorCode(error);
      cases.push({ id, result: 'failed', errorCode: code });
      if (id === 'native_invalid_id_expected_fraction_negative_zero_and_nul')
        invalidInputDiagnostics.failureCode = code;
      if (UNCERTAIN.has(code)) nativeUnsafe = true;
      if (stopOnFailure || UNCERTAIN.has(code) || code === 'UNEXPECTED_RUNTIME_ERROR') fatal = true;
    }
  }
  async function runInvalidInputs(invalidID: string): Promise<void> {
    await event(
      'native_invalid_id_expected_fraction_negative_zero_and_nul',
      async () => {
        const validID = ownedIDBytes(invalidID);
        const publicPayload = ownedASCIIBytes('PUBLIC_NATIVE_INVALID');
        const idResult = await load('0'.repeat(32), enterInvalidInput('invalid_id'));
        zero(idResult, 'JOURNAL_ID');
        const fraction = await casBytes(
          validID,
          0.5,
          publicPayload,
          null,
          enterInvalidInput('expected_fraction'),
        );
        zero(fraction, 'EXPECTED');
        const negativeZero = await casBytes(
          validID,
          -0,
          publicPayload,
          null,
          enterInvalidInput('expected_negative_zero'),
        );
        zero(negativeZero, 'EXPECTED');
        const nul = await casBytes(
          validID,
          null,
          Object.freeze([65, 0, 66]),
          null,
          enterInvalidInput('payload_nul'),
        );
        zero(nul, 'PAYLOAD_ASCII');
        const idCases: {
          position: InvalidInputPosition;
          bytes: readonly unknown[] | null;
        }[] = [
          { position: 'id_trailing_zero', bytes: Object.freeze([...validID, 0]) },
          { position: 'id_string_byte', bytes: Object.freeze(['52', ...validID.slice(1)]) },
          { position: 'id_null', bytes: null },
          { position: 'id_null_byte', bytes: Object.freeze([null, ...validID.slice(1)]) },
          { position: 'id_negative_byte', bytes: Object.freeze([-1, ...validID.slice(1)]) },
          { position: 'id_256_byte', bytes: Object.freeze([256, ...validID.slice(1)]) },
          { position: 'id_boolean_byte', bytes: Object.freeze([true, ...validID.slice(1)]) },
          { position: 'id_fractional_byte', bytes: Object.freeze([0.5, ...validID.slice(1)]) },
          { position: 'id_nan_byte', bytes: Object.freeze([NaN, ...validID.slice(1)]) },
          { position: 'id_infinite_byte', bytes: Object.freeze([Infinity, ...validID.slice(1)]) },
          { position: 'id_negative_zero_byte', bytes: Object.freeze([-0, ...validID.slice(1)]) },
        ];
        for (const given of idCases) {
          const result = await loadBytes(given.bytes, enterInvalidInput(given.position));
          zero(result, 'JOURNAL_ID');
        }
        const payloadCases: {
          position: InvalidInputPosition;
          bytes: readonly unknown[] | null;
          expected: 'PAYLOAD_LENGTH' | 'PAYLOAD_ASCII';
        }[] = [
          { position: 'payload_null', bytes: null, expected: 'PAYLOAD_LENGTH' },
          { position: 'payload_empty', bytes: Object.freeze([]), expected: 'PAYLOAD_LENGTH' },
          {
            position: 'payload_over_budget',
            bytes: Object.freeze(Array(140001).fill(65)),
            expected: 'PAYLOAD_LENGTH',
          },
          {
            position: 'payload_string_byte',
            bytes: Object.freeze(['65']),
            expected: 'PAYLOAD_ASCII',
          },
          {
            position: 'payload_null_byte',
            bytes: Object.freeze([null]),
            expected: 'PAYLOAD_ASCII',
          },
          {
            position: 'payload_negative_byte',
            bytes: Object.freeze([-1]),
            expected: 'PAYLOAD_ASCII',
          },
          {
            position: 'payload_fractional_byte',
            bytes: Object.freeze([65.5]),
            expected: 'PAYLOAD_ASCII',
          },
          { position: 'payload_nan_byte', bytes: Object.freeze([NaN]), expected: 'PAYLOAD_ASCII' },
          {
            position: 'payload_infinite_byte',
            bytes: Object.freeze([Infinity]),
            expected: 'PAYLOAD_ASCII',
          },
          { position: 'payload_255_byte', bytes: Object.freeze([255]), expected: 'PAYLOAD_ASCII' },
        ];
        for (const given of payloadCases) {
          const result = await casBytes(
            validID,
            null,
            given.bytes,
            null,
            enterInvalidInput(given.position),
          );
          zero(result, given.expected);
        }
        missing(await load(invalidID, enterInvalidInput('invalid_namespace_read')));
        return {
          idResult,
          fraction,
          negativeZero,
          nul,
          additionalIDChecks: idCases.length,
          additionalPayloadChecks: payloadCases.length,
          noRecordCreated: true,
        };
      },
      true,
    );
  }
  try {
    const primaryID = derive(runID, 0x01),
      badID = derive(runID, 0x02),
      invalidID = derive(runID, 0x03);
    reportID = derive(runID, phase === 'inputs' ? 0x0d : phase === 'create' ? 0x0e : 0x0f);
    const identity = { journalID: primaryID, taskID: `PUBLIC_RN_${runID}`, stepID: 'signed-step' };
    const badIdentity = { ...identity, journalID: badID };
    const r0 = record(runID, 0),
      r1 = record(runID, 1),
      r2 = record(runID, 2);
    const badPayload = canonical({ ...r0, revision: 9 });
    report.journalIDs =
      phase === 'inputs'
        ? { invalid: invalidID, report: reportID }
        : { primary: primaryID, bad: badID, invalid: invalidID, report: reportID };
    await event(
      'actual_hermes_and_registered_module',
      async () => {
        const observed = report.engine as ReturnType<typeof engine>;
        check(
          observed.hermesInternalPresent && observed.platform === 'android',
          'HERMES_ANDROID_REQUIRED',
        );
        native = NativeModules.SuperfastTaskJournal as NativeModule;
        check(native && native.protocolVersion === 2, 'NATIVE_PROTOCOL_REQUIRED');
        nativeLoad = native.loadBytes;
        nativeCAS = native.compareAndSwapBytes;
        check(
          typeof nativeLoad === 'function' && typeof nativeCAS === 'function',
          'NATIVE_METHODS_REQUIRED',
        );
        check(
          typeof native.load === 'undefined' && typeof native.compareAndSwap === 'undefined',
          'OLD_STRING_NATIVE_METHODS_EXPOSED',
        );
        return {
          ...observed,
          protocolVersion: 2,
          loadBytesPresent: true,
          casBytesPresent: true,
          stringInputMethodsAbsent: true,
        };
      },
      true,
    );
    if (phase === 'inputs') {
      // Only the failed native-input boundary is retried in a fresh namespace.
      // The already observed financial-record groups perform no IO here.
      await runInvalidInputs(invalidID);
    } else if (phase === 'create') {
      await event(
        'fresh_public_namespace_native_exact_five_missing',
        async () => {
          const first = await load(primaryID);
          missing(first);
          missing(await load(badID));
          missing(await load(invalidID));
          missing(await load(reportID!));
          return first;
        },
        true,
      );
      await event(
        'strict_shared_missing',
        async () => {
          check((await createAndroidDeliveryJournal(identity).load()) === null, 'SHARED_MISSING');
          return { record: null };
        },
        true,
      );
      await event(
        'strict_create_r0_then_complete_native_and_shared_load',
        async () => {
          const journal = createAndroidDeliveryJournal(identity);
          await journal.compareAndSwap(null, r0);
          const raw = await load(primaryID);
          full(raw, 0, canonical(r0), false);
          const shared = verifyRecord(await journal.load(), r0);
          return { nativeRecord: raw, sharedRecord: shared };
        },
        true,
      );
      await event(
        'strict_update_r1_then_complete_load',
        async () => {
          const journal = createAndroidDeliveryJournal(identity);
          await journal.compareAndSwap(0, r1);
          const raw = await load(primaryID);
          full(raw, 1, canonical(r1), false);
          return { nativeRecord: raw, sharedRecord: verifyRecord(await journal.load(), r1) };
        },
        true,
      );
      await event(
        'new_js_factory_queries_known_r1',
        async () => ({
          record: verifyRecord(await createAndroidDeliveryJournal(identity).load(), r1),
        }),
        true,
      );
      await event(
        'two_strict_instances_real_cas_one_fulfillment',
        async () => {
          const a = createAndroidDeliveryJournal(identity),
            b = createAndroidDeliveryJournal(identity);
          const outcomes = await Promise.allSettled([
            a.compareAndSwap(1, r2),
            b.compareAndSwap(1, r2),
          ]);
          const success = outcomes.filter((outcome) => outcome.status === 'fulfilled');
          const rejection = outcomes.filter(
            (outcome): outcome is PromiseRejectedResult => outcome.status === 'rejected',
          );
          check(success.length === 1 && rejection.length === 1, 'RACE_ONE_FULFILLMENT_REQUIRED');
          const rejectedOutcome = rejection[0];
          check(rejectedOutcome !== undefined, 'RACE_ONE_FULFILLMENT_REQUIRED');
          const rejectedCode = errorCode(rejectedOutcome.reason);
          check(
            rejectedCode === 'CONFLICT' || rejectedCode === 'WRITE_UNKNOWN',
            'RACE_REJECTION_CODE',
          );
          // A known native CONFLICT does not globally stop Java; a losing JS
          // instance may stop. This load must actually prove current module use.
          const raw = await load(primaryID);
          full(raw, 2, canonical(r2), false);
          return {
            fulfilled: success.length,
            rejected: rejection.length,
            rejectedCode,
            nativeRecord: raw,
            freshRecord: verifyRecord(await createAndroidDeliveryJournal(identity).load(), r2),
          };
        },
        true,
      );
      await event(
        'stale_preread_conflict_preserves_complete_record',
        async () => {
          const before = await load(primaryID);
          full(before, 2, canonical(r2), false);
          let rejected = false;
          try {
            await createAndroidDeliveryJournal(identity).compareAndSwap(1, r2);
          } catch (error) {
            check(errorCode(error) === 'CONFLICT', 'STALE_CONFLICT_CODE');
            rejected = true;
          }
          check(rejected, 'STALE_MUST_REJECT');
          const after = await load(primaryID);
          full(after, 2, canonical(r2), false);
          check(JSON.stringify(before) === JSON.stringify(after), 'STALE_RECORD_CHANGED');
          return { rejectedCode: 'CONFLICT', completeRecordUnchanged: true, nativeRecord: after };
        },
        true,
      );
      await event(
        'native_opaque_noncanonical_and_counter_drift_strictly_rejected',
        async () => {
          const noncanonical = canonical(r0) + ' ';
          const lexicalACK = await cas(badID, null, noncanonical);
          full(lexicalACK, 0, noncanonical, true);
          await checkBadRecord(badIdentity, noncanonical, 0, load, r1);
          const ack = await cas(badID, 0, badPayload);
          full(ack, 1, badPayload, true);
          await checkBadRecord(badIdentity, badPayload, 1, load, r2);
          return {
            noncanonicalNativeACK: lexicalACK,
            noncanonicalLoadError: 'INVALID_RECORD',
            noncanonicalCASPrereadError: 'INVALID_RECORD',
            nativeOpaqueACK: ack,
            sharedLoadError: 'INVALID_RECORD',
            sharedCASPrereadError: 'INVALID_RECORD',
            completeRecordUnchanged: true,
          };
        },
        true,
      );
      await runInvalidInputs(invalidID);
    } else {
      await event(
        'reopen_report_namespace_missing',
        async () => {
          const raw = await load(reportID!);
          missing(raw);
          return raw;
        },
        true,
      );
      await event(
        'new_runtime_complete_strict_r2_and_native_read_not_ack',
        async () => {
          const strict = verifyRecord(await createAndroidDeliveryJournal(identity).load(), r2);
          const raw = await load(primaryID);
          full(raw, 2, canonical(r2), false);
          return { sharedRecord: strict, nativeRecord: raw };
        },
        true,
      );
      await event(
        'reopen_bad_financial_record_still_rejected_unchanged',
        async () => {
          await checkBadRecord(badIdentity, badPayload, 1, load, r2);
          const raw = await load(badID);
          full(raw, 1, badPayload, false);
          return {
            nativeRecord: raw,
            sharedLoadError: 'INVALID_RECORD',
            sharedCASPrereadError: 'INVALID_RECORD',
            completeRecordUnchanged: true,
          };
        },
        true,
      );
    }
  } catch (error) {
    cases.push({ id: 'runtime_initialization', result: 'failed', errorCode: errorCode(error) });
    fatal = true;
  }
  const passed = cases.filter((entry) => entry.result === 'passed').length;
  const failed = cases.length - passed;
  report.result = failed === 0 && !fatal ? 'passed' : 'failed';
  report.counts = { actualCases: cases.length, passed, failed };
  // Store exactly this completed public report once. The ACK lives outside the
  // report's bytes to avoid a self-referential success flag or a second write.
  const payload = JSON.stringify(report);
  let persistence: Record<string, unknown> = {
    result: 'not_attempted',
    reason: 'NATIVE_MODULE_UNAVAILABLE_OR_FATAL',
  };
  if (native && nativeCAS && reportID && !nativeUnsafe) {
    try {
      const ack = await cas(reportID, null, payload);
      full(ack, 0, payload, true);
      persistence = {
        result: 'acknowledged',
        journalID: reportID,
        revision: 0,
        completePayloadMatched: true,
        durable: true,
      };
    } catch (error) {
      persistence = { result: 'failed', errorCode: errorCode(error) };
    }
  }
  const publicCases = cases.map((entry) => ({
    id: entry.id,
    result: entry.result,
    ...(entry.errorCode ? { errorCode: entry.errorCode } : {}),
    ...(entry.result === 'passed' ? { actual: compactActual(entry.actual) } : {}),
  }));
  const summary = {
    format: report.format,
    product,
    phase,
    runID,
    engine: report.engine,
    counts: report.counts,
    invalidInputDiagnostics: {
      position: invalidInputDiagnostics.position,
      observedCallCount: invalidInputDiagnostics.observations.length,
      enteredPositions: invalidInputDiagnostics.observations.map(
        (observation) => observation.position,
      ),
      ...(invalidInputDiagnostics.failureCode
        ? { failureCode: invalidInputDiagnostics.failureCode }
        : {}),
      observations: invalidInputDiagnostics.observations.slice(-4).map((observation) => ({
        position: observation.position,
        entered: observation.entered,
        ...(observation.originalCASFailureCode
          ? { originalCASFailureCode: observation.originalCASFailureCode }
          : {}),
        ...(observation.packet
          ? {
              packet: {
                present: observation.packet.present,
                revision: observation.packet.revision,
                durable: observation.packet.durable,
                errorCode: observation.packet.errorCode,
                payloadIsNull: observation.packet.payload === null,
                payloadBytes: observation.packet.payload?.length ?? 0,
              },
            }
          : {}),
      })),
    },
    cases: publicCases,
    scope: report.scope,
    journalIDs: report.journalIDs,
    evaluationResult: report.result,
    result:
      report.result === 'passed' && persistence.result === 'acknowledged' ? 'passed' : 'failed',
    reportPayloadBytes: payload.length,
    reportPersistence: persistence,
  };
  let line = JSON.stringify(summary);
  if (line.length > 3500) {
    line = JSON.stringify({
      ...summary,
      cases: publicCases.map(({ id, result, errorCode: code }) => ({
        id,
        result,
        ...(code ? { errorCode: code } : {}),
      })),
      caseDetailsStoredInReport: persistence.result === 'acknowledged',
    });
  }
  if (line.length > 3500) {
    line = JSON.stringify({
      ...summary,
      cases: publicCases
        .filter((entry) => entry.result === 'failed')
        .map(({ id, result, errorCode: code }) => ({ id, result, errorCode: code })),
      caseDetailsStoredInReport: persistence.result === 'acknowledged',
      passedCaseDetailsOmittedFromConsole: true,
    });
  }
  console.log(PREFIX + line);
}

function compactActual(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return { checked: true };
  const actual = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  if ('errorCode' in actual && 'present' in actual) {
    const p = actual as unknown as Packet;
    out.present = p.present;
    out.revision = p.revision;
    out.durable = p.durable;
    out.errorCode = p.errorCode;
  }
  for (const key of [
    'fulfilled',
    'rejected',
    'rejectedCode',
    'completeRecordUnchanged',
    'noRecordCreated',
    'protocolVersion',
    'loadBytesPresent',
    'casBytesPresent',
    'stringInputMethodsAbsent',
    'additionalIDChecks',
    'additionalPayloadChecks',
  ]) {
    if (key in actual) out[key] = actual[key];
  }
  if (actual.record === null) out.record = null;
  for (const key of ['nativeRecord', 'nativeOpaqueACK', 'noncanonicalNativeACK']) {
    const p = actual[key] as Packet | undefined;
    if (p)
      out[key] = {
        revision: p.revision,
        durable: p.durable,
        payloadBytes: p.payload?.length ?? 0,
        completePayloadMatched: true,
      };
  }
  const shared = (actual.sharedRecord ?? actual.freshRecord ?? actual.record) as
    DeliveryRecord | undefined;
  if (shared && typeof shared === 'object') out.sharedRevision = shared.revision;
  for (const key of ['idResult', 'fraction', 'negativeZero', 'nul']) {
    const p = actual[key] as Packet | undefined;
    if (p) out[key] = p.errorCode;
  }
  return out;
}

async function checkBadRecord(
  identity: { journalID: string; taskID: string; stepID: string },
  expectedPayload: string,
  expectedNativeRevision: number,
  load: (id: string) => Promise<Packet>,
  next: DeliveryRecord,
): Promise<void> {
  const before = await load(identity.journalID);
  full(before, expectedNativeRevision, expectedPayload, false);
  let rejectedLoad = false,
    rejectedCAS = false;
  try {
    await createAndroidDeliveryJournal(identity).load();
  } catch (error) {
    check(errorCode(error) === 'INVALID_RECORD', 'BAD_FINANCIAL_LOAD_CODE');
    rejectedLoad = true;
  }
  try {
    await createAndroidDeliveryJournal(identity).compareAndSwap(expectedNativeRevision, next);
  } catch (error) {
    check(errorCode(error) === 'INVALID_RECORD', 'BAD_FINANCIAL_PREREAD_CODE');
    rejectedCAS = true;
  }
  check(rejectedLoad && rejectedCAS, 'BAD_FINANCIAL_RECORD_MUST_REJECT');
  const after = await load(identity.journalID);
  full(after, expectedNativeRevision, expectedPayload, false);
  check(JSON.stringify(before) === JSON.stringify(after), 'BAD_FINANCIAL_RECORD_CHANGED');
}
