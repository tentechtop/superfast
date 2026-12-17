// Exercises the exact main-process wizard service with the real bundled core.
// No Electron desktop automation, old chain, genesis secret or public listener.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import { resolve, dirname, basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes, createHash } from "node:crypto";
import { createServer } from "node:net";
import { parse } from "lossless-json";
import { ProfileStore } from "../desktop/profiles.mjs";
import { WalletVault } from "../desktop/wallets.mjs";
import { GenesisNetworks } from "../desktop/genesis.mjs";
import { Processes } from "../server/processes.mjs";

const project = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const root = resolve(process.argv[2] || "");
const core = resolve(process.argv[3] || "");
assert.equal(dirname(root), resolve(project, "../superfast-node/tmp"));
assert(basename(root).startsWith("superfast-stage-"));
await mkdir(root); // must be fresh
const appData = join(root, "面板配置 带空格");
const ledger = join(root, "自选账本 带空格");
await mkdir(ledger);
const store = new ProfileStore(appData, core);
await store.load();
await store.selectLedgerDirectory(ledger);
const vault = new WalletVault(appData);
const password = randomBytes(24).toString("base64");
const walletDraft = await vault.prepareMnemonic({
  name: "Isolated ordinary owner",
  password,
  wordCount: 24,
});
const wallet = await vault.confirmMnemonic({
  draftID: walletDraft.draftID,
  answers: walletDraft.challenge.map((i) => walletDraft.mnemonic.split(" ")[i]),
});
const controls = new Processes({ managed: true });
let manager = new GenesisNetworks(store, vault, controls);
await manager.load();
const report = {
  complete: false,
  scope:
    "Fresh local four-validator wizard and fifth joining full node. No production deployment, original treasury signing, installer execution or desktop automation.",
  coreSHA256: createHash("sha256")
    .update(await readFile(core))
    .digest("hex"),
  checks: {},
};
const pathKey =
  Object.keys(process.env).find((k) => k.toLowerCase() === "path") || "PATH";
const previousPath = process.env[pathKey];
process.env[pathKey] =
  `${process.env.SystemRoot}\\System32;${process.env.SystemRoot}`;
const rpc = async (node, method, params = []) => {
  const response = await fetch(node.rpc, {
    method: "POST",
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(2000),
  });
  const value = parse(await response.text());
  if (value.error) throw new Error(value.error.message);
  return value.result;
};
try {
  const draft = await manager.prepare({
    name: "本机创世验收",
    walletID: wallet.id,
  });
  report.chainID = draft.chainID;
  report.chainIdentity = draft.chainIdentity;
  assert.equal(draft.state, "draft");
  assert.equal(store.nodes.length, 0);
  for (const node of manager.get(draft.id).draft.nodes) {
    assert.equal(controls.status(node).owned, false);
    const raw = parse(await readFile(node.configPath, "utf8"));
    assert.equal(
      raw.genesis.treasury_address,
      "9kwu18BR43jxaL5GUH7ZwWXXYAoGEAXTv82KJFupEMyP",
    );
    assert.equal(
      String(raw.genesis.initial_supply_lamports),
      "10000000000000000000",
    );
    assert.equal(raw.listen_ip, "127.0.0.1");
    assert.equal(raw.genesis.funded_accounts, null);
    assert(raw.data_path.startsWith(ledger));
    await assert.rejects(access(join(dirname(node.logsDirectory), "CURRENT")));
  }
  await assert.rejects(manager.control(draft.id, "start"), /先签名/);
  await assert.rejects(
    manager.complete({ id: draft.id, password: "wrong-synthetic-password" }),
    /密码/,
  );
  assert.equal(store.nodes.length, 0);
  report.checks.preparationOpensNoLedgerOrListenerAndWrongPasswordCreatesNoNode = true;
  // Reopen a pending draft, then resume with the same generated identities.
  manager = new GenesisNetworks(store, vault, controls);
  await manager.load();
  assert.equal(manager.list()[0].chainIdentity, draft.chainIdentity);
  const ready = await manager.complete({ id: draft.id, password });
  assert.equal(ready.state, "ready");
  assert.equal(store.nodes.length, 4);
  for (const n of store.nodes) {
    const config = parse(await readFile(n.configPath, "utf8"));
    assert.equal(config.node_owner.owner_public_key, wallet.publicKey);
    assert.equal(controls.status(n).owned, false);
  }
  report.checks.draftSurvivesRestartAndFourRealWalletSignaturesVerifyInCore = true;
  const running = await manager.control(draft.id, "start");
  assert.equal(running.running, 4);
  const statuses = await Promise.all(
    store.nodes.map((n) => rpc(n, "getNodeStatus")),
  );
  for (const s of statuses) {
    assert.equal(s.chain_identity_hash, draft.chainIdentity);
    assert(Number(s.finalized_height) > 0);
  }
  const first = statuses.reduce((a, b) =>
    Number(a.finalized_height) < Number(b.finalized_height) ? a : b,
  );
  const sample = await rpc(store.nodes[0], "getBlock", [
    Number(first.finalized_slot),
  ]);
  assert.equal(sample.blockhash, first.finalized_hash);
  assert(sample.state_root);
  for (const n of store.nodes) {
    const block = await rpc(n, "getBlock", [Number(first.finalized_slot)]);
    assert.equal(block.blockhash, sample.blockhash);
    assert.equal(block.state_root, sample.state_root);
  }
  report.checks.fourValidatorsFinalizeCommonBlock = true;
  report.initialFinalizedHeight = Number(first.finalized_height);
  report.commonFinalizedBlock = sample.blockhash;
  const manifest = await manager.manifest(draft.id);
  assert(!/"(?:.*_seed|private_key|mnemonic)"/.test(manifest));
  assert.equal(parse(manifest).bootstrap_peers.length, 4);
  const invitation = join(root, "public-network.json");
  await writeFile(invitation, manifest, { flag: "wx" });
  const joined = await store.import(invitation);
  const follower = store.nodes.find((n) => n.id === joined.id);
  await controls.start(follower);
  const deadline = Date.now() + 30000;
  let followerStatus;
  while (Date.now() < deadline) {
    try {
      followerStatus = await rpc(follower, "getNodeStatus");
      if (
        Number(followerStatus.finalized_height) >=
        Number(first.finalized_height)
      )
        break;
    } catch {
      /* new follower startup */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.equal(followerStatus.chain_identity_hash, draft.chainIdentity);
  assert(
    Number(followerStatus.finalized_height) >= Number(first.finalized_height),
  );
  assert.equal(
    (await rpc(follower, "getBlock", [Number(first.finalized_slot)])).blockhash,
    sample.blockhash,
  );
  report.checks.exportedPublicManifestLetsFifthFullNodeJoinAndSync = true;
  await controls.stop(follower);
  await manager.control(draft.id, "stop");
  const reopened = new ProfileStore(appData, core);
  await reopened.load();
  const resumed = new GenesisNetworks(reopened, vault, controls);
  await resumed.load();
  assert.equal(resumed.list()[0].chainIdentity, draft.chainIdentity);
  const before = await Promise.all(
    reopened.nodes.slice(0, 4).map((n) => readFile(n.configPath)),
  );
  await resumed.control(draft.id, "start");
  const afterStatus = await rpc(reopened.nodes[0], "getNodeStatus");
  assert(
    Number(afterStatus.finalized_height) >= Number(first.finalized_height),
  );
  await resumed.control(draft.id, "stop");
  for (let i = 0; i < 4; i++)
    assert(before[i].equals(await readFile(reopened.nodes[i].configPath)));
  report.checks.restartReusesExactSignedConfigurationsAndLedgers = true;
  const ports = [];
  for (const n of store.nodes) {
    const c = parse(await readFile(n.configPath, "utf8"));
    ports.push(Number(c.rpc_port), Number(c.listen_port));
    await access(join(n.dataDirectory, "CURRENT"));
  }
  for (const port of ports) {
    const probe = createServer();
    await new Promise((resolve, reject) => {
      probe.once("error", reject);
      probe.listen(port, "127.0.0.1", resolve);
    });
    await new Promise((resolve) => probe.close(resolve));
  }
  report.checks.allFiveLedgersUseSelectedDirectoryAndAllTenPortsReleased = true;
  report.checks.noGoOrExternalNodeRequiredOnChildPath = true;
  report.ports = ports;
  report.complete = true;
  report.checkedAt = new Date().toISOString();
  await writeFile(
    join(root, "genesis-acceptance.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(JSON.stringify(report, null, 2));
} finally {
  process.env[pathKey] = previousPath;
  await controls.close(store.nodes);
}
