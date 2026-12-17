/** Strict public task-record adapter. The actual JNI/POSIX host is still required. */
import { copyDeliveryRecord } from './transactionDelivery';
import type { DeliveryJournal, DeliveryRecord } from './transactionDelivery';

export interface NativeTaskJournalPort {
  load(journalID: string): Promise<unknown>;
  compareAndSwap(
    journalID: string,
    expectedRevision: number | null,
    payload: string,
  ): Promise<unknown>;
}
export interface DeliveryJournalIdentity {
  readonly journalID: string;
  readonly taskID: string;
  readonly stepID: string;
}
export type DeliveryJournalErrorCode =
  | 'INVALID_ID'
  | 'INVALID_RECORD'
  | 'CONFLICT'
  | 'REVISION_LIMIT'
  | 'UNAVAILABLE'
  | 'WRITE_UNKNOWN'
  | 'STOPPED'
  | 'QUEUE_FULL';
export class DeliveryJournalError extends Error {
  constructor(readonly code: DeliveryJournalErrorCode) {
    super(code);
    this.name = 'DeliveryJournalError';
  }
}

const payloadBudget = 140_000;
function fail(code: DeliveryJournalErrorCode): never {
  throw new DeliveryJournalError(code);
}
function data(value: unknown, keys: readonly string[]): Record<string, unknown> {
  try {
    if (typeof value !== 'object' || value === null) fail('INVALID_RECORD');
    const prototype: unknown = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) fail('INVALID_RECORD');
    const own = Reflect.ownKeys(value);
    if (own.length !== keys.length || own.some((k) => typeof k !== 'string' || !keys.includes(k)))
      fail('INVALID_RECORD');
    const result: Record<string, unknown> = Object.create(null);
    for (const key of keys) {
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !('value' in d)) fail('INVALID_RECORD');
      result[key] = d.value;
    }
    return result;
  } catch {
    fail('INVALID_RECORD');
  }
}
function identifier(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 96 &&
    /^[A-Za-z0-9]/.test(value) &&
    !/[^A-Za-z0-9._-]/.test(value)
  );
}
function revision(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0 && !Object.is(value, -0);
}
function ownedRecord(value: unknown, identity: DeliveryJournalIdentity): DeliveryRecord {
  try {
    const r = copyDeliveryRecord(value);
    if (!revision(r.revision) || r.taskID !== identity.taskID || r.stepID !== identity.stepID)
      fail('INVALID_RECORD');
    return r;
  } catch {
    fail('INVALID_RECORD');
  }
}
function encoded(r: DeliveryRecord): string {
  const payload = JSON.stringify(r);
  if (payload.length > payloadBudget || /[^\x20-\x7e]/.test(payload)) fail('INVALID_RECORD');
  return payload;
}
function loaded(value: unknown, identity: DeliveryJournalIdentity): DeliveryRecord | null {
  const packet = data(value, ['present', 'revision', 'payload', 'durable']);
  if (packet.durable !== false) fail('INVALID_RECORD');
  if (packet.present === false) {
    if (packet.revision !== null || packet.payload !== null) fail('INVALID_RECORD');
    return null;
  }
  if (
    packet.present !== true ||
    !revision(packet.revision) ||
    typeof packet.payload !== 'string' ||
    packet.payload.length === 0 ||
    packet.payload.length > payloadBudget ||
    /[^\x20-\x7e]/.test(packet.payload)
  )
    fail('INVALID_RECORD');
  let parsed: unknown;
  try {
    parsed = JSON.parse(packet.payload);
  } catch {
    fail('INVALID_RECORD');
  }
  const r = ownedRecord(parsed, identity);
  // This rejects duplicate keys, escapes, alternate number spellings,
  // reordered fields and trailing whitespace as well as revision drift.
  if (r.revision !== packet.revision || encoded(r) !== packet.payload) fail('INVALID_RECORD');
  return r;
}
function transition(previous: DeliveryRecord, next: DeliveryRecord): void {
  if (
    previous.envelopeHex !== next.envelopeHex ||
    previous.txID !== next.txID ||
    next.attempts < previous.attempts ||
    next.attempts > previous.attempts + 1 ||
    (previous.stopSending && (!next.stopSending || next.attempts !== previous.attempts))
  )
    fail('INVALID_RECORD');
  const terminal = previous.status.startsWith('finalized_');
  if (terminal) {
    if (
      next.status !== previous.status ||
      next.attempts !== previous.attempts ||
      next.receiptProofHex !== previous.receiptProofHex ||
      JSON.stringify(next.receipt) !== JSON.stringify(previous.receipt)
    )
      fail('INVALID_RECORD');
  } else if (next.attempts === previous.attempts + 1) {
    if (next.status !== 'broadcast_unknown') fail('INVALID_RECORD');
  } else if (
    (next.status === 'signed_durable' && previous.status !== 'signed_durable') ||
    (next.status === 'broadcast_unknown' && previous.status !== 'broadcast_unknown')
  )
    fail('INVALID_RECORD');
}

/** Internal trusted host only. No NativeModules lookup or AI tool registration. */
export function createDeliveryJournal(
  port: NativeTaskJournalPort,
  givenIdentity: DeliveryJournalIdentity,
): DeliveryJournal {
  let identity: DeliveryJournalIdentity;
  let methods: Record<string, unknown>;
  try {
    const i = data(givenIdentity, ['journalID', 'taskID', 'stepID']);
    if (
      typeof i.journalID !== 'string' ||
      i.journalID.length !== 32 ||
      /[^0-9a-f]/.test(i.journalID) ||
      i.journalID === '0'.repeat(32) ||
      !identifier(i.taskID) ||
      !identifier(i.stepID)
    )
      fail('INVALID_ID');
    identity = Object.freeze({ journalID: i.journalID, taskID: i.taskID, stepID: i.stepID });
    methods = data(port, ['load', 'compareAndSwap']);
    if (typeof methods.load !== 'function' || typeof methods.compareAndSwap !== 'function')
      fail('INVALID_ID');
  } catch {
    fail('INVALID_ID');
  }
  const nativeLoad = methods.load as NativeTaskJournalPort['load'];
  const nativeCAS = methods.compareAndSwap as NativeTaskJournalPort['compareAndSwap'];
  let stopped = false,
    queued = 0;
  let queue: Promise<unknown> = Promise.resolve();
  function serial<T>(action: () => Promise<T>): Promise<T> {
    if (stopped) return Promise.reject(new DeliveryJournalError('STOPPED'));
    if (queued >= 16) return Promise.reject(new DeliveryJournalError('QUEUE_FULL'));
    queued++;
    const result = queue
      .then(() => {
        if (stopped) fail('STOPPED');
        return action();
      })
      .finally(() => {
        queued--;
      });
    queue = result.catch(() => undefined);
    return result;
  }
  async function read(): Promise<DeliveryRecord | null> {
    let value: unknown;
    try {
      value = await nativeLoad.call(port, identity.journalID);
    } catch {
      fail('UNAVAILABLE');
    }
    return loaded(value, identity);
  }
  return Object.freeze({
    load() {
      return serial(read);
    },
    compareAndSwap(expectedRevision: number | null, next: DeliveryRecord) {
      let snapshot: DeliveryRecord, payload: string;
      try {
        if (expectedRevision !== null && !revision(expectedRevision)) fail('INVALID_RECORD');
        if (expectedRevision === Number.MAX_SAFE_INTEGER) fail('REVISION_LIMIT');
        snapshot = ownedRecord(next, identity);
        if (snapshot.revision !== (expectedRevision === null ? 0 : expectedRevision + 1))
          fail('INVALID_RECORD');
        payload = encoded(snapshot);
      } catch (error) {
        return Promise.reject(
          error instanceof DeliveryJournalError
            ? error
            : new DeliveryJournalError('INVALID_RECORD'),
        );
      }
      return serial(async () => {
        // Pre-read validates the stored task; the following real native CAS
        // must protect this read against concurrent updates by other hosts.
        const previous = await read();
        if ((previous?.revision ?? null) !== expectedRevision) fail('CONFLICT');
        if (previous) transition(previous, snapshot);
        else if (
          snapshot.status !== 'signed_durable' ||
          snapshot.attempts !== 0 ||
          snapshot.receipt !== null ||
          snapshot.receiptProofHex !== null
        )
          fail('INVALID_RECORD');
        try {
          const ack = data(
            await nativeCAS.call(port, identity.journalID, expectedRevision, payload),
            ['present', 'revision', 'payload', 'durable'],
          );
          if (
            ack.present !== true ||
            ack.durable !== true ||
            !revision(ack.revision) ||
            ack.revision !== snapshot.revision ||
            ack.payload !== payload
          )
            fail('WRITE_UNKNOWN');
        } catch {
          stopped = true;
          fail('WRITE_UNKNOWN');
        }
      });
    },
  });
}
