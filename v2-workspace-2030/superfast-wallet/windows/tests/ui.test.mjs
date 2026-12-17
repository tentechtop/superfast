import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

const source = await fs.readFile(new URL('../src/ui/app.js', import.meta.url), 'utf8');
const html = await fs.readFile(new URL('../src/ui/index.html', import.meta.url), 'utf8');
const ADDRESS_A = '0x' + '1'.repeat(40);
const ADDRESS_B = '0x' + '2'.repeat(40);
const DEFAULT = { rpcUrl: 'http://127.0.0.1:8545', expectedChainId: '12345', address: ADDRESS_A };
const fieldIds = { rpcUrl: 'rpc-url', expectedChainId: 'chain-id', address: 'address' };

function harness(input = DEFAULT) {
  // IDs come from the real HTML. This is a deterministic DOM event double, not GUI validation.
  const elements = new Map([...html.matchAll(/id="([^"]+)"/g)].map(([, id]) => [id, {
    value: '', textContent: '', hidden: true, disabled: false, listeners: new Map(),
    addEventListener(type, listener) {
      const list = this.listeners.get(type) || [];
      list.push(listener); this.listeners.set(type, list);
    },
    emit(type, event = {}) { return Promise.all((this.listeners.get(type) || []).map(fn => fn(event))); },
  }]));
  const element = id => {
    assert.ok(elements.has(id), 'HTML is missing #' + id);
    return elements.get(id);
  };
  const requests = [];
  const api = {
    getStatus: async () => ({ version: 'test' }),
    inspectNetwork(params) {
      return new Promise((resolve, reject) => { requests.push({ input: { ...params }, resolve, reject }); });
    },
    inspectLocalExtension: async () => null,
  };
  vm.runInNewContext(source, {
    window: { superfastHost: api },
    document: { getElementById: element, querySelectorAll: () => [] },
  });
  for (const [key, id] of Object.entries(fieldIds)) element(id).value = input[key];
  return {
    element, requests,
    submit: () => element('network-form').emit('submit', { preventDefault() {} }),
    edit(key, value, event = 'input') {
      const inputElement = element(fieldIds[key]); inputElement.value = value;
      if (event) return inputElement.emit(event);
      return Promise.resolve();
    },
  };
}

function resultFor(request, overrides = {}) {
  return {
    chainId: BigInt(request.input.expectedChainId).toString(),
    blockNumber: '9007199254740993',
    address: request.input.address || null,
    balanceSfast: request.input.address ? '1.000000000000000002' : null,
    ...overrides,
  };
}

test('unchanged request displays exact strings with its queried RPC and account', async () => {
  const h = harness({ ...DEFAULT, expectedChainId: '0x2329' });
  const pending = h.submit();
  assert.equal(h.element('network-submit').disabled, true);
  h.requests[0].resolve(resultFor(h.requests[0]));
  await pending;
  assert.equal(h.element('network-result').hidden, false);
  assert.equal(h.element('result-chain').textContent, '9001');
  assert.equal(h.element('result-block').textContent, '9007199254740993');
  assert.equal(h.element('result-balance').textContent, '1.000000000000000002');
  assert.ok(h.element('result-scope').textContent.includes(DEFAULT.rpcUrl));
  assert.ok(h.element('result-scope').textContent.includes(ADDRESS_A));
  assert.equal(h.element('network-submit').disabled, false);
});

for (const [key, value] of Object.entries({ rpcUrl: 'http://127.0.0.1:9545', expectedChainId: '99999', address: ADDRESS_B })) {
  test('editing ' + key + ' invalidates an in-flight result', async () => {
    const h = harness(); const pending = h.submit();
    await h.edit(key, value);
    h.requests[0].resolve(resultFor(h.requests[0]));
    await pending;
    assert.equal(h.element('network-result').hidden, true);
    assert.equal(h.element('result-balance').textContent, '—');
    assert.equal(h.element('network-error').hidden, true);
    assert.equal(h.element('network-submit').disabled, false);
  });
}

test('editing a completed query immediately clears the old observation', async () => {
  const h = harness(); const pending = h.submit();
  h.requests[0].resolve(resultFor(h.requests[0])); await pending;
  assert.equal(h.element('network-result').hidden, false);
  await h.edit('address', ADDRESS_B, 'change');
  assert.equal(h.element('network-result').hidden, true);
  assert.equal(h.element('result-balance').textContent, '—');
  assert.equal(h.element('result-scope').textContent, '');
});

test('changing away and back still requires a fresh query', async () => {
  const h = harness(); const pending = h.submit();
  await h.edit('address', ADDRESS_B); await h.edit('address', ADDRESS_A);
  h.requests[0].resolve(resultFor(h.requests[0])); await pending;
  assert.equal(h.element('network-result').hidden, true);
  const fresh = h.submit(); h.requests[1].resolve(resultFor(h.requests[1])); await fresh;
  assert.equal(h.element('network-result').hidden, false);
});

test('input snapshot rejects a changed value even without a DOM input event', async () => {
  const h = harness(); const pending = h.submit();
  await h.edit('address', ADDRESS_B, null);
  h.requests[0].resolve(resultFor(h.requests[0])); await pending;
  assert.equal(h.element('network-result').hidden, true);
});

test('old errors are discarded and the next current request remains usable', async () => {
  const h = harness(); const pending = h.submit();
  await h.edit('address', ADDRESS_B);
  h.requests[0].reject(new Error('old endpoint failed')); await pending;
  assert.equal(h.element('network-error').hidden, true);
  const fresh = h.submit();
  h.requests[1].resolve(resultFor(h.requests[1], { balanceSfast: '0.000000000000000001' }));
  await fresh;
  assert.equal(h.element('result-balance').textContent, '0.000000000000000001');
  assert.ok(h.element('result-scope').textContent.includes(ADDRESS_B));
});

test('current errors remain visible and repeated submit cannot overlap IPC requests', async () => {
  const h = harness(); const pending = h.submit();
  await h.submit(); assert.equal(h.requests.length, 1);
  h.requests[0].reject(new Error('current RPC failed')); await pending;
  assert.equal(h.element('network-result').hidden, true);
  assert.equal(h.element('network-error').hidden, false);
  assert.match(h.element('network-error').textContent, /current RPC failed/);
  await h.edit('rpcUrl', 'http://127.0.0.1:9545');
  assert.equal(h.element('network-error').hidden, true);
});

for (const overrides of [{ address: ADDRESS_B }, { chainId: '99999' }]) {
  test('response identity must match the submitted request: ' + Object.keys(overrides)[0], async () => {
    const h = harness(); const pending = h.submit();
    h.requests[0].resolve(resultFor(h.requests[0], overrides)); await pending;
    assert.equal(h.element('network-result').hidden, true);
    assert.equal(h.element('network-error').hidden, false);
    assert.match(h.element('network-error').textContent, /不匹配/);
  });
}

test('an omitted optional account is bound to a null response address', async () => {
  const h = harness({ ...DEFAULT, address: '' }); const pending = h.submit();
  h.requests[0].resolve(resultFor(h.requests[0])); await pending;
  assert.equal(h.element('network-result').hidden, false);
  assert.equal(h.element('result-balance').textContent, '未填写地址');
});

