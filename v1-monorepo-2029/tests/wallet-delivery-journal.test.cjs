// New shared adapter checks only. The native port below is scripted: no actual
// Android fsync, JNI, authenticated state, signatures or funds are established.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {
  createDeliveryJournal,
  DeliveryJournalError,
} = require('../.build/shared/wallet-ui/src/deliveryJournal.js');
const {
  createTransactionDelivery,
  copyDeliveryRecord,
  DeliveryError,
} = require('../.build/shared/wallet-ui/src/transactionDelivery.js');
const fact = JSON.parse(
  fs.readFileSync('tests/vectors/transactions/account-proof-v0.1.json'),
).fixtures.find((f) => f.id === 'wide-transfer');
assert(fact);
const identity = () => ({
  journalID: '12'.repeat(16),
  taskID: 'PUBLIC_TEST_TASK',
  stepID: 'step-1',
});
const empty = () => ({ present: false, revision: null, payload: null, durable: false });
const record = (overrides = {}) => ({
  version: 1,
  revision: 0,
  taskID: 'PUBLIC_TEST_TASK',
  stepID: 'step-1',
  envelopeHex: fact.envelopeHex,
  txID: fact.candidateTxIDHex,
  status: 'signed_durable',
  attempts: 0,
  stopSending: false,
  receiptProofHex: null,
  receipt: null,
  ...overrides,
});
const network = {
  networkID: fact.fields.networkIDHex,
  genesisHash: fact.fields.genesisHashHex,
  chainIDLE: fact.fields.chainIDLEHex,
};
const receipt = (outcome = 'success') => ({
  ...network,
  txID: fact.candidateTxIDHex,
  blockHash: 'ab'.repeat(32),
  blockHeight: '100',
  outcome,
});
// Independent field order, not the candidate's serialization function.
const canonical = (r) =>
  JSON.stringify({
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
const packet = (r) => ({
  present: true,
  revision: r.revision,
  payload: canonical(r),
  durable: false,
});
const clone = (v) => structuredClone(v);
const defer = () => {
  let resolve;
  const promise = new Promise((r) => (resolve = r));
  return { promise, resolve };
};
async function refuses(p, code) {
  await assert.rejects(p, (e) => {
    assert(e instanceof DeliveryJournalError);
    assert.equal(e.code, code);
    assert.equal(e.message, code);
    assert.equal(e.cause, undefined);
    return true;
  });
}
function native(given = empty()) {
  let stored = clone(given),
    writes = 0;
  const events = [];
  const port = {
    async load(id) {
      assert.equal(id, '12'.repeat(16));
      events.push('load');
      return clone(stored);
    },
    async compareAndSwap(id, expected, payload) {
      assert.equal(id, '12'.repeat(16));
      assert.equal(
        expected,
        stored.present ? stored.revision : null,
        'scripted atomic revision comparison',
      );
      stored = {
        present: true,
        revision: expected === null ? 0 : expected + 1,
        payload,
        durable: false,
      };
      writes++;
      events.push(['cas', stored.revision, payload]);
      return { ...stored, durable: true };
    },
  };
  return {
    port,
    events,
    read: () => clone(stored),
    writes: () => writes,
    replace: (v) => (stored = clone(v)),
  };
}

test('public full record survives create/update/reopen with native counter binding and owned values', async () => {
  const n = native(),
    j = createDeliveryJournal(n.port, identity());
  assert.equal(await j.load(), null);
  const r = record();
  await j.compareAndSwap(null, r);
  assert.equal(n.read().payload, canonical(r));
  const r1 = record({ revision: 1, status: 'broadcast_unknown', attempts: 1 });
  await j.compareAndSwap(0, r1);
  const reopened = createDeliveryJournal(n.port, identity());
  const got = await reopened.load();
  assert.deepEqual(got, r1);
  assert(Object.isFrozen(got));
  n.replace(empty());
  assert.deepEqual(got, r1, 'returned data owns all primitive fields');
  assert.equal(n.writes(), 2);
});

test('identity/method validation refuses path-like or hidden fields without invoking getters', async (t) => {
  for (const [name, change] of [
    ['zero ID', { journalID: '0'.repeat(32) }],
    ['uppercase', { journalID: 'AB'.repeat(16) }],
    ['path', { journalID: '../' + '1'.repeat(29) }],
    ['newline', { journalID: '1'.repeat(31) + '\n' }],
    ['empty task', { taskID: '' }],
    ['foreign path', { stepID: '../step' }],
    ['unicode', { taskID: '钱包' }],
    ['unknown identity', { secret: 'PUBLIC_FORBIDDEN_FIELD' }],
  ])
    await t.test(name, () =>
      assert.throws(
        () => createDeliveryJournal(native().port, { ...identity(), ...change }),
        (e) => e instanceof DeliveryJournalError && e.code === 'INVALID_ID',
      ),
    );
  let reads = 0;
  const getter = identity();
  Object.defineProperty(getter, 'taskID', {
    get() {
      reads++;
      throw Error('PUBLIC');
    },
  });
  assert.throws(() => createDeliveryJournal(native().port, getter));
  assert.equal(reads, 0);
  const port = { compareAndSwap: async () => null };
  Object.defineProperty(port, 'load', {
    enumerable: true,
    get() {
      reads++;
      throw Error('PUBLIC');
    },
  });
  assert.throws(() => createDeliveryJournal(port, identity()));
  assert.equal(reads, 0);
});

test('bad native load packets refuse and never cause CAS', async (t) => {
  const positive = packet(record());
  const rows = [
    ['null', null],
    ['extra', { ...positive, approved: true }],
    ['absent with bytes', { ...empty(), payload: '{}' }],
    ['absent revision', { ...empty(), revision: 0 }],
    ['load durable ACK', { ...positive, durable: true }],
    ['negative', { ...positive, revision: -1 }],
    ['negative zero', { ...positive, revision: -0 }],
    ['unsafe', { ...positive, revision: Number.MAX_SAFE_INTEGER + 1 }],
    ['counter drift', { ...positive, revision: 1 }],
    ['non ASCII', { ...positive, payload: positive.payload + '\u00a0' }],
    ['budget', { ...positive, payload: 'x'.repeat(140001) }],
    ['prototype', Object.assign(Object.create({}), positive)],
    ['array', Object.values(positive)],
  ];
  for (const [name, value] of rows)
    await t.test(name, async () => {
      const n = native();
      n.port.load = async () => value;
      await refuses(createDeliveryJournal(n.port, identity()).load(), 'INVALID_RECORD');
      assert.equal(n.writes(), 0);
    });
  let reads = 0;
  const value = { ...positive };
  Object.defineProperty(value, 'payload', {
    get() {
      reads++;
      return positive.payload;
    },
  });
  const n = native();
  n.port.load = async () => value;
  await refuses(createDeliveryJournal(n.port, identity()).load(), 'INVALID_RECORD');
  assert.equal(reads, 0);
  n.port.load = async () => {
    throw Error('PUBLIC_NATIVE_ERROR_NOT_EXPOSED');
  };
  await refuses(createDeliveryJournal(n.port, identity()).load(), 'UNAVAILABLE');
});

test('noncanonical JSON and complete-schema failures cannot be restored', async (t) => {
  const good = canonical(record());
  const rows = [
    ['duplicate', good.replace('{', '{"revision":99,')],
    ['trailing whitespace', good + ' '],
    ['alternate number', good.replace('"revision":0', '"revision":0.0')],
    ['escaped field', good.replace('"version"', '"\\u0076ersion"')],
    ['reordered', JSON.stringify({ status: record().status, ...record() })],
    ['bad envelope', canonical(record({ envelopeHex: '00' }))],
    ['unknown field', good.replace('{', '{"permit":"PUBLIC_FORBIDDEN",')],
    ['wrong task', canonical(record({ taskID: 'other' }))],
    ['wrong step', canonical(record({ stepID: 'other' }))],
    ['nonterminal proof', canonical(record({ receiptProofHex: 'abcd' }))],
    [
      'wrong final network',
      canonical(
        record({
          status: 'finalized_success',
          receiptProofHex: 'abcd',
          receipt: { ...receipt(), genesisHash: '00'.repeat(32) },
        }),
      ),
    ],
  ];
  for (const [name, payload] of rows)
    await t.test(name, async () => {
      const n = native({ present: true, revision: 0, payload, durable: false });
      await refuses(createDeliveryJournal(n.port, identity()).load(), 'INVALID_RECORD');
      assert.equal(n.writes(), 0);
    });
  const large = record({
    status: 'finalized_success',
    receiptProofHex: 'ab'.repeat(65536),
    receipt: receipt(),
  });
  const n = native(packet(large));
  assert.deepEqual(await createDeliveryJournal(n.port, identity()).load(), large);
  const over = record({
    status: 'finalized_success',
    receiptProofHex: 'ab'.repeat(65537),
    receipt: receipt(),
  });
  n.replace(packet(over));
  await refuses(createDeliveryJournal(n.port, identity()).load(), 'INVALID_RECORD');
});

test('every malformed CAS acknowledgement stops current instance; reopen queries persisted original bytes', async (t) => {
  const mutations = [
    ['null', () => null],
    ['not durable', (a) => ({ ...a, durable: false })],
    ['missing', () => empty()],
    ['wrong counter', (a) => ({ ...a, revision: 1 })],
    ['wrong bytes', (a) => ({ ...a, payload: a.payload + ' ' })],
    ['extra', (a) => ({ ...a, approved: true })],
    ['unsafe counter', (a) => ({ ...a, revision: Number.MAX_SAFE_INTEGER + 1 })],
    [
      'throw',
      () => {
        throw Error('PUBLIC_NATIVE_UNKNOWN');
      },
    ],
  ];
  for (const [name, mutation] of mutations)
    await t.test(name, async () => {
      const n = native(),
        cas = n.port.compareAndSwap;
      n.port.compareAndSwap = async (...args) => mutation(await cas(...args));
      const j = createDeliveryJournal(n.port, identity());
      await refuses(j.compareAndSwap(null, record()), 'WRITE_UNKNOWN');
      await refuses(j.load(), 'STOPPED');
      await refuses(j.compareAndSwap(0, record({ revision: 1, stopSending: true })), 'STOPPED');
      assert.equal(n.writes(), 1);
      assert.deepEqual(await createDeliveryJournal(n.port, identity()).load(), record());
    });
});

test('CAS pre-read refuses cross-task clobber and guards stale/native revisions before writes', async () => {
  const other = record({ taskID: 'other' }),
    n = native(packet(other)),
    j = createDeliveryJournal(n.port, identity());
  await refuses(j.compareAndSwap(0, record({ revision: 1 })), 'INVALID_RECORD');
  assert.equal(n.writes(), 0);
  n.replace(packet(record()));
  await refuses(j.compareAndSwap(null, record()), 'CONFLICT');
  assert.equal(n.writes(), 0);
  await refuses(j.compareAndSwap(1, record({ revision: 2 })), 'CONFLICT');
  assert.equal(n.writes(), 0);
  await refuses(j.compareAndSwap(-0, record({ revision: 1 })), 'INVALID_RECORD');
  await refuses(
    j.compareAndSwap(Number.MAX_SAFE_INTEGER, record({ revision: 0 })),
    'REVISION_LIMIT',
  );
  n.replace(empty());
  await refuses(j.compareAndSwap(null, record({ revision: 1 })), 'INVALID_RECORD');
  await refuses(j.compareAndSwap(null, record({ status: 'accepted_local' })), 'INVALID_RECORD');
  assert.equal(n.writes(), 0);
});

test('published envelope/txID, attempts, cancellation and finalized evidence cannot regress', async (t) => {
  const previous = record({
    revision: 4,
    status: 'broadcast_unknown',
    attempts: 2,
    stopSending: true,
  });
  const changedEnvelope = JSON.parse(
    fs.readFileSync('tests/vectors/transactions/account-proof-v0.1.json'),
  ).fixtures.find((f) => f.id !== fact.id && f.envelopeHex);
  assert(changedEnvelope);
  assert.doesNotThrow(
    () => copyDeliveryRecord({ ...previous, envelopeHex: changedEnvelope.envelopeHex }),
    'other envelope is structurally valid before identity comparison',
  );
  for (const [name, change] of [
    ['txID', { txID: 'ff'.repeat(32) }],
    ['envelope', { envelopeHex: changedEnvelope.envelopeHex }],
    ['attempt rollback', { attempts: 1 }],
    ['attempt skip', { attempts: 0 }],
    ['uncancel', { stopSending: false }],
    ['status rollback', { status: 'signed_durable', attempts: 0 }],
    ['increment without send', { attempts: 3, status: 'accepted_local' }],
  ])
    await t.test(name, async () => {
      const n = native(packet(previous));
      await refuses(
        createDeliveryJournal(n.port, identity()).compareAndSwap(4, {
          ...previous,
          revision: 5,
          ...change,
        }),
        'INVALID_RECORD',
      );
      assert.equal(n.writes(), 0);
    });
  const terminal = record({
    revision: 5,
    status: 'finalized_success',
    attempts: 2,
    receiptProofHex: 'abcd',
    receipt: receipt(),
  });
  for (const [name, change] of [
    ['remove evidence', { status: 'accepted_local', receiptProofHex: null, receipt: null }],
    ['change proof', { receiptProofHex: 'ffff' }],
    ['change block', { receipt: { ...receipt(), blockHeight: '101' } }],
  ])
    await t.test(name, async () => {
      const n = native(packet(terminal));
      await refuses(
        createDeliveryJournal(n.port, identity()).compareAndSwap(5, {
          ...terminal,
          revision: 6,
          ...change,
        }),
        'INVALID_RECORD',
      );
      assert.equal(n.writes(), 0);
    });
  const n = native(packet(terminal));
  await createDeliveryJournal(n.port, identity()).compareAndSwap(5, {
    ...terminal,
    revision: 6,
    stopSending: true,
  });
  assert.equal(n.writes(), 1);
});

test('call-time snapshot, captured native methods and bounded queue hold across async suspension', async () => {
  const n = native(),
    gate = defer(),
    originalLoad = n.port.load;
  n.port.load = async (...args) => {
    await gate.promise;
    return originalLoad(...args);
  };
  const id = identity(),
    j = createDeliveryJournal(n.port, id),
    r = record();
  const writing = j.compareAndSwap(null, r);
  r.stopSending = true;
  r.taskID = 'changed';
  id.taskID = 'changed';
  id.journalID = 'ff'.repeat(16);
  n.port.load = async () => {
    throw Error('PUBLIC_REPLACED_METHOD');
  };
  n.port.compareAndSwap = async () => {
    throw Error('PUBLIC_REPLACED_METHOD');
  };
  const reads = Array.from({ length: 15 }, () => j.load());
  await refuses(j.load(), 'QUEUE_FULL');
  gate.resolve();
  await writing;
  for (const value of await Promise.all(reads)) assert.deepEqual(value, record());
  assert.equal(n.writes(), 1);
  assert.equal(n.read().payload, canonical(record()));
  const loaded = await j.load();
  assert.equal(loaded.stopSending, false);
});

test('external update after pre-read still fails real port CAS and poisons this instance', async () => {
  const n = native(packet(record())),
    original = n.port.compareAndSwap;
  n.port.compareAndSwap = async (...args) => {
    n.replace(packet(record({ revision: 1, stopSending: true })));
    return original(...args);
  };
  const j = createDeliveryJournal(n.port, identity());
  await refuses(
    j.compareAndSwap(0, record({ revision: 1, status: 'broadcast_unknown', attempts: 1 })),
    'WRITE_UNKNOWN',
  );
  assert.equal(n.writes(), 0);
  await refuses(j.load(), 'STOPPED');
  assert.equal((await createDeliveryJournal(n.port, identity()).load()).stopSending, true);
});

function ports(journal, events, lookup) {
  return {
    journal,
    async checkSigned(bytes) {
      assert.equal(bytes, fact.envelopeHex);
      events.push('script-signature');
      return fact.candidateTxIDHex;
    },
    async readNetwork() {
      return { ...network };
    },
    async checkSubmission() {
      events.push('policy');
    },
    async send() {
      events.push('send');
      return { kind: 'unknown' };
    },
    async lookup() {
      events.push('lookup');
      return lookup();
    },
    async verifyFinalized() {
      throw Error('UNUSED_SCRIPT_FINALITY');
    },
  };
}
test('existing executor uses the new adapter for signed staging, send intention and reopened same-ID query', async () => {
  const n = native(),
    events = [],
    j = createDeliveryJournal(n.port, identity());
  const first = createTransactionDelivery(ports(j, events, () => ({ kind: 'not_found' })));
  await first.stageSigned({
    taskID: identity().taskID,
    stepID: identity().stepID,
    envelopeHex: fact.envelopeHex,
  });
  assert.equal(n.read().payload, canonical(record()));
  assert.equal((await first.advance()).status, 'broadcast_unknown');
  assert.equal(n.read().revision, 1);
  assert.equal(events.filter((v) => v === 'send').length, 1);
  const second = createTransactionDelivery(
    ports(createDeliveryJournal(n.port, identity()), events, () => ({ kind: 'pending' })),
  );
  assert.equal((await second.advance()).status, 'accepted_local');
  assert.equal(n.read().revision, 2);
  await second.stopSending();
  assert.equal(n.read().revision, 3);
  assert.equal(events.filter((v) => v === 'send').length, 1);
  assert.equal(JSON.parse(n.read().payload).envelopeHex, fact.envelopeHex);
});

test('delivery never sends after a non-durable send-intention ACK; a reopened controller queries unchanged txID', async () => {
  const n = native(),
    cas = n.port.compareAndSwap,
    events = [];
  n.port.compareAndSwap = async (...args) => {
    const ack = await cas(...args);
    return ack.revision === 1 ? { ...ack, durable: false } : ack;
  };
  const first = createTransactionDelivery(
    ports(createDeliveryJournal(n.port, identity()), events, () => ({ kind: 'not_found' })),
  );
  await first.stageSigned({
    taskID: identity().taskID,
    stepID: identity().stepID,
    envelopeHex: fact.envelopeHex,
  });
  await assert.rejects(
    first.advance(),
    (e) => e instanceof DeliveryError && e.code === 'JOURNAL_WRITE_UNKNOWN',
  );
  assert.equal(events.filter((v) => v === 'send').length, 0);
  assert.equal(n.read().revision, 1);
  const recovered = createTransactionDelivery(
    ports(createDeliveryJournal(n.port, identity()), events, () => ({ kind: 'not_found' })),
  );
  assert.equal((await recovered.advance()).status, 'broadcast_unknown');
  assert.equal(events.filter((v) => v === 'send').length, 0);
  assert.equal(JSON.parse(n.read().payload).txID, fact.candidateTxIDHex);
});
