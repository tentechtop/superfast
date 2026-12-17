import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { inspectNetwork, formatUnits18, validateNetworkInput } from '../src/rpc.mjs';
import { inspectExtension } from '../src/extension.mjs';
import { APP_URL, rendererPath, requireTrustedSender, prepareDataDirectory } from '../src/policy.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'tmp');
await fs.mkdir(root, { recursive: true });
async function temp(t) {
  const directory = await fs.mkdtemp(path.join(root, 'host-test-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  return directory;
}
async function mockRpc(t, results) {
  const calls = [];
  const server = http.createServer(async (req, res) => {
    let text = '';
    for await (const chunk of req) text += chunk;
    const body = JSON.parse(text);
    calls.push(body);
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: results[body.method] }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  return { url: 'http://127.0.0.1:' + server.address().port, calls };
}
test('18 decimal balances preserve integers above Number.MAX_SAFE_INTEGER', () => {
  assert.equal(formatUnits18(1n), '0.000000000000000001');
  assert.equal(formatUnits18(1000000000000000000n), '1');
  assert.equal(formatUnits18(100000000009007199254740993n), '100000000.009007199254740993');
});
test('RPC checks chain identity before any balance query and keeps raw values exact', async t => {
  const rpc = await mockRpc(t, { eth_chainId: '0x2329', eth_blockNumber: '0x20000000000001', eth_getBalance: '0x1' });
  const result = await inspectNetwork({ rpcUrl: rpc.url, expectedChainId: '9001', address: '0x' + 'a'.repeat(40) });
  assert.equal(result.chainId, '9001');
  assert.equal(result.blockNumber, '9007199254740993');
  assert.equal(result.balanceRaw, '1');
  assert.equal(result.balanceSfast, '0.000000000000000001');
  assert.equal(result.networkVerifiedAsSuperfast, false);
  assert.deepEqual(rpc.calls.map(x => x.method), ['eth_chainId', 'eth_blockNumber', 'eth_getBalance']);
});
test('mismatched chain stops further requests', async t => {
  const rpc = await mockRpc(t, { eth_chainId: '0x1' });
  await assert.rejects(inspectNetwork({ rpcUrl: rpc.url, expectedChainId: '9001' }), /不匹配/);
  assert.equal(rpc.calls.length, 1);
});
test('RPC rejects redirects, mismatched response IDs, excess data and noncanonical hex', async () => {
  const input = { rpcUrl: 'https://example.invalid', expectedChainId: '1' };
  await assert.rejects(inspectNetwork(input, async (_url, init) => {
    assert.equal(init.redirect, 'error'); throw new Error('redirect');
  }), /连接失败/);
  await assert.rejects(inspectNetwork(input, async () => new Response(JSON.stringify({ jsonrpc: '2.0', id: 9, result: '0x1' }))), /ID/);
  await assert.rejects(inspectNetwork(input, async () => new Response('x'.repeat(65537))), /超过/);
  await assert.rejects(inspectNetwork(input, async () => new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: '0x01' }))), /格式/);
});
test('network input cannot expand the IPC into arbitrary protocols or methods', () => {
  for (const rpcUrl of ['file:///C:/secrets', 'http://example.com', 'https://user:pass@example.com', 'https://example.com?token=x']) {
    assert.throws(() => validateNetworkInput({ rpcUrl, expectedChainId: '1' }));
  }
  assert.throws(() => validateNetworkInput({ rpcUrl: 'https://example.com', expectedChainId: '1', method: 'eth_sendRawTransaction' }));
  assert.throws(() => validateNetworkInput({ rpcUrl: 'https://example.com', expectedChainId: '9007199254740993', address: '0x123' }));
  assert.equal(validateNetworkInput({ rpcUrl: 'https://example.com', expectedChainId: '9007199254740993' }).chainId, 9007199254740993n);
});
test('IPC only trusts the exact main frame and renderer assets are allowlisted', () => {
  const frame = { url: APP_URL };
  const contents = { isDestroyed: () => false, mainFrame: frame };
  assert.doesNotThrow(() => requireTrustedSender({ sender: contents, senderFrame: frame }, contents));
  assert.throws(() => requireTrustedSender({ sender: contents, senderFrame: { url: APP_URL } }, contents));
  frame.url = APP_URL + '#other';
  assert.throws(() => requireTrustedSender({ sender: contents, senderFrame: frame }, contents));
  assert.equal(rendererPath('superfast-wallet://app/main.mjs', root), null);
  assert.equal(rendererPath('https://app/index.html', root), null);
  assert.equal(rendererPath('superfast-wallet://app/index.html?x=1', root), null);
  assert.equal(rendererPath('not a URL', root), null);
  assert.equal(rendererPath(APP_URL, root), path.join(root, 'index.html'));
});
test('data ownership prevents opening unrelated existing directories', async t => {
  const directory = await temp(t);
  const unrelated = path.join(directory, 'unrelated');
  await fs.mkdir(unrelated);
  await fs.writeFile(path.join(unrelated, 'existing.txt'), 'keep');
  await assert.rejects(prepareDataDirectory(unrelated), /不属于/);
  const fresh = path.join(directory, 'own-data');
  assert.equal(await prepareDataDirectory(fresh), await fs.realpath(fresh));
  assert.equal(await prepareDataDirectory(fresh), await fs.realpath(fresh));
  assert.equal(await fs.readFile(path.join(unrelated, 'existing.txt'), 'utf8'), 'keep');
});
async function fixture(directory, overrides = {}) {
  await fs.writeFile(path.join(directory, 'manifest.json'), JSON.stringify({
    name: 'superfast Wallet', version: '0.1.0', manifest_version: 3,
    background: { service_worker: 'background.js' }, ...overrides,
  }));
  await fs.writeFile(path.join(directory, 'background.js'), '// test fixture, contains no wallet');
}
test('extension receipt is deterministic, detects edits and never enables execution/signing', async t => {
  const directory = await temp(t); await fixture(directory);
  const first = await inspectExtension(directory);
  assert.equal(first.manifestVersion, 3);
  assert.equal(first.executionAllowed, false);
  assert.equal(first.signingAllowed, false);
  assert.equal(first.compatibility, 'blocked');
  assert.equal(first.digest, (await inspectExtension(directory)).digest);
  await fs.appendFile(path.join(directory, 'background.js'), '\n// changed');
  assert.notEqual(first.digest, (await inspectExtension(directory)).digest);
});
test('extension inspection rejects upstream identity, extension ID and updater', async t => {
  const directory = await temp(t);
  for (const overrides of [{ name: 'Rabby Wallet' }, { key: 'public-extension-key' }, { update_url: 'https://example.com' }]) {
    await fixture(directory, overrides);
    await assert.rejects(inspectExtension(directory));
  }
});
test('localized superfast identity resolves and unsupported files are not accepted', async t => {
  const directory = await temp(t);
  await fixture(directory, { name: '__MSG_appName__', default_locale: 'en' });
  await fs.mkdir(path.join(directory, '_locales/en'), { recursive: true });
  await fs.writeFile(path.join(directory, '_locales/en/messages.json'), JSON.stringify({ appName: { message: 'superfast Wallet' } }));
  assert.equal((await inspectExtension(directory)).name, 'superfast Wallet');
  await fs.writeFile(path.join(directory, 'private.pem'), 'test fixture only');
  await assert.rejects(inspectExtension(directory), /文件类型/);
});

test('locale directory junctions are rejected before reading the target', async t => {
  const base = await temp(t);
  const directory = path.join(base, 'extension');
  const outside = path.join(base, 'outside');
  await fs.mkdir(directory);
  await fs.mkdir(outside);
  await fixture(directory, { name: '__MSG_appName__', default_locale: 'en' });
  await fs.mkdir(path.join(directory, '_locales'));
  await fs.writeFile(path.join(outside, 'messages.json'), JSON.stringify({ appName: { message: 'superfast Wallet' } }));
  await fs.symlink(outside, path.join(directory, '_locales/en'), process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(inspectExtension(directory), /链接/);
});

test('extension inspection rejects oversized and deeply nested build artifacts', async t => {
  const directory = await temp(t);
  await fixture(directory);
  const large = await fs.open(path.join(directory, 'large.js'), 'w');
  await large.truncate(64 * 1024 * 1024 + 1);
  await large.close();
  await assert.rejects(inspectExtension(directory), /超大文件/);
  await fs.unlink(path.join(directory, 'large.js'));
  await fs.mkdir(path.join(directory, ...Array(18).fill('nested')), { recursive: true });
  await assert.rejects(inspectExtension(directory), /层级/);
});

test('unminified development artifacts accept a 64 MiB bundle and static MP3 but reject executables', async t => {
  const directory = await temp(t);
  await fixture(directory);
  const bundle = await fs.open(path.join(directory, 'large.js'), 'w');
  await bundle.truncate(64 * 1024 * 1024);
  await bundle.close();
  await fs.writeFile(path.join(directory, 'notification.mp3'), Buffer.from([0x49, 0x44, 0x33]));
  const receipt = await inspectExtension(directory);
  assert.equal(receipt.files.find(file => file.path === 'large.js').size, 64 * 1024 * 1024);
  assert.ok(receipt.files.some(file => file.path === 'notification.mp3'));
  assert.equal(receipt.executionAllowed, false);
  assert.equal(receipt.signingAllowed, false);
  for (const name of ['not-allowed.exe', 'not-allowed.bat']) {
    await fs.writeFile(path.join(directory, name), 'non-executable public test fixture');
    await assert.rejects(inspectExtension(directory), /文件类型/);
    await fs.unlink(path.join(directory, name));
  }
});

