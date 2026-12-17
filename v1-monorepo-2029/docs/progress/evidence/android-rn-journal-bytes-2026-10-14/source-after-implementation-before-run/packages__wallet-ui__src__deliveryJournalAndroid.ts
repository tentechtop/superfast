/** Internal Android transport to the existing strict public-record adapter. */
import { NativeModules, Platform } from 'react-native';
import { createDeliveryJournal, DeliveryJournalError } from './deliveryJournal';
import type { DeliveryJournalIdentity, NativeTaskJournalPort } from './deliveryJournal';
import type { DeliveryJournal } from './transactionDelivery';

interface AndroidJournalModule {
  readonly protocolVersion: unknown;
  loadBytes(journalID: readonly number[]): Promise<unknown>;
  compareAndSwapBytes(
    journalID: readonly number[],
    expectedRevision: number | null,
    payload: readonly number[],
  ): Promise<unknown>;
}
const packetKeys = ['present', 'revision', 'payload', 'durable', 'errorCode'] as const;
type TransportFailure = 'UNAVAILABLE' | 'WRITE_UNKNOWN';
function fail(code: TransportFailure): never {
  throw new DeliveryJournalError(code);
}
function ownPacket(value: unknown, code: TransportFailure): Record<string, unknown> {
  try {
    if (typeof value !== 'object' || value === null) fail(code);
    const prototype: unknown = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) fail(code);
    const keys = Reflect.ownKeys(value);
    if (
      keys.length !== packetKeys.length ||
      keys.some(
        (key) =>
          typeof key !== 'string' || !packetKeys.includes(key as (typeof packetKeys)[number]),
      )
    )
      fail(code);
    const packet: Record<string, unknown> = Object.create(null);
    for (const key of packetKeys) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !('value' in descriptor)) fail(code);
      packet[key] = descriptor.value;
    }
    return packet;
  } catch {
    fail(code);
  }
}
function revision(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0 && !Object.is(value, -0);
}
function payload(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 140_000 &&
    !/[^\x20-\x7e]/.test(value)
  );
}
function ownedIDBytes(value: string, code: TransportFailure): readonly number[] {
  if (value.length !== 32 || !/^[0-9a-f]{32}$/.test(value) || value === '0'.repeat(32)) fail(code);
  const bytes: number[] = [];
  for (let offset = 0; offset < 32; offset += 2)
    bytes.push(parseInt(value.slice(offset, offset + 2), 16));
  return Object.freeze(bytes);
}
function ownedPayloadBytes(value: string): readonly number[] {
  if (!payload(value)) fail('WRITE_UNKNOWN');
  const bytes: number[] = [];
  for (let offset = 0; offset < value.length; offset++) bytes.push(value.charCodeAt(offset));
  return Object.freeze(bytes);
}
function loadPacket(value: unknown): unknown {
  const p = ownPacket(value, 'UNAVAILABLE');
  if (p.errorCode !== null || p.durable !== false) fail('UNAVAILABLE');
  if (p.present === false) {
    if (p.revision !== null || p.payload !== null) fail('UNAVAILABLE');
    return Object.freeze({ present: false, revision: null, payload: null, durable: false });
  }
  if (p.present !== true || !revision(p.revision) || !payload(p.payload)) fail('UNAVAILABLE');
  return Object.freeze({ present: true, revision: p.revision, payload: p.payload, durable: false });
}
function casPacket(value: unknown, expected: number | null, written: string): unknown {
  const p = ownPacket(value, 'WRITE_UNKNOWN');
  const next = expected === null ? 0 : expected + 1;
  if (
    p.errorCode !== null ||
    p.present !== true ||
    p.durable !== true ||
    !revision(p.revision) ||
    p.revision !== next ||
    p.payload !== written
  )
    fail('WRITE_UNKNOWN');
  return Object.freeze({ present: true, revision: p.revision, payload: written, durable: true });
}

/**
 * Construct only in the trusted wallet host. No caller-supplied native port,
 * arbitrary path, signer, network client or AI tool is accepted or registered.
 * The module is the trusted RN runtime capability; packet data is untrusted.
 * Shared DeliveryRecord validation remains authoritative for this adapter.
 */
export function createAndroidDeliveryJournal(identity: DeliveryJournalIdentity): DeliveryJournal {
  let native: AndroidJournalModule;
  let nativeLoad: AndroidJournalModule['loadBytes'];
  let nativeCAS: AndroidJournalModule['compareAndSwapBytes'];
  try {
    if (Platform.OS !== 'android') fail('UNAVAILABLE');
    // NativeModules may be a host proxy/lazy getter. Resolve once, then capture
    // the trusted bridge methods and their receiver before any asynchronous work.
    native = NativeModules.SuperfastTaskJournal as AndroidJournalModule;
    if (!native || native.protocolVersion !== 2) fail('UNAVAILABLE');
    nativeLoad = native.loadBytes;
    nativeCAS = native.compareAndSwapBytes;
    if (typeof nativeLoad !== 'function' || typeof nativeCAS !== 'function') fail('UNAVAILABLE');
  } catch {
    fail('UNAVAILABLE');
  }
  const port: NativeTaskJournalPort = Object.freeze({
    async load(journalID: string) {
      try {
        const bytes = ownedIDBytes(journalID, 'UNAVAILABLE');
        return loadPacket(await nativeLoad.call(native, bytes));
      } catch {
        fail('UNAVAILABLE');
      }
    },
    async compareAndSwap(journalID: string, expectedRevision: number | null, written: string) {
      try {
        const idBytes = ownedIDBytes(journalID, 'WRITE_UNKNOWN');
        const payloadBytes = ownedPayloadBytes(written);
        return casPacket(
          await nativeCAS.call(native, idBytes, expectedRevision, payloadBytes),
          expectedRevision,
          written,
        );
      } catch {
        // The existing strict adapter stops after every failed/incomplete CAS.
        // Even a bridge exception must not imply that a write did not happen.
        fail('WRITE_UNKNOWN');
      }
    },
  });
  return createDeliveryJournal(port, identity);
}
