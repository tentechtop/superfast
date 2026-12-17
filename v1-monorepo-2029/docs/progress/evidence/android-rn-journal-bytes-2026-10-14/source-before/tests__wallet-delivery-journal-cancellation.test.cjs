// One new regression only; public scripted port, not native/funds acceptance.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {
  createDeliveryJournal,
  DeliveryJournalError,
} = require('../.build/shared/wallet-ui/src/deliveryJournal.js');
const fixture = JSON.parse(
  fs.readFileSync('tests/vectors/transactions/account-proof-v0.1.json'),
).fixtures.find((f) => f.id === 'wide-transfer');
test('a persisted stop forbids recording another broadcast attempt even when the stop flag stays true', async () => {
  const previous = {
    version: 1,
    revision: 0,
    taskID: 'PUBLIC_TEST_TASK',
    stepID: 'step-1',
    envelopeHex: fixture.envelopeHex,
    txID: fixture.candidateTxIDHex,
    status: 'broadcast_unknown',
    attempts: 1,
    stopSending: true,
    receiptProofHex: null,
    receipt: null,
  };
  let calls = 0;
  const port = {
    async load() {
      return { present: true, revision: 0, payload: JSON.stringify(previous), durable: false };
    },
    async compareAndSwap(id, expected, payload) {
      calls++;
      return { present: true, revision: 1, payload, durable: true };
    },
  };
  const journal = createDeliveryJournal(port, {
    journalID: '12'.repeat(16),
    taskID: previous.taskID,
    stepID: previous.stepID,
  });
  await assert.rejects(
    journal.compareAndSwap(0, { ...previous, revision: 1, attempts: 2 }),
    (e) => e instanceof DeliveryJournalError && e.code === 'INVALID_RECORD',
  );
  assert.equal(calls, 0);
});
