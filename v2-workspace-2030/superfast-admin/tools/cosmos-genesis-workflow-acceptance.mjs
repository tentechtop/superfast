import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { resolve, join } from "node:path";
import { getBytes } from "ethers";
import { NodeManager } from "../desktop/cosmos/manager.mjs";
import { CosmosWallets } from "../desktop/cosmos/wallets.mjs";
import { GenesisWorkflows } from "../desktop/cosmos/genesis-workflow.mjs";

const stage = await mkdtemp(resolve("../superfast-node/tmp/superfast-stage-cosmos-genesis-workflow-"));
const panel = join(stage, "panel"); await mkdir(panel);
const executable = process.env.SUPERFAST_COSMOS_TEST_EXECUTABLE || resolve("../super-fast-cosmos/bin/superfastd.exe");
const manager = new NodeManager({ executable, dataDirectory: panel }); await manager.load();
await mkdir(join(stage, "external"));
const wallets = new CosmosWallets(panel), external = new CosmosWallets(join(stage, "external"));
const password = randomBytes(24).toString("hex");
const report = { stage, result: "RUNNING", simulatedExternalWallet: true };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, label) { const end = Date.now() + 90000; while (Date.now() < end) { if (await fn()) return; await wait(500); } throw Error("Timed out: " + label); }
try {
  for (let i = 0; i < 3; i++) { const d = await wallets.begin({ name: `本机验证者 ${i + 1}`, count: 12, password }); await wallets.confirm({ token: d.token, answers: d.indices.map((n) => d.words[n]) }); d.words = []; }
  const ed = await external.begin({ name: "外部验证者", count: 12, password }); await external.confirm({ token: ed.token, answers: ed.indices.map((n) => ed.words[n]) }); ed.words = [];
  const local = wallets.status().wallets, ext = external.status().wallets[0], number = String(Date.now());
  const budgets = [
    ["community", "500000"], ["airdrop", "100000"], ["ecosystem", "300000"], ["network", "600000"],
    ["team", "100000"], ["founder", "100000"], ["operations", "200000"], ["liquidity", "100000"],
  ].map(([name, amount]) => ({ name, amount, recipient: local[1].address }));
  const workflow = new GenesisWorkflows({ manager, wallets, dataDirectory: panel }); await workflow.load();
  const draft = await workflow.begin(stage, {
    name: "创世签名隔离验收", networkType: "testnet", chainNumber: number, initialSupply: "2000000",
    budgets, grants: [{ fund: "community", account: local[0].address, amount: "2" }, { fund: "network", account: ext.address, amount: "1" }],
    validators: [
      { kind: "local", walletId: local[0].id, stake: "100000" },
      { kind: "local", walletId: local[1].id, stake: "100000" },
      { kind: "local", walletId: local[2].id, stake: "100000" },
      { kind: "external", address: ext.address, publicKey: ext.publicKey, stake: "100000" },
    ],
    governance: { members: [local[0].address, local[1].address], threshold: 2, periods: { voting_blocks: 120000, waiting_blocks: 18000 } },
  });
  assert.equal(draft.validators.filter((v) => v.local).length, 3);
  await assert.rejects(workflow.import({ id: draft.id, index: 0, value: { plan: draft, packet: {} } }), /计划|签名/);
  for (let i = 0; i < 3; i++) await workflow.sign({ id: draft.id, index: i, password });
  const exported = workflow.export({ id: draft.id, index: 3 });
  const packet = exported.packet;
  packet.signature = Buffer.from(external.signGovernance(ext.address, Buffer.from(packet.signDoc, "base64"))).toString("base64");
  await workflow.import({ id: draft.id, index: 3, value: { plan: exported.plan, packet } });
  const reloaded = new GenesisWorkflows({ manager, wallets, dataDirectory: panel }); await reloaded.load();
  assert.equal(reloaded.list()[0].validators.filter((v) => v.signed).length, 4);
  const id = await reloaded.finish(draft.id), network = manager.profile.networks.find((n) => n.id === id);
  assert.ok(network?.genesisSHA256);
  const genesis = JSON.parse(await readFile(join(network.home, "validator-1/config/genesis.json"), "utf8"));
  assert.equal(genesis.app_state.economy.policy_version, 1);
  assert.equal(genesis.app_state.economy.initial_supply, "2000000000000000000000000");
  assert.equal(genesis.app_state.economy.genesis_grants.length, 2);
  assert.equal(genesis.app_state.economy.governors, undefined);
  assert.equal(genesis.app_state.economy.funds.find((f) => f.name === "team").spent, "0");
  await manager.startAll(network.id);
  await until(async () => (await manager.snapshot()).nodes.filter((n) => n.groupId === id).every((n) => n.chain === n.chainId && BigInt(n.height || "0") >= 2n), "custom network blocks");
  report.result = "PASS"; report.networkId = id; report.chainId = network.chainId; report.genesisSHA256 = network.genesisSHA256; report.validators = 4; report.grants = 2;
} catch (error) { report.result = "FAIL"; report.error = error.message; throw error; }
finally {
  wallets.lock(); external.lock(); await manager.stopAll();
  for (const port of manager.profile.nodes.flatMap((n) => Object.values(n.ports))) { const s = createServer(); await new Promise((yes, no) => s.once("error", no).listen(port, "127.0.0.1", yes)); await new Promise((yes) => s.close(yes)); }
  report.portsReleased = manager.profile.nodes.length * 4;
  await writeFile(join(stage, "verification.json"), JSON.stringify(report, null, 2));
}
console.log(JSON.stringify(report));
