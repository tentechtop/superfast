const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
let ts;
try { ts = require('typescript'); } catch { ts = require('../../../extension/node_modules/typescript'); }
const source = fs.readFileSync(path.join(__dirname, '../src/utils/superfastNetwork.ts'), 'utf8');
const output = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } });
const exported = {};
vm.runInNewContext(output.outputText, { exports: exported, URL, AbortController, setTimeout, clearTimeout, fetch, BigInt });
const input = { cosmosChainId: 'superfast-local-123456789012345', rpcUrl: 'http://127.0.0.1:41001', restUrl: 'http://127.0.0.1:41002', cometRpcUrl: 'http://127.0.0.1:41003' };
function nodeResponses(changes = {}) {
  return async (url, options) => {
    assert.equal(options.credentials, 'omit'); assert.equal(options.redirect, 'error');
    let body;
    if (url === input.rpcUrl) {
      assert.equal(JSON.parse(options.body).method, 'eth_chainId');
      body = { jsonrpc: '2.0', id: 1, result: '0x' + BigInt('123456789012345').toString(16), ...changes.rpc };
    } else if (url.startsWith(input.restUrl)) body = { default_node_info: { network: changes.rest || input.cosmosChainId } };
    else if (url.startsWith(input.cometRpcUrl)) body = { result: { node_info: { network: changes.comet || input.cosmosChainId } } };
    else throw new Error('Unexpected endpoint');
    return new Response(JSON.stringify(body), { status: 200 });
  };
}
test('all three identities, persisted metadata and 15-digit EVM id', async () => {
  const network = await exported.verifySuperfastNetwork(input, { fetcher: nodeResponses() });
  assert.equal(network.id, 123456789012345); assert.equal(network.nativeTokenSymbol, 'SFAST');
  assert.equal(network.superfast.cosmosChainId, input.cosmosChainId);
  assert.equal(network.superfast.restUrl, input.restUrl); assert.equal(network.superfast.cometRpcUrl, input.cometRpcUrl);
});
test('18 decimals remain exact through formatting', () => {
  assert.equal(exported.parseSfastAmount('0.000000000000000001'), 1n);
  assert.equal(exported.parseSfastAmount('1.000000000000000001'), 1000000000000000001n);
  assert.equal(exported.formatSfastAmount('1000000000000000001'), '1.000000000000000001');
  for (const value of ['1e18', '-1', '0.0000000000000000001', ' 1', '01']) assert.throws(() => exported.parseSfastAmount(value));
  assert.throws(() => exported.formatSfastAmount(1000000000000000001));
});
for (const [label, change] of Object.entries({ evm: {rpc:{result:'0x1'}}, rest:{rest:'superfast-local-1'}, comet:{comet:'superfast-local-1'}, error:{rpc:{error:{code:-1}}}, id:{rpc:{id:2}} })) {
  test('rejects mismatched ' + label, async () => assert.rejects(exported.verifySuperfastNetwork(input, { fetcher: nodeResponses(change) })));
}
test('unsafe endpoints fail before any network request', async () => {
  for (const value of ['http://example.org', 'https://user:pass@example.org', 'https://example.org?a=1', 'https://example.org/#x', 'file:///data', 'https://example.org\\path']) {
    assert.throws(() => exported.normalizeSuperfastEndpoint(value, 'rpcUrl'));
  }
  assert.equal(exported.normalizeSuperfastEndpoint('https://node.example.org/', 'rpcUrl'), 'https://node.example.org');
});
test('cancellation and timeout reject even a stalled transport', async () => {
  const controller = new AbortController(); controller.abort();
  await assert.rejects(exported.verifySuperfastNetwork(input, { fetcher: nodeResponses(), signal: controller.signal }));
  await assert.rejects(exported.verifySuperfastNetwork(input, { fetcher: () => new Promise(() => {}), timeoutMs: 10 }));
});
