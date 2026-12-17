// New test identities and loopback ports only. Never attach to an existing node.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:net';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const nodeRoot = path.join(workspace, 'super-fast-cosmos');
const binary = path.join(nodeRoot, 'bin/superfastd.exe');
const stageParent = path.join(workspace, 'superfast-node/tmp');
export const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function timeout(promise, ms, message) {
  let timer;
  try { return await Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), ms); })]); }
  finally { clearTimeout(timer); }
}
async function reserve(port = 0) {
  const server = createServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
  return server;
}
async function closeServer(server) { if (server.listening) await new Promise(resolve => server.close(resolve)); }

export class IsolatedWalletChain {
  constructor(label = 'native-wallet') {
    assert.equal(process.platform, 'win32', 'Native Windows is required');
    assert.match(label, /^[a-z0-9-]+$/);
    this.evmId = Date.now().toString();
    this.chainId = 'superfast-local-' + this.evmId;
    this.stage = path.resolve(stageParent, `superfast-stage-cosmos-${label}-${this.evmId}-${randomBytes(4).toString('hex')}`);
    assert(this.stage.startsWith(stageParent + path.sep));
    fs.mkdirSync(this.stage); // Exclusive: existing fixtures are never reused.
    this.home = path.join(this.stage, 'node1');
    this.ports = []; this.reserved = []; this.child = null; this.nextId = 0;
    this.report = { result: 'RUNNING', platform: process.platform, chainId: this.chainId,
      evmChainId: this.evmId, nativeDecimals: 18, testFundsOnly: true,
      binarySha256: createHash('sha256').update(fs.readFileSync(binary)).digest('hex'), runs: [] };
  }
  cli(args) {
    const result = spawnSync(binary, [...args, '--home', this.home], {
      cwd: nodeRoot, encoding: 'utf8', windowsHide: true, timeout: 60000, maxBuffer: 8 << 20,
    });
    assert.equal(result.status, 0, 'Isolated node CLI failed'); // Never expose key-bearing output.
    return result.stdout.trim();
  }
  async initialize(addresses) {
    assert(Array.isArray(addresses) && addresses.length > 0 && addresses.length < 10);
    for (const address of addresses) assert.match(address, /^0x[0-9a-fA-F]{40}$/);
    for (let i = 0; i < 5; i++) {
      const server = await reserve(); this.reserved.push(server); this.ports.push(server.address().port);
    }
    const [comet, p2p, grpc, evm, rest] = this.ports;
    this.evmRpc = `http://127.0.0.1:${evm}`;
    this.rest = `http://127.0.0.1:${rest}`;
    this.comet = `http://127.0.0.1:${comet}`;
    this.report.endpoints = { evmRpc: this.evmRpc, rest: this.rest, comet: this.comet };
    this.cli(['init', 'superfast-native-wallet-fixture', '--chain-id', this.chainId]);
    this.cli(['keys', 'add', 'validator', '--algo', 'eth_secp256k1', '--no-backup', '--keyring-backend', 'test', '--output', 'json']);
    const validator = this.cli(['keys', 'show', 'validator', '--address', '--keyring-backend', 'test']);
    this.cli(['genesis', 'add-genesis-account', validator, '1000000000000000000000000asfast']);
    for (const address of new Set(addresses.map(address => address.toLowerCase()))) {
      this.cli(['genesis', 'add-genesis-account', address, '100000000000000000000asfast']);
    }
    this.cli(['genesis', 'gentx', 'validator', '100000000000000000000000asfast', '--chain-id', this.chainId, '--keyring-backend', 'test']);
    this.cli(['genesis', 'collect-gentxs']);
    this.cli(['genesis', 'validate-genesis']);
    this.report.genesisSha256 = createHash('sha256').update(fs.readFileSync(path.join(this.home, 'config/genesis.json'))).digest('hex');
    this.args = ['start', '--home', this.home, '--managed', '--rpc.laddr', `tcp://127.0.0.1:${comet}`,
      '--p2p.laddr', `tcp://127.0.0.1:${p2p}`, '--grpc.address', `127.0.0.1:${grpc}`,
      '--json-rpc.address', `127.0.0.1:${evm}`, '--api.enable', '--api.address', `tcp://127.0.0.1:${rest}`, '--log_no_color'];
    for (const server of this.reserved) await closeServer(server);
    await this.start();
  }
  async rpc(method, params = []) {
    const id = ++this.nextId;
    const response = await fetch(this.evmRpc, { method: 'POST', redirect: 'error',
      headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id, method, params }), signal: AbortSignal.timeout(10000) });
    assert(response.ok, 'Node HTTP failure');
    const body = await response.json();
    assert(body.jsonrpc === '2.0' && body.id === id && !body.error, `Node rejected ${method}`);
    return body.result;
  }
  async until(check, label, maximum = 90000) {
    const deadline = Date.now() + maximum;
    while (Date.now() < deadline) {
      if (this.child) assert.equal(this.child.exitCode, null, 'Owned node exited');
      const value = await check(); if (value) return value;
      await wait(250);
    }
    throw new Error('Timed out: ' + label);
  }
  async start() {
    assert(!this.child && this.args);
    this.tail = '';
    const run = { gracefulShutdown: false, forcedTermination: false };
    const child = spawn(binary, this.args, { cwd: nodeRoot, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    this.child = child; this.run = run; run.pid = child.pid; this.report.runs.push(run);
    child.stdin.on('error', () => {});
    const capture = data => { this.tail = (this.tail + data).slice(-200000); };
    child.stdout.on('data', capture); child.stderr.on('data', capture);
    this.exit = new Promise(resolve => { child.once('exit', code => resolve(code)); child.once('error', () => resolve(-1)); });
    await this.until(async () => {
      try {
        if (BigInt(await this.rpc('eth_chainId')) !== BigInt(this.evmId) || BigInt(await this.rpc('eth_blockNumber')) < 3n) return false;
        const [rest, comet] = await Promise.all([
          fetch(this.rest + '/cosmos/base/tendermint/v1beta1/node_info', {signal: AbortSignal.timeout(3000)}).then(r => r.json()),
          fetch(this.comet + '/status', {signal: AbortSignal.timeout(3000)}).then(r => r.json()),
        ]);
        return rest.default_node_info?.network === this.chainId && comet.result?.node_info?.network === this.chainId;
      }
      catch { return false; }
    }, 'node startup');
    const initial = BigInt(await this.rpc('eth_blockNumber'));
    await this.until(async () => BigInt(await this.rpc('eth_blockNumber')) > initial, 'post-start committed block');
  }
  async receipt(hash) {
    return this.until(() => this.rpc('eth_getTransactionReceipt', [hash]), 'receipt');
  }
  async stop() {
    if (!this.child) return;
    const child = this.child;
    if (child.exitCode === null && !child.stdin.destroyed) child.stdin.end('shutdown\n');
    let code;
    try { code = await timeout(this.exit, 30000, 'Managed shutdown timed out'); }
    catch { this.run.forcedTermination = true; child.kill(); code = await timeout(this.exit, 5000, 'Owned process cleanup failed'); }
    this.child = null;
    this.run.exitCode = code;
    this.run.gracefulShutdown = code === 0 && !this.run.forcedTermination && /graceful shutdown requested/.test(this.tail);
    this.tail = '';
    assert(this.run.gracefulShutdown, 'Node did not stop gracefully');
  }
  async dispose() {
    let failed;
    try { await this.stop(); } catch (error) { failed = error; }
    for (const server of this.reserved) await closeServer(server);
    if (!this.child) {
      for (const relative of ['node1/keyring-test', 'node1/config/priv_validator_key.json', 'node1/config/node_key.json', 'windows-vault']) {
        const target = path.resolve(this.stage, relative);
        assert(target.startsWith(this.stage + path.sep));
        fs.rmSync(target, { recursive: true, force: true });
      }
      this.report.fixtureIdentitiesRemoved = true;
    }
    try { for (const port of this.ports) await closeServer(await reserve(port)); this.report.portsReleased = true; }
    catch (error) { failed ||= error; this.report.portsReleased = false; }
    if (failed) this.report.result = 'FAIL';
    fs.writeFileSync(path.join(this.stage, 'verification.json'), JSON.stringify(this.report, null, 2) + '\n');
    if (failed) throw failed;
  }
}
