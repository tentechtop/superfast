// Public transport/journal behavior only. These scripted ports do not verify a
// real signature, network identity, finality proof, or Android durability.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const delivery = require(
  process.env.SUPERFAST_TRANSACTION_DELIVERY_MODULE ||
    '../.build/shared/wallet-ui/src/transactionDelivery.js',
);
const publicFacts = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'vectors/transactions/account-proof-v0.1.json'), 'utf8'),
);
const fixture = publicFacts.fixtures.find((f) => f.id === 'wide-transfer');
assert.ok(fixture, 'existing public signed fixture');
const network = {
  networkID: fixture.fields.networkIDHex,
  genesisHash: fixture.fields.genesisHashHex,
  chainIDLE: fixture.fields.chainIDLEHex,
};
const signedInput = () => ({
  taskID: 'PUBLIC_TEST_TASK',
  stepID: 'step-1',
  envelopeHex: fixture.envelopeHex,
});
const request = () => ({
  ...network,
  txID: fixture.candidateTxIDHex,
  envelopeHex: fixture.envelopeHex,
});
const finalReceipt = (outcome = 'success') => ({
  ...network,
  txID: fixture.candidateTxIDHex,
  blockHash: 'ab'.repeat(32),
  blockHeight: '100',
  outcome,
});
const clone = (value) => (value === null ? null : JSON.parse(JSON.stringify(value)));
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};
async function refuses(action, code) {
  await assert.rejects(action, (error) => {
    assert.ok(error instanceof delivery.DeliveryError);
    assert.equal(error.name, 'DeliveryError');
    assert.equal(error.code, code);
    assert.equal(error.message, code);
    assert.equal(error.cause, undefined);
    return true;
  });
}

function memoryJournal(events = []) {
  let stored = null;
  const journal = {
    async load() {
      events.push(['load']);
      return clone(stored);
    },
    async compareAndSwap(expected, next) {
      const current = stored === null ? null : stored.revision;
      if (current !== expected) throw new Error('PUBLIC_TEST_CAS_CONFLICT');
      stored = clone(next);
      events.push(['durable', next.status, next.revision, next.attempts]);
    },
  };
  return {
    journal,
    read: () => clone(stored),
    replace: (value) => {
      stored = clone(value);
    },
  };
}

function harness(overrides = {}, shared = null) {
  const events = [];
  const memory = shared || memoryJournal(events);
  const ports = {
    journal: memory.journal,
    async checkSigned(envelopeHex, signal) {
      assert.equal(envelopeHex, fixture.envelopeHex);
      assert.ok(signal instanceof AbortSignal);
      events.push(['check-signed']);
      return fixture.candidateTxIDHex;
    },
    async readNetwork(signal) {
      assert.ok(signal instanceof AbortSignal);
      events.push(['network']);
      return { ...network };
    },
    async checkSubmission(given, signal) {
      assert.deepEqual(given, request());
      assert.ok(Object.isFrozen(given));
      assert.ok(signal instanceof AbortSignal);
      events.push(['policy']);
    },
    async send(given, signal) {
      assert.deepEqual(given, request());
      assert.ok(Object.isFrozen(given));
      assert.ok(signal instanceof AbortSignal);
      events.push(['send', given.envelopeHex, given.txID]);
      return { kind: 'unknown' };
    },
    async lookup(given, signal) {
      assert.deepEqual(given, request());
      assert.ok(Object.isFrozen(given));
      assert.ok(signal instanceof AbortSignal);
      events.push(['lookup', given.txID]);
      return { kind: 'not_found' };
    },
    async verifyFinalized(given, proofHex, signal) {
      assert.deepEqual(given, request());
      assert.equal(proofHex, 'abcd');
      assert.ok(signal instanceof AbortSignal);
      events.push(['verify-finalized', proofHex]);
      return finalReceipt();
    },
    ...overrides,
  };
  return { events, memory, ports, controller: delivery.createTransactionDelivery(ports) };
}

test('staging and send intention become journal records before the first network send; ACK is not finality', async () => {
  const h = harness();
  h.ports.send = async (given) => {
    assert.deepEqual(given, request());
    const persisted = h.memory.read();
    assert.equal(persisted.status, 'broadcast_unknown');
    assert.equal(persisted.attempts, 1);
    assert.equal(persisted.envelopeHex, fixture.envelopeHex);
    assert.equal(persisted.txID, fixture.candidateTxIDHex);
    h.events.push(['send']);
    return { kind: 'accepted' };
  };
  const staged = await h.controller.stageSigned(signedInput());
  assert.equal(staged.status, 'signed_durable');
  assert.equal(staged.attempts, 0);
  assert.equal(
    h.events.some((e) => e[0] === 'send'),
    false,
  );
  const ack = await h.controller.advance();
  assert.equal(ack.status, 'accepted_local');
  assert.equal(ack.receipt, null);
  assert.ok(
    h.events.findIndex((e) => e[0] === 'durable' && e[1] === 'signed_durable') <
      h.events.findIndex((e) => e[0] === 'send'),
  );
  assert.ok(
    h.events.findIndex((e) => e[0] === 'durable' && e[1] === 'broadcast_unknown') <
      h.events.findIndex((e) => e[0] === 'send'),
  );
  assert.ok(
    h.events.findIndex((e) => e[0] === 'lookup') < h.events.findIndex((e) => e[0] === 'send'),
  );
});

test('stage journal failure stops the controller and sends nothing', async () => {
  const h = harness();
  h.ports.journal.compareAndSwap = async () => {
    throw new Error('PUBLIC_TEST_WRITE_BODY');
  };
  await refuses(() => h.controller.stageSigned(signedInput()), 'JOURNAL_WRITE_UNKNOWN');
  assert.equal(h.memory.read(), null);
  assert.equal(
    h.events.some((e) => e[0] === 'send'),
    false,
  );
  await refuses(() => h.controller.advance(), 'CONTROLLER_STOPPED');
});

test('send-intention journal failure, including persisted-but-rejected writes, sends nothing and needs reopen', async (t) => {
  for (const persistedBeforeRejection of [false, true])
    await t.test(String(persistedBeforeRejection), async () => {
      const h = harness();
      await h.controller.stageSigned(signedInput());
      const originalCAS = h.ports.journal.compareAndSwap;
      h.ports.journal.compareAndSwap = async (revision, next) => {
        if (persistedBeforeRejection) await originalCAS(revision, next);
        throw new Error('PUBLIC_TEST_UNCERTAIN_WRITE');
      };
      await refuses(() => h.controller.advance(), 'JOURNAL_WRITE_UNKNOWN');
      assert.equal(
        h.events.some((e) => e[0] === 'send'),
        false,
      );
      await refuses(() => h.controller.inspect(), 'CONTROLLER_STOPPED');
      h.ports.journal.compareAndSwap = originalCAS;
      const reopened = harness({}, h.memory);
      const observed = await reopened.controller.inspect();
      assert.equal(
        observed.status,
        persistedBeforeRejection ? 'broadcast_unknown' : 'signed_durable',
      );
      assert.equal(observed.attempts, persistedBeforeRejection ? 1 : 0);
    });
});

test('ACK journal failure does not erase the already sent transaction; recovery queries without implicit resend', async () => {
  const h = harness({ send: async () => ({ kind: 'accepted' }) });
  await h.controller.stageSigned(signedInput());
  const originalCAS = h.ports.journal.compareAndSwap;
  let sends = 0;
  h.ports.send = async () => {
    sends++;
    return { kind: 'accepted' };
  };
  h.ports.journal.compareAndSwap = async (revision, next) => {
    if (next.status === 'accepted_local') throw new Error('PUBLIC_TEST_ACK_WRITE');
    await originalCAS(revision, next);
  };
  await refuses(() => h.controller.advance(), 'JOURNAL_WRITE_UNKNOWN');
  assert.equal(sends, 1);
  assert.equal(h.memory.read().status, 'broadcast_unknown');
  h.ports.journal.compareAndSwap = originalCAS;
  const reopened = harness({}, h.memory);
  assert.equal((await reopened.controller.advance()).status, 'broadcast_unknown');
  assert.equal(reopened.events.filter((e) => e[0] === 'lookup').length, 1);
  assert.equal(
    reopened.events.some((e) => e[0] === 'send'),
    false,
  );
});

function openHostFileJournal(file) {
  let closed = false;
  function read() {
    if (closed) throw new Error('PUBLIC_TEST_JOURNAL_CLOSED');
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  }
  return {
    journal: {
      async load() {
        return read();
      },
      async compareAndSwap(expected, next) {
        const current = read();
        if ((current === null ? null : current.revision) !== expected)
          throw new Error('PUBLIC_TEST_HOST_CAS_CONFLICT');
        const temporary = file + '.pending';
        const fd = fs.openSync(temporary, 'wx', 0o600);
        try {
          fs.writeFileSync(fd, JSON.stringify(next));
          fs.fsyncSync(fd);
        } finally {
          fs.closeSync(fd);
        }
        fs.renameSync(temporary, file);
      },
    },
    read,
    close() {
      closed = true;
    },
  };
}

test('a real host file journal closes and reopens with exact bytes/txID; this is not Android power-loss durability', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'superfast-delivery-public-'));
  t.after(() => {
    const actual = path.resolve(dir),
      intended = path.resolve(os.tmpdir()) + path.sep;
    assert.ok(
      actual.startsWith(intended) && path.basename(actual).startsWith('superfast-delivery-public-'),
    );
    fs.rmSync(actual, { recursive: true });
  });
  const file = path.join(dir, 'public-journal.json');
  const firstHost = openHostFileJournal(file);
  const first = harness({
    journal: firstHost.journal,
    send: async () => {
      throw new Error('PUBLIC_TEST_NETWORK_UNCERTAIN');
    },
  });
  await first.controller.stageSigned(signedInput());
  assert.equal((await first.controller.advance()).status, 'broadcast_unknown');
  firstHost.close();
  const secondHost = openHostFileJournal(file);
  const second = harness({ journal: secondHost.journal });
  const recovered = await second.controller.advance();
  assert.equal(recovered.status, 'broadcast_unknown');
  assert.equal(recovered.txID, fixture.candidateTxIDHex);
  assert.equal(recovered.attempts, 1);
  assert.equal(second.events.filter((e) => e[0] === 'lookup').length, 1);
  assert.equal(
    second.events.some((e) => e[0] === 'send'),
    false,
  );
  const stored = secondHost.read();
  assert.equal(stored.envelopeHex, fixture.envelopeHex);
  assert.equal(stored.txID, fixture.candidateTxIDHex);
  await second.controller.retrySameTransaction();
  assert.equal(secondHost.read().attempts, 2);
  assert.equal(secondHost.read().envelopeHex, fixture.envelopeHex);
  assert.ok(
    second.events.findIndex((e) => e[0] === 'lookup') <
      second.events.findIndex((e) => e[0] === 'send'),
  );
  secondHost.close();
});

test('unknown and not_found never create a replacement transaction; retries preserve bytes and stop after three sends', async () => {
  const h = harness();
  await h.controller.stageSigned(signedInput());
  assert.equal((await h.controller.advance()).attempts, 1);
  assert.equal((await h.controller.advance()).attempts, 1);
  assert.equal((await h.controller.retrySameTransaction()).attempts, 2);
  assert.equal((await h.controller.retrySameTransaction()).attempts, 3);
  assert.equal((await h.controller.retrySameTransaction()).attempts, 3);
  const sends = h.events.filter((e) => e[0] === 'send');
  assert.equal(sends.length, 3);
  for (const send of sends)
    assert.deepEqual(send.slice(1), [fixture.envelopeHex, fixture.candidateTxIDHex]);
  assert.equal(h.memory.read().envelopeHex, fixture.envelopeHex);
  assert.equal(h.memory.read().txID, fixture.candidateTxIDHex);
  assert.equal(h.memory.read().receipt, null);
});

test('wrong network before lookup, before submission, or while send-intention CAS waits never sends', async (t) => {
  await t.test('before-lookup', async () => {
    const h = harness({ readNetwork: async () => ({ ...network, genesisHash: 'fe'.repeat(32) }) });
    await h.controller.stageSigned(signedInput());
    await refuses(() => h.controller.advance(), 'WRONG_NETWORK');
    assert.equal(
      h.events.some((e) => e[0] === 'lookup' || e[0] === 'send'),
      false,
    );
    assert.equal(h.memory.read().attempts, 0);
  });
  await t.test('second-network-check', async () => {
    let calls = 0;
    const h = harness({
      readNetwork: async () =>
        ++calls === 1 ? { ...network } : { ...network, chainIDLE: 'ef'.repeat(32) },
    });
    await h.controller.stageSigned(signedInput());
    await refuses(() => h.controller.advance(), 'WRONG_NETWORK');
    assert.equal(
      h.events.some((e) => e[0] === 'send'),
      false,
    );
    assert.equal(h.memory.read().attempts, 0);
  });
  await t.test('network-changed-during-cas', async () => {
    let actualNetwork = { ...network };
    const entered = deferred(),
      released = deferred();
    const h = harness({ readNetwork: async () => ({ ...actualNetwork }) });
    await h.controller.stageSigned(signedInput());
    const oldCAS = h.ports.journal.compareAndSwap;
    h.ports.journal.compareAndSwap = async (revision, next) => {
      entered.resolve();
      await released.promise;
      await oldCAS(revision, next);
    };
    const pending = h.controller.advance();
    await entered.promise;
    actualNetwork = { ...network, networkID: 'ff'.repeat(32) };
    released.resolve();
    await refuses(() => pending, 'WRONG_NETWORK');
    assert.equal(
      h.events.some((e) => e[0] === 'send'),
      false,
    );
    assert.equal(h.memory.read().status, 'broadcast_unknown');
    assert.equal(h.memory.read().attempts, 1);
  });
});

test('current submission policy refuses fixed errors without consuming a send attempt', async () => {
  const h = harness({
    checkSubmission: async () => {
      throw new Error('PUBLIC_TEST_POLICY_BODY');
    },
  });
  await h.controller.stageSigned(signedInput());
  await refuses(() => h.controller.advance(), 'SUBMISSION_REFUSED');
  assert.equal(h.memory.read().status, 'signed_durable');
  assert.equal(h.memory.read().attempts, 0);
  assert.equal(
    h.events.some((e) => e[0] === 'send'),
    false,
  );
});

test('final success and failure require the independent scripted receipt adapter and survive a verified restart', async (t) => {
  for (const outcome of ['success', 'failure'])
    await t.test(outcome, async () => {
      let verificationCalls = 0;
      const h = harness({
        lookup: async () => ({ kind: 'finalized', proofHex: 'abcd' }),
        verifyFinalized: async () => {
          verificationCalls++;
          return finalReceipt(outcome);
        },
      });
      await h.controller.stageSigned(signedInput());
      const result = await h.controller.advance();
      assert.equal(result.status, 'finalized_' + outcome);
      assert.deepEqual(result.receipt, finalReceipt(outcome));
      assert.equal(
        h.events.some((e) => e[0] === 'send'),
        false,
      );
      assert.equal(h.memory.read().receiptProofHex, 'abcd');
      const persistedBeforeRestart = h.memory.read();
      const restarted = harness(
        {
          verifyFinalized: async () => {
            verificationCalls++;
            return finalReceipt(outcome);
          },
        },
        h.memory,
      );
      assert.deepEqual(await restarted.controller.inspect(), result);
      assert.equal(verificationCalls, 2);
      assert.deepEqual(h.memory.read(), persistedBeforeRestart);
      assert.equal(
        restarted.events.some((e) => e[0] === 'lookup' || e[0] === 'send'),
        false,
      );
      assert.ok(Object.isFrozen(result) && Object.isFrozen(result.receipt));
    });
});

test('fake, mismatched, malformed and privately throwing final receipt adapters cannot mark a task final', async (t) => {
  const variants = [
    ['boolean', () => true],
    ['txid', () => ({ ...finalReceipt(), txID: 'fe'.repeat(32) })],
    ['network', () => ({ ...finalReceipt(), networkID: 'fe'.repeat(32) })],
    ['height-lf', () => ({ ...finalReceipt(), blockHeight: '100\n' })],
    ['block-lf', () => ({ ...finalReceipt(), blockHash: 'a'.repeat(63) + '\n' })],
    ['extra-approved', () => ({ ...finalReceipt(), approved: true })],
    [
      'throw',
      () => {
        throw new Error('PUBLIC_TEST_RECEIPT_PROVIDER_BODY');
      },
    ],
    [
      'proxy-trap',
      () =>
        new Proxy(finalReceipt(), {
          getOwnPropertyDescriptor() {
            throw new Error('PUBLIC_TEST_REFLECTION_BODY');
          },
        }),
    ],
  ];
  for (const [id, produce] of variants)
    await t.test(id, async () => {
      const h = harness({
        lookup: async () => ({ kind: 'finalized', proofHex: 'abcd' }),
        verifyFinalized: async () => produce(),
      });
      await h.controller.stageSigned(signedInput());
      const before = h.memory.read();
      await refuses(() => h.controller.advance(), 'RECEIPT_INVALID');
      assert.deepEqual(h.memory.read(), before);
      assert.equal(
        h.events.some((e) => e[0] === 'send'),
        false,
      );
    });
});

test('terminal journal facts are reverified and cannot silently replace the saved receipt', async () => {
  const h = harness({ lookup: async () => ({ kind: 'finalized', proofHex: 'abcd' }) });
  await h.controller.stageSigned(signedInput());
  await h.controller.advance();
  const before = h.memory.read();
  const restarted = harness(
    { verifyFinalized: async () => ({ ...finalReceipt(), blockHash: 'cd'.repeat(32) }) },
    h.memory,
  );
  await refuses(() => restarted.controller.inspect(), 'RECEIPT_INVALID');
  assert.deepEqual(h.memory.read(), before);
});

test('stop requested during policy wait gates CAS/send immediately, then persists; querying remains allowed', async () => {
  const entered = deferred(),
    released = deferred();
  const h = harness({
    checkSubmission: async () => {
      entered.resolve();
      await released.promise;
    },
  });
  await h.controller.stageSigned(signedInput());
  const pending = h.controller.advance();
  await entered.promise;
  const stopping = h.controller.stopSending();
  released.resolve();
  const first = await pending;
  await stopping;
  assert.equal(first.attempts, 0);
  assert.equal(h.memory.read().stopSending, true);
  assert.equal(
    h.events.some((e) => e[0] === 'send'),
    false,
  );
  h.ports.lookup = async () => ({ kind: 'finalized', proofHex: 'abcd' });
  const finalized = await h.controller.advance();
  assert.equal(finalized.status, 'finalized_success');
  assert.equal(finalized.stopSending, true);
});

test('stop requested while send-intention CAS waits prevents sending without pretending the attempt was never recorded', async () => {
  const entered = deferred(),
    released = deferred();
  const h = harness();
  await h.controller.stageSigned(signedInput());
  const oldCAS = h.ports.journal.compareAndSwap;
  h.ports.journal.compareAndSwap = async (revision, next) => {
    if (next.status === 'broadcast_unknown' && !next.stopSending) {
      entered.resolve();
      await released.promise;
    }
    await oldCAS(revision, next);
  };
  const pending = h.controller.advance();
  await entered.promise;
  const stopping = h.controller.stopSending();
  released.resolve();
  assert.equal((await pending).attempts, 1);
  await stopping;
  assert.equal(h.memory.read().attempts, 1);
  assert.equal(h.memory.read().stopSending, true);
  assert.equal(
    h.events.some((e) => e[0] === 'send'),
    false,
  );
});

test('stop during an already started send does not claim chain cancellation or drop its ACK', async () => {
  const entered = deferred(),
    released = deferred();
  let sends = 0;
  const h = harness({
    send: async () => {
      sends++;
      entered.resolve();
      await released.promise;
      return { kind: 'accepted' };
    },
  });
  await h.controller.stageSigned(signedInput());
  const pending = h.controller.advance();
  await entered.promise;
  const stopping = h.controller.stopSending();
  released.resolve();
  assert.equal((await pending).status, 'accepted_local');
  await stopping;
  assert.equal(sends, 1);
  assert.equal(h.memory.read().stopSending, true);
  assert.equal(h.memory.read().receipt, null);
  assert.equal((await h.controller.retrySameTransaction()).attempts, 1);
  assert.equal(sends, 1);
});

test('two controllers preparing the same send revision race through CAS and only one sends', async () => {
  const memory = memoryJournal();
  const entered = deferred();
  let lookups = 0,
    sends = 0;
  const sharedPorts = {
    lookup: async () => {
      if (++lookups === 2) entered.resolve();
      await entered.promise;
      return { kind: 'not_found' };
    },
    send: async () => {
      sends++;
      return { kind: 'unknown' };
    },
  };
  const a = harness(sharedPorts, memory),
    b = harness(sharedPorts, memory);
  await a.controller.stageSigned(signedInput());
  const results = await Promise.allSettled([a.controller.advance(), b.controller.advance()]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  const loser = results.find((r) => r.status === 'rejected');
  assert.ok(loser.reason instanceof delivery.DeliveryError);
  assert.equal(loser.reason.code, 'JOURNAL_WRITE_UNKNOWN');
  assert.equal(sends, 1);
  assert.equal(memory.read().attempts, 1);
  assert.equal(memory.read().revision, 1);
});

test('sixteen ordinary queued operations apply backpressure while one stop request still fits its reserve', async () => {
  const entered = deferred(),
    released = deferred();
  const h = harness({
    lookup: async () => {
      entered.resolve();
      await released.promise;
      return { kind: 'not_found' };
    },
  });
  await h.controller.stageSigned(signedInput());
  const running = h.controller.advance();
  await entered.promise;
  const waiting = Array.from({ length: 15 }, () => h.controller.inspect());
  await refuses(() => h.controller.inspect(), 'QUEUE_FULL');
  const stopping = h.controller.stopSending();
  released.resolve();
  assert.equal((await running).attempts, 0);
  await Promise.all(waiting);
  assert.equal((await stopping).stopSending, true);
  assert.equal(h.memory.read().stopSending, true);
  assert.equal(
    h.events.some((e) => e[0] === 'send'),
    false,
  );
});

test('stage owns invocation-time strings even when the caller mutates the original object before its queued work runs', async () => {
  const h = harness();
  const input = signedInput();
  const pending = h.controller.stageSigned(input);
  input.taskID = 'CHANGED_PUBLIC_TASK';
  input.stepID = 'changed-step';
  input.envelopeHex = '00'.repeat(398);
  const staged = await pending;
  assert.equal(staged.taskID, 'PUBLIC_TEST_TASK');
  assert.equal(staged.stepID, 'step-1');
  assert.equal(staged.txID, fixture.candidateTxIDHex);
  assert.equal(h.memory.read().envelopeHex, fixture.envelopeHex);
  assert.equal(h.memory.read().taskID, 'PUBLIC_TEST_TASK');
});

test('lookup and ACK malformed shapes never manufacture a result; reflection failures use fixed codes', async (t) => {
  for (const [id, observation] of [
    ['lookup-boolean', true],
    ['lookup-extra', { kind: 'not_found', approved: true }],
    ['lookup-finalized-no-proof', { kind: 'finalized' }],
    ['lookup-proof-lf', { kind: 'finalized', proofHex: 'a\n' }],
    [
      'lookup-descriptor-trap',
      new Proxy(
        { kind: 'not_found' },
        {
          getOwnPropertyDescriptor() {
            throw new Error('PUBLIC_TEST_LOOKUP_TRAP');
          },
        },
      ),
    ],
  ])
    await t.test(id, async () => {
      const h = harness({ lookup: async () => observation });
      await h.controller.stageSigned(signedInput());
      const before = h.memory.read();
      await refuses(() => h.controller.advance(), 'RESPONSE_INVALID');
      assert.deepEqual(h.memory.read(), before);
    });
  await t.test('ACK-finalized-is-not-accepted', async () => {
    const h = harness({ send: async () => ({ kind: 'finalized' }) });
    await h.controller.stageSigned(signedInput());
    await refuses(() => h.controller.advance(), 'RESPONSE_INVALID');
    assert.equal(h.memory.read().status, 'broadcast_unknown');
    assert.equal(h.memory.read().receipt, null);
  });
});

test('strict bad journal records reject before network work and retain fixed public errors', async (t) => {
  const staged = harness();
  await staged.controller.stageSigned(signedInput());
  const base = staged.memory.read();
  let getterReads = 0;
  const accessor = { ...base };
  Object.defineProperty(accessor, 'taskID', {
    get() {
      getterReads++;
      return 'PUBLIC_TEST_TASK';
    },
    enumerable: true,
  });
  const variants = [
    ['extra', { ...base, approved: true }, 'INVALID_RECORD'],
    ['symbol', { ...base, [Symbol('PUBLIC_TEST')]: true }, 'INVALID_RECORD'],
    ['prototype', Object.assign(Object.create({ approved: true }), base), 'INVALID_RECORD'],
    ['accessor', accessor, 'INVALID_RECORD'],
    ['version', { ...base, version: 2 }, 'INVALID_RECORD'],
    ['negative-revision', { ...base, revision: -1 }, 'INVALID_RECORD'],
    ['unsafe-revision', { ...base, revision: Number.MAX_SAFE_INTEGER + 1 }, 'INVALID_RECORD'],
    ['task-lf', { ...base, taskID: 'PUBLIC_TEST_TASK\n' }, 'INVALID_RECORD'],
    ['step-cr', { ...base, stepID: 'step-1\r' }, 'INVALID_RECORD'],
    ['txid-lf', { ...base, txID: 'a'.repeat(63) + '\n' }, 'INVALID_RECORD'],
    ['attempts-four', { ...base, attempts: 4 }, 'INVALID_RECORD'],
    ['durable-has-attempt', { ...base, attempts: 1 }, 'INVALID_RECORD'],
    ['unknown-zero-attempts', { ...base, status: 'broadcast_unknown' }, 'INVALID_RECORD'],
    ['stop-string', { ...base, stopSending: 'true' }, 'INVALID_RECORD'],
    ['nonterminal-has-receipt', { ...base, receipt: finalReceipt() }, 'INVALID_RECORD'],
    [
      'final-no-proof',
      { ...base, status: 'finalized_success', receipt: finalReceipt() },
      'INVALID_RECORD',
    ],
    ['wrong-envelope', { ...base, envelopeHex: '00'.repeat(398) }, 'SIGNED_INVALID'],
    [
      'descriptor-trap',
      new Proxy(base, {
        getOwnPropertyDescriptor() {
          throw new Error('PUBLIC_TEST_JOURNAL_TRAP');
        },
      }),
      'INVALID_RECORD',
    ],
  ];
  for (const [id, value, code] of variants)
    await t.test(id, async () => {
      const h = harness({
        journal: {
          load: async () => value,
          compareAndSwap: async () => assert.fail('invalid-record write'),
        },
      });
      await refuses(() => h.controller.inspect(), code);
      assert.equal(
        h.events.some((e) => ['send', 'lookup', 'network'].includes(e[0])),
        false,
      );
    });
  assert.equal(getterReads, 0);
});

test('invalid stage host input and independent signature checks have no journal/network side effects', async (t) => {
  for (const value of [
    { ...signedInput(), taskID: 'task\n' },
    { ...signedInput(), approved: true },
  ])
    await t.test('shape', async () => {
      const h = harness();
      await refuses(() => h.controller.stageSigned(value), 'INVALID_INPUT');
      assert.equal(h.memory.read(), null);
      assert.equal(h.events.length, 0);
    });
  await t.test('signature-provider-private-error', async () => {
    const h = harness({
      checkSigned: async () => {
        throw new Error('PUBLIC_TEST_SIGNED_PROVIDER_BODY');
      },
    });
    await refuses(() => h.controller.stageSigned(signedInput()), 'SIGNED_INVALID');
    assert.equal(h.memory.read(), null);
    assert.equal(
      h.events.some((e) => e[0] === 'send'),
      false,
    );
  });
  await t.test('restored-ID-changed', async () => {
    const h = harness();
    await h.controller.stageSigned(signedInput());
    h.ports.checkSigned = async () => 'fe'.repeat(32);
    await refuses(() => h.controller.inspect(), 'SIGNED_INVALID');
    assert.equal(h.memory.read().txID, fixture.candidateTxIDHex);
  });
});

test('load failures and revision exhaustion cannot send or overwrite a staged transaction', async (t) => {
  await t.test('load', async () => {
    const h = harness({
      journal: {
        load: async () => {
          throw new Error('PUBLIC_TEST_LOAD_BODY');
        },
        compareAndSwap: async () => assert.fail('load failure write'),
      },
    });
    await refuses(() => h.controller.inspect(), 'JOURNAL_UNAVAILABLE');
    assert.equal(h.events.length, 0);
  });
  await t.test('revision', async () => {
    const h = harness();
    await h.controller.stageSigned(signedInput());
    h.memory.replace({ ...h.memory.read(), revision: Number.MAX_SAFE_INTEGER });
    const before = h.memory.read();
    await refuses(() => h.controller.advance(), 'REVISION_LIMIT');
    assert.deepEqual(h.memory.read(), before);
    assert.equal(
      h.events.some((e) => e[0] === 'send'),
      false,
    );
  });
});
