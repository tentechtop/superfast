/**
 * Shared signed-transaction delivery candidate. Ports belong to the trusted
 * wallet host; no model, signing, confirmation or production finality adapter
 * is supplied here. See transaction-delivery-candidate.md for journal duties.
 */
import { decodeAccountEnvelope, defaultAccountEnvelopeLimits } from './accountEnvelope';
import { decodeAccountIntent, defaultAccountIntentLimits } from './accountIntent';

export interface DeliveryNetwork {
  readonly networkID: string;
  readonly genesisHash: string;
  readonly chainIDLE: string;
}
export interface DeliveryReceipt extends DeliveryNetwork {
  readonly txID: string;
  readonly blockHash: string;
  readonly blockHeight: string;
  readonly outcome: 'success' | 'failure';
}
export type DeliveryStatus =
  | 'signed_durable'
  | 'broadcast_unknown'
  | 'accepted_local'
  | 'finalized_success'
  | 'finalized_failure';
export interface DeliveryRecord {
  readonly version: 1;
  readonly revision: number;
  readonly taskID: string;
  readonly stepID: string;
  readonly envelopeHex: string;
  readonly txID: string;
  readonly status: DeliveryStatus;
  readonly attempts: number;
  readonly stopSending: boolean;
  readonly receiptProofHex: string | null;
  readonly receipt: DeliveryReceipt | null;
}
export interface DeliveryProgress {
  readonly taskID: string;
  readonly stepID: string;
  readonly txID: string;
  readonly status: DeliveryStatus;
  readonly attempts: number;
  readonly stopSending: boolean;
  readonly receipt: DeliveryReceipt | null;
}
export interface DeliveryRequest extends DeliveryNetwork {
  readonly txID: string;
  readonly envelopeHex: string;
}
export interface DeliveryJournal {
  load(): Promise<unknown | null>;
  /** Atomic, durable and cross-controller CAS. Conflict MUST reject. */
  compareAndSwap(expectedRevision: number | null, next: DeliveryRecord): Promise<void>;
}
export interface DeliveryPorts {
  readonly journal: DeliveryJournal;
  /** Verify complete signature/envelope and derive the canonical txID. */
  checkSigned(envelopeHex: string, signal: AbortSignal): Promise<string>;
  /** Authenticate the currently selected endpoint's network identity. */
  readNetwork(signal: AbortSignal): Promise<unknown>;
  /** Recheck current protocol/height/submission policy without altering bytes. */
  checkSubmission(request: DeliveryRequest, signal: AbortSignal): Promise<void>;
  /** Atomically bind the actual endpoint to request's network; ACK is not finality. */
  send(request: DeliveryRequest, signal: AbortSignal): Promise<unknown>;
  /** Same endpoint binding; {kind:'not_found'|'pending'} or {kind:'finalized',proofHex}. */
  lookup(request: DeliveryRequest, signal: AbortSignal): Promise<unknown>;
  /** Validate finality/history/execution and return exact bound receipt facts. */
  verifyFinalized(
    request: DeliveryRequest,
    proofHex: string,
    signal: AbortSignal,
  ): Promise<unknown>;
}
export type DeliveryErrorCode =
  | 'INVALID_INPUT'
  | 'INVALID_RECORD'
  | 'SIGNED_INVALID'
  | 'ALREADY_STAGED'
  | 'NOT_STAGED'
  | 'JOURNAL_UNAVAILABLE'
  | 'JOURNAL_WRITE_UNKNOWN'
  | 'CONTROLLER_STOPPED'
  | 'WRONG_NETWORK'
  | 'NETWORK_UNAVAILABLE'
  | 'SUBMISSION_REFUSED'
  | 'RESPONSE_INVALID'
  | 'RECEIPT_INVALID'
  | 'REVISION_LIMIT'
  | 'QUEUE_FULL';
export class DeliveryError extends Error {
  constructor(readonly code: DeliveryErrorCode) {
    super(code);
    this.name = 'DeliveryError';
  }
}

const statuses = [
  'signed_durable',
  'broadcast_unknown',
  'accepted_local',
  'finalized_success',
  'finalized_failure',
] as const;
const recordKeys = [
  'version',
  'revision',
  'taskID',
  'stepID',
  'envelopeHex',
  'txID',
  'status',
  'attempts',
  'stopSending',
  'receiptProofHex',
  'receipt',
] as const;
const networkKeys = ['networkID', 'genesisHash', 'chainIDLE'] as const;
const receiptKeys = [...networkKeys, 'txID', 'blockHash', 'blockHeight', 'outcome'] as const;
const maxAttempts = 3;
const timeoutMs = 15_000;

function fail(code: DeliveryErrorCode): never {
  throw new DeliveryError(code);
}
function record(
  value: unknown,
  keys: readonly string[],
  code: DeliveryErrorCode,
): Record<string, unknown> {
  try {
    if (typeof value !== 'object' || value === null) fail(code);
    const prototype: unknown = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) fail(code);
    const own = Reflect.ownKeys(value);
    if (own.length !== keys.length || own.some((k) => typeof k !== 'string' || !keys.includes(k)))
      fail(code);
    const result: Record<string, unknown> = Object.create(null);
    for (const key of keys) {
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !('value' in d)) fail(code);
      result[key] = d.value;
    }
    return result;
  } catch {
    fail(code);
  }
}
function observationRecord(value: unknown): Record<string, unknown> {
  try {
    if (typeof value !== 'object' || value === null) fail('RESPONSE_INVALID');
    const kind = Object.getOwnPropertyDescriptor(value, 'kind');
    if (!kind || !('value' in kind)) fail('RESPONSE_INVALID');
    return record(
      value,
      kind.value === 'finalized' ? ['kind', 'proofHex'] : ['kind'],
      'RESPONSE_INVALID',
    );
  } catch {
    fail('RESPONSE_INVALID');
  }
}
function hex(value: unknown, length: number): value is string {
  return typeof value === 'string' && value.length === length && !/[^0-9a-f]/.test(value);
}
function proof(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 131_072 &&
    value.length % 2 === 0 &&
    !/[^0-9a-f]/.test(value)
  );
}
function id(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 96 &&
    /^[A-Za-z0-9]/.test(value) &&
    !/[^A-Za-z0-9._-]/.test(value)
  );
}
function height(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 20 &&
    !/[^0-9]/.test(value) &&
    (value === '0' || value[0] !== '0') &&
    (value.length < 20 || value <= '18446744073709551615')
  );
}
function network(value: unknown, code: DeliveryErrorCode): DeliveryNetwork {
  const n = record(value, networkKeys, code);
  if (!hex(n.networkID, 64) || !hex(n.genesisHash, 64) || !hex(n.chainIDLE, 64)) fail(code);
  return Object.freeze({
    networkID: n.networkID,
    genesisHash: n.genesisHash,
    chainIDLE: n.chainIDLE,
  });
}
function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
function request(envelopeHex: string, txID: string): DeliveryRequest {
  if (!hex(envelopeHex, 796) && !hex(envelopeHex, 732)) fail('SIGNED_INVALID');
  try {
    const bytes = Uint8Array.from(envelopeHex.match(/../g)!, (b) => parseInt(b, 16));
    const envelope = decodeAccountEnvelope(bytes, defaultAccountEnvelopeLimits());
    const raw = decodeAccountIntent(envelope.raw, defaultAccountIntentLimits());
    return Object.freeze({
      txID,
      envelopeHex,
      networkID: toHex(raw.networkID),
      genesisHash: toHex(raw.genesisHash),
      chainIDLE: toHex(raw.chainIDLE),
    });
  } catch {
    fail('SIGNED_INVALID');
  }
}
function sameNetwork(a: DeliveryNetwork, b: DeliveryNetwork): boolean {
  return networkKeys.every((k) => a[k] === b[k]);
}
function receipt(value: unknown, expected: DeliveryRequest): DeliveryReceipt {
  const r = record(value, receiptKeys, 'RECEIPT_INVALID');
  const n = network(
    { networkID: r.networkID, genesisHash: r.genesisHash, chainIDLE: r.chainIDLE },
    'RECEIPT_INVALID',
  );
  if (
    !sameNetwork(n, expected) ||
    r.txID !== expected.txID ||
    !hex(r.blockHash, 64) ||
    !height(r.blockHeight) ||
    (r.outcome !== 'success' && r.outcome !== 'failure')
  )
    fail('RECEIPT_INVALID');
  return Object.freeze({
    ...n,
    txID: expected.txID,
    blockHash: r.blockHash,
    blockHeight: r.blockHeight,
    outcome: r.outcome,
  });
}
function terminal(status: DeliveryStatus): boolean {
  return status === 'finalized_success' || status === 'finalized_failure';
}
function parseRecord(value: unknown): DeliveryRecord {
  const r = record(value, recordKeys, 'INVALID_RECORD');
  if (
    r.version !== 1 ||
    !Number.isSafeInteger(r.revision) ||
    (r.revision as number) < 0 ||
    !id(r.taskID) ||
    !id(r.stepID) ||
    typeof r.envelopeHex !== 'string' ||
    !hex(r.txID, 64) ||
    !statuses.includes(r.status as DeliveryStatus) ||
    !Number.isSafeInteger(r.attempts) ||
    (r.attempts as number) < 0 ||
    (r.attempts as number) > maxAttempts ||
    typeof r.stopSending !== 'boolean'
  )
    fail('INVALID_RECORD');
  const expected = request(r.envelopeHex, r.txID);
  const status = r.status as DeliveryStatus;
  if (
    (status === 'signed_durable' && r.attempts !== 0) ||
    (status === 'broadcast_unknown' && r.attempts === 0)
  )
    fail('INVALID_RECORD');
  let checked: DeliveryReceipt | null = null;
  if (terminal(status)) {
    if (!proof(r.receiptProofHex)) fail('INVALID_RECORD');
    checked = receipt(r.receipt, expected);
    if (status !== `finalized_${checked.outcome}`) fail('INVALID_RECORD');
  } else if (r.receipt !== null || r.receiptProofHex !== null) fail('INVALID_RECORD');
  return Object.freeze({
    version: 1,
    revision: r.revision as number,
    taskID: r.taskID,
    stepID: r.stepID,
    envelopeHex: r.envelopeHex,
    txID: r.txID,
    status,
    attempts: r.attempts as number,
    stopSending: r.stopSending,
    receiptProofHex: r.receiptProofHex as string | null,
    receipt: checked,
  });
}
/** Strict owned public-data copy only; grants no signature or finality authority. */
export function copyDeliveryRecord(value: unknown): DeliveryRecord {
  return parseRecord(value);
}
function progress(r: DeliveryRecord): DeliveryProgress {
  return Object.freeze({
    taskID: r.taskID,
    stepID: r.stepID,
    txID: r.txID,
    status: r.status,
    attempts: r.attempts,
    stopSending: r.stopSending,
    receipt: r.receipt,
  });
}

/** Construct only inside the trusted wallet host, never an AI tool registry. */
export function createTransactionDelivery(ports: DeliveryPorts) {
  let poisoned = false;
  let stopRequested = false;
  let queue: Promise<unknown> = Promise.resolve();
  let queued = 0;
  function serial<T>(action: () => Promise<T>, stopSlot = false): Promise<T> {
    // Sixteen ordinary operations plus one reserved cancellation operation.
    if (queued >= (stopSlot ? 17 : 16)) return Promise.reject(new DeliveryError('QUEUE_FULL'));
    queued++;
    const next = queue
      .then(() => {
        if (poisoned) fail('CONTROLLER_STOPPED');
        return action();
      })
      .finally(() => {
        queued--;
      });
    queue = next.catch(() => undefined);
    return next;
  }
  async function rpc<T>(
    action: (signal: AbortSignal) => Promise<T>,
    code: DeliveryErrorCode,
  ): Promise<T> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        Promise.resolve().then(() => action(controller.signal)),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            controller.abort();
            reject(new DeliveryError(code));
          }, timeoutMs);
        }),
      ]);
    } catch {
      throw new DeliveryError(code);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }
  async function checkedReceipt(r: DeliveryRecord, proofHex: string): Promise<DeliveryReceipt> {
    const expected = request(r.envelopeHex, r.txID);
    return receipt(
      await rpc((s) => ports.verifyFinalized(expected, proofHex, s), 'RECEIPT_INVALID'),
      expected,
    );
  }
  async function load(): Promise<DeliveryRecord | null> {
    let value: unknown;
    try {
      value = await ports.journal.load();
    } catch {
      fail('JOURNAL_UNAVAILABLE');
    }
    if (value === null) return null;
    const r = parseRecord(value);
    const txID = await rpc((s) => ports.checkSigned(r.envelopeHex, s), 'SIGNED_INVALID');
    if (txID !== r.txID) fail('SIGNED_INVALID');
    if (terminal(r.status)) {
      const checked = await checkedReceipt(r, r.receiptProofHex!);
      if (!receiptKeys.every((k) => checked[k] === r.receipt![k])) fail('RECEIPT_INVALID');
    }
    return r;
  }
  async function save(
    previous: DeliveryRecord | null,
    next: DeliveryRecord,
  ): Promise<DeliveryRecord> {
    if (previous && previous.revision === Number.MAX_SAFE_INTEGER) fail('REVISION_LIMIT');
    const saved = parseRecord({ ...next, revision: previous ? previous.revision + 1 : 0 });
    try {
      await ports.journal.compareAndSwap(previous?.revision ?? null, saved);
    } catch {
      poisoned = true;
      fail('JOURNAL_WRITE_UNKNOWN');
    }
    return saved;
  }
  async function boundNetwork(expected: DeliveryRequest): Promise<void> {
    const actual = network(
      await rpc((s) => ports.readNetwork(s), 'NETWORK_UNAVAILABLE'),
      'WRONG_NETWORK',
    );
    if (!sameNetwork(actual, expected)) fail('WRONG_NETWORK');
  }
  async function run(retry: boolean): Promise<DeliveryProgress> {
    let r = await load();
    if (!r) fail('NOT_STAGED');
    if (terminal(r.status)) return progress(r);
    const expected = request(r.envelopeHex, r.txID);
    await boundNetwork(expected);
    const observation = await rpc((s) => ports.lookup(expected, s), 'NETWORK_UNAVAILABLE');
    const kind = observationRecord(observation);
    if (kind.kind === 'finalized') {
      if (!proof(kind.proofHex)) fail('RESPONSE_INVALID');
      const checked = await checkedReceipt(r, kind.proofHex);
      r = await save(r, {
        ...r,
        status: `finalized_${checked.outcome}`,
        receipt: checked,
        receiptProofHex: kind.proofHex,
        stopSending: r.stopSending || stopRequested,
      });
      return progress(r);
    }
    if (kind.kind === 'pending') {
      if (r.status !== 'accepted_local' || (stopRequested && !r.stopSending))
        r = await save(r, {
          ...r,
          status: 'accepted_local',
          stopSending: r.stopSending || stopRequested,
        });
      return progress(r);
    }
    if (kind.kind !== 'not_found') fail('RESPONSE_INVALID');
    // Absence is not failure. Automatic first send only; retries are explicit
    // host policy, always after lookup and always the identical transaction.
    if (
      (!retry && r.status !== 'signed_durable') ||
      r.stopSending ||
      stopRequested ||
      r.attempts >= maxAttempts
    )
      return progress(r);
    await rpc((s) => ports.checkSubmission(expected, s), 'SUBMISSION_REFUSED');
    await boundNetwork(expected);
    if (stopRequested) return progress(r);
    r = await save(r, { ...r, status: 'broadcast_unknown', attempts: r.attempts + 1 });
    if (stopRequested) return progress(r);
    // Persistence may suspend while the host changes endpoints. Recheck after
    // it returns; send must also enforce this identity at its actual IO boundary.
    await boundNetwork(expected);
    if (stopRequested) return progress(r);
    let response: unknown;
    try {
      response = await rpc((s) => ports.send(expected, s), 'NETWORK_UNAVAILABLE');
    } catch {
      return progress(r);
    }
    const acknowledgement = record(response, ['kind'], 'RESPONSE_INVALID');
    if (acknowledgement.kind === 'accepted') {
      r = await save(r, {
        ...r,
        status: 'accepted_local',
        stopSending: r.stopSending || stopRequested,
      });
    } else if (acknowledgement.kind !== 'unknown') fail('RESPONSE_INVALID');
    return progress(r);
  }
  return Object.freeze({
    stageSigned(input: {
      readonly taskID: string;
      readonly stepID: string;
      readonly envelopeHex: string;
    }) {
      let data: { taskID: string; stepID: string; envelopeHex: string };
      try {
        const supplied = record(input, ['taskID', 'stepID', 'envelopeHex'], 'INVALID_INPUT');
        if (
          !id(supplied.taskID) ||
          !id(supplied.stepID) ||
          typeof supplied.envelopeHex !== 'string'
        )
          fail('INVALID_INPUT');
        request(supplied.envelopeHex, '0'.repeat(64));
        data = {
          taskID: supplied.taskID,
          stepID: supplied.stepID,
          envelopeHex: supplied.envelopeHex,
        };
      } catch (error) {
        return Promise.reject(
          error instanceof DeliveryError ? error : new DeliveryError('INVALID_INPUT'),
        );
      }
      return serial(async () => {
        // Owned invocation-time primitive snapshot; no queued mutable input.
        const envelopeHex = data.envelopeHex;
        const txID = await rpc((s) => ports.checkSigned(envelopeHex, s), 'SIGNED_INVALID');
        if (!hex(txID, 64)) fail('SIGNED_INVALID');
        if (await load()) fail('ALREADY_STAGED');
        const r = await save(null, {
          version: 1,
          revision: 0,
          taskID: data.taskID,
          stepID: data.stepID,
          envelopeHex,
          txID,
          status: 'signed_durable',
          attempts: 0,
          stopSending: stopRequested,
          receiptProofHex: null,
          receipt: null,
        });
        return progress(r);
      });
    },
    inspect() {
      return serial(async () => {
        const r = await load();
        return r ? progress(r) : null;
      });
    },
    advance() {
      return serial(() => run(false));
    },
    retrySameTransaction() {
      return serial(() => run(true));
    },
    stopSending() {
      stopRequested = true;
      return serial(async () => {
        const r = await load();
        if (!r) fail('NOT_STAGED');
        return progress(r.stopSending ? r : await save(r, { ...r, stopSending: true }));
      }, true);
    },
  });
}
