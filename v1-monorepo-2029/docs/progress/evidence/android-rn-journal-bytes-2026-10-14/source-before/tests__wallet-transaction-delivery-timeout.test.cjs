// One new real-timer consumer. Public scripted ports do not authenticate a
// signature, network or finality proof and do not establish native durability.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { test } = require('node:test');
const delivery = require(
  process.env.SUPERFAST_TRANSACTION_DELIVERY_MODULE ||
    '../.build/shared/wallet-ui/src/transactionDelivery.js',
);
const facts = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'vectors/transactions/account-proof-v0.1.json'), 'utf8'),
);
const fixture = facts.fixtures.find((item) => item.id === 'wide-transfer');
assert.ok(fixture, 'existing public signed envelope');
const network = {
  networkID: fixture.fields.networkIDHex,
  genesisHash: fixture.fields.genesisHashHex,
  chainIDLE: fixture.fields.chainIDLEHex,
};
const expectedRequest = {
  ...network,
  txID: fixture.candidateTxIDHex,
  envelopeHex: fixture.envelopeHex,
};
const clone = (value) => (value === null ? null : JSON.parse(JSON.stringify(value)));

test(
  'a real 15-second send timeout stays unknown; a late ACK cannot publish, and restart only queries the original transaction',
  { timeout: 45_000 },
  async () => {
    let stored = null;
    const writes = [];
    const journal = {
      async load() {
        return clone(stored);
      },
      async compareAndSwap(expectedRevision, next) {
        assert.equal(stored === null ? null : stored.revision, expectedRevision);
        stored = clone(next);
        writes.push(clone(next));
      },
    };
    let lateResolve;
    const pendingSend = new Promise((resolve) => {
      lateResolve = resolve;
    });
    let sendSignal,
      sendStartedAt = null,
      abortObserved = false,
      sends = 0;
    const lookupIDs = [];
    const ports = {
      journal,
      async checkSigned(envelopeHex) {
        assert.equal(envelopeHex, fixture.envelopeHex);
        return fixture.candidateTxIDHex;
      },
      async readNetwork() {
        return { ...network };
      },
      async checkSubmission(given) {
        assert.deepEqual(given, expectedRequest);
      },
      async lookup(given) {
        assert.deepEqual(given, expectedRequest);
        lookupIDs.push(given.txID);
        return { kind: 'not_found' };
      },
      async send(given, signal) {
        assert.deepEqual(given, expectedRequest);
        assert.ok(signal instanceof AbortSignal);
        assert.equal(signal.aborted, false);
        sends++;
        sendSignal = signal;
        sendStartedAt = performance.now();
        signal.addEventListener(
          'abort',
          () => {
            abortObserved = true;
          },
          { once: true },
        );
        return pendingSend;
      },
      async verifyFinalized() {
        assert.fail('this case has no finality proof');
      },
    };
    const first = delivery.createTransactionDelivery(ports);
    await first.stageSigned({
      taskID: 'PUBLIC_TIMEOUT_TASK',
      stepID: 'step-1',
      envelopeHex: fixture.envelopeHex,
    });
    const observed = await first.advance();
    const elapsedMs = performance.now() - sendStartedAt;
    assert.equal(sends, 1);
    assert.equal(abortObserved, true);
    assert.equal(sendSignal.aborted, true);
    assert.ok(
      elapsedMs >= 14_500 && elapsedMs <= 30_000,
      'actual send timer elapsed: ' + elapsedMs,
    );
    assert.equal(observed.status, 'broadcast_unknown');
    assert.equal(observed.attempts, 1);
    assert.equal(observed.txID, fixture.candidateTxIDHex);
    assert.equal(observed.receipt, null);
    const beforeLate = clone(stored),
      writesBeforeLate = writes.length;
    assert.equal(writesBeforeLate, 2);
    assert.equal(beforeLate.envelopeHex, fixture.envelopeHex);
    assert.equal(beforeLate.status, 'broadcast_unknown');

    lateResolve({ kind: 'accepted' });
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(stored, beforeLate);
    assert.equal(writes.length, writesBeforeLate);
    assert.equal(
      writes.some(
        (entry) => entry.status === 'accepted_local' || entry.status.startsWith('finalized_'),
      ),
      false,
    );

    let restartSends = 0;
    const reopened = delivery.createTransactionDelivery({
      ...ports,
      async send() {
        restartSends++;
        return { kind: 'accepted' };
      },
    });
    const recovered = await reopened.advance();
    assert.equal(recovered.status, 'broadcast_unknown');
    assert.equal(recovered.attempts, 1);
    assert.equal(recovered.txID, fixture.candidateTxIDHex);
    assert.equal(restartSends, 0);
    assert.deepEqual(lookupIDs, [fixture.candidateTxIDHex, fixture.candidateTxIDHex]);
    assert.deepEqual(stored, beforeLate);
    assert.equal(writes.length, writesBeforeLate);
    console.log(
      'SUPERFAST_DELIVERY_TIMEOUT_OBSERVATION:' +
        JSON.stringify({
          actualElapsedMs: Math.round(elapsedMs),
          aborted: abortObserved,
          attempts: recovered.attempts,
          status: recovered.status,
          writesBeforeLate,
          writesAfterLateAndRestart: writes.length,
          sendCalls: sends,
          restartSendCalls: restartSends,
          lookupCalls: lookupIDs.length,
          sameTxID: true,
          sameEnvelope: true,
          realTimer: true,
          realNetwork: false,
          nativeDurability: false,
          fundsAuthorized: false,
        }),
    );
  },
);
