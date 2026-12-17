const assert = require('node:assert/strict');
const { test } = require('node:test');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { resolve } = require('node:path');
const {
  getRuntimeStatus,
  parseRuntimeStatus,
} = require('../.build/shared/node-client/src/index.js');

const binary = resolve(
  __dirname,
  '../.build',
  process.platform === 'win32' ? 'superfast-node.exe' : 'superfast-node',
);

async function start(t) {
  const child = spawn(binary, ['--listen', '127.0.0.1:0'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  t.after(() => {
    if (child.exitCode === null) child.kill();
  });
  let errors = '';
  child.stderr.on('data', (data) => {
    errors += data;
  });
  const event = await new Promise((accept, reject) => {
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('runtime startup timed out'));
    }, 5000);
    let output = '';
    child.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`runtime exited ${code}: ${errors}`));
    });
    child.stdout.on('data', (data) => {
      output += data;
      if (output.includes('\n')) {
        clearTimeout(timer);
        try {
          accept(JSON.parse(output.split('\n')[0]));
        } catch (error) {
          reject(error);
        }
      }
    });
  });
  assert.equal(event.event, 'runtime_started');
  return { child, endpoint: event.endpoint, instanceId: event.instanceId };
}

test('shared wallet/admin SDK reads a real node, observes failure, and reconnects to a new process', async (t) => {
  const first = await start(t);
  const [wallet, admin] = await Promise.all([
    getRuntimeStatus(first.endpoint),
    getRuntimeStatus(first.endpoint),
  ]);
  assert.equal(wallet.process.pid, first.child.pid);
  assert.equal(admin.instanceId, wallet.instanceId);
  assert.equal(wallet.instanceId, first.instanceId);
  assert.equal(wallet.chain, null);
  for (const mutated of [
    { ...wallet, apiVersion: 'unknown' },
    { ...wallet, chain: { height: '1' } },
    { ...wallet, capabilities: { ...wallet.capabilities, transactions: true } },
    { ...wallet, process: { ...wallet.process, uptimeMs: '01' } },
    { ...wallet, unexpected: 'field' },
  ])
    assert.throws(() => parseRuntimeStatus(mutated));
  assert.deepEqual(wallet.capabilities, {
    ledger: false,
    consensus: false,
    transactions: false,
    admin: false,
  });
  const live = await fetch(`${first.endpoint}/health/live`);
  const ready = await fetch(`${first.endpoint}/health/ready`);
  assert.equal(live.status, 200);
  assert.equal(ready.status, 503);
  const exit = once(first.child, 'exit');
  first.child.kill();
  await exit;
  await assert.rejects(getRuntimeStatus(first.endpoint, { timeoutMs: 1000 }), {
    code: 'UNAVAILABLE',
  });
  const second = await start(t);
  const restarted = await getRuntimeStatus(second.endpoint);
  assert.notEqual(restarted.instanceId, wallet.instanceId);
  assert.equal(restarted.chain, null);
});
